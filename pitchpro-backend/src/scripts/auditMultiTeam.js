// Read-only inventory: never changes or migrates customer data.
require('dotenv').config();
const { MongoClient } = require('mongodb');
const { planMembershipMigration } = require('../services/teamMigrationPlan');

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db();
    const names = ['teams', 'users', 'players', 'seasons', 'seasonregistrations', 'matches', 'trainingsessions', 'notifications', 'auditlogs', 'teammemberships'];
    console.log(`Database: ${db.databaseName}`);
    for (const name of names) console.log(`${name}: ${await db.collection(name).countDocuments()}`);
    const [teams, users, players, memberships] = await Promise.all([
      db.collection('teams').find({}, { projection: { _id: 1 } }).toArray(),
      db.collection('users').find({}, { projection: { _id: 1, role: 1, playerId: 1, status: 1 } }).toArray(),
      db.collection('players').find({}, { projection: { _id: 1 } }).toArray(),
      db.collection('teammemberships').find({}, { projection: { _id: 1 } }).toArray(),
    ]);
    const plan = planMembershipMigration(teams, users, players.map((p) => p._id), memberships);
    if (plan.errors.length) {
      console.log(`Membership migration needs review: ${plan.errors.length} issue(s).`);
      for (const error of plan.errors) console.log(` - ${error}`);
    } else console.log(`Membership migration candidates: ${plan.memberships.length}`);
    console.log('Read-only inventory complete. No data was changed.');
  } finally {
    await client.close();
  }
}
main().catch((error) => { console.error(`Inventory failed: ${error.name}`); process.exitCode = 1; });
