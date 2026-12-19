const mongoose = require('mongoose');

// A user's role and optional player link belong to a team, not the login.
const teamMembershipSchema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['ADMIN', 'MANAGER', 'PLAYER'], required: true },
  playerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },
  status: { type: String, enum: ['ACTIVE', 'LOCKED'], default: 'ACTIVE' },
}, { timestamps: true, versionKey: 'version' });

teamMembershipSchema.index({ teamId: 1, userId: 1 }, { unique: true });
teamMembershipSchema.index({ userId: 1, status: 1, teamId: 1 });
teamMembershipSchema.index(
  { teamId: 1, playerId: 1 },
  { unique: true, partialFilterExpression: { playerId: { $type: 'objectId' } } },
);

module.exports = mongoose.model('TeamMembership', teamMembershipSchema);
