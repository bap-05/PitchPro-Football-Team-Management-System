const TeamMembership = require('../models/TeamMembership');
﻿const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const sharp = require('sharp');
const { storeImage } = require('../services/imageStorage');
const { Player, Season, SeasonRegistration, AuditLog, PlayerRating, User, RefreshSession } = require('../models');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser);
const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('avatar');

const errorResponse = (res, status, code, message) => res.status(status).json({ error: { code, message } });
const editablePlayerFields = ['fullName', 'dob', 'nationality', 'primaryPosition', 'secondaryPositions', 'heightCm', 'weightKg', 'preferredFoot', 'fitnessStatus'];
async function requireTeamPlayer(playerId, teamId, session) {
  if (!teamId || !await Player.exists({ _id: playerId, teamId }).session(session)) {
    const error = new Error('Không tìm thấy cầu thủ của đội.'); error.status = 404; error.code = 'NOT_FOUND'; throw error;
  }
}

// Players only see basic information about teammates; staff can view full profiles.
router.get('/', async (req, res, next) => {
  try {
    const { seasonId } = req.query;
    if (typeof seasonId !== 'string' || !mongoose.isValidObjectId(seasonId)) return errorResponse(res, 400, 'INVALID_SEASON', 'Vui lòng chọn mùa giải hợp lệ.');
    if (!await Season.exists({ _id: seasonId, teamId: req.teamId })) return errorResponse(res, 404, 'NOT_FOUND', 'Không tìm thấy mùa giải.');
    const registrations = await SeasonRegistration.find({ seasonId, teamId: req.teamId, ...(req.user.role === 'PLAYER' ? { status: 'ACTIVE' } : {}) }).lean();
    const query = Player.find({ teamId: req.teamId, _id: { $in: registrations.map((r) => r.playerId) }, ...(req.user.role === 'PLAYER' ? { archivedAt: null } : {}) });
    if (req.user.role === 'PLAYER') query.select('fullName primaryPosition avatarUrl');
    const players = await query.sort({ fullName: 1 }).lean();
    const roster = players.map((player) => {
      const registration = registrations.find((r) => String(r.playerId) === String(player._id));
      if (req.user.role === 'PLAYER') return { ...player, shirtNumber: registration?.shirtNumber ?? null };
      return { ...player, registration };
    });
    return res.json({ players: roster });
  } catch (error) { return next(error); }
});

