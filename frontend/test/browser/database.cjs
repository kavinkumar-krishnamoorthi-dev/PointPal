const database = 'pointpal_test_frontend_onboarding';
const uri = `mongodb://127.0.0.1:27017/${database}?replicaSet=rs0&directConnection=true`;

async function withDatabase(work) {
  const { MongoClient } = require('../../../backend/node_modules/mongoose').mongo;
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(database);
    if (db.databaseName !== database) throw new Error('Fixture database required');
    return await work(db);
  } finally { await client.close(); }
}

module.exports = { database, uri, withDatabase };
