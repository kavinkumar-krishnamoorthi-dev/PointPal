import { config } from 'dotenv';

// Only the standalone Atlas CLI may load the temporary migration credential.
delete process.env.ATLAS_MIGRATION_URI;
if (process.env.NODE_ENV !== 'test' && !process.env.JEST_WORKER_ID) {
  const values: Record<string, string> = {};
  config({ processEnv: values, path: process.env.DOTENV_CONFIG_PATH });
  for (const [key, value] of Object.entries(values)) {
    if (key.toUpperCase() !== 'ATLAS_MIGRATION_URI' && process.env[key] === undefined) process.env[key] = value;
  }
}
