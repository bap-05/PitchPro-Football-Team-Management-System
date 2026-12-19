// Migration for an existing single-team installation. Preview is the default.
require('dotenv').config();
const { MongoClient } = require('mongodb');
const { planMembershipMigration } = require('../services/teamMigrationPlan');

async function readPlan(db, session) {
  const options = session ? { session } : {};
  // Transaction operations must run serially on the session.
  const teams = await db.collection('teams').find({}, { ...options, projection: { _id: 1 } }).toArray();
  const users = await db.collection('users').find({}, { ...options, projection: { _id: 1, role: 1, playerId: 1, status: 1 } }).toArray();
  const players = await db.collection('players').find({}, { ...options, projection: { _id: 1 } }).toArray();
  const memberships = await db.collection('teammemberships').find({}, { ...options, projection: { _id: 1 } }).toArray();
  return planMembershipMigration(teams, users, players.map((player) => player._id), memberships);
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  const apply = process.argv.includes('--apply');
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db();
    const initial = await readPlan(db);
    if (initial.errors.length) throw new Error(`Migration blocked: ${initial.errors.join(' ')}`);
    if (!apply) {
      console.log(`Preview: ${initial.memberships.length} membership(s), no changes made.`);
      return;
    }
    const collection = db.collection('teammemberships');
    await collection.createIndex({ teamId: 1, userId: 1 }, { unique: true });
    await collection.createIndex({ userId: 1, status: 1, teamId: 1 });
    await collection.createIndex({ teamId: 1, playerId: 1 }, { unique: true, partialFilterExpression: { playerId: { $type: 'objectId' } } });
    const session = client.startSession();
    let inserted = 0;
    try {
      await session.withTransaction(async () => {
        const plan = await readPlan(db, session);
        if (plan.errors.length) throw new Error(`Migration blocked: ${plan.errors.join(' ')}`);
        const now = new Date();
        const documents = plan.memberships.map((item) => ({ ...item, createdAt: now, updatedAt: now, version: 0 }));
        if (documents.length) await collection.insertMany(documents, { session });
        inserted = documents.length;
      });
    } finally { await session.endSession(); }
    console.log(`Created ${inserted} membership(s) in ${db.databaseName}.`);
  } finally { await client.close(); }
}

main().catch((error) => { console.error(`Migration failed: ${error.message}`); process.exitCode = 1; });
