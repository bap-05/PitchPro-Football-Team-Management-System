// Run from pitchpro-backend: node src/scripts/migrateTenantData.js [--apply]
// Only upgrades the existing single team. Never guesses ownership across teams.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const fs = require('node:fs/promises');
const path = require('node:path');
const { EJSON } = require('bson');
const { Team, User, Player, Notification, NotificationJob, AuditLog, SeasonRegistration } = require('../models');
const TeamMembership = require('../models/TeamMembership');

async function migrateTenantData({ apply = false, backupDirectory = path.resolve('.tenant-backups') } = {}) {
  const teams = await Team.find().lean();
  if (teams.length !== 1) throw new Error('Migration requires exactly one existing team. No changes made.');
  const team = teams[0];
  if (team.tenantSchemaVersion === 1) return { alreadyMigrated: true };
  const models = [Player, Notification, NotificationJob, AuditLog];
  for (const model of [...models, SeasonRegistration]) {
    if (await model.exists({ teamId: { $exists: true, $nin: [null, team._id] } })) throw new Error(`Conflicting ownership in ${model.modelName}. No changes made.`);
  }
  const users = await User.find({ status: { $ne: 'DELETED' } }).lean();
  const { planMembershipMigration } = require('../services/teamMigrationPlan');
  const plan = planMembershipMigration(teams, users, await Player.distinct('_id'), []);
  if (plan.errors.length) throw new Error(plan.errors.join(' '));
  const counts = Object.fromEntries(await Promise.all(models.map(async (model) => [model.modelName, await model.countDocuments({ teamId: null })])));
  if (!apply) return { dryRun: true, counts, memberships: users.length };
  const backup = path.join(backupDirectory, `tenant-${Date.now()}`);
  await fs.mkdir(backup, { recursive: true });
  for (const model of [Team, User, TeamMembership, ...models]) {
    await fs.writeFile(path.join(backup, `${model.collection.name}.json`), EJSON.stringify(await model.collection.find({}).toArray(), { relaxed: false }), { flag: 'wx' });
  }
  await TeamMembership.createIndexes();
  for (const model of models) await model.createIndexes();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const current = await Team.findOneAndUpdate({ _id: team._id, tenantSchemaVersion: { $ne: 1 } }, { $inc: { version: 1 } }, { session });
      if (!current) throw new Error('Migration state changed; retry.');
      for (const user of users) {
        await TeamMembership.updateOne({ teamId: team._id, userId: user._id }, { $set: { role: user.role, playerId: user.role === 'PLAYER' ? user.playerId : null, status: user.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE' } }, { upsert: true, session, runValidators: true });
        await User.updateOne({ _id: user._id }, { $set: { managedByTeamId: team._id, status: 'ACTIVE' } }, { session });
      }
      for (const model of models) await model.updateMany({ teamId: null }, { $set: { teamId: team._id } }, { session });
      await Team.updateOne({ _id: team._id }, { $set: { tenantSchemaVersion: 1 } }, { session });
    });
  } finally { await session.endSession(); }
  for (const model of models) if (await model.countDocuments({ teamId: null })) throw new Error('Verification found unassigned data.');
  return { applied: true, counts, memberships: users.length, backup };
}
if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
      console.log(JSON.stringify(await migrateTenantData({ apply: process.argv.includes('--apply') }), null, 2));
    } catch (error) { console.error('Tenant migration failed:', error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[redacted]')); process.exitCode = 1; }
    finally { await mongoose.disconnect(); }
  })();
}
module.exports = { migrateTenantData };
