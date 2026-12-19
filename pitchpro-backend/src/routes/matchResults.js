const { teamRecipients } = require('../services/teamMembers');
const express = require('express');
const mongoose = require('mongoose');
const { Match, Lineup, Season, Team, Player, SeasonRegistration, Suspension, MatchEvent, PlayerMatchStat, AuditLog, User, Notification } = require('../models');
const { registrationIsValidOn } = require('../services/registrationEligibility');
const { enqueueNotification } = require('../services/notificationQueue');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
const staff = [authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER')];
const fail = (status, message) => Object.assign(new Error(message), { status });
async function transaction(work) { const session = await mongoose.startSession(); try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; } finally { await session.endSession(); } }
async function lockedMatch(id, teamId, session, activeOnly = false) {
  if (!mongoose.isValidObjectId(id)) throw fail(404, 'Không tìm thấy trận đấu.');
  const match = await Match.findOne({ _id: id, teamId }).session(session); if (!match) throw fail(404, 'Không tìm thấy trận đấu.');
  const season = await Season.findOneAndUpdate({ _id: match.seasonId, teamId: match.teamId, status: activeOnly ? 'ACTIVE' : { $in: ['ACTIVE', 'PLANNED'] } }, { $inc: { version: 1 } }, { session, returnDocument: 'after' });
  if (!season) throw fail(409, 'Mùa giải không cho phép thao tác.'); return match;
}
async function audit(user, action, match, session, reason) { await new AuditLog({ teamId: match.teamId, actorId: user._id, action, entityType: 'MATCH', entityId: match._id, reason: reason || null }).save({ session }); }

