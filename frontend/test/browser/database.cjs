const settings = process.env.POINTPAL_016_ISOLATED === '1';
const database = settings ? process.env.POINTPAL_BROWSER_DB : 'pointpal_test_frontend_onboarding';
if (settings && !/^pointpal_test_016_[a-f0-9]{12}$/.test(database)) throw new Error('Isolated browser fixture required');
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

module.exports = { database, uri, withDatabase, settings };
