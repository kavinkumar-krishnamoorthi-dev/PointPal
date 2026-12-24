import { Global, Inject, Injectable, Logger, Module, OnApplicationShutdown, OnModuleDestroy } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, createConnection } from 'mongoose';
import { DatabaseUnavailable, failureDiagnostics, WarningWindow } from '../common/failure-diagnostics';
import { pointpalConfig } from '../config/provider';

export function retryDelay(failures: number, random = Math.random()) {
  const base = Math.min(30_000, 1000 * 2 ** Math.min(failures - 1, 5));
  return Math.min(30_000, Math.round(base * (0.8 + 0.4 * random)));
}

// Refuse traffic during a provisional expansion. This does not replace the offline writer hold.
export async function assertExpansionReady(connection: Connection) {
  if (!connection.db) throw new DatabaseUnavailable();
  const row = await connection.db.collection<{_id:string; appliedAt?:Date}>('_pointpalMigrations')
    .findOne({_id:'006-business-settings-expand'}, {signal:AbortSignal.timeout(2000)});
  if (row && (!(row.appliedAt instanceof Date) || Object.keys(row).length !== 2)) throw new DatabaseUnavailable();
  // An auth-only installation may predate the expansion. Never accept an orphan successor.
  if (!row) {
    const extra=await connection.db.collection<{_id:string}>('_pointpalMigrations')
      .findOne({_id:{$gte:'006'}},{signal:AbortSignal.timeout(2000)});
    if(extra) throw new DatabaseUnavailable();
    return;
  }
  const {readiness}=await import('./migrations/incremental/customer-manifest');
  try { await readiness(connection.db); } catch { throw new DatabaseUnavailable(); }
}

export async function writablePrimary(connection: Connection) {
  if (connection.readyState !== 1 || !connection.db) throw new DatabaseUnavailable();
  const hello = await connection.db.command({ hello: 1 }, { signal: AbortSignal.timeout(2000) });
  if (!hello.isWritablePrimary || !hello.setName || connection.readyState !== 1) throw new DatabaseUnavailable();
  await assertExpansionReady(connection);
}

@Injectable()
export class DatabaseLifecycle implements OnModuleDestroy, OnApplicationShutdown {
  readonly connection = createConnection();
  private readonly logger = new Logger(DatabaseLifecycle.name);
  private readonly warnings = new WarningWindow();
  private timer?: ReturnType<typeof setTimeout>;
  private attempt?: Promise<void>;
  private failures = 0;
  private established = false;
  private stopping = false;

  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {
    this.connection.on('error', this.onError);
    this.connection.on('disconnected', this.onDisconnect);
    this.connection.on('reconnected', this.onReconnect);
    // openUri sets the connection options synchronously, before Nest registers any models.
    this.start();
  }

  get available() { return this.established && !this.stopping && this.connection.readyState === 1 && !!this.connection.db; }

  private start() {
    if (this.stopping || this.established || this.attempt) return;
    this.attempt = this.open().finally(() => { this.attempt = undefined; });
  }

  private async open() {
    try {
      await this.connection.openUri(this.config.mongoUri, {
        autoCreate: false, autoIndex: false, bufferCommands: false,
        serverSelectionTimeoutMS: 10_000, connectTimeoutMS: 10_000,
      });
      await assertExpansionReady(this.connection);
      // After first success, only driver topology monitoring owns reconnection.
      this.established = true;
      if (!this.stopping) this.logger.log('Database connected');
    } catch (error) {
      const delayMs = retryDelay(++this.failures);
      this.warn('initial-open', error, delayMs);
      // Dispose of the failed client before replacing it on the same Mongoose connection.
      try { await this.connection.getClient()?.close(); }
      catch (cleanup) { this.warn('client-close', cleanup); }
      if (!this.stopping) {
        this.timer = setTimeout(() => this.start(), delayMs);
        this.timer.unref();
      }
    }
  }

  private warn(phase: string, error: unknown, delayMs?: number) {
    if (this.stopping) return;
    const details = failureDiagnostics(error);
    const summary = this.warnings.record(phase + details.category);
    if (summary) this.logger.warn(JSON.stringify({ phase, delayMs, ...details, ...summary }));
  }

  // Mongoose also emits initial open errors asynchronously. The promise owns those.
  private readonly onError = (error: unknown) => {
    if (this.established) this.warn('driver', error);
  };
  private readonly onDisconnect = () => {
    if (this.established) this.warn('disconnected', new DatabaseUnavailable());
  };
  private readonly onReconnect = () => {
    this.warnings.reset();
    if (!this.stopping) this.logger.log('Database reconnected');
  };

  async onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.attempt;
  }

  async onApplicationShutdown() {
    await this.connection.destroy();
    this.connection.off('disconnected', this.onDisconnect);
    this.connection.off('reconnected', this.onReconnect);
    // Drain the deferred error emission for an initial failure racing shutdown.
    await new Promise<void>(resolve => setImmediate(resolve));
    this.connection.off('error', this.onError);
  }
}

@Global()
@Module({
  providers: [
    DatabaseLifecycle,
    { provide: getConnectionToken(), inject: [DatabaseLifecycle], useFactory: (db: DatabaseLifecycle) => db.connection },
  ],
  exports: [getConnectionToken(), DatabaseLifecycle],
})
export class ConnectionModule {}
