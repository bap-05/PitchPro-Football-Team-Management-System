// Read-only validation for upgrading a legacy single-team installation.
function planMembershipMigration(teams, users, playerIds, memberships) {
  const errors = [];
  if (teams.length !== 1) errors.push('Expected exactly one existing team.');
  if (memberships.length) errors.push('Existing memberships require manual reconciliation.');
  const playerSet = new Set(playerIds.map(String));
  const linkedPlayers = new Set();
  const active = users.filter((user) => user.status !== 'DELETED');
  for (const user of active) {
    if (!['ADMIN', 'MANAGER', 'PLAYER'].includes(user.role)) errors.push(`Invalid role for user ${user._id}.`);
    if (!['ACTIVE', 'LOCKED'].includes(user.status)) errors.push(`Invalid status for user ${user._id}.`);
    if (user.role === 'PLAYER' && !user.playerId) errors.push(`Player user ${user._id} has no linked player.`);
    if (user.playerId && !playerSet.has(String(user.playerId))) errors.push(`User ${user._id} references a missing player.`);
    if (user.playerId && linkedPlayers.has(String(user.playerId))) errors.push(`Player ${user.playerId} is linked to multiple users.`);
    if (user.playerId) linkedPlayers.add(String(user.playerId));
  }
  if (!active.some((user) => user.role === 'ADMIN' && user.status === 'ACTIVE')) errors.push('No active team administrator.');
  return { errors, teamId: teams.length === 1 ? teams[0]._id : null, memberships: errors.length ? [] : active.map((user) => ({ teamId: teams[0]._id, userId: user._id, role: user.role, playerId: user.playerId || null, status: user.status })) };
}
module.exports = { planMembershipMigration };
