import { parse007, targets007 } from './customers';
import { parse009, targets009 } from './inventory';
import { parse008, targets008 } from './products';
import { parse010, targets010 } from './purchases';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { parse } from 'dotenv';
import { Blocked, ensure } from '../../atlas/guards';
import { atlasClient, Command, Evidence, grants, localClient, parseCommand } from './target';
import { runIncremental } from './run';

async function confirm(command: Command): Promise<Evidence> {
  ensure(process.stdin.isTTY && process.stdout.isTTY, 'interactive-confirmation');
  const rl = createInterface({input:process.stdin,output:process.stdout});
  try {
    const approvedChecksum = await rl.question('Reviewed dry-run SHA-256: ');
    const writersStopped = await rl.question('Writers stopped and held? Type YES: ') === 'YES';
    const recovery = await rl.question('Current backup and isolated restore verified? Type YES.\nIf the owner accepts the risk of having no backup, type NO BACKUP: ');
    const restoreVerified = recovery === 'YES', backupWaived = recovery === 'NO BACKUP';
    const stoppedRun = command.resume && await rl.question('After verifying prior process and DDL stopped, repeat its run ID: ');
    return {approvedChecksum,writersStopped,restoreVerified,backupWaived,stoppedRun};
  } finally { rl.close(); }
}

async function main() {
  const argv = process.argv.slice(2);
  const atlas = argv[0] === '--atlas-sandbox';
  const env = { ...process.env };
  if (atlas) {
    ensure(!env.MONGODB_URI && !env.ATLAS_MIGRATION_URI && !env.DOTENV_CONFIG_PATH, 'connection-overrides');
    const file = parse(readFileSync('.env'));
    env.NODE_ENV ??= file.NODE_ENV;
    ensure(file.NODE_ENV === 'development' && file.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'environment');
    if (argv[1] === 'apply') env.ATLAS_MIGRATION_URI = file.ATLAS_MIGRATION_URI;
    else env.MONGODB_URI = file.MONGODB_URI;
  }
  const command = targets010(argv) ? parse010(argv,env) : targets009(argv) ? parse009(argv,env) : targets008(argv) ? parse008(argv,env) : targets007(argv) ? parse007(argv,env) : parseCommand(argv,env);
  const proof = command.mode === 'apply' ? await confirm(command) : undefined;
  const client = atlas ? atlasClient(command,env) : localClient('pointpal_test_016');
  try {
    const result = await runIncremental(client, argv, env, proof);
    console.log(JSON.stringify({ ...result, recovery: proof && (proof.backupWaived ? 'backup-waived' : 'restore-verified'), requiredPrivileges: atlas ? command.grants ?? grants : undefined }));
  } finally { await client.close(); }
}

if (require.main === module) main().catch(error => {
  console.error(JSON.stringify({state:'blocked', reason:error instanceof Blocked ? error.message : 'operation-failed'}));
  process.exitCode = 1;
});
