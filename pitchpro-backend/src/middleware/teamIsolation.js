const mongoose = require('mongoose');
const TeamMembership = require('../models/TeamMembership');
const Team = require('../models/Team');
const { isSystemAdmin } = require('./auth');
// The selected team is never trusted without an active membership lookup.
function requireTeamMembership(memberships = TeamMembership) {
  return async (req, res, next) => {
    try {
      const teamId = req.get('X-Team-Id');
      if (!teamId || !mongoose.isValidObjectId(teamId)) return res.status(400).json({ error: { code: 'INVALID_TEAM', message: 'Vui lòng chọn đội hợp lệ.' } });
      if (memberships === TeamMembership && !await Team.exists({ _id: teamId, deletedAt: null })) return res.status(403).json({ error: { code: 'TEAM_ACCESS_DENIED', message: 'Đội đã bị xóa hoặc không tồn tại.' } });
      if (isSystemAdmin(req)) {
        req.teamId = new mongoose.Types.ObjectId(teamId);
        req.teamMembership = { teamId: req.teamId, userId: req.user._id, role: 'ADMIN', status: 'ACTIVE' };
        req.user = { ...(req.user.toObject ? req.user.toObject() : req.user), role: 'ADMIN', playerId: null };
        return next();
      }
      const membership = await memberships.findOne({ teamId, userId: req.user._id, status: 'ACTIVE' }).lean();
      if (!membership) return res.status(403).json({ error: { code: 'TEAM_ACCESS_DENIED', message: 'Bạn không có quyền truy cập đội này.' } });
      req.teamId = membership.teamId;
      req.teamMembership = membership;
      req.user = { ...(req.user.toObject ? req.user.toObject() : req.user), role: membership.role === 'ADMIN' ? 'MANAGER' : membership.role, playerId: membership.playerId };
      return next();
    } catch (error) { return next(error); }
  };
}

module.exports = { requireTeamMembership };