router.post('/:id/status', ...staff, async (req, res, next) => {
  try {
    const { status, reason } = req.body || {};
    if (!['IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'POSTPONED'].includes(status) || (['CANCELLED', 'POSTPONED'].includes(status) && (typeof reason !== 'string' || reason.trim().length < 3))) throw fail(400, 'Trạng thái hoặc lý do không hợp lệ.');
    const match = await transaction(async (session) => {
      const item = await lockedMatch(req.params.id, req.teamId, session, status === 'IN_PROGRESS');
      const allowed = { SCHEDULED: ['IN_PROGRESS', 'CANCELLED', 'POSTPONED'], IN_PROGRESS: ['COMPLETED', 'CANCELLED'], POSTPONED: ['CANCELLED'] };
      if (!(allowed[item.status] || []).includes(status)) throw fail(409, 'Không thể chuyển trạng thái trận đấu.');
      if (status === 'IN_PROGRESS') {
        const lineup = await Lineup.findOne({ matchId: item._id, status: 'PUBLISHED' }).session(session);
        if (item.publicationState !== 'PUBLISHED' || !lineup || lineup.starters.length !== 11 || lineup.starters.filter((p) => p.position === 'GK').length !== 1) throw fail(409, 'Cần công bố lịch và đội hình hợp lệ trước khi bắt đầu.');
        const ids = [...lineup.starters, ...lineup.substitutes].map((p) => p.playerId);
        if (new Set(ids.map(String)).size !== ids.length) throw fail(409, 'Đội hình có cầu thủ trùng lặp.');
        const players = await Player.find({ _id: { $in: ids }, archivedAt: null, fitnessStatus: 'FIT' }).session(session).lean();
        const regs = await SeasonRegistration.find({ playerId: { $in: ids }, seasonId: item.seasonId, teamId: item.teamId, status: 'ACTIVE' }).session(session).lean();
        const team = await Team.findById(item.teamId).session(session).lean();
        const susp = await Suspension.exists({ playerId: { $in: ids }, seasonId: item.seasonId, status: 'ACTIVE', matchIds: item._id }).session(session);
        if (players.length !== ids.length || regs.length !== ids.length || regs.some((r) => !registrationIsValidOn(r, item.scheduledAt, team?.timezone)) || susp) throw fail(409, 'Có cầu thủ không còn đủ điều kiện; hãy sửa và công bố lại đội hình.');
        lineup.eligibilitySnapshot = ids.map((id) => ({ playerId: id, fitnessStatus: 'FIT', isSuspended: false, isEligible: true })); lineup.eligibilityCheckedAt = new Date(); lineup.lockedAt = new Date(); await lineup.save({ session });
      }
      item.status = status; item.scheduleRevision = (item.scheduleRevision ?? 0) + 1; await item.save({ session }); await audit(req.user, `MATCH_${status}`, item, session, reason);
      if (['CANCELLED', 'POSTPONED'].includes(status) && item.publicationState === 'PUBLISHED') {
        const recipients = await teamRecipients(req.teamId, { role: 'PLAYER', playerId: { $ne: null } }, session);
        await enqueueNotification(session, { teamId: req.teamId, recipients, type: `MATCH_${status}`, entityType: 'MATCH', entityId: item._id, title: `Trận gặp ${item.opponent} ${status === 'CANCELLED' ? 'đã hủy' : 'đã hoãn'}`, content: reason.trim() });
      }
      return item.toObject();
    });
    return res.json({ match });
  } catch (e) { return next(e); }
});
router.post('/:id/result/reopen', ...staff, async (req, res, next) => {
  try {
    if (typeof req.body?.reason !== 'string' || req.body.reason.trim().length < 3) throw fail(400, 'Cần nhập lý do mở lại kết quả.');
    const match = await transaction(async (session) => { const item = await lockedMatch(req.params.id, req.teamId, session); if (item.status !== 'COMPLETED' || item.resultState !== 'CONFIRMED') throw fail(409, 'Kết quả không thể mở lại.'); item.resultState = 'DRAFT'; item.resultVersion = (item.resultVersion || 0) + 1; item.confirmedAt = null; item.confirmedBy = null; await item.save({ session }); await Notification.updateMany({ teamId: req.teamId, deduplicationKey: `result-draft:${item._id}` }, { $set: { readAt: null, createdAt: new Date() } }, { session, timestamps: false }); await audit(req.user, 'REOPEN_RESULT', item, session, req.body.reason.trim()); return item.toObject(); });
    return res.json({ match });
  } catch (e) { return next(e); }
});

router.put('/:id/result', ...staff, async (req, res, next) => {
  try {
    const b = req.body || {}, scoreFor = Number(b.scoreFor), scoreAgainst = Number(b.scoreAgainst), duration = Number(b.actualDurationSeconds);
    if (!Array.isArray(b.events) || !Array.isArray(b.stats) || typeof b.confirm !== 'boolean' || !Number.isInteger(b.resultVersion) || b.resultVersion < 0 || !Number.isInteger(scoreFor) || scoreFor < 0 || !Number.isInteger(scoreAgainst) || scoreAgainst < 0 || !Number.isInteger(duration) || duration < 1 || duration > 14400) throw fail(400, 'Dữ liệu kết quả hoặc phiên bản không hợp lệ.');
    const result = await transaction(async (session) => {
      const match = await lockedMatch(req.params.id, req.teamId, session);
      if (!['IN_PROGRESS', 'COMPLETED'].includes(match.status) || match.resultState !== 'DRAFT' || (b.confirm && match.status !== 'COMPLETED')) throw fail(409, 'Chỉ có thể sửa bản nháp trận đang diễn ra hoặc đã kết thúc; xác nhận sau khi kết thúc.');
      if ((match.resultVersion || 0) !== b.resultVersion) throw Object.assign(fail(409, 'Kết quả đã được cập nhật bởi người khác. Hãy tải lại dữ liệu trước khi lưu.'), { code: 'RESULT_VERSION_CONFLICT' });
      const lineup = await Lineup.findOne({ matchId: match._id, status: 'PUBLISHED' }).session(session).lean();
      if (!lineup || lineup.starters.length !== 11) throw fail(409, 'Cần có đội hình công bố của trận đấu.');
      const start = new Set(lineup.starters.map((p) => String(p.playerId))), bench = new Set(lineup.substitutes.map((p) => String(p.playerId)));
      const roster = new Set([...start, ...bench]), onField = new Set(start), played = new Set(start), dismissed = new Set(), yellow = new Map();
      const types = ['GOAL', 'OWN_GOAL', 'YELLOW', 'SECOND_YELLOW', 'RED', 'SUBSTITUTION']; const seq = new Set(); let goalsFor = 0, goalsAgainst = 0, substitutions = 0;
      const events = [...b.events].sort((a, c) => a.elapsedSeconds - c.elapsedSeconds || a.sequence - c.sequence).map((e) => {
        if (!types.includes(e.eventType) || !['TEAM', 'OPPONENT'].includes(e.side) || !Number.isInteger(e.elapsedSeconds) || e.elapsedSeconds < 0 || e.elapsedSeconds > duration || !Number.isInteger(e.sequence) || e.sequence < 1 || seq.has(e.sequence)) throw fail(400, 'Thời gian, thứ tự hoặc loại sự kiện không hợp lệ.'); seq.add(e.sequence);
        const id = e.playerId ? String(e.playerId) : null, assist = e.assistPlayerId ? String(e.assistPlayerId) : null, out = e.playerOutId ? String(e.playerOutId) : null, into = e.playerInId ? String(e.playerInId) : null;
        if (e.side === 'OPPONENT' && (id || assist || out || into)) throw fail(400, 'Sự kiện đối thủ không được dùng cầu thủ đội nhà.');
        if (e.side === 'TEAM') {
          if (e.eventType === 'SUBSTITUTION') { if (!onField.has(out) || !bench.has(into) || played.has(into) || dismissed.has(into) || ++substitutions > match.maxSubstitutions) throw fail(400, 'Thay người không hợp lệ.'); onField.delete(out); onField.add(into); played.add(into); }
          else { if (!roster.has(id)) throw fail(400, 'Sự kiện phải thuộc cầu thủ đăng ký trận.');
            if (['GOAL', 'OWN_GOAL'].includes(e.eventType) && !onField.has(id)) throw fail(400, 'Người ghi bàn phải đang trên sân.');
            if (assist && (e.eventType !== 'GOAL' || assist === id || !onField.has(assist))) throw fail(400, 'Người kiến tạo không hợp lệ.');
            if (e.eventType === 'YELLOW') { if ((yellow.get(id) || 0) >= 1 || dismissed.has(id)) throw fail(400, 'Thẻ vàng thứ hai phải được ghi là truất quyền.'); yellow.set(id, 1); }
            if (e.eventType === 'SECOND_YELLOW' && (yellow.get(id) !== 1 || dismissed.has(id))) throw fail(400, 'Thẻ vàng thứ hai không hợp lệ.');
            if (e.eventType === 'SECOND_YELLOW' || e.eventType === 'RED') { if (dismissed.has(id)) throw fail(400, 'Cầu thủ đã bị truất quyền.'); dismissed.add(id); onField.delete(id); }
          }
        }
        if ((e.eventType === 'GOAL' && e.side === 'TEAM') || (e.eventType === 'OWN_GOAL' && e.side === 'OPPONENT')) goalsFor++;
        if ((e.eventType === 'GOAL' && e.side === 'OPPONENT') || (e.eventType === 'OWN_GOAL' && e.side === 'TEAM')) goalsAgainst++;
        return { matchId: match._id, eventType: e.eventType, side: e.side, playerId: id, assistPlayerId: assist, playerOutId: out, playerInId: into, elapsedSeconds: e.elapsedSeconds, sequence: e.sequence };
      });
      if (b.confirm && (goalsFor !== scoreFor || goalsAgainst !== scoreAgainst)) throw fail(400, 'Tỷ số không khớp các sự kiện bàn thắng.');
      const seen = new Set(); const stats = b.stats.map((s) => { const id = String(s.playerId); if (!roster.has(id) || seen.has(id) || (s.minutesPlayed != null && (!Number.isInteger(s.minutesPlayed) || s.minutesPlayed < 0 || s.minutesPlayed > Math.ceil(duration / 60))) || [s.passesCompleted, s.passesAttempted].some((n) => n !== null && n !== undefined && (!Number.isInteger(n) || n < 0)) || (s.passesCompleted != null && s.passesAttempted != null && s.passesCompleted > s.passesAttempted) || (!played.has(id) && s.minutesPlayed > 0)) throw fail(400, 'Thống kê cầu thủ không hợp lệ.'); seen.add(id); return { matchId: match._id, playerId: id, started: start.has(id), played: played.has(id), minutesPlayed: s.minutesPlayed ?? null, passesCompleted: s.passesCompleted ?? null, passesAttempted: s.passesAttempted ?? null }; });
      for (const id of played) if (!seen.has(id)) stats.push({ matchId: match._id, playerId: id, started: start.has(id), played: true, minutesPlayed: null, passesCompleted: null, passesAttempted: null });
      await MatchEvent.deleteMany({ matchId: match._id }).session(session); if (events.length) await MatchEvent.insertMany(events, { session });
      await PlayerMatchStat.deleteMany({ matchId: match._id }).session(session); if (stats.length) await PlayerMatchStat.insertMany(stats, { session });
      match.scoreFor = scoreFor; match.scoreAgainst = scoreAgainst; match.actualDurationSeconds = duration; match.resultVersion = b.resultVersion + 1; match.resultState = b.confirm ? 'CONFIRMED' : 'DRAFT'; match.confirmedAt = b.confirm ? new Date() : null; match.confirmedBy = b.confirm ? req.user._id : null; await match.save({ session }); await audit(req.user, b.confirm ? 'CONFIRM_RESULT' : 'SAVE_RESULT_DRAFT', match, session);
      return { match: match.toObject(), events: await MatchEvent.find({ matchId: match._id }).session(session).lean(), stats: await PlayerMatchStat.find({ matchId: match._id }).session(session).lean() };
    });
    return res.json(result);
  } catch (e) { return next(e); }
});
module.exports = router;
