const { teamRecipients } = require('../services/teamMembers');
const express = require('express');
const mongoose = require('mongoose');
const { Match, Season, Team, Player, SeasonRegistration, Suspension, Lineup, AuditLog, User } = require('../models');
const { registrationIsValidOn } = require('../services/registrationEligibility');
const { enqueueNotification } = require('../services/notificationQueue');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
const positions = new Set(['GK','CB','LB','RB','LWB','RWB','DM','CM','AM','LW','RW','ST']);
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
router.use(authenticate, requireReadyUser);

router.get('/:matchId/lineup', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.matchId)) throw fail(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.');
    const match = await Match.findOne({ _id: req.params.matchId, teamId: req.teamId }).lean();
    if (!match || (req.user.role === 'PLAYER' && match.publicationState !== 'PUBLISHED')) throw fail(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.');
    const lineup = await Lineup.findOne({ matchId: match._id, ...(req.user.role === 'PLAYER' ? { status: 'PUBLISHED' } : {}) }).lean();
    return res.json({ lineup });
  } catch (error) { return next(error); }
});

router.put('/:matchId/lineup', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { formation, starters, substitutes, publish = false, editVersion } = req.body || {};
  if (!Number.isInteger(editVersion) || editVersion < 0) return next(fail(400, 'VALIDATION_ERROR', 'Thiếu phiên bản đội hình.'));
  if (!mongoose.isValidObjectId(req.params.matchId)) return next(fail(404, 'NOT_FOUND', 'Không tìm thấy trận đấu.'));
  if (typeof formation !== 'string' || !/^\d(?:-\d){1,4}$/.test(formation) || !Array.isArray(starters) || !Array.isArray(substitutes) || typeof publish !== 'boolean') return next(fail(400, 'INVALID_LINEUP', 'Dữ liệu đội hình không hợp lệ.'));
  const members = [...starters, ...substitutes];
  if (starters.length > 11 || members.some((p) => !p || !mongoose.isValidObjectId(p.playerId) || !positions.has(p.position))) return next(fail(400, 'INVALID_LINEUP', 'Vị trí hoặc cầu thủ không hợp lệ.'));
  if (new Set(members.map((p) => String(p.playerId))).size !== members.length) return next(fail(400, 'DUPLICATE_PLAYER', 'Một cầu thủ không thể xuất hiện nhiều lần.'));
  const benchSlots = substitutes.filter((p) => p.benchSlot != null).map((p) => p.benchSlot);
  if (benchSlots.some((slot) => !Number.isInteger(slot) || slot < 0) || new Set(benchSlots).size !== benchSlots.length) return next(fail(400, 'INVALID_BENCH_SLOT', 'Ô dự bị không hợp lệ.'));
  if (starters.some((p) => !Number.isFinite(p.x) || p.x < 0 || p.x > 100 || !Number.isFinite(p.y) || p.y < 0 || p.y > 100)) return next(fail(400, 'INVALID_POSITION', 'Tọa độ phải nằm trong khoảng 0–100.'));
  if (publish && (starters.length !== 11 || starters.filter((p) => p.position === 'GK').length !== 1)) return next(fail(400, 'INVALID_STARTERS', 'Cần 11 cầu thủ đá chính và đúng một thủ môn để công bố.'));
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const match = await Match.findOneAndUpdate({ _id: req.params.matchId, teamId: req.teamId, status: 'SCHEDULED' }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!match) throw fail(409, 'MATCH_UNAVAILABLE', 'Trận đấu không tồn tại hoặc không còn cho phép chỉnh đội hình.');
      const season = await Season.findOneAndUpdate({ _id: match.seasonId, teamId: match.teamId, status: { $in: ['PLANNED', 'ACTIVE'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
      if (!season) throw fail(409, 'SEASON_UNAVAILABLE', 'Mùa giải không tồn tại hoặc đã đóng.');
      if (benchSlots.some((slot) => slot >= match.maxSubstitutes)) throw fail(400, 'INVALID_BENCH_SLOT', 'Ô dự bị vượt quá giới hạn trận đấu.');
      if (substitutes.length > match.maxSubstitutes) throw fail(400, 'TOO_MANY_SUBSTITUTES', 'Vượt quá số cầu thủ dự bị cho phép.');
      const ids = members.map((p) => p.playerId);
      const players = await Player.find({ _id: { $in: ids }, archivedAt: null }).session(session).lean();
      const registrations = await SeasonRegistration.find({ seasonId: season._id, teamId: match.teamId, playerId: { $in: ids }, status: 'ACTIVE' }).session(session).lean();
      const team = await Team.findById(match.teamId).session(session).lean();
      if (registrations.some((r) => !registrationIsValidOn(r, match.scheduledAt, team?.timezone))) throw fail(400, 'PLAYER_INELIGIBLE', 'Có cầu thủ không đủ điều kiện đăng ký vào ngày trận.');
      const suspensions = await Suspension.find({ seasonId: season._id, playerId: { $in: ids }, status: 'ACTIVE', matchIds: match._id }).session(session).lean();
      if (players.length !== ids.length || registrations.length !== ids.length || players.some((p) => p.fitnessStatus !== 'FIT') || suspensions.length) throw fail(400, 'PLAYER_INELIGIBLE', 'Có cầu thủ chưa đăng ký, bị lưu trữ, chấn thương hoặc treo giò.');
      const regs = new Map(registrations.map((r) => [String(r.playerId), r]));
      const mapMember = (p) => ({ playerId: p.playerId, shirtNumber: regs.get(String(p.playerId)).shirtNumber, position: p.position });
      const old = await Lineup.findOne({ matchId: match._id }).session(session);
      if ((old?.editVersion ?? 0) !== editVersion) throw fail(409, 'LINEUP_VERSION_CONFLICT', 'Đội hình đã được thay đổi. Hãy tải lại trang để xem bản mới trước khi lưu.');
      const data = { formation, starters: starters.map((p) => ({ ...mapMember(p), x: p.x, y: p.y })), substitutes: substitutes.map((p) => ({ ...mapMember(p), ...(p.benchSlot != null ? { benchSlot: p.benchSlot } : {}) })), status: publish ? 'PUBLISHED' : 'DRAFT', publishedAt: publish ? new Date() : null, eligibilityCheckedAt: new Date() };
      const lineup = old || new Lineup({ matchId: match._id });
      const firstPublish = publish && (!old || old.status !== 'PUBLISHED');
      const changedPublished = publish && old?.status === 'PUBLISHED' && JSON.stringify({ formation: old.formation, starters: old.starters.map((p) => ({ playerId: String(p.playerId), shirtNumber: p.shirtNumber, position: p.position, x: p.x, y: p.y })), substitutes: old.substitutes.map((p) => ({ playerId: String(p.playerId), shirtNumber: p.shirtNumber, position: p.position, benchSlot: p.benchSlot ?? null })) }) !== JSON.stringify({ formation: data.formation, starters: data.starters.map((p) => ({ ...p, playerId: String(p.playerId) })), substitutes: data.substitutes.map((p) => ({ ...p, playerId: String(p.playerId), benchSlot: p.benchSlot ?? null })) });
      lineup.set(data);
      lineup.editVersion = editVersion + 1;
      await lineup.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: publish ? 'PUBLISH_LINEUP' : 'SAVE_LINEUP_DRAFT', entityType: 'LINEUP', entityId: lineup._id, changedFields: { matchId: match._id, formation } }).save({ session });
      if (firstPublish || changedPublished) {
        const recipients = await teamRecipients(req.teamId, { role: 'PLAYER', playerId: { $ne: null } }, session);
        await enqueueNotification(session, { teamId: req.teamId, recipients, type: 'LINEUP_PUBLISHED', entityType: 'MATCH', entityId: match._id, title: `Đội hình trận gặp ${match.opponent} ${firstPublish ? 'đã công bố' : 'đã cập nhật'}`, content: `Sơ đồ ${formation}` });
      }
      result = lineup.toObject();
    });
    return res.json({ lineup: result });
  } catch (error) { return next(error); }
  finally { await session.endSession(); }
});
module.exports = router;