// A new profile, registration and audit record must commit as a single unit.
router.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { seasonId, shirtNumber } = req.body || {};
  if (typeof seasonId !== 'string' || !mongoose.isValidObjectId(seasonId)) return errorResponse(res, 400, 'INVALID_SEASON', 'Vui lòng chọn mùa giải hợp lệ.');
  if (!Number.isInteger(shirtNumber) || shirtNumber < 1 || shirtNumber > 99) return errorResponse(res, 400, 'INVALID_SHIRT_NUMBER', 'Số áo phải là số nguyên từ 1 đến 99.');
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      // Updating the season also prevents a concurrent close from racing this write.
      const season = await Season.findOneAndUpdate({ _id: seasonId, teamId: req.teamId, status: { $in: ['PLANNED', 'ACTIVE'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) {
        const error = new Error('Mùa giải không tồn tại hoặc đã đóng.');
        error.status = 409; error.code = 'SEASON_UNAVAILABLE'; throw error;
      }
      const fields = Object.fromEntries(editablePlayerFields.filter((key) => Object.hasOwn(req.body, key)).map((key) => [key, req.body[key]]));
      const player = new Player({ ...fields, teamId: req.teamId });
      await player.save({ session });
      const registration = new SeasonRegistration({ teamId: season.teamId, seasonId: season._id, playerId: player._id, shirtNumber, status: 'ACTIVE', joinedOn: season.startDate });
      await registration.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_PLAYER', entityType: 'PLAYER', entityId: player._id, changedFields: { fullName: player.fullName, seasonId: season._id, shirtNumber } }).save({ session });
      result = { player: player.toObject(), registration: registration.toObject() };
    });
    return res.status(201).json(result);
  } catch (error) {
    if (error.code === 11000) return errorResponse(res, 409, 'SHIRT_NUMBER_TAKEN', 'Số áo đã được sử dụng trong mùa giải.');
    if (error.name === 'ValidationError' || error.name === 'CastError') return errorResponse(res, 400, 'VALIDATION_ERROR', error.message);
    return next(error);
  } finally { await session.endSession(); }
});
router.post('/:id/registrations', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { seasonId, shirtNumber, joinedOn, leftOn } = req.body || {};
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(seasonId) || !Number.isInteger(shirtNumber) || shirtNumber < 1 || shirtNumber > 99) return errorResponse(res, 400, 'VALIDATION_ERROR', 'Cầu thủ, mùa giải hoặc số áo không hợp lệ.');
  const session = await mongoose.startSession();
  try {
    let registration;
    await session.withTransaction(async () => {
      const season = await Season.findOneAndUpdate({ _id: seasonId, teamId: req.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) { const error = new Error('Mùa giải không tồn tại hoặc đã đóng.'); error.status = 409; throw error; }
      await requireTeamPlayer(req.params.id, req.teamId, session);
      if (!await Player.exists({ _id: req.params.id, archivedAt: null }).session(session)) { const error = new Error('Cầu thủ không tồn tại hoặc đã lưu trữ.'); error.status = 404; throw error; }
      const start = joinedOn ? new Date(joinedOn) : season.startDate, end = leftOn ? new Date(leftOn) : null;
      if (!Number.isFinite(+start) || start < season.startDate || start > season.endDate || (end && (!Number.isFinite(+end) || end < start || end > season.endDate))) { const error = new Error('Ngày tham gia hoặc ngày rời đội không hợp lệ.'); error.status = 400; throw error; }
      const entry = new SeasonRegistration({ teamId: season.teamId, seasonId, playerId: req.params.id, shirtNumber, joinedOn: start, leftOn: end });
      await entry.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'REGISTER_PLAYER', entityType: 'PLAYER', entityId: entry.playerId, changedFields: { seasonId, shirtNumber, joinedOn: start, leftOn: end } }).save({ session });
      registration = entry.toObject();
    });
    return res.status(201).json({ registration });
  } catch (error) { if (error.code === 11000) return errorResponse(res, 409, 'DUPLICATE_REGISTRATION', 'Cầu thủ đã đăng ký hoặc số áo đã được sử dụng trong mùa giải.'); return next(error); }
  finally { await session.endSession(); }
});

