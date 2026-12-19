const TeamMembership = require('../models/TeamMembership');
const { User, Team } = require('../models');

async function teamUsers(teamId, session = null) {
  const memberships = await TeamMembership.find({ teamId }).session(session).lean();
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) }, status: { $ne: 'DELETED' } })
    .select('_id fullName email mustChangePassword status systemRole version').session(session).lean();
  return users.map((u) => {
    const m = memberships.find((entry) => String(entry.userId) === String(u._id));
    return { ...u, fullName: u.fullName || u.email, role: m.role, playerId: m.playerId, status: m.status, membershipVersion: m.version || 0 };
  });
}
async function teamRecipients(teamId, filter = {}, session = null) {
  if (!teamId) throw new Error('Notification requires a team');
  if (!await Team.exists({ _id: teamId, deletedAt: null }).session(session)) return [];
  const members = await TeamMembership.find({ ...filter, teamId, status: 'ACTIVE' }).session(session).lean();
  return User.find({ _id: { $in: members.map((m) => m.userId) }, status: 'ACTIVE' }).select('_id').session(session).lean();
}
module.exports = { teamUsers, teamRecipients };
