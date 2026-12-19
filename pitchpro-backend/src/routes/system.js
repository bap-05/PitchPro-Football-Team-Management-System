const express = require('express');
const mongoose = require('mongoose');
const { User, Team, Player, AuditLog, RefreshSession, TeamMembership, TeamInvitation } = require('../models');
const { authenticate, requireReadyUser, requireSystemAdmin, publicUser } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser, requireSystemAdmin);
const fail = (status, message) => Object.assign(new Error(message), { status });
async function transaction(work) {
  const session = await mongoose.startSession();
  try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
  finally { await session.endSession(); }
}
async function audit(req, session, action, entityId, teamId = null) {
  await new AuditLog({ teamId, actorId: req.user._id, action, entityType: teamId ? 'TEAM' : 'USER', entityId }).save({ session });
}
async function targetUser(req, session) {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy tài khoản.');
  const user = await User.findOne({ _id: req.params.id, status: { $ne: 'DELETED' } }).session(session);
  if (!user) throw fail(404, 'Không tìm thấy tài khoản.');
  if (!Number.isInteger(req.body?.version) || req.body.version !== (user.version || 0)) throw fail(409, 'Tài khoản đã thay đổi. Hãy tải lại danh sách.');
  return user;
}
async function protectAdministrator(req, user, session) {
  if (String(user._id) === String(req.user._id)) throw fail(409, 'Không thể tự khóa, xóa hoặc thay đổi quyền hệ thống của mình.');
  // Serialize administrator changes so concurrent demotions cannot remove the last admin.
  if (user.systemRole === 'ADMIN') {
    await User.updateMany({ systemRole: 'ADMIN', status: 'ACTIVE' }, { $inc: { version: 1 } }, { session });
    if (await User.countDocuments({ systemRole: 'ADMIN', status: 'ACTIVE', _id: { $ne: user._id } }).session(session) < 1) throw fail(409, 'Phải giữ ít nhất một ADMIN hoạt động.');
    user.version += 1;
  }
}
async function revoke(user, session) {
  user.authVersion = (user.authVersion || 0) + 1;
  await RefreshSession.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
}
const validProfile = ({ fullName, email }) => typeof fullName === 'string' && fullName.trim().length >= 2 && fullName.length <= 100 && typeof email === 'string' && /^\S+@\S+\.\S+$/.test(email.trim());
router.get('/overview', async (req, res, next) => {
  try {
    const [users, teams, memberships, auditLogs] = await Promise.all([
      User.find({ status: { $ne: 'DELETED' } }).select('-passwordHash').sort({ createdAt: -1 }).lean(),
      Team.find({ deletedAt: null }).sort({ name: 1 }).lean(),
      TeamMembership.find().lean(),
      AuditLog.find().sort({ createdAt: -1 }).limit(500).lean(),
    ]);
    res.json({ users: users.map(publicUser), teams, memberships, auditLogs });
  } catch (error) { next(error); }
});
router.post('/users', async (req, res, next) => {
  try {
    const { fullName, email, role } = req.body || {};
    if (!validProfile(req.body || {}) || !['ADMIN', 'MANAGER', 'PLAYER'].includes(role)) throw fail(400, 'Thông tin tài khoản không hợp lệ.');
    const temporaryPassword = 'Abc12345678';
    const passwordHash = await User.hashPassword(temporaryPassword);
    const user = await transaction(async (session) => {
      const item = new User({ fullName: fullName.trim(), email: email.trim().toLowerCase(), role, systemRole: role === 'ADMIN' ? 'ADMIN' : 'USER', passwordHash, mustChangePassword: true });
      await item.save({ session }); await audit(req, session, 'SYSTEM_CREATE_USER', item._id); return item;
    });
    res.status(201).json({ user: publicUser(user), temporaryPassword });
  } catch (error) { next(error.code === 11000 ? fail(409, 'Email đã được sử dụng.') : error); }
});
router.put('/users/:id', async (req, res, next) => {
  try {
    const { fullName, email, role } = req.body || {};
    if (!validProfile(req.body || {}) || !['ADMIN', 'MANAGER', 'PLAYER'].includes(role)) throw fail(400, 'Thông tin tài khoản không hợp lệ.');
    const user = await transaction(async (session) => {
      const item = await targetUser(req, session);
      const systemRole = role === 'ADMIN' ? 'ADMIN' : 'USER';
      if (systemRole !== item.systemRole) await protectAdministrator(req, item, session);
      if (item.email !== email.trim().toLowerCase()) await TeamInvitation.deleteMany({ email: item.email }).session(session);
      item.fullName = fullName.trim(); item.email = email.trim().toLowerCase(); item.role = role; item.systemRole = systemRole; item.version += 1;
      // Removing platform privileges must not retain a legacy team ADMIN membership.
      if (systemRole !== 'ADMIN') await TeamMembership.updateMany({ userId: item._id, role: 'ADMIN' }, { $set: { role: 'MANAGER' }, $inc: { version: 1 } }, { session });
      await revoke(item, session); await item.save({ session }); await audit(req, session, 'SYSTEM_UPDATE_USER', item._id); return item;
    }); res.json({ user: publicUser(user) });
  } catch (error) { next(error.code === 11000 ? fail(409, 'Email đã được sử dụng.') : error); }
});
router.post('/users/:id/:action', async (req, res, next) => {
  try {
    if (!['toggle-lock', 'reset-password', 'delete'].includes(req.params.action)) throw fail(404, 'Thao tác không tồn tại.');
    const temporaryPassword = 'Abc12345678';
    const passwordHash = req.params.action === 'reset-password' ? await User.hashPassword(temporaryPassword) : null;
    const user = await transaction(async (session) => {
      const item = await targetUser(req, session);
      await protectAdministrator(req, item, session);
      if (req.params.action === 'toggle-lock') item.status = item.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
      if (req.params.action === 'reset-password') { item.passwordHash = passwordHash; item.mustChangePassword = true; }
      if (req.params.action === 'delete') {
        item.status = 'DELETED';
        await TeamMembership.deleteMany({ userId: item._id }).session(session);
        await TeamInvitation.deleteMany({ email: item.email }).session(session);
      }
      item.version += 1; await revoke(item, session); await item.save({ session });
      await audit(req, session, `SYSTEM_${req.params.action.toUpperCase().replaceAll('-', '_')}`, item._id); return item;
    }); res.json({ user: publicUser(user), ...(passwordHash ? { temporaryPassword } : {}) });
  } catch (error) { next(error); }
});
router.put('/users/:id/memberships', async (req, res, next) => {
  try {
    const { teamId, role, playerId, status = 'ACTIVE', remove = false, membershipVersion } = req.body || {};
    if (!mongoose.isValidObjectId(teamId) || !['MANAGER', 'PLAYER'].includes(role) || !['ACTIVE', 'LOCKED'].includes(status)) throw fail(400, 'Đội hoặc quyền thành viên không hợp lệ.');
    await transaction(async (session) => {
      const user = await targetUser(req, session);
      const team = await Team.findOneAndUpdate({ _id: teamId, deletedAt: null }, { $inc: { version: 1 } }, { session });
      if (!team) throw fail(404, 'Không tìm thấy đội.');
      const member = await TeamMembership.findOne({ userId: user._id, teamId }).session(session);
      if ((member ? member.version || 0 : null) !== membershipVersion) throw fail(409, 'Thành viên đã thay đổi. Hãy tải lại.');
      if (remove) { if (member) await member.deleteOne({ session }); }
      else {
        if (role === 'PLAYER' && (!mongoose.isValidObjectId(playerId) || !await Player.exists({ _id: playerId, teamId, archivedAt: null }).session(session))) throw fail(400, 'Cần chọn hồ sơ cầu thủ thuộc đội.');
        const item = member || new TeamMembership({ teamId, userId: user._id });
        item.role = role; item.status = status; item.playerId = role === 'PLAYER' ? playerId : null;
        if (member) item.version += 1;
        await item.save({ session });
      }
      user.version += 1; await user.save({ session });
      await TeamInvitation.deleteMany({ email: user.email, teamId }).session(session);
      await audit(req, session, remove ? 'SYSTEM_REMOVE_MEMBER' : 'SYSTEM_ASSIGN_MEMBER', user._id, teamId);
    }); res.status(204).end();
  } catch (error) { next(error.code === 11000 ? fail(409, 'Hồ sơ cầu thủ đã có tài khoản liên kết.') : error); }
});
router.get('/teams/:id/players', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !await Team.exists({ _id: req.params.id, deletedAt: null })) throw fail(404, 'Không tìm thấy đội.');
    res.json({ players: await Player.find({ teamId: req.params.id, archivedAt: null }).select('_id fullName').lean() });
  } catch (error) { next(error); }
});
router.delete('/teams/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy đội.');
    await transaction(async (session) => {
      const team = await Team.findOne({ _id: req.params.id, deletedAt: null }).session(session);
      if (!team) throw fail(404, 'Không tìm thấy đội.');
      if (req.body?.confirmName !== team.name || req.body?.version !== team.version) throw fail(409, 'Nhập đúng tên đội và tải lại nếu dữ liệu đã thay đổi.');
      team.deletedAt = new Date(); team.version += 1; await team.save({ session });
      await TeamMembership.updateMany({ teamId: team._id }, { $set: { status: 'LOCKED' }, $inc: { version: 1 } }, { session });
      await TeamInvitation.deleteMany({ teamId: team._id }).session(session);
      await audit(req, session, 'SYSTEM_DELETE_TEAM', team._id, team._id);
    }); res.status(204).end();
  } catch (error) { next(error); }
});
module.exports = router;
