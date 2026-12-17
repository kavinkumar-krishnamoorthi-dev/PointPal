import { Injectable, Module } from '@nestjs/common';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';
import { schemas } from './schemas';
import { DatabaseUnavailable, failureDiagnostics, requestDiagnostics } from '../common/failure-diagnostics';

@Injectable()
export class Transactions {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async run<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    if (this.connection.readyState !== 1) throw new DatabaseUnavailable();
    const context = requestDiagnostics.getStore();
    let callbackFailed = false;
    // The driver retries transient transactions and uncertain commits. Callbacks must be repeatable.
    try {
      const result = await this.connection.transaction(async session => {
        callbackFailed = false;
        if (context) context.transaction = 'unknown';
        try { return await work(session); }
        catch (error) { callbackFailed = true; throw error; }
      }, {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      });
      if (context) context.transaction = 'committed';
      return result;
    } catch (error) {
      if (context) context.transaction = callbackFailed && !failureDiagnostics(error).labels.includes('UnknownTransactionCommitResult')
        ? 'aborted' : 'unknown';
      throw error;
    }
  }
}

@Module({
  imports: [MongooseModule.forFeature(Object.entries(schemas).map(([name, schema]) => ({ name, schema })))],
  providers: [Transactions],
  exports: [MongooseModule, Transactions],
})
export class DatabaseModule {}
