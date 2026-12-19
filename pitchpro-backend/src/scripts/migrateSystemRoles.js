require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const fs = require('node:fs/promises');
const path = require('node:path');
const { User, AuditLog } = require('../models');

async function migrateSystemRoles({ apply = false, backupRoot = path.resolve(__dirname, '../../.tenant-backups') } = {}) {
  // Only accounts predating the explicit platform role are considered. Never
  // promote a newly created team administrator through this migration.
  const legacy = await User.collection.find({ systemRole: { $exists: false } }, { projection: { _id: 1, role: 1, status: 1, version: 1 } }).toArray();
  const administrators = legacy.filter((u) => u.role === 'ADMIN' && u.status !== 'DELETED');
  if (!apply || !legacy.length) return { pending: legacy.length, administrators: administrators.length, applied: false };
  if (!administrators.some((u) => u.status === 'ACTIVE') && !await User.exists({ systemRole: 'ADMIN', status: 'ACTIVE' })) throw new Error('No active system administrator; migration stopped.');
  const backup = path.join(backupRoot, `system-roles-${Date.now()}`);
  await fs.mkdir(backup, { recursive: true });
  await fs.writeFile(path.join(backup, 'roles.json'), JSON.stringify(legacy, null, 2));
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const item of legacy) {
        const result = await User.collection.updateOne({ _id: item._id, systemRole: { $exists: false }, role: item.role, status: item.status }, { $set: { systemRole: item.role === 'ADMIN' && item.status !== 'DELETED' ? 'ADMIN' : 'USER' }, $inc: { version: 1 } }, { session });
        if (result.modifiedCount !== 1) throw new Error('Account changed during migration; retry after stopping writes.');
      }
      await new AuditLog({ action: 'SYSTEM_MIGRATE_ROLES', entityType: 'SYSTEM', changedFields: { accounts: legacy.length, administrators: administrators.length } }).save({ session });
    });
  } finally { await session.endSession(); }
  return { pending: 0, migrated: legacy.length, administrators: administrators.length, applied: true, backup };
}
if (require.main === module) {
  (async () => { try { await mongoose.connect(process.env.MONGODB_URI); console.log(JSON.stringify(await migrateSystemRoles({ apply: process.argv.includes('--apply') }))); } finally { await mongoose.disconnect(); } })().catch(() => { console.error('Role migration failed. Check database connectivity and administrator configuration.'); process.exitCode = 1; });
}
module.exports = { migrateSystemRoles };
