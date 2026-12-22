const localDatabases = Object.freeze([
  'pointpal_dev', 'pointpal_test', 'pointpal_test_email', 'pointpal_test_sessions',
  'pointpal_test_recovery', 'pointpal_test_authorization', 'pointpal_test_frontend',
  'pointpal_test_frontend_onboarding', 'pointpal_test_release',
  'pointpal_test_016',
] as const);
export type MigrationDatabase = typeof localDatabases[number];
export const migrationDatabases: readonly string[] = localDatabases;

export function approvedMigrationUri(raw: string, database: string) {
  const url = new URL(raw);
  if (!migrationDatabases.includes(database)
    || url.protocol !== 'mongodb:' || !['localhost', '127.0.0.1'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' + database
    || url.searchParams.get('replicaSet') !== 'rs0' || url.searchParams.has('srvServiceName')) {
    throw new Error('Migration requires a local rs0 URI targeting the approved database');
  }
  // Rebuild the URI so arbitrary connection options cannot redirect the migration.
  return `mongodb://${url.hostname}:${url.port || '27017'}/${database}?replicaSet=rs0&directConnection=true`;
}