router.put('/:id', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { seasonId, profile, registration, profileRevision } = req.body || {};
  if (!mongoose.isValidObjectId(req.params.id) || !profile || typeof profile !== 'object' || Array.isArray(profile)) return errorResponse(res, 400, 'VALIDATION_ERROR', 'Hồ sơ không hợp lệ.');
  if (!Number.isInteger(profileRevision) || profileRevision < 0 || (registration && (!Number.isInteger(registration.registrationRevision) || registration.registrationRevision < 0))) return errorResponse(res, 400, 'VALIDATION_ERROR', 'Thiếu phiên bản hồ sơ hoặc đăng ký.');
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      await requireTeamPlayer(req.params.id, req.teamId, session);
      const player = await Player.findOne({ _id: req.params.id, archivedAt: null }).session(session);
      if (!player) { const e = new Error('Không tìm thấy cầu thủ.'); e.status = 404; throw e; }
      if ((player.profileRevision ?? 0) !== profileRevision) { const e = new Error('Hồ sơ đã được thay đổi. Hãy tải lại trang trước khi lưu.'); e.status = 409; e.code = 'PROFILE_VERSION_CONFLICT'; throw e; }
      let updatedRegistration = null;
      if (registration) {
        if (!mongoose.isValidObjectId(seasonId) || !Number.isInteger(registration.shirtNumber) || registration.shirtNumber < 1 || registration.shirtNumber > 99 || !['ACTIVE', 'ON_LOAN', 'LEFT'].includes(registration.status)) { const e = new Error('Thông tin đăng ký không hợp lệ.'); e.status = 400; throw e; }
        const season = await Season.findOneAndUpdate({ _id: seasonId, teamId: req.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
        if (!season) { const e = new Error('Mùa giải đã đóng hoặc không tồn tại.'); e.status = 409; throw e; }
        updatedRegistration = await SeasonRegistration.findOne({ playerId: player._id, seasonId, teamId: season.teamId }).session(session);
        if (!updatedRegistration) { const e = new Error('Không tìm thấy đăng ký mùa giải.'); e.status = 404; throw e; }
        if ((updatedRegistration.registrationRevision ?? 0) !== registration.registrationRevision) { const e = new Error('Đăng ký mùa giải đã thay đổi. Hãy tải lại trang trước khi lưu.'); e.status = 409; e.code = 'REGISTRATION_VERSION_CONFLICT'; throw e; }
        const start = Object.hasOwn(registration, 'joinedOn') ? new Date(registration.joinedOn) : updatedRegistration.joinedOn;
        const end = Object.hasOwn(registration, 'leftOn') ? (registration.leftOn ? new Date(registration.leftOn) : null) : updatedRegistration.leftOn;
        if (!start || !Number.isFinite(+start) || start < season.startDate || start > season.endDate || (end && (!Number.isFinite(+end) || end < start || end > season.endDate))) { const e = new Error('Ngày tham gia hoặc ngày rời đội không hợp lệ.'); e.status = 400; throw e; }
        updatedRegistration.shirtNumber = registration.shirtNumber; updatedRegistration.status = registration.status; updatedRegistration.joinedOn = start; updatedRegistration.leftOn = end; updatedRegistration.registrationRevision = registration.registrationRevision + 1; await updatedRegistration.save({ session });
        if (registration.status === 'LEFT') {
          const accounts = await TeamMembership.find({ teamId: req.teamId, playerId: player._id, status: 'ACTIVE' }).session(session);
          for (const account of accounts) { account.status = 'LOCKED'; account.version = (account.version || 0) + 1; await account.save({ session }); }
        }
      }
      for (const field of editablePlayerFields) if (Object.hasOwn(profile, field)) player[field] = profile[field];
      player.profileRevision = profileRevision + 1;
      await player.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_PLAYER', entityType: 'PLAYER', entityId: player._id, changedFields: { fields: Object.keys(profile), registration: Boolean(registration) } }).save({ session });
      result = { player: player.toObject(), registration: updatedRegistration?.toObject() || null };
    });
    return res.json(result);
  } catch (error) {
    if (error.code === 11000) return errorResponse(res, 409, 'SHIRT_NUMBER_TAKEN', 'Số áo đã được sử dụng trong mùa giải.');
    if (error.name === 'ValidationError' || error.name === 'CastError') return errorResponse(res, 400, 'VALIDATION_ERROR', error.message);
    return next(error);
  } finally { await session.endSession(); }
});

router.post('/:id/avatar', requireRole('ADMIN', 'MANAGER'), (req, res, next) => avatarUpload(req, res, (error) => error ? errorResponse(res, 400, 'INVALID_IMAGE', 'Ảnh phải nhỏ hơn 5 MB.') : next()), async (req, res, next) => {
  let storedImage;
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !req.file) return errorResponse(res, 400, 'INVALID_IMAGE', 'Vui lòng chọn ảnh hợp lệ.');
    let buffer;
    try {
      const image = sharp(req.file.buffer, { failOn: 'error', limitInputPixels: 4096 * 4096 });
      const metadata = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 4096 || metadata.height > 4096 || (metadata.pages || 1) > 1) throw new Error('invalid image');
      buffer = await image.rotate().webp({ quality: 85 }).toBuffer();
    } catch { return errorResponse(res, 400, 'INVALID_IMAGE', 'Chỉ nhận ảnh JPG, PNG hoặc WebP hợp lệ, tối đa 4096 × 4096 pixel.'); }
    storedImage = await storeImage(buffer, 'avatars');
    const session = await mongoose.startSession(); let player;
    try { await session.withTransaction(async () => {
      await requireTeamPlayer(req.params.id, req.teamId, session);
      player = await Player.findOneAndUpdate({ _id: req.params.id, archivedAt: null }, { $set: { avatarUrl: storedImage.url, avatarPublicId: storedImage.publicId } }, { session, returnDocument: 'after' });
      if (!player) { const error = new Error('Không tìm thấy cầu thủ.'); error.status = 404; throw error; }
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_PLAYER_AVATAR', entityType: 'PLAYER', entityId: player._id }).save({ session });
    }); } finally { await session.endSession(); }
    return res.json({ player });
  } catch (error) { if (storedImage) await storedImage.cleanup().catch(() => {}); return next(error); }
});

