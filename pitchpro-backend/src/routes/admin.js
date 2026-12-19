const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const sharp = require('sharp');
const { storeImage } = require('../services/imageStorage');
const { User, Player, Team, RefreshSession, AuditLog, Season, Match, TrainingSession, SeasonRegistration, Suspension } = require('../models');
const { authenticate, requireReadyUser, requireRole, publicUser, isSystemAdmin } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER'));
router.get('/audit-logs', async (req, res, next) => {
  try { return res.json({ auditLogs: await AuditLog.find({ teamId: req.teamId }).sort({ createdAt: -1 }).limit(500).lean() }); }
  catch (error) { return next(error); }
});
const fail = (status, message) => Object.assign(new Error(message), { status });
async function transact(work) { const session = await mongoose.startSession(); try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; } finally { await session.endSession(); } }
async function lockTeam(session, teamId) { const team = await Team.findOneAndUpdate({ _id: teamId, deletedAt: null }, { $inc: { version: 1 } }, { session, returnDocument: 'after' }); if (!team) throw fail(404, 'Không tìm thấy đội bóng.'); return team; }

const TeamMembership = require('../models/TeamMembership');
const TeamInvitation = require('../models/TeamInvitation');
const { teamUsers } = require('../services/teamMembers');
async function memberFor(req, session) {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy thành viên.');
  const member = await TeamMembership.findOne({ teamId: req.teamId, userId: req.params.id }).session(session);
  if (!member) throw fail(404, 'Không tìm thấy thành viên trong đội.');
  if (!isSystemAdmin(req) && (member.role !== 'PLAYER' || await User.exists({ _id: member.userId, systemRole: 'ADMIN' }).session(session))) throw fail(403, 'Manager chỉ được quản lý tài khoản cầu thủ trong đội mình.');
  if (!Number.isInteger(req.body?.membershipVersion) || (member.version || 0) !== req.body.membershipVersion) throw fail(409, 'Thành viên đã thay đổi. Hãy tải lại danh sách.');
  return member;
}
async function validatePlayer(teamId, role, playerId, session) {
  if (!['MANAGER', 'PLAYER'].includes(role)) throw fail(400, 'Vai trò không hợp lệ.');
  if (role === 'PLAYER' && (!mongoose.isValidObjectId(playerId) || !await Player.exists({ _id: playerId, teamId, archivedAt: null }).session(session))) throw fail(400, 'Cầu thủ không thuộc đội hoặc đã lưu trữ.');
}
async function protectAdmin(req, member, session) {
  if (String(member.userId) === String(req.user._id)) throw fail(409, 'Không thể tự gỡ, khóa hoặc đổi quyền của mình.');
  if (member.role === 'ADMIN' && member.status === 'ACTIVE' && await TeamMembership.countDocuments({ teamId: req.teamId, role: 'ADMIN', status: 'ACTIVE' }).session(session) <= 1) throw fail(409, 'Phải giữ ít nhất một quản trị viên hoạt động của đội.');
}
async function memberResult(req, session, id = req.params.id) {
  return (await teamUsers(req.teamId, session)).find((u) => String(u._id) === String(id));
}
router.post('/users', async (req, res, next) => {
  try {
    const { fullName, email, role, playerId } = req.body || {};
    if (!isSystemAdmin(req) && role !== 'PLAYER') throw fail(403, 'Manager chỉ được tạo tài khoản cầu thủ.');
    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 100 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) throw fail(400, 'Thông tin tài khoản không hợp lệ.');
    const temporaryPassword = 'Abc12345678';
    const passwordHash = await User.hashPassword(temporaryPassword);
    const user = await transact(async (session) => {
      await lockTeam(session, req.teamId);
      await validatePlayer(req.teamId, role, playerId, session);
      if (await User.exists({ email: email.trim().toLowerCase() }).session(session)) throw fail(409, 'Không thể tạo tài khoản với email này. Hãy dùng Mời thành viên nếu người dùng đã có tài khoản.');
      const item = new User({ fullName: fullName.trim(), email: email.trim().toLowerCase(), role, playerId: null, managedByTeamId: req.teamId, passwordHash, mustChangePassword: true });
      await item.save({ session });
      await new TeamMembership({ teamId: req.teamId, userId: item._id, role, playerId: role === 'PLAYER' ? playerId : null }).save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_USER', entityType: 'USER', entityId: item._id }).save({ session });
      return memberResult(req, session, item._id);
    });
    res.status(201).json({ user, temporaryPassword });
  } catch (error) { if (error.code === 11000) return next(fail(409, 'Email hoặc liên kết cầu thủ đã được sử dụng.')); next(error); }
});
router.put('/users/:id/access', async (req, res, next) => {
  try {
    const user = await transact(async (session) => {
      await lockTeam(session, req.teamId);
      const member = await memberFor(req, session);
      await protectAdmin(req, member, session);
      const { role, playerId } = req.body;
      if (!isSystemAdmin(req) && role !== 'PLAYER') throw fail(403, 'Manager không được nâng quyền tài khoản.');
      await validatePlayer(req.teamId, role, playerId, session);
      member.role = role; member.playerId = role === 'PLAYER' ? playerId : null; member.version = (member.version || 0) + 1;
      await member.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_USER_ACCESS', entityType: 'USER', entityId: member.userId, changedFields: { role, playerId: member.playerId } }).save({ session });
      return memberResult(req, session);
    });
    res.json({ user });
  } catch (error) { if (error.code === 11000) return next(fail(409, 'Cầu thủ đã có thành viên liên kết trong đội.')); next(error); }
});
router.put('/users/:id/profile', async (req, res, next) => {
  try {
    const { fullName, email } = req.body || {};
    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 100 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) throw fail(400, 'Họ tên hoặc email không hợp lệ.');
    const user = await transact(async (session) => {
      await lockTeam(session, req.teamId);
      const member = await memberFor(req, session);
      const item = await User.findById(member.userId).session(session);
      if (!item || item.status === 'DELETED') throw fail(404, 'Không tìm thấy tài khoản.');
      if (!isSystemAdmin(req) && (item.systemRole === 'ADMIN' || item.role !== 'PLAYER' || await TeamMembership.countDocuments({ userId: item._id }).session(session) !== 1)) throw fail(409, 'Tài khoản dùng chung nhiều đội cần ADMIN hệ thống sửa thông tin đăng nhập.');
      if (!Number.isInteger(req.body.identityVersion) || req.body.identityVersion !== (item.version || 0)) throw fail(409, 'Thông tin tài khoản đã thay đổi. Hãy tải lại.');
      if (item.email !== email.trim().toLowerCase()) await TeamInvitation.deleteMany({ email: item.email }).session(session);
      item.fullName = fullName.trim(); item.email = email.trim().toLowerCase(); item.version += 1;
      await item.save({ session }); member.version += 1; await member.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_MEMBER_PROFILE', entityType: 'USER', entityId: item._id }).save({ session });
      return memberResult(req, session);
    }); res.json({ user });
  } catch (error) { next(error.code === 11000 ? fail(409, 'Email đã được sử dụng.') : error); }
});
router.post('/users/:id/toggle-lock', async (req, res, next) => {
  try {
    const user = await transact(async (session) => {
      await lockTeam(session, req.teamId);
      const member = await memberFor(req, session);
      await protectAdmin(req, member, session);
      if (member.status === 'LOCKED') await validatePlayer(req.teamId, member.role, member.playerId, session);
      member.status = member.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE'; member.version = (member.version || 0) + 1;
      await member.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: member.status === 'LOCKED' ? 'LOCK_MEMBER' : 'UNLOCK_MEMBER', entityType: 'USER', entityId: member.userId }).save({ session });
      return memberResult(req, session);
    });
    res.json({ user });
  } catch (error) { next(error); }
});
router.delete('/users/:id', async (req, res, next) => {
  try {
    await transact(async (session) => {
      await lockTeam(session, req.teamId);
      const member = await memberFor(req, session);
      await protectAdmin(req, member, session);
      await member.deleteOne({ session });
      const identity = await User.findById(member.userId).select('email').session(session);
      if (identity) await TeamInvitation.deleteMany({ teamId: req.teamId, email: identity.email }).session(session);
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'REMOVE_MEMBER', entityType: 'USER', entityId: member.userId }).save({ session });
    });
    res.status(204).end();
  } catch (error) { next(error); }
});
router.post('/users/:id/reset-password', async (req, res, next) => {
  try {
    const temporaryPassword = 'Abc12345678';
    const passwordHash = await User.hashPassword(temporaryPassword);
    const user = await transact(async (session) => {
      await lockTeam(session, req.teamId);
      const member = await memberFor(req, session);
      if (String(member.userId) === String(req.user._id)) throw fail(409, 'Hãy sử dụng chức năng đổi mật khẩu của bạn.');
      const item = await User.findOneAndUpdate({ _id: member.userId, managedByTeamId: req.teamId, status: 'ACTIVE' }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!item || await TeamMembership.countDocuments({ userId: member.userId }).session(session) !== 1) throw fail(409, 'Tài khoản dùng chung hoặc được tạo ngoài đội phải tự đổi mật khẩu trong mục Tài khoản.');
      item.passwordHash = passwordHash; item.mustChangePassword = true; item.authVersion = (item.authVersion || 0) + 1;
      await item.save({ session });
      await RefreshSession.updateMany({ userId: item._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'RESET_USER_PASSWORD', entityType: 'USER', entityId: item._id }).save({ session });
      return memberResult(req, session);
    });
    res.json({ user, temporaryPassword });
  } catch (error) { next(error); }
});
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('logo');
router.post('/team/logo', (req, res, next) => logoUpload(req, res, (error) => error ? next(fail(400, 'Ảnh phải nhỏ hơn 5 MB.')) : next()), async (req, res, next) => {
  let storedImage;
  try {
    if (!req.file) throw fail(400, 'Vui lòng chọn ảnh logo.');
    let buffer;
    try {
      const image = sharp(req.file.buffer, { failOn: 'error', limitInputPixels: 4096 * 4096 });
      const info = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(info.format) || !info.width || !info.height || info.width > 4096 || info.height > 4096 || (info.pages || 1) > 1) throw new Error('invalid image');
      buffer = await image.rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    } catch { throw fail(400, 'Chỉ nhận ảnh JPG, PNG hoặc WebP hợp lệ.'); }
    storedImage = await storeImage(buffer, 'logos');
    const team = await transact(async (session) => { const item = await lockTeam(session, req.teamId); item.logoUrl = storedImage.url; item.logoPublicId = storedImage.publicId; await item.save({ session }); await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_TEAM_LOGO', entityType: 'TEAM', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.json({ team });
  } catch (error) { if (storedImage) await storedImage.cleanup().catch(() => {}); return next(error); }
});

router.put('/team', async (req, res, next) => {
  try {
    const { name, timezone, defaultVenue, configRevision } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 100 || typeof timezone !== 'string' || typeof defaultVenue !== 'string' || !Number.isInteger(configRevision) || configRevision < 0) throw fail(400, 'Thông tin đội bóng không hợp lệ.');
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw fail(400, 'Múi giờ không hợp lệ.'); }
    const team = await transact(async (session) => { const item = await lockTeam(session, req.teamId); if ((item.configRevision ?? 0) !== configRevision) throw Object.assign(fail(409, 'Cấu hình đội đã thay đổi. Hãy tải lại trang.'), { code: 'TEAM_VERSION_CONFLICT' }); item.name = name.trim(); item.timezone = timezone; item.defaultVenue = defaultVenue.trim(); item.configRevision = configRevision + 1; await item.save({ session }); await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_TEAM', entityType: 'TEAM', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.json({ team });
  } catch (e) { return next(e); }
});

router.post('/seasons', async (req, res, next) => {
  try {
    const { name, startDate, endDate } = req.body || {}, start = new Date(startDate), end = new Date(endDate);
    if (typeof name !== 'string' || !name.trim() || !startDate || !endDate || !Number.isFinite(+start) || !Number.isFinite(+end) || end < start) throw fail(400, 'Thông tin mùa giải không hợp lệ.');
    const season = await transact(async (session) => { const team = await lockTeam(session, req.teamId); const item = new Season({ teamId: team._id, name: name.trim(), startDate: start, endDate: end }); await item.save({ session }); await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_SEASON', entityType: 'SEASON', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.status(201).json({ season });
  } catch (e) { if (e.code === 11000) return next(fail(409, 'Tên mùa giải đã tồn tại.')); return next(e); }
});
router.post('/seasons/:id/status', async (req, res, next) => {
  try {
    const { action, reason } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id) || !['activate', 'close', 'reopen'].includes(action) || (action === 'reopen' && (typeof reason !== 'string' || reason.trim().length < 3))) throw fail(400, 'Yêu cầu mùa giải không hợp lệ.');
    const season = await transact(async (session) => {
      const team = await lockTeam(session, req.teamId); const item = await Season.findOne({ _id: req.params.id, teamId: team._id }).session(session); if (!item) throw fail(404, 'Không tìm thấy mùa giải.');
      if ((action === 'activate' && item.status !== 'PLANNED') || (action === 'close' && item.status !== 'ACTIVE') || (action === 'reopen' && item.status !== 'CLOSED')) throw fail(409, 'Không thể chuyển trạng thái mùa giải.');
      if (action !== 'close' && await Season.exists({ teamId: team._id, status: 'ACTIVE', _id: { $ne: item._id } }).session(session)) throw fail(409, 'Đã có mùa giải đang hoạt động.');
      if (action === 'close') {
        const incompleteMatch = await Match.exists({ seasonId: item._id, $or: [{ status: { $nin: ['COMPLETED', 'CANCELLED'] } }, { status: 'COMPLETED', resultState: { $ne: 'CONFIRMED' } }] }).session(session);
        const incompleteTraining = await TrainingSession.exists({ seasonId: item._id, $or: [{ status: { $nin: ['COMPLETED', 'CANCELLED'] } }, { status: 'COMPLETED', attendanceState: { $ne: 'FINALIZED' } }] }).session(session);
        if (incompleteMatch || incompleteTraining) throw fail(409, 'Còn trận đấu hoặc buổi tập chưa hoàn tất, xác nhận hoặc chốt điểm danh.');
      }
      item.status = action === 'close' ? 'CLOSED' : 'ACTIVE'; await item.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: `${action.toUpperCase()}_SEASON`, entityType: 'SEASON', entityId: item._id, reason: reason?.trim() || null }).save({ session }); return item.toObject();
    });
    return res.json({ season });
  } catch (e) { if (e.code === 11000) return next(fail(409, 'Đã có mùa giải đang hoạt động.')); return next(e); }
});
router.post('/suspensions', async (req, res, next) => {
  try {
    const { seasonId, playerId, matchIds, reason } = req.body || {};
    if (!mongoose.isValidObjectId(seasonId) || !mongoose.isValidObjectId(playerId) || !Array.isArray(matchIds) || !matchIds.length || matchIds.some((id) => !mongoose.isValidObjectId(id)) || new Set(matchIds).size !== matchIds.length || typeof reason !== 'string' || reason.trim().length < 3) throw fail(400, 'Dữ liệu treo giò không hợp lệ.');
    const suspension = await transact(async (session) => {
      const season = await Season.findOneAndUpdate({ _id: seasonId, teamId: req.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season || !await SeasonRegistration.exists({ seasonId, playerId, status: 'ACTIVE' }).session(session) || !await Player.exists({ _id: playerId, archivedAt: null }).session(session) || await Match.countDocuments({ _id: { $in: matchIds }, seasonId, status: 'SCHEDULED' }).session(session) !== matchIds.length) throw fail(409, 'Cầu thủ hoặc trận đấu không hợp lệ trong mùa giải.');
      const item = new Suspension({ seasonId, playerId, matchIds, reason: reason.trim() }); await item.save({ session }); await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_SUSPENSION', entityType: 'SUSPENSION', entityId: item._id, reason: item.reason }).save({ session }); return item.toObject();
    });
    return res.status(201).json({ suspension });
  } catch (e) { return next(e); }
});
router.post('/suspensions/:id/revoke', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || typeof req.body?.reason !== 'string' || req.body.reason.trim().length < 3) throw fail(400, 'Cần nhập lý do thu hồi.');
    const suspension = await transact(async (session) => {
      const item = await Suspension.findById(req.params.id).session(session); if (!item || item.status !== 'ACTIVE') throw fail(404, 'Không tìm thấy án treo giò đang áp dụng.');
      const season = await Season.findOneAndUpdate({ _id: item.seasonId, teamId: req.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' }); if (!season) throw fail(409, 'Mùa giải đã đóng.');
      item.status = 'REVOKED'; await item.save({ session }); await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'REVOKE_SUSPENSION', entityType: 'SUSPENSION', entityId: item._id, reason: req.body.reason.trim() }).save({ session }); return item.toObject();
    });
    return res.json({ suspension });
  } catch (e) { return next(e); }
});
module.exports = router;
