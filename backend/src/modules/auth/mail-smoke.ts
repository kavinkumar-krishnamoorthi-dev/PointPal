import '../../config/runtime-env';
import { randomUUID } from 'node:crypto';
import { readConfig } from '../../config/config';
import { SmtpTransport } from './mail';

async function main() {
  const config = readConfig(process.env);
  if (!config.local || config.environment !== 'development' || config.smtp.port !== 1025) {
    throw new Error('Use explicit local development Mailpit configuration');
  }
  const transport = new SmtpTransport(config.smtp);
  const subject = `PointPal SMTP smoke ${randomUUID()}`;
  try {
    await transport.send({ to: 'smoke@example.test', subject, text: 'Synthetic PointPal SMTP verification.' });
    console.log(subject);
  } finally { transport.onModuleDestroy(); }
}
main().catch(() => { console.error('Local SMTP smoke test failed'); process.exitCode = 1; });
