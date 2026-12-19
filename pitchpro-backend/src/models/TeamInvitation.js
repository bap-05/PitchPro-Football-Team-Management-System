const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
  email: { type: String, required: true, trim: true, lowercase: true },
  role: { type: String, enum: ['ADMIN', 'MANAGER', 'PLAYER'], required: true },
  playerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
schema.index({ teamId: 1, email: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('TeamInvitation', schema);
