const { Team, Player, Notification, NotificationJob, AuditLog } = require('../models');

async function assertTenantReady() {
  if (await Team.exists({ tenantSchemaVersion: { $ne: 1 } })) {
    throw new Error('Run node src/scripts/migrateTenantData.js --apply before starting this version.');
  }
  for (const model of [Player, Notification, NotificationJob, AuditLog]) {
    const filter = model === AuditLog ? { teamId: null, action: { $not: /^SYSTEM_/ } } : { teamId: null };
    if (await model.exists(filter)) throw new Error(`Unassigned team data in ${model.modelName}; complete tenant migration before starting.`);
  }
}
module.exports = { assertTenantReady };
