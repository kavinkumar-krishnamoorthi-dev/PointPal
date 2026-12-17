import '../../config/runtime-env';
import { localMigration } from './migrate';

async function main() {
  const mode = process.argv[2];
  if (mode !== 'status' && mode !== 'dry-run' && mode !== 'apply') throw new Error('Expected status, dry-run or apply');
  if (process.env.NODE_ENV !== 'development') throw new Error('Development environment required');
  const result = await localMigration(mode, process.env.MONGODB_URI ?? '', 'pointpal_dev');
  console.log(JSON.stringify(result, null, 2));
  if ('blockers' in result && result.blockers.length) process.exitCode = 1;
}
main().catch(error => {
  // Do not emit driver messages that may contain connection information.
  console.error('Migration failed', error instanceof Error ? error.name : 'Unknown error');
  process.exitCode = 1;
});
