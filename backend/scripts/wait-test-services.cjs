const { MongoClient } = require('mongoose').mongo;
const { setTimeout: delay } = require('node:timers/promises');

async function wait() {
  const client = new MongoClient('mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true', { serverSelectionTimeoutMS: 2000 });
  try {
    for (let attempt = 0; attempt < 45; attempt++) {
      try {
        const hello = await client.db('admin').command({ hello: 1 }, { timeoutMS: 2000 });
        const mail = await fetch('http://127.0.0.1:8025/api/v1/messages', { signal: AbortSignal.timeout(2000) });
        if (hello.setName === 'rs0' && hello.isWritablePrimary && mail.ok) return;
      } catch {
        // Compose processes may still be starting.
      }
      await delay(2000);
    }
    throw new Error('Test replica set or Mailpit did not become ready');
  } finally { await client.close(); }
}

wait().catch(error => { console.error(error.message); process.exitCode = 1; });
