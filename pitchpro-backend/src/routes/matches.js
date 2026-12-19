const { teamRecipients } = require('../services/teamMembers');
﻿const express = require('express');
const mongoose = require('mongoose');
const { Match, Season, TrainingSession, AuditLog, User } = require('../models');
const { enqueueNotification } = require('../services/notificationQueue');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
router.use(authenticate, requireReadyUser);

router.get('/', async (req, res, next) => {
  try {
    const { seasonId } = req.query;
    if (typeof seasonId !== 'string' || !mongoose.isValidObjectId(seasonId)) throw fail(400, 'INVALID_SEASON', 'Vui lòng chọn mùa giải hợp lệ.');
    const season = await Season.findOne({ _id: seasonId, teamId: req.teamId }).lean();
    if (!season) throw fail(404, 'NOT_FOUND', 'Không tìm thấy mùa giải.');
    const matches = await Match.find({ teamId: season.teamId, seasonId, ...(req.user.role === 'PLAYER' ? { publicationState: 'PUBLISHED' } : {}) }).sort({ scheduledAt: -1 }).lean();
    if (req.user.role === 'PLAYER') matches.forEach((match) => {
      if (match.resultState !== 'CONFIRMED') { match.scoreFor = null; match.scoreAgainst = null; match.actualDurationSeconds = null; match.confirmedBy = null; }
    });
    return res.json({ matches });
  } catch (error) { return next(error); }
});

router.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const body = req.body || {};
  if (!mongoose.isValidObjectId(body.seasonId) || typeof body.opponent !== 'string' || !body.opponent.trim() || typeof body.competition !== 'string' || !body.competition.trim() || typeof body.venue !== 'string' || !body.venue.trim()) return next(fail(400, 'VALIDATION_ERROR', 'Vui lòng nhập mùa giải, đối thủ, giải đấu và địa điểm hợp lệ.'));
  const start = new Date(body.scheduledAt);
  const end = new Date(body.expectedEndsAt);
  if (!body.scheduledAt || !body.expectedEndsAt || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return next(fail(400, 'INVALID_TIME', 'Thời gian trận đấu không hợp lệ.'));
  if (!['HOME','AWAY','NEUTRAL'].includes(body.venueType) || !Number.isInteger(body.maxSubstitutes) || body.maxSubstitutes < 1 || body.maxSubstitutes > 15 || !Number.isInteger(body.maxSubstitutions) || body.maxSubstitutions < 1 || body.maxSubstitutions > 11 || !Number.isInteger(body.regulationMinutes) || body.regulationMinutes < 1 || body.regulationMinutes > 180) return next(fail(400, 'VALIDATION_ERROR', 'Cấu hình trận đấu không hợp lệ.'));
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const season = await Season.findOneAndUpdate({ _id: body.seasonId, teamId: req.teamId, status: { $in: ['ACTIVE','PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) throw fail(409, 'SEASON_UNAVAILABLE', 'Mùa giải không tồn tại hoặc đã đóng.');
      if (start < season.startDate || end > season.endDate) throw fail(400, 'OUTSIDE_SEASON', 'Thời gian trận đấu phải nằm trong mùa giải.');
      const matches = await Match.find({ seasonId: season._id, status: { $nin: ['CANCELLED', 'POSTPONED'] }, scheduledAt: { $lt: end } }).session(session).lean();
      const matchConflict = matches.some((m) => new Date(m.expectedEndsAt || new Date(m.scheduledAt).getTime() + 2 * 60 * 60 * 1000) > start);
      const trainingConflict = await TrainingSession.exists({ seasonId: season._id, status: { $ne: 'CANCELLED' }, startsAt: { $lt: end }, endsAt: { $gt: start } }).session(session);
      const reason = typeof body.conflictReason === 'string' ? body.conflictReason.trim() : '';
      if ((matchConflict || trainingConflict) && reason.length < 3) throw fail(409, 'SCHEDULE_CONFLICT', 'Lịch bị trùng. Vui lòng cung cấp lý do xác nhận.');
      const match = new Match({ teamId: season.teamId, seasonId: season._id, opponent: body.opponent.trim(), competition: body.competition.trim(), scheduledAt: start, expectedEndsAt: end, venue: body.venue.trim(), venueType: body.venueType, regulationMinutes: body.regulationMinutes, maxSubstitutes: body.maxSubstitutes, maxSubstitutions: body.maxSubstitutions, status: 'SCHEDULED', publicationState: 'DRAFT' });
      await match.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_MATCH', entityType: 'MATCH', entityId: match._id, changedFields: { opponent: match.opponent, scheduledAt: start }, reason: reason || null }).save({ session });
      created = match.toObject();
    });
    return res.status(201).json({ match: created });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});

router.put('/:matchId/schedule', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const b = req.body || {}, start = new Date(b.scheduledAt), end = new Date(b.expectedEndsAt);
  if (!Number.isInteger(b.scheduleRevision) || b.scheduleRevision < 0) return next(fail(400, 'VALIDATION_ERROR', 'Thiếu phiên bản lịch trận.'));
  if (!mongoose.isValidObjectId(req.params.matchId) || !b.scheduledAt || !b.expectedEndsAt || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || typeof b.venue !== 'string' || !b.venue.trim() || typeof b.reason !== 'string' || b.reason.trim().length < 3) return next(fail(400, 'VALIDATION_ERROR', 'Vui lòng nhập lịch, địa điểm và lý do hợp lệ.'));
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const match = await Match.findOne({ _id: req.params.matchId, teamId: req.teamId }).session(session);
      if (!match || !['SCHEDULED', 'POSTPONED'].includes(match.status)) throw fail(409, 'MATCH_UNAVAILABLE', 'Trận đấu không thể đổi lịch.');
      if ((match.scheduleRevision ?? 0) !== b.scheduleRevision) throw fail(409, 'MATCH_SCHEDULE_VERSION_CONFLICT', 'Lịch trận đã thay đổi. Hãy tải lại trang trước khi lưu.');
      const season = await Season.findOneAndUpdate({ _id: match.seasonId, teamId: match.teamId, status: { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) throw fail(409, 'SEASON_UNAVAILABLE', 'Mùa giải không cho phép thao tác.');
      if (start < season.startDate || end > season.endDate) throw fail(400, 'OUTSIDE_SEASON', 'Thời gian trận đấu phải nằm trong mùa giải.');
      const matches = await Match.find({ _id: { $ne: match._id }, seasonId: season._id, status: { $nin: ['CANCELLED', 'POSTPONED'] }, scheduledAt: { $lt: end } }).session(session).lean();
      const training = await TrainingSession.exists({ seasonId: season._id, status: { $ne: 'CANCELLED' }, startsAt: { $lt: end }, endsAt: { $gt: start } }).session(session);
      if ((training || matches.some((m) => new Date(m.expectedEndsAt || +new Date(m.scheduledAt) + 7200000) > start)) && !(typeof b.conflictReason === 'string' && b.conflictReason.trim().length >= 3)) throw fail(409, 'SCHEDULE_CONFLICT', 'Lịch bị trùng. Vui lòng nhập lý do xác nhận trùng lịch.');
      const previous = { scheduledAt: match.scheduledAt, expectedEndsAt: match.expectedEndsAt, venue: match.venue, status: match.status };
      match.set({ scheduledAt: start, expectedEndsAt: end, venue: b.venue.trim(), status: 'SCHEDULED' });
      match.scheduleRevision = b.scheduleRevision + 1;
      await match.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'RESCHEDULE_MATCH', entityType: 'MATCH', entityId: match._id, reason: b.reason.trim(), changedFields: { previous, scheduledAt: start, expectedEndsAt: end, venue: match.venue, conflictReason: b.conflictReason || null } }).save({ session });
      if (match.publicationState === 'PUBLISHED') {
        const recipients = await teamRecipients(req.teamId, { role: 'PLAYER', playerId: { $ne: null } }, session);
        await enqueueNotification(session, { teamId: req.teamId, recipients, type: 'MATCH_RESCHEDULED', entityType: 'MATCH', entityId: match._id, title: `Đổi lịch trận gặp ${match.opponent}`, content: match.venue });
      }
      result = match.toObject();
    });
    return res.json({ match: result });
  } catch (error) { return next(error); } finally { await session.endSession(); }
});

