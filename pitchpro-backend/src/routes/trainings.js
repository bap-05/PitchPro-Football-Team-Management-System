const { teamRecipients } = require('../services/teamMembers');
const express = require('express');
const mongoose = require('mongoose');
const { TrainingSession, Attendance, Season, SeasonRegistration, Player, Match, AuditLog, User } = require('../models');
const { enqueueNotification } = require('../services/notificationQueue');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const validId = (id) => mongoose.isValidObjectId(id);
const states = ['UNMARKED', 'PRESENT', 'LATE', 'EXCUSED', 'ABSENT'];
router.use(authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER'));

async function lockedSeason(id, teamId, session, activeOnly = false) {
  const season = await Season.findOneAndUpdate({ _id: id, teamId, status: activeOnly ? 'ACTIVE' : { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
  if (!season) throw fail(409, 'SEASON_UNAVAILABLE', 'Mùa giải không tồn tại hoặc không cho phép thao tác.');
  return season;
}
async function transaction(work) {
  const session = await mongoose.startSession();
  try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
  finally { await session.endSession(); }
}
async function audit(user, action, training, session, reason) {
  const season = await Season.findById(training.seasonId).session(session);
  await new AuditLog({ teamId: season.teamId, actorId: user._id, action, entityType: 'TRAINING', entityId: training._id, reason: reason || null }).save({ session });
}
async function notifyPlayers(training, action, session) {
  const season = await Season.findById(training.seasonId).session(session);
  const recipients = await teamRecipients(season.teamId, { role: 'PLAYER', playerId: { $in: training.participantIds } }, session);
  if (!recipients.length) return;
  const type = action === 'PUBLISH_TRAINING' ? 'TRAINING_PUBLISHED' : action === 'UPDATE_TRAINING' ? 'TRAINING_UPDATED' : 'TRAINING_CANCELLED';
  await enqueueNotification(session, { teamId: season.teamId, recipients, type, entityType: 'TRAINING', entityId: training._id, title: action === 'PUBLISH_TRAINING' ? `Lịch tập: ${training.title}` : action === 'UPDATE_TRAINING' ? `Buổi tập đã thay đổi: ${training.title}` : `Đã hủy buổi tập: ${training.title}`, content: training.venue });
}

router.post('/', async (req, res, next) => {
  try {
    const b = req.body || {}, start = new Date(b.startsAt), end = new Date(b.endsAt);
    if (!validId(b.seasonId) || typeof b.title !== 'string' || !b.title.trim() || typeof b.venue !== 'string' || !b.venue.trim() || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || !Array.isArray(b.participantIds) || !b.participantIds.length || b.participantIds.some((id) => !validId(id)) || new Set(b.participantIds).size !== b.participantIds.length) throw fail(400, 'VALIDATION_ERROR', 'Thông tin buổi tập hoặc danh sách cầu thủ không hợp lệ.');
    const training = await transaction(async (session) => {
      const season = await lockedSeason(b.seasonId, req.teamId, session);
      if (start < season.startDate || end > season.endDate) throw fail(400, 'OUTSIDE_SEASON', 'Thời gian buổi tập phải nằm trong mùa giải.');
      const regs = await SeasonRegistration.find({ seasonId: season._id, teamId: season.teamId, status: 'ACTIVE', playerId: { $in: b.participantIds } }).session(session).lean();
      const players = await Player.countDocuments({ _id: { $in: b.participantIds }, archivedAt: null }).session(session);
      if (regs.length !== b.participantIds.length || players !== b.participantIds.length) throw fail(400, 'INVALID_PARTICIPANTS', 'Cầu thủ phải còn hoạt động và đăng ký trong mùa giải.');
      const trainings = await TrainingSession.exists({ seasonId: season._id, status: { $ne: 'CANCELLED' }, startsAt: { $lt: end }, endsAt: { $gt: start } }).session(session);
      const matches = await Match.find({ seasonId: season._id, status: { $nin: ['CANCELLED', 'POSTPONED'] }, scheduledAt: { $lt: end } }).session(session).lean();
      const conflict = trainings || matches.some((m) => new Date(m.expectedEndsAt || +new Date(m.scheduledAt) + 7200000) > start);
      const reason = typeof b.conflictReason === 'string' ? b.conflictReason.trim() : '';
      if (conflict && reason.length < 3) throw fail(409, 'SCHEDULE_CONFLICT', 'Lịch bị trùng. Vui lòng nhập lý do xác nhận.');
      const item = new TrainingSession({ seasonId: season._id, title: b.title.trim(), objective: typeof b.objective === 'string' ? b.objective.trim() : null, startsAt: start, endsAt: end, venue: b.venue.trim(), participantIds: b.participantIds });
      await item.save({ session }); await audit(req.user, 'CREATE_TRAINING', item, session, reason); return item.toObject();
    });
    return res.status(201).json({ training });
  } catch (error) { return next(error); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const b = req.body || {}, start = new Date(b.startsAt), end = new Date(b.endsAt);
    if (!Number.isInteger(b.scheduleRevision) || b.scheduleRevision < 0) throw fail(400, 'VALIDATION_ERROR', 'Thiếu phiên bản buổi tập.');
    if (!validId(req.params.id) || typeof b.title !== 'string' || !b.title.trim() || typeof b.venue !== 'string' || !b.venue.trim() || !b.startsAt || !b.endsAt || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || !Array.isArray(b.participantIds) || !b.participantIds.length || b.participantIds.some((id) => !validId(id)) || new Set(b.participantIds.map(String)).size !== b.participantIds.length) throw fail(400, 'VALIDATION_ERROR', 'Thông tin buổi tập không hợp lệ.');
    const training = await transaction(async (session) => {
      const item = await TrainingSession.findById(req.params.id).session(session);
      if (!item) throw fail(404, 'NOT_FOUND', 'Không tìm thấy buổi tập.');
      const season = await lockedSeason(item.seasonId, req.teamId, session);
      if ((item.scheduleRevision ?? 0) !== b.scheduleRevision) throw fail(409, 'TRAINING_VERSION_CONFLICT', 'Buổi tập đã thay đổi. Hãy tải lại trang trước khi lưu.');
      if (!['DRAFT', 'PUBLISHED'].includes(item.status) || item.attendanceState !== 'OPEN') throw fail(409, 'TRAINING_LOCKED', 'Buổi tập không còn cho phép chỉnh sửa.');
      if (start < season.startDate || end > season.endDate) throw fail(400, 'OUTSIDE_SEASON', 'Thời gian buổi tập phải nằm trong mùa giải.');
      const regs = await SeasonRegistration.countDocuments({ seasonId: season._id, teamId: season.teamId, status: 'ACTIVE', playerId: { $in: b.participantIds } }).session(session);
      const count = await Player.countDocuments({ _id: { $in: b.participantIds }, archivedAt: null }).session(session);
      if (regs !== b.participantIds.length || count !== b.participantIds.length) throw fail(400, 'INVALID_PARTICIPANTS', 'Cầu thủ phải đang đăng ký trong mùa giải.');
      const removed = item.participantIds.filter((id) => !b.participantIds.includes(String(id)));
      if (removed.length && await Attendance.exists({ trainingSessionId: item._id, playerId: { $in: removed }, status: { $ne: 'UNMARKED' } }).session(session)) throw fail(409, 'ATTENDANCE_EXISTS', 'Không thể bỏ cầu thủ đã được điểm danh.');
      const conflictTraining = await TrainingSession.exists({ _id: { $ne: item._id }, seasonId: season._id, status: { $ne: 'CANCELLED' }, startsAt: { $lt: end }, endsAt: { $gt: start } }).session(session);
      const matches = await Match.find({ seasonId: season._id, status: { $nin: ['CANCELLED', 'POSTPONED'] }, scheduledAt: { $lt: end } }).session(session).lean();
      const conflict = conflictTraining || matches.some((m) => new Date(m.expectedEndsAt || +new Date(m.scheduledAt) + 7200000) > start);
      const reason = typeof b.conflictReason === 'string' ? b.conflictReason.trim() : '';
      if (conflict && reason.length < 3) throw fail(409, 'SCHEDULE_CONFLICT', 'Lịch bị trùng. Vui lòng nhập lý do xác nhận.');
      const oldParticipants = item.participantIds.map(String);
      if (oldParticipants.slice().sort().join(',') !== b.participantIds.slice().sort().join(',')) item.attendanceVersion = (item.attendanceVersion ?? 0) + 1;
      const changed = +item.startsAt !== +start || +item.endsAt !== +end || item.venue !== b.venue.trim() || oldParticipants.slice().sort().join(',') !== b.participantIds.slice().sort().join(',');
      item.set({ title: b.title.trim(), objective: typeof b.objective === 'string' ? b.objective.trim() : null, startsAt: start, endsAt: end, venue: b.venue.trim(), participantIds: b.participantIds });
      item.scheduleRevision = b.scheduleRevision + 1;
      await item.save({ session });
      await audit(req.user, 'UPDATE_TRAINING', item, session, reason);
      if (removed.length) await Attendance.deleteMany({ trainingSessionId: item._id, playerId: { $in: removed }, status: 'UNMARKED' }).session(session);
      if (changed && item.status === 'PUBLISHED') {
        const recipients = await teamRecipients(req.teamId, { role: 'PLAYER', playerId: { $in: [...oldParticipants, ...b.participantIds] } }, session);
        await enqueueNotification(session, { teamId: req.teamId, recipients, type: 'TRAINING_UPDATED', entityType: 'TRAINING', entityId: item._id, title: `Buổi tập đã thay đổi: ${item.title}`, content: item.venue });
      }
      return item.toObject();
    });
    return res.json({ training });
  } catch (error) { return next(error); }
});

router.post('/:id/status', async (req, res, next) => {
  try {
    if (!validId(req.params.id)) throw fail(404, 'NOT_FOUND', 'Không tìm thấy buổi tập.');
    const { status, reason } = req.body || {};
    if (!['PUBLISHED', 'COMPLETED', 'CANCELLED'].includes(status) || (status === 'CANCELLED' && (typeof reason !== 'string' || reason.trim().length < 3))) throw fail(400, 'VALIDATION_ERROR', 'Trạng thái hoặc lý do không hợp lệ.');
    const training = await transaction(async (session) => {
      const item = await TrainingSession.findById(req.params.id).session(session);
      if (!item) throw fail(404, 'NOT_FOUND', 'Không tìm thấy buổi tập.');
      await lockedSeason(item.seasonId, req.teamId, session, status === 'COMPLETED');
      if (!({ DRAFT: ['PUBLISHED', 'CANCELLED'], PUBLISHED: ['COMPLETED', 'CANCELLED'] }[item.status] || []).includes(status)) throw fail(409, 'INVALID_TRANSITION', 'Không thể chuyển trạng thái buổi tập.');
      const previousStatus = item.status;
      item.status = status; item.scheduleRevision = (item.scheduleRevision ?? 0) + 1; await item.save({ session });
      const action = status === 'PUBLISHED' ? 'PUBLISH_TRAINING' : status === 'CANCELLED' ? 'CANCEL_TRAINING' : 'COMPLETE_TRAINING';
      await audit(req.user, action, item, session, reason); if (status === 'PUBLISHED' || (status === 'CANCELLED' && previousStatus === 'PUBLISHED')) await notifyPlayers(item, action, session);
      return item.toObject();
    });
    return res.json({ training });
  } catch (error) { return next(error); }
});

router.put('/:id/attendance', async (req, res, next) => {
  try {
    if (!Number.isInteger(req.body?.attendanceVersion) || req.body.attendanceVersion < 0) throw fail(400, 'VALIDATION_ERROR', 'Thiếu phiên bản điểm danh.');
    if (!validId(req.params.id) || !req.body || typeof req.body.attendance !== 'object' || Array.isArray(req.body.attendance) || req.body.attendance === null || (req.body.finalize !== undefined && typeof req.body.finalize !== 'boolean')) throw fail(400, 'VALIDATION_ERROR', 'Dữ liệu điểm danh không hợp lệ.');
    const { training, attendances } = await transaction(async (session) => {
      const item = await TrainingSession.findById(req.params.id).session(session); if (!item) throw fail(404, 'NOT_FOUND', 'Không tìm thấy buổi tập.');
      await lockedSeason(item.seasonId, req.teamId, session);
      if (item.status === 'CANCELLED' || item.attendanceState !== 'OPEN') throw fail(409, 'ATTENDANCE_LOCKED', 'Không thể sửa điểm danh.');
      if ((item.attendanceVersion ?? 0) !== req.body.attendanceVersion) throw fail(409, 'ATTENDANCE_VERSION_CONFLICT', 'Điểm danh đã được thay đổi. Hãy tải lại trang để xem bản mới trước khi lưu.');
      const entries = Object.entries(req.body.attendance), participantIds = new Set(item.participantIds.map(String));
      if (entries.length !== participantIds.size || entries.some(([id, value]) => !participantIds.has(id) || !value || !states.includes(value.status) || (value.note != null && (typeof value.note !== 'string' || value.note.length > 500)))) throw fail(400, 'INVALID_ATTENDANCE', 'Điểm danh phải có trạng thái hợp lệ cho từng người tham gia.');
      if (req.body.finalize && (item.status !== 'COMPLETED' || entries.some(([, value]) => value.status === 'UNMARKED'))) throw fail(409, 'ATTENDANCE_INCOMPLETE', 'Chỉ chốt buổi đã hoàn tất và điểm danh đầy đủ.');
      for (const [playerId, value] of entries) await Attendance.findOneAndUpdate({ trainingSessionId: item._id, playerId }, { $set: { status: value.status, note: value.note?.trim() || null, markedBy: req.user._id } }, { upsert: true, session, runValidators: true });
      item.attendanceVersion = (item.attendanceVersion ?? 0) + 1;
      if (req.body.finalize) item.attendanceState = 'FINALIZED';
      await item.save({ session });
      await audit(req.user, req.body.finalize ? 'FINALIZE_ATTENDANCE' : 'SAVE_ATTENDANCE', item, session);
      const attendances = await Attendance.find({ trainingSessionId: item._id }).session(session).lean(); return { training: item.toObject(), attendances };
    });
    return res.json({ training, attendances });
  } catch (error) { return next(error); }
});

router.post('/:id/attendance/reopen', async (req, res, next) => {
  try {
    if (!validId(req.params.id) || typeof req.body?.reason !== 'string' || req.body.reason.trim().length < 3) throw fail(400, 'VALIDATION_ERROR', 'Cần nhập lý do mở lại điểm danh.');
    const training = await transaction(async (session) => {
      const item = await TrainingSession.findById(req.params.id).session(session); if (!item) throw fail(404, 'NOT_FOUND', 'Không tìm thấy buổi tập.');
      await lockedSeason(item.seasonId, req.teamId, session, true);
      if (item.status !== 'COMPLETED' || item.attendanceState !== 'FINALIZED') throw fail(409, 'INVALID_TRANSITION', 'Không thể mở lại điểm danh.');
      item.attendanceState = 'OPEN'; item.attendanceVersion = (item.attendanceVersion ?? 0) + 1; await item.save({ session }); await audit(req.user, 'REOPEN_ATTENDANCE', item, session, req.body.reason.trim()); return item.toObject();
    });
    return res.json({ training });
  } catch (error) { return next(error); }
});
module.exports = router;