router.post('/:id/archive', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id) || typeof req.body?.reason !== 'string' || req.body.reason.trim().length < 3) return errorResponse(res, 400, 'VALIDATION_ERROR', 'Cần nhập lý do lưu trữ.');
  const session = await mongoose.startSession();
  try {
    let player;
    await session.withTransaction(async () => {
      await requireTeamPlayer(req.params.id, req.teamId, session);
      player = await Player.findOneAndUpdate({ _id: req.params.id, archivedAt: null }, { $set: { archivedAt: new Date() } }, { session, returnDocument: 'after' });
      if (!player) { const e = new Error('Không tìm thấy cầu thủ đang hoạt động.'); e.status = 404; throw e; }
      const accounts = await TeamMembership.find({ teamId: req.teamId, playerId: player._id, status: 'ACTIVE' }).session(session);
      for (const account of accounts) { account.status = 'LOCKED'; account.version = (account.version || 0) + 1; await account.save({ session }); }
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'ARCHIVE_PLAYER', entityType: 'PLAYER', entityId: player._id, reason: req.body.reason.trim() }).save({ session });
    });
    return res.json({ player });
  } catch (error) { return next(error); } finally { await session.endSession(); }
});

router.put('/:id/ratings', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { seasonId, ratings, editRevision } = req.body || {};
  const fields = ['pace', 'shooting', 'passing', 'stamina', 'defending', 'tackling'];
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(seasonId) || !Number.isInteger(editRevision) || editRevision < 0 || !ratings || fields.some((k) => ratings[k] !== null && (!Number.isInteger(ratings[k]) || ratings[k] < 1 || ratings[k] > 99))) return errorResponse(res, 400, 'VALIDATION_ERROR', 'Chỉ số hoặc phiên bản không hợp lệ.');
  const session = await mongoose.startSession();
  try {
    let rating;
    await session.withTransaction(async () => {
      const season = await Season.findOneAndUpdate({ _id: seasonId, teamId: req.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season || !await SeasonRegistration.exists({ playerId: req.params.id, seasonId, teamId: season.teamId }).session(session) || !await Player.exists({ _id: req.params.id, archivedAt: null }).session(session)) { const e = new Error('Cầu thủ hoặc mùa giải không hợp lệ.'); e.status = 409; throw e; }
      rating = await PlayerRating.findOne({ playerId: req.params.id, seasonId }).session(session);
      if ((rating?.editRevision ?? 0) !== editRevision) { const e = new Error('Đánh giá đã thay đổi. Hãy tải lại trang.'); e.status = 409; e.code = 'RATING_VERSION_CONFLICT'; throw e; }
      rating = rating || new PlayerRating({ playerId: req.params.id, seasonId });
      rating.set({ ...Object.fromEntries(fields.map((k) => [k, ratings[k]])), evaluatedBy: req.user._id, evaluatedAt: new Date(), editRevision: editRevision + 1 });
      await rating.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_RATING', entityType: 'PLAYER', entityId: req.params.id, changedFields: { seasonId } }).save({ session });
    });
    return res.json({ rating });
  } catch (error) { return next(error); } finally { await session.endSession(); }
});
module.exports = router;
