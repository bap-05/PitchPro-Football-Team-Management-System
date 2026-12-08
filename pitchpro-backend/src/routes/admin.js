const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const sharp = require('sharp');
const { storeImage } = require('../services/imageStorage');
const { User, Player, Team, RefreshSession, AuditLog, Season, Match, TrainingSession, SeasonRegistration, Suspension } = require('../models');
const { authenticate, requireReadyUser, requireRole, publicUser } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser, requireRole('ADMIN'));
router.get('/audit-logs', async (req, res, next) => {
  try { return res.json({ auditLogs: await AuditLog.find().sort({ createdAt: -1 }).limit(500).lean() }); }
  catch (error) { return next(error); }
});
const fail = (status, message) => Object.assign(new Error(message), { status });
async function transact(work) { const session = await mongoose.startSession(); try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; } finally { await session.endSession(); } }
async function lockTeam(session) { const team = await Team.findOneAndUpdate({}, { $inc: { version: 1 } }, { session, returnDocument: 'after' }); if (!team) throw fail(404, 'Không tìm thấy đội bóng.'); return team; }

router.post('/users', async (req, res, next) => {
  try {
    const { fullName, email, role, playerId } = req.body || {};
    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 100 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim()) || !['ADMIN', 'MANAGER', 'PLAYER'].includes(role) || (role === 'PLAYER' && !mongoose.isValidObjectId(playerId))) throw fail(400, 'Thông tin tài khoản không hợp lệ.');
    const temporaryPassword = 'Abc12345678';
    const passwordHash = await User.hashPassword(temporaryPassword);
    const user = await transact(async (session) => {
      await lockTeam(session);
      if (role === 'PLAYER' && !await Player.exists({ _id: playerId, archivedAt: null }).session(session)) throw fail(400, 'Hồ sơ cầu thủ không tồn tại hoặc đã lưu trữ.');
      if (role === 'PLAYER' && await User.exists({ playerId }).session(session)) throw fail(409, 'Cầu thủ đã được liên kết với tài khoản.');
      const item = new User({ fullName: fullName.trim(), email: email.trim().toLowerCase(), role, playerId: role === 'PLAYER' ? playerId : null, passwordHash, mustChangePassword: true });
      await item.save({ session });
      await new AuditLog({ actorId: req.user._id, action: 'CREATE_USER', entityType: 'USER', entityId: item._id, changedFields: { email: item.email, role: item.role, playerId: item.playerId } }).save({ session });
      return publicUser(item);
    });
    return res.status(201).json({ user, temporaryPassword });
  } catch (error) { if (error.code === 11000) return next(fail(409, 'Email hoặc hồ sơ cầu thủ đã được sử dụng.')); return next(error); }
});

router.put('/users/:id/access', async (req, res, next) => {
  try {
    const { role, playerId } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id) || !['ADMIN', 'MANAGER', 'PLAYER'].includes(role) || (role === 'PLAYER' && !mongoose.isValidObjectId(playerId))) throw fail(400, 'Vai trò hoặc cầu thủ không hợp lệ.');
    const user = await transact(async (session) => {
      await lockTeam(session);
      const item = await User.findOne({ _id: req.params.id, status: { $ne: 'DELETED' } }).session(session);
      if (!item) throw fail(404, 'Không tìm thấy tài khoản.');
      if (String(item._id) === String(req.user._id)) throw fail(409, 'Không thể thay đổi quyền của tài khoản đang đăng nhập.');
      if (item.role === 'ADMIN' && item.status === 'ACTIVE' && role !== 'ADMIN' && await User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }).session(session) <= 1) throw fail(409, 'Phải giữ ít nhất một quản trị viên hoạt động.');
      if (role === 'PLAYER' && !await Player.exists({ _id: playerId, archivedAt: null }).session(session)) throw fail(400, 'Cầu thủ không tồn tại hoặc đã lưu trữ.');
      if (role === 'PLAYER' && await User.exists({ _id: { $ne: item._id }, playerId, status: { $ne: 'DELETED' } }).session(session)) throw fail(409, 'Cầu thủ đã liên kết với tài khoản khác.');
      const before = { role: item.role, playerId: item.playerId };
      item.role = role; item.playerId = role === 'PLAYER' ? playerId : null;
      item.authVersion = (item.authVersion || 0) + 1;
      await item.save({ session });
      await RefreshSession.updateMany({ userId: item._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await new AuditLog({ actorId: req.user._id, action: 'UPDATE_USER_ACCESS', entityType: 'USER', entityId: item._id, changedFields: { before, role: item.role, playerId: item.playerId } }).save({ session });
      return publicUser(item);
    });
    return res.json({ user });
  } catch (error) { if (error.code === 11000) return next(fail(409, 'Cầu thủ đã liên kết với tài khoản khác.')); return next(error); }
});