router.post('/:matchId/publish', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.matchId)) return next(fail(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.'));
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const match = await Match.findOne({ _id: req.params.matchId, teamId: req.teamId }).session(session);
      if (!match) throw fail(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.');
      const season = await Season.findOneAndUpdate({ _id: match.seasonId, teamId: match.teamId, status: { $in: ['ACTIVE','PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) throw fail(409, 'SEASON_UNAVAILABLE', 'Mùa giải không tồn tại hoặc đã đóng.');
      if (match.publicationState === 'PUBLISHED') throw fail(409, 'ALREADY_PUBLISHED', 'Lịch trận đã được công bố.');
      if (match.status !== 'SCHEDULED') throw fail(409, 'MATCH_UNAVAILABLE', 'Chỉ có thể công bố trận đang lên lịch.');
      match.publicationState = 'PUBLISHED';
      match.publishedAt = new Date();
      await match.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'PUBLISH_MATCH', entityType: 'MATCH', entityId: match._id, changedFields: { publicationState: 'PUBLISHED' } }).save({ session });
      const users = await teamRecipients(req.teamId, { role: 'PLAYER', playerId: { $ne: null } }, session);
      await enqueueNotification(session, { teamId: req.teamId, recipients: users, type: 'MATCH_PUBLISHED', entityType: 'MATCH', entityId: match._id, title: `Công bố lịch đấu: gặp ${match.opponent}`, content: 'Xem chi tiết thời gian và địa điểm trong mục Trận đấu.' });
      result = match.toObject();
    });
    return res.json({ match: result });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});
module.exports = router;
