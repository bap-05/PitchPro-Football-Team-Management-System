const { teamUsers } = require('../services/teamMembers');
const express = require('express');
const { Team, Season, Player, SeasonRegistration, PlayerRating, Suspension, TacticTemplate, Match, Lineup, MatchEvent, PlayerMatchStat, TrainingSession, Attendance, Notification, AuditLog, User } = require('../models');
const { authenticate, requireReadyUser } = require('../middleware/auth');
const router = express.Router();
router.get('/', authenticate, requireReadyUser, async (req, res, next) => {
  try {
    const team = await Team.findById(req.teamId).lean();
    if (!team) return res.status(404).json({ error: { code: 'TEAM_NOT_FOUND', message: 'Chưa có đội bóng. Hãy khởi tạo database.' } });
    const seasons = await Season.find({ teamId: team._id }).sort({ startDate: -1 }).lean();
    const seasonIds = seasons.map((s) => s._id);
    const isPlayer = req.user.role === 'PLAYER';
    const selfId = req.user.playerId || null;
    const registrations = await SeasonRegistration.find({ teamId: team._id, seasonId: { $in: seasonIds }, ...(isPlayer ? { status: 'ACTIVE' } : {}) }).lean();
    const playerQuery = isPlayer ? { _id: { $in: registrations.map((r) => r.playerId) }, archivedAt: null, teamId: req.teamId } : { teamId: req.teamId };
    const [allPlayers, ratings, suspensions, tactics, rawMatches, rawTrainings, notifications, users, auditLogs] = await Promise.all([
      Player.find(playerQuery).lean(),
      PlayerRating.find({ seasonId: { $in: seasonIds }, ...(isPlayer ? { playerId: selfId } : {}) }).lean(),
      Suspension.find({ seasonId: { $in: seasonIds }, ...(isPlayer ? { playerId: selfId } : {}) }).lean(),
      TacticTemplate.find({ teamId: team._id }).lean(),
      Match.find({ teamId: team._id, seasonId: { $in: seasonIds }, ...(isPlayer ? { publicationState: 'PUBLISHED' } : {}) }).lean(),
      TrainingSession.find({ seasonId: { $in: seasonIds }, ...(isPlayer ? { participantIds: selfId, status: { $in: ['PUBLISHED', 'COMPLETED'] } } : {}) }).lean(),
      Notification.find({ teamId: req.teamId, recipientId: req.user._id }).sort({ createdAt: -1 }).limit(100).lean(),
      ['ADMIN', 'MANAGER'].includes(req.user.role) ? teamUsers(req.teamId) : Promise.resolve([]),
      ['ADMIN', 'MANAGER'].includes(req.user.role) ? AuditLog.find({ teamId: req.teamId }).sort({ createdAt: -1 }).limit(500).lean() : Promise.resolve([]),
    ]);
    const players = isPlayer ? allPlayers.map((p) => String(p._id) === String(selfId) ? p : ({ _id: p._id, fullName: p.fullName, primaryPosition: p.primaryPosition, avatarUrl: p.avatarUrl })) : allPlayers;
    const matches = rawMatches.map((match) => isPlayer && match.resultState !== 'CONFIRMED' ? { ...match, scoreFor: null, scoreAgainst: null, actualDurationSeconds: null, confirmedBy: null } : match);
    const matchIds = matches.map((match) => match._id);
    const confirmedIds = matches.filter((m) => m.status === 'COMPLETED' && m.resultState === 'CONFIRMED').map((m) => m._id);
    const [lineups, rawEvents, playerMatchStats, attendances] = await Promise.all([
      Lineup.find({ matchId: { $in: matchIds }, ...(isPlayer ? { status: 'PUBLISHED' } : {}) }).lean(),
      MatchEvent.find({ matchId: { $in: isPlayer ? confirmedIds : matchIds } }).lean(),
      PlayerMatchStat.find({ matchId: { $in: isPlayer ? confirmedIds : matchIds }, ...(isPlayer ? { playerId: selfId } : {}) }).lean(),
      Attendance.find({ trainingSessionId: { $in: rawTrainings.map((t) => t._id) }, ...(isPlayer ? { playerId: selfId } : {}) }).lean(),
    ]);
    const safeLineups = isPlayer ? lineups.map(({ _id, matchId, formation, starters, substitutes, status, publishedAt }) => ({ _id, matchId, formation, starters, substitutes, status, publishedAt })) : lineups;
    const matchEvents = isPlayer ? rawEvents.map(({ _id, matchId, eventType, side, playerId, assistPlayerId, playerOutId, playerInId, elapsedSeconds, sequence }) => ({ _id, matchId, eventType, side, playerId, assistPlayerId, playerOutId, playerInId, elapsedSeconds, sequence })) : rawEvents;
    const visibleIds = new Set(players.map((p) => String(p._id)));
    const referencedIds = new Set();
    if (isPlayer) {
      for (const lineup of safeLineups) for (const member of [...lineup.starters, ...lineup.substitutes]) referencedIds.add(String(member.playerId));
      for (const event of matchEvents) for (const id of [event.playerId, event.assistPlayerId, event.playerOutId, event.playerInId]) if (id) referencedIds.add(String(id));
    }
    const historicalPlayers = isPlayer ? await Player.find({ teamId: req.teamId, _id: { $in: [...referencedIds].filter((id) => !visibleIds.has(id)) } }).select('fullName primaryPosition avatarUrl').lean() : [];
    return res.json({ currentUser: { _id: req.user._id, fullName: req.user.fullName || req.user.email, email: req.user.email, role: req.user.role, systemRole: req.user.systemRole || 'USER', playerId: req.user.playerId, mustChangePassword: req.user.mustChangePassword }, team, seasons, players, historicalPlayers, registrations: isPlayer ? registrations.map(({ _id, seasonId, playerId, shirtNumber, status }) => ({ _id, seasonId, playerId, shirtNumber, status })) : registrations, ratings, suspensions, tactics, matches, lineups: safeLineups, matchEvents, playerMatchStats, trainings: rawTrainings, attendances, notifications, users: users.filter((u) => req.user.systemRole === 'ADMIN' || (u.role === 'PLAYER' && u.systemRole !== 'ADMIN')).map((u) => ({ ...u, fullName: u.fullName || u.email })), auditLogs });
  } catch (error) { return next(error); }
});
module.exports = router;
