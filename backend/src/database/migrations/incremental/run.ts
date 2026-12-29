import { runCustomers, targets007 } from './customers';
import { runInventory, targets009 } from './inventory';
import { runProducts, targets008 } from './products';
import { runPurchases, targets010 } from './purchases';
import { randomUUID } from 'node:crypto';
import { mongo } from 'mongoose';
import { ensure } from '../../atlas/guards';
import { ids } from '../../atlas/plan';
import { book, checksum, Entry, inspect, labels, majority, migrationId, steps } from './manifest';
import { checkData } from './preflight';
import { applyPrerequisites, checkedDatabase, Evidence, parseCommand } from './target';

export type Checkpoint = (phase: 'batch' | 'before' | 'installed' | 'verified' | 'recorded' | 'finalizing' | 'committed', ordinal: number) => Promise<void>;

export async function runIncremental(client: mongo.MongoClient, argv: string[], env: NodeJS.ProcessEnv,
  evidence?: Evidence, checkpoint?: Checkpoint) {
  if(targets010(argv)) return runPurchases(client,argv,env,evidence,checkpoint);
  if(targets009(argv)) return runInventory(client,argv,env,evidence,checkpoint);
  if(targets008(argv)) return runProducts(client,argv,env,evidence,checkpoint);
  if(targets007(argv)) return runCustomers(client,argv,env,evidence,checkpoint);
  const command = parseCommand(argv, env);
  ensure(!checkpoint || command.target === 'local', 'no-atlas-hooks');
  const db = await checkedDatabase(client, command);
  const initial = await inspect(db);
  const data = await checkData(db, !initial.done);
  const { control, installed, recorded, done } = initial;
  const summary = {
    migrationId, checksum, inventory:initial.inventory, counts:data.counts, completed:done,
    state:done ? 'completed' : !control ? 'pending' : control.state === 'failed' ? 'failed' :
      installed ? 'partial' : 'in-progress',
    runId:control?.runId, recorded, installed, pending:labels.slice(installed),
  };
  if (command.mode === 'verify') ensure(done, 'incomplete');
  if (command.mode !== 'apply' || done) return summary;

  applyPrerequisites(evidence, checksum);
  const ledger = book(db);
  const runId = randomUUID(), startedAt = new Date();
  const attempt = (control?.attempt ?? 0) + 1;
  ensure(startedAt.getTime() >= initial.last, 'clock-order');
  if (control) {
    // No timeout takeover. A human must verify the old process and any server-side DDL have stopped.
    ensure(command.resume === control.runId && evidence.stoppedRun === command.resume
      && control.dataDigest === data.fingerprint, 'recovery-review-required');
    const take = await ledger.replaceOne(control, {
      ...control, state:'applying', runId, attempt, heartbeat:startedAt,
    }, {writeConcern:majority});
    ensure(take.matchedCount === 1, 'takeover-race');
  } else {
    ensure(!command.resume, 'no-interrupted-run');
    const entry: Entry = {
      _id:migrationId, from:ids[4], runId, checksum, attempt, ordinal:0, history:[],
      startedAt, heartbeat:startedAt, operation:labels[0], state:'applying', dataDigest:data.fingerprint,
    };
    await ledger.insertOne(entry, {writeConcern:majority});
  }
  const owner = { _id:migrationId, checksum, runId, state:'applying' as const, attempt };
  const assertOwner = async (ordinal: number) => {
    const result = await ledger.updateOne({...owner, ordinal}, {$set:{heartbeat:new Date()}}, {writeConcern:majority});
    ensure(result.matchedCount === 1, 'ownership-lost');
  };
  try {
    for (let i = recorded; i < steps.length; i++) {
      const step = steps[i];
      await checkedDatabase(client, command);
      const prior = await inspect(db);
      ensure(prior.control?.runId === runId && prior.recorded === i, 'ownership-lost');
      if (prior.installed === i) {
        await checkpoint?.('before', i);
        await assertOwner(i);
        if (step.kind === 'index') {
          await db.command({createIndexes:step.collection, indexes:[step.index], writeConcern:majority});
        } else {
          await db.command({collMod:step.collection, ...step.options, writeConcern:majority});
        }
        await checkpoint?.('installed', i);
      }
      // A crash between DDL and progress may leave exactly one already installed step.
      const after = await inspect(db);
      ensure(after.installed === i + 1 && after.control?.runId === runId, 'operation-verification');
      await checkpoint?.('verified', i);
      const completedAt = new Date();
      const result = await ledger.updateOne({...owner, ordinal:i}, {
        $set:{ordinal:i+1, operation:labels[i+1] ?? 'verify', heartbeat:completedAt, verifiedAt:completedAt},
        $push:{history:{step:labels[i], attempt, completedAt}},
      }, {writeConcern:majority});
      ensure(result.matchedCount === 1, 'ownership-lost');
      await checkpoint?.('recorded', i);
    }
    await checkedDatabase(client, command);
    await checkpoint?.('finalizing', steps.length);
    const final = await inspect(db);
    ensure(final.control?.runId === runId && final.installed === steps.length
      && final.inventory.indexes === 88 && final.inventory.validators === 12, 'verification');
    ensure((await checkData(db,true)).fingerprint === data.fingerprint, 'data-changed');
    const result = await ledger.replaceOne({...owner,ordinal:steps.length},
      {appliedAt:new Date()}, {writeConcern:majority});
    ensure(result.matchedCount === 1, 'ownership-lost');
    await checkpoint?.('committed', steps.length);
    const verified = await inspect(db);
    ensure(verified.done, 'terminal-verification');
    return { ...summary, inventory:verified.inventory, pending:[], recorded:steps.length,
      installed:steps.length, completed:true, state:'completed', runId:undefined };
  } catch (error) {
    // Preserve the control record even on uncertain acknowledgement. Never unlock another executor.
    await ledger.updateOne(owner, {$set:{state:'failed',heartbeat:new Date()}}, {writeConcern:majority})
      .catch(() => undefined);
    throw error;
  }
}