router.post('/users/:id/reset-password', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy tài khoản.');
    if (String(req.params.id) === String(req.user._id)) throw fail(409, 'Hãy sử dụng chức năng đổi mật khẩu cho tài khoản đang đăng nhập.');
    const temporaryPassword = 'Abc12345678';
    const passwordHash = await User.hashPassword(temporaryPassword);
    const user = await transact(async (session) => {
      await lockTeam(session);
      const item = await User.findOne({ _id: req.params.id, status: { $ne: 'DELETED' } }).session(session);
      if (!item) throw fail(404, 'Không tìm thấy tài khoản.');
      item.passwordHash = passwordHash; item.mustChangePassword = true; item.authVersion = (item.authVersion || 0) + 1;
      await item.save({ session });
      await RefreshSession.updateMany({ userId: item._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await new AuditLog({ actorId: req.user._id, action: 'RESET_USER_PASSWORD', entityType: 'USER', entityId: item._id }).save({ session });
      return publicUser(item);
    });
    return res.json({ user, temporaryPassword });
  } catch (error) { return next(error); }
});

router.post('/users/:id/toggle-lock', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy tài khoản.');
    const user = await transact(async (session) => {
      await lockTeam(session);
      const item = await User.findOne({ _id: req.params.id, status: { $ne: 'DELETED' } }).session(session); if (!item) throw fail(404, 'Không tìm thấy tài khoản.');
      if (item.status === 'ACTIVE' && item.role === 'ADMIN' && await User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }).session(session) <= 1) throw fail(409, 'Không thể khóa quản trị viên đang hoạt động cuối cùng.');
      if (item.status === 'LOCKED' && item.role === 'PLAYER' && !await Player.exists({ _id: item.playerId, archivedAt: null }).session(session)) throw fail(409, 'Không thể mở khóa tài khoản của cầu thủ đã lưu trữ.');
      item.status = item.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE'; item.authVersion = (item.authVersion || 0) + 1; await item.save({ session });
      await RefreshSession.updateMany({ userId: item._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await new AuditLog({ actorId: req.user._id, action: item.status === 'LOCKED' ? 'LOCK_USER' : 'UNLOCK_USER', entityType: 'USER', entityId: item._id }).save({ session });
      return publicUser(item);
    });
    return res.json({ user });
  } catch (error) { return next(error); }
});
router.delete('/users/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Không tìm thấy tài khoản.');
    await transact(async (session) => {
      await lockTeam(session);
      const item = await User.findOne({ _id: req.params.id, status: { $ne: 'DELETED' } }).session(session);
      if (!item) throw fail(404, 'Không tìm thấy tài khoản.');
      if (String(item._id) === String(req.user._id)) throw fail(409, 'Không thể xóa tài khoản đang đăng nhập.');
      if (item.role === 'ADMIN' && item.status === 'ACTIVE' && await User.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }).session(session) <= 1) throw fail(409, 'Không thể xóa quản trị viên đang hoạt động cuối cùng.');
      const email = item.email, playerId = item.playerId;
      item.status = 'DELETED'; item.email = `deleted+${item._id}@pitchpro.invalid`; item.playerId = null;
      item.authVersion = (item.authVersion || 0) + 1; await item.save({ session });
      await RefreshSession.updateMany({ userId: item._id, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
      await new AuditLog({ actorId: req.user._id, action: 'DELETE_USER', entityType: 'USER', entityId: item._id, changedFields: { email, playerId, role: item.role } }).save({ session });
    });
    return res.status(204).end();
  } catch (error) { return next(error); }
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
    const team = await transact(async (session) => { const item = await lockTeam(session); item.logoUrl = storedImage.url; item.logoPublicId = storedImage.publicId; await item.save({ session }); await new AuditLog({ actorId: req.user._id, action: 'UPDATE_TEAM_LOGO', entityType: 'TEAM', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.json({ team });
  } catch (error) { if (storedImage) await storedImage.cleanup().catch(() => {}); return next(error); }
});

router.put('/team', async (req, res, next) => {
  try {
    const { name, timezone, defaultVenue, configRevision } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 100 || typeof timezone !== 'string' || typeof defaultVenue !== 'string' || !Number.isInteger(configRevision) || configRevision < 0) throw fail(400, 'Thông tin đội bóng không hợp lệ.');
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw fail(400, 'Múi giờ không hợp lệ.'); }
    const team = await transact(async (session) => { const item = await lockTeam(session); if ((item.configRevision ?? 0) !== configRevision) throw Object.assign(fail(409, 'Cấu hình đội đã thay đổi. Hãy tải lại trang.'), { code: 'TEAM_VERSION_CONFLICT' }); item.name = name.trim(); item.timezone = timezone; item.defaultVenue = defaultVenue.trim(); item.configRevision = configRevision + 1; await item.save({ session }); await new AuditLog({ actorId: req.user._id, action: 'UPDATE_TEAM', entityType: 'TEAM', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.json({ team });
  } catch (e) { return next(e); }
});

router.post('/seasons', async (req, res, next) => {
  try {
    const { name, startDate, endDate } = req.body || {}, start = new Date(startDate), end = new Date(endDate);
    if (typeof name !== 'string' || !name.trim() || !startDate || !endDate || !Number.isFinite(+start) || !Number.isFinite(+end) || end < start) throw fail(400, 'Thông tin mùa giải không hợp lệ.');
    const season = await transact(async (session) => { const team = await lockTeam(session); const item = new Season({ teamId: team._id, name: name.trim(), startDate: start, endDate: end }); await item.save({ session }); await new AuditLog({ actorId: req.user._id, action: 'CREATE_SEASON', entityType: 'SEASON', entityId: item._id }).save({ session }); return item.toObject(); });
    return res.status(201).json({ season });
  } catch (e) { if (e.code === 11000) return next(fail(409, 'Tên mùa giải đã tồn tại.')); return next(e); }
});
router.post('/seasons/:id/status', async (req, res, next) => {
  try {
    const { action, reason } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id) || !['activate', 'close', 'reopen'].includes(action) || (action === 'reopen' && (typeof reason !== 'string' || reason.trim().length < 3))) throw fail(400, 'Yêu cầu mùa giải không hợp lệ.');
    const season = await transact(async (session) => {
      const team = await lockTeam(session); const item = await Season.findOne({ _id: req.params.id, teamId: team._id }).session(session); if (!item) throw fail(404, 'Không tìm thấy mùa giải.');
      if ((action === 'activate' && item.status !== 'PLANNED') || (action === 'close' && item.status !== 'ACTIVE') || (action === 'reopen' && item.status !== 'CLOSED')) throw fail(409, 'Không thể chuyển trạng thái mùa giải.');
      if (action !== 'close' && await Season.exists({ teamId: team._id, status: 'ACTIVE', _id: { $ne: item._id } }).session(session)) throw fail(409, 'Đã có mùa giải đang hoạt động.');
      if (action === 'close') {
        const incompleteMatch = await Match.exists({ seasonId: item._id, $or: [{ status: { $nin: ['COMPLETED', 'CANCELLED'] } }, { status: 'COMPLETED', resultState: { $ne: 'CONFIRMED' } }] }).session(session);
        const incompleteTraining = await TrainingSession.exists({ seasonId: item._id, $or: [{ status: { $nin: ['COMPLETED', 'CANCELLED'] } }, { status: 'COMPLETED', attendanceState: { $ne: 'FINALIZED' } }] }).session(session);
        if (incompleteMatch || incompleteTraining) throw fail(409, 'Còn trận đấu hoặc buổi tập chưa hoàn tất, xác nhận hoặc chốt điểm danh.');
      }
      item.status = action === 'close' ? 'CLOSED' : 'ACTIVE'; await item.save({ session });
      await new AuditLog({ actorId: req.user._id, action: `${action.toUpperCase()}_SEASON`, entityType: 'SEASON', entityId: item._id, reason: reason?.trim() || null }).save({ session }); return item.toObject();
    });
    return res.json({ season });
  } catch (e) { if (e.code === 11000) return next(fail(409, 'Đã có mùa giải đang hoạt động.')); return next(e); }
});
router.post('/suspensions', async (req, res, next) => {
  try {
    const { seasonId, playerId, matchIds, reason } = req.body || {};
    if (!mongoose.isValidObjectId(seasonId) || !mongoose.isValidObjectId(playerId) || !Array.isArray(matchIds) || !matchIds.length || matchIds.some((id) => !mongoose.isValidObjectId(id)) || new Set(matchIds).size !== matchIds.length || typeof reason !== 'string' || reason.trim().length < 3) throw fail(400, 'Dữ liệu treo giò không hợp lệ.');
    const suspension = await transact(async (session) => {
      const season = await Season.findOneAndUpdate({ _id: seasonId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season || !await SeasonRegistration.exists({ seasonId, playerId, status: 'ACTIVE' }).session(session) || !await Player.exists({ _id: playerId, archivedAt: null }).session(session) || await Match.countDocuments({ _id: { $in: matchIds }, seasonId, status: 'SCHEDULED' }).session(session) !== matchIds.length) throw fail(409, 'Cầu thủ hoặc trận đấu không hợp lệ trong mùa giải.');
      const item = new Suspension({ seasonId, playerId, matchIds, reason: reason.trim() }); await item.save({ session }); await new AuditLog({ actorId: req.user._id, action: 'CREATE_SUSPENSION', entityType: 'SUSPENSION', entityId: item._id, reason: item.reason }).save({ session }); return item.toObject();
    });
    return res.status(201).json({ suspension });
  } catch (e) { return next(e); }
});
router.post('/suspensions/:id/revoke', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || typeof req.body?.reason !== 'string' || req.body.reason.trim().length < 3) throw fail(400, 'Cần nhập lý do thu hồi.');
    const suspension = await transact(async (session) => {
      const item = await Suspension.findById(req.params.id).session(session); if (!item || item.status !== 'ACTIVE') throw fail(404, 'Không tìm thấy án treo giò đang áp dụng.');
      const season = await Season.findOneAndUpdate({ _id: item.seasonId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' }); if (!season) throw fail(409, 'Mùa giải đã đóng.');
      item.status = 'REVOKED'; await item.save({ session }); await new AuditLog({ actorId: req.user._id, action: 'REVOKE_SUSPENSION', entityType: 'SUSPENSION', entityId: item._id, reason: req.body.reason.trim() }).save({ session }); return item.toObject();
    });
    return res.json({ suspension });
  } catch (e) { return next(e); }
});
module.exports = router;
