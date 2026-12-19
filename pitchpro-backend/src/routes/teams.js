const express = require('express');
const mongoose = require('mongoose');
const { Team, AuditLog, TacticTemplate } = require('../models');
const TeamMembership = require('../models/TeamMembership');
const TeamInvitation = require('../models/TeamInvitation');
const { User, Player } = require('../models');
const { requireTeamMembership } = require('../middleware/teamIsolation');
const { requireRole, requireSystemAdmin, isSystemAdmin } = require('../middleware/auth');
const { authenticate, requireReadyUser } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser);
router.get('/invitations', async (req, res, next) => {
  try {
    const invitations = await TeamInvitation.find({ email: req.user.email, expiresAt: { $gt: new Date() } }).populate('teamId', 'name').lean();
    res.json({ invitations });
  } catch (error) { next(error); }
});
router.post('/invitations/:id/respond', async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id) || !['accept', 'decline'].includes(req.body?.action)) return res.status(400).json({ error: { message: 'Phản hồi không hợp lệ.' } });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const invitation = await TeamInvitation.findOne({ _id: req.params.id, email: req.user.email, expiresAt: { $gt: new Date() } }).session(session);
      if (!invitation) throw Object.assign(new Error('Lời mời đã hết hạn hoặc không còn tồn tại.'), { status: 404 });
      const team = await Team.findOneAndUpdate({ _id: invitation.teamId, deletedAt: null }, { $inc: { version: 1 } }, { session });
      if (!team) throw Object.assign(new Error('Đội không còn tồn tại.'), { status: 404 });
      if (req.body.action === 'accept') {
        await User.updateOne({ _id: req.user._id }, { $inc: { version: 1 } }, { session });
        if (await TeamMembership.exists({ teamId: invitation.teamId, userId: req.user._id }).session(session)) throw Object.assign(new Error('Bạn đã là thành viên; hãy liên hệ quản trị viên nếu quyền bị khóa.'), { status: 409 });
        if (invitation.role === 'PLAYER' && !await Player.exists({ _id: invitation.playerId, teamId: invitation.teamId, archivedAt: null }).session(session)) throw Object.assign(new Error('Hồ sơ cầu thủ không còn khả dụng.'), { status: 409 });
        await new TeamMembership({ teamId: invitation.teamId, userId: req.user._id, role: invitation.role, playerId: invitation.playerId }).save({ session });
      }
      await new AuditLog({ teamId: invitation.teamId, actorId: req.user._id, action: req.body.action === 'accept' ? 'ACCEPT_INVITATION' : 'DECLINE_INVITATION', entityType: 'USER', entityId: req.user._id }).save({ session });
      await invitation.deleteOne({ session });
    });
    res.status(204).end();
  } catch (error) { if (error.code === 11000) error = Object.assign(new Error('Thành viên hoặc cầu thủ đã được liên kết.'), { status: 409 }); next(error); } finally { await session.endSession(); }
});
router.get('/members/invitations', requireTeamMembership(), requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  try { res.json({ invitations: await TeamInvitation.find({ teamId: req.teamId, expiresAt: { $gt: new Date() }, ...(isSystemAdmin(req) ? {} : { role: 'PLAYER' }) }).lean() }); } catch (error) { next(error); }
});
router.post('/members/invitations', requireTeamMembership(), requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { email, role, playerId } = req.body || {};
  if (!isSystemAdmin(req) && role !== 'PLAYER') return res.status(403).json({ error: { message: 'Manager chỉ được mời tài khoản cầu thủ.' } });
  if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim()) || !['MANAGER', 'PLAYER'].includes(role)) return res.status(400).json({ error: { message: 'Email hoặc vai trò không hợp lệ.' } });
  const session = await mongoose.startSession();
  try {
    let invitation;
    await session.withTransaction(async () => {
      await Team.updateOne({ _id: req.teamId }, { $inc: { version: 1 } }, { session });
      if (!isSystemAdmin(req) && await TeamInvitation.exists({ teamId: req.teamId, email: email.trim().toLowerCase(), role: { $ne: 'PLAYER' } }).session(session)) throw Object.assign(new Error('Không được sửa lời mời quản lý đội.'), { status: 403 });
      if (role === 'PLAYER' && (!mongoose.isValidObjectId(playerId) || !await Player.exists({ _id: playerId, teamId: req.teamId, archivedAt: null }).session(session))) throw Object.assign(new Error('Cầu thủ không thuộc đội.'), { status: 400 });
      invitation = await TeamInvitation.findOneAndUpdate({ teamId: req.teamId, email: email.trim().toLowerCase() }, { $set: { role, playerId: role === 'PLAYER' ? playerId : null, invitedBy: req.user._id, expiresAt: new Date(Date.now() + 7 * 86400000) } }, { session, upsert: true, returnDocument: 'after', runValidators: true });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'INVITE_MEMBER', entityType: 'INVITATION', entityId: invitation._id }).save({ session });
    });
    res.status(201).json({ invitation });
  } catch (error) { next(error); } finally { await session.endSession(); }
});
router.delete('/members/invitations/:id', requireTeamMembership(), requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.sendStatus(404);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Team.updateOne({ _id: req.teamId }, { $inc: { version: 1 } }, { session });
      const invitation = await TeamInvitation.findOneAndDelete({ _id: req.params.id, teamId: req.teamId, ...(isSystemAdmin(req) ? {} : { role: 'PLAYER' }) }, { session });
      if (!invitation) throw Object.assign(new Error('Không tìm thấy lời mời.'), { status: 404 });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'REVOKE_INVITATION', entityType: 'INVITATION', entityId: invitation._id }).save({ session });
    });
    res.status(204).end();
  } catch (error) { next(error); } finally { await session.endSession(); }
});
router.get('/', async (req, res, next) => {
  try {
    const memberships = await TeamMembership.find({ userId: req.user._id, status: 'ACTIVE' }).lean();
    const teams = await Team.find({ deletedAt: null, ...(isSystemAdmin(req) ? {} : { _id: { $in: memberships.map((m) => m.teamId) } }) }).sort({ name: 1 }).lean();
    res.json({ teams: teams.map((team) => ({ ...team, membership: isSystemAdmin(req) ? { role: 'ADMIN', playerId: null } : { ...memberships.find((m) => String(m.teamId) === String(team._id)), role: memberships.find((m) => String(m.teamId) === String(team._id)).role === 'ADMIN' ? 'MANAGER' : memberships.find((m) => String(m.teamId) === String(team._id)).role } })) });
  } catch (error) { next(error); }
});
router.post('/', requireSystemAdmin, async (req, res, next) => {
  const { name, defaultVenue = '', timezone = 'Asia/Ho_Chi_Minh' } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100 || typeof defaultVenue !== 'string' || defaultVenue.length > 200 || typeof timezone !== 'string') return res.status(400).json({ error: { message: 'Thông tin đội bóng không hợp lệ.' } });
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { return res.status(400).json({ error: { message: 'Múi giờ không hợp lệ.' } }); }
  const session = await mongoose.startSession();
  try {
    let team, membership;
    await session.withTransaction(async () => {
      if (await Team.exists({ tenantSchemaVersion: { $ne: 1 } }).session(session)) throw Object.assign(new Error('Cần chuyển dữ liệu đội hiện tại trước khi tạo đội mới.'), { status: 503 });
      await User.updateOne({ _id: req.user._id }, { $inc: { version: 1 } }, { session });
      team = new Team({ name: name.trim(), defaultVenue: defaultVenue.trim(), timezone, tenantSchemaVersion: 1 });
      await team.save({ session });
      const slots = [['GK',50,90],['LB',15,72],['CB',38,76],['CB',62,76],['RB',85,72],['DM',50,55],['CM',30,42],['CM',70,42],['LW',18,20],['ST',50,15],['RW',82,20]].map(([role,x,y]) => ({ role,x,y }));
      await new TacticTemplate({ teamId: team._id, name: '4-3-3 Cân bằng', formation: '4-3-3', slots, createdBy: req.user._id }).save({ session });
      membership = new TeamMembership({ teamId: team._id, userId: req.user._id, role: 'ADMIN' });
      await membership.save({ session });
      await new AuditLog({ teamId: team._id, actorId: req.user._id, action: 'CREATE_TEAM', entityType: 'TEAM', entityId: team._id }).save({ session });
    });
    res.status(201).json({ team: { ...team.toObject(), membership: membership.toObject() } });
  } catch (error) { next(error); } finally { await session.endSession(); }
});
module.exports = router;
