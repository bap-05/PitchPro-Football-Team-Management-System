import { useMemo, useState } from 'react';
import {
  INITIAL_ATTENDANCES,
  INITIAL_AUDIT_LOGS,
  INITIAL_LINEUPS,
  INITIAL_MATCH_EVENTS,
  INITIAL_MATCHES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PLAYER_MATCH_STATS,
  INITIAL_PLAYERS,
  INITIAL_RATINGS,
  INITIAL_REGISTRATIONS,
  INITIAL_SEASONS,
  INITIAL_SUSPENSIONS,
  INITIAL_TACTICS,
  INITIAL_TEAM,
  INITIAL_TRAININGS,
  INITIAL_USERS,
} from '../data/seedData';
import { PitchProContext, useToast } from './contexts';

export function PitchProProvider({ children }) {
  const { addToast } = useToast();

  const [team, setTeam] = useState(INITIAL_TEAM);
  const [seasons, setSeasons] = useState(INITIAL_SEASONS);
  const [selectedSeasonId, setSelectedSeasonId] = useState('season_2026');
  const [players, setPlayers] = useState(INITIAL_PLAYERS);
  const [registrations, setRegistrations] = useState(INITIAL_REGISTRATIONS);
  const [ratings, setRatings] = useState(INITIAL_RATINGS);
  const [suspensions, setSuspensions] = useState(INITIAL_SUSPENSIONS);
  const [tactics, setTactics] = useState(INITIAL_TACTICS);
  const [matches, setMatches] = useState(INITIAL_MATCHES);
  const [lineups, setLineups] = useState(INITIAL_LINEUPS);
  const [matchEvents, setMatchEvents] = useState(INITIAL_MATCH_EVENTS);
  const [playerMatchStats, setPlayerMatchStats] = useState(INITIAL_PLAYER_MATCH_STATS);
  const [trainings, setTrainings] = useState(INITIAL_TRAININGS);
  const [attendances, setAttendances] = useState(INITIAL_ATTENDANCES);
  const [users, setUsers] = useState(INITIAL_USERS);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);

  const [currentUser, setCurrentUser] = useState(INITIAL_USERS[1]); // Default HLV Manager for rich preview, or login flow

  const selectedSeason = useMemo(
    () => seasons.find((s) => s._id === selectedSeasonId) || seasons[0],
    [seasons, selectedSeasonId]
  );

  const isSeasonClosed = selectedSeason?.status === 'CLOSED';
  const isAdmin = currentUser?.role === 'ADMIN';
  const isManager = currentUser?.role === 'MANAGER';
  const isPlayer = currentUser?.role === 'PLAYER';
  const canManageSport = isAdmin || isManager;

  const appendAudit = (action, entityType, entityId, changedFields = {}, reason = null) => {
    setAuditLogs((prev) => [
      {
        _id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        actorId: currentUser?._id || null,
        action,
        entityType,
        entityId,
        changedFields,
        reason,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const pushNotificationToPlayers = (recipientIds, type, entityType, entityId, title, content) => {
    const now = new Date().toISOString();
    setNotifications((prev) => [
      ...recipientIds.map((rid) => ({
        _id: `noti_${Date.now()}_${rid}_${Math.random().toString(36).slice(2, 5)}`,
        recipientId: rid,
        type,
        entityType,
        entityId,
        title,
        content,
        readAt: null,
        createdAt: now,
      })),
      ...prev,
    ]);
  };

  // Auth Actions
  const login = (email, password) => {
    const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!found || password.length < 4) {
      return { ok: false, message: 'Email hoặc mật khẩu không chính xác.' };
    }
    if (found.status === 'LOCKED') {
      return { ok: false, message: 'Tài khoản đã bị khóa. Liên hệ Admin để hỗ trợ.' };
    }
    setCurrentUser(found);
    addToast(`Chào mừng ${found.fullName} quay trở lại!`, 'success', 'Đăng nhập thành công');
    return { ok: true, user: found };
  };

  const logout = () => {
    setCurrentUser(null);
    addToast('Đã đăng xuất khỏi phiên làm việc.', 'info');
  };

  const switchDemoRole = (userId) => {
    const found = users.find((u) => u._id === userId);
    if (found) {
      setCurrentUser(found);
      addToast(`Đang xem giao diện với vai trò ${found.role}: ${found.fullName}`, 'info', 'Chuyển vai trò');
    }
  };

  const changePassword = (currentPassword, newPassword) => {
    if (!currentUser) return { ok: false, message: 'Chưa đăng nhập' };
    if (newPassword.length < 10) {
      return { ok: false, message: 'Mật khẩu mới phải có ít nhất 10 ký tự (NFR-05).' };
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      return { ok: false, message: 'Mật khẩu không được vượt quá 72 byte UTF-8.' };
    }
    if (!currentPassword) {
      return { ok: false, message: 'Vui lòng nhập mật khẩu hiện tại.' };
    }
    const updated = { ...currentUser, mustChangePassword: false, version: currentUser.version + 1 };
    setUsers((prev) => prev.map((u) => (u._id === currentUser._id ? updated : u)));
    setCurrentUser(updated);
    appendAudit('CHANGE_PASSWORD', 'USER', currentUser._id, { mustChangePassword: false });
    addToast('Mật khẩu đã được cập nhật và các phiên cũ đã được thu hồi.', 'success');
    return { ok: true };
  };

  // Player & Registration Actions
  const createPlayerWithRegistration = (payload) => {
    if (isSeasonClosed) {
      addToast('Mùa giải đã đóng, không thể đăng ký mới.', 'error');
      return { ok: false };
    }
    const dupShirt = registrations.find(
      (r) =>
        r.seasonId === selectedSeasonId &&
        r.status === 'ACTIVE' &&
        Number(r.shirtNumber) === Number(payload.shirtNumber)
    );
    if (dupShirt) {
      return { ok: false, fieldError: { shirtNumber: `Số áo #${payload.shirtNumber} đã được sử dụng trong mùa này.` } };
    }
    const newPlayerId = `p_${Date.now()}`;
    const newPlayer = {
      _id: newPlayerId,
      fullName: payload.fullName.trim(),
      dob: payload.dob,
      nationality: payload.nationality?.trim() || null,
      primaryPosition: payload.primaryPosition,
      secondaryPositions: payload.secondaryPositions || [],
      heightCm: payload.heightCm ? Number(payload.heightCm) : null,
      weightKg: payload.weightKg ? Number(payload.weightKg) : null,
      preferredFoot: payload.preferredFoot,
      avatarUrl: payload.avatarUrl || null,
      fitnessStatus: payload.fitnessStatus || 'FIT',
      archivedAt: null,
      email: payload.email?.trim().toLowerCase() || null,
      version: 1,
    };
    const newReg = {
      _id: `reg_${Date.now()}`,
      teamId: team._id,
      seasonId: selectedSeasonId,
      playerId: newPlayerId,
      shirtNumber: Number(payload.shirtNumber),
      status: 'ACTIVE',
      joinedOn: new Date().toISOString().slice(0, 10),
      leftOn: null,
    };
    setPlayers((prev) => [newPlayer, ...prev]);
    setRegistrations((prev) => [newReg, ...prev]);
    appendAudit('CREATE_PLAYER', 'PLAYER', newPlayerId, { fullName: newPlayer.fullName, shirtNumber: newReg.shirtNumber });
    addToast(`Đã thêm cầu thủ ${newPlayer.fullName} (#${newReg.shirtNumber})`, 'success');
    return { ok: true, playerId: newPlayerId };
  };

  const updatePlayer = (playerId, updates, regUpdates) => {
    if (regUpdates && !isSeasonClosed && regUpdates.shirtNumber != null) {
      const dupShirt = registrations.find(
        (r) =>
          r.seasonId === selectedSeasonId &&
          r.playerId !== playerId &&
          r.status === 'ACTIVE' &&
          Number(r.shirtNumber) === Number(regUpdates.shirtNumber)
      );
      if (dupShirt) {
        return { ok: false, fieldError: { shirtNumber: `Số áo #${regUpdates.shirtNumber} đã được sử dụng trong mùa này.` } };
      }
    }
    setPlayers((prev) =>
      prev.map((p) => (p._id === playerId ? { ...p, ...updates, version: p.version + 1 } : p))
    );
    if (regUpdates && !isSeasonClosed) {
      setRegistrations((prev) =>
        prev.map((r) =>
          r.seasonId === selectedSeasonId && r.playerId === playerId ? { ...r, ...regUpdates } : r
        )
      );
    }
    appendAudit('UPDATE_PLAYER', 'PLAYER', playerId, updates);
    addToast('Đã cập nhật hồ sơ cầu thủ.', 'success');
    return { ok: true };
  };

  const archivePlayer = (playerId, reason) => {
    const now = new Date().toISOString();
    setPlayers((prev) =>
      prev.map((p) => (p._id === playerId ? { ...p, archivedAt: now, version: p.version + 1 } : p))
    );
    setUsers((prev) =>
      prev.map((u) => (u.playerId === playerId ? { ...u, status: 'LOCKED', version: u.version + 1 } : u))
    );
    appendAudit('ARCHIVE_PLAYER', 'PLAYER', playerId, { archivedAt: now }, reason);
    addToast('Đã lưu trữ hồ sơ cầu thủ và khóa tài khoản liên kết (nếu có).', 'warning');
  };

  const upsertRating = (playerId, seasonId, scores) => {
    const now = new Date().toISOString();
    setRatings((prev) => {
      const idx = prev.findIndex((r) => r.playerId === playerId && r.seasonId === seasonId);
      const record = {
        _id: idx >= 0 ? prev[idx]._id : `rat_${Date.now()}`,
        playerId,
        seasonId,
        ...scores,
        evaluatedBy: currentUser?._id,
        evaluatedAt: now,
      };
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = record;
        return next;
      }
      return [record, ...prev];
    });
    appendAudit('UPDATE_PLAYER_RATING', 'PLAYER_RATING', playerId, scores);
    addToast('Đã lưu đánh giá chỉ số kỹ thuật 1–99.', 'success');
  };

  // Lineup Actions
  const saveLineup = (matchId, lineupData, publish = false) => {
    const now = new Date().toISOString();
    setLineups((prev) => {
      const idx = prev.findIndex((l) => l.matchId === matchId);
      const nextItem = {
        _id: idx >= 0 ? prev[idx]._id : `lu_${Date.now()}`,
        matchId,
        ...lineupData,
        status: publish ? 'PUBLISHED' : lineupData.status || 'DRAFT',
        publishedAt: publish ? now : idx >= 0 ? prev[idx].publishedAt : null,
        eligibilityCheckedAt: now,
        version: idx >= 0 ? prev[idx].version + 1 : 1,
      };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = nextItem;
        return copy;
      }
      return [...prev, nextItem];
    });

    if (publish) {
      const match = matches.find((m) => m._id === matchId);
      const participantUserIds = users
        .filter((u) => u.role === 'PLAYER' && u.status === 'ACTIVE')
        .map((u) => u._id);
      pushNotificationToPlayers(
        participantUserIds,
        'LINEUP_PUBLISHED',
        'MATCH',
        matchId,
        `Đội hình trận gặp ${match?.opponent || ''} đã công bố`,
        `Sơ đồ ${lineupData.formation} với ${lineupData.starters.length} cầu thủ đá chính.`
      );
      appendAudit('PUBLISH_LINEUP', 'LINEUP', matchId, { formation: lineupData.formation });
      addToast('Đã công bố đội hình thi đấu và gửi thông báo.', 'success');
    } else {
      addToast('Đã lưu bản nháp đội hình.', 'success');
    }
  };

  const saveTacticTemplate = (template) => {
    const newTac = {
      _id: `tac_${Date.now()}`,
      teamId: team._id,
      createdBy: currentUser?._id,
      ...template,
    };
    setTactics((prev) => [...prev, newTac]);
    addToast(`Đã lưu mẫu chiến thuật "${newTac.name}".`, 'success');
    return newTac;
  };

  // Match Actions
  const createMatch = (payload, conflictReason = null) => {
    const newMatch = {
      _id: `m_${Date.now()}`,
      teamId: team._id,
      seasonId: selectedSeasonId,
      ...payload,
      status: 'SCHEDULED',
      publicationState: 'DRAFT',
      publishedAt: null,
      resultState: 'DRAFT',
      scoreFor: null,
      scoreAgainst: null,
      actualDurationSeconds: null,
      confirmedAt: null,
      confirmedBy: null,
      version: 1,
    };
    setMatches((prev) => [newMatch, ...prev]);
    appendAudit('CREATE_MATCH', 'MATCH', newMatch._id, { opponent: newMatch.opponent }, conflictReason);
    addToast(`Đã tạo lịch trận gặp ${newMatch.opponent} (Nháp).`, 'success');
    return newMatch;
  };

  const publishMatch = (matchId) => {
    const now = new Date().toISOString();
    let targetMatch = null;
    setMatches((prev) =>
      prev.map((m) => {
        if (m._id === matchId) {
          targetMatch = { ...m, publicationState: 'PUBLISHED', publishedAt: now, version: m.version + 1 };
          return targetMatch;
        }
        return m;
      })
    );
    const activePlayerUsers = users.filter((u) => u.role === 'PLAYER' && u.status === 'ACTIVE').map((u) => u._id);
    pushNotificationToPlayers(
      activePlayerUsers,
      'MATCH_PUBLISHED',
      'MATCH',
      matchId,
      `Công bố lịch đấu: gặp ${targetMatch?.opponent || ''}`,
      'Xem chi tiết thời gian, địa điểm trong mục Trận đấu.'
    );
    appendAudit('PUBLISH_MATCH', 'MATCH', matchId, { publicationState: 'PUBLISHED' });
    addToast('Đã công bố lịch thi đấu.', 'success');
  };

  const transitionMatchStatus = (matchId, nextStatus, reason = null, extra = {}) => {
    setMatches((prev) =>
      prev.map((m) => {
        if (m._id !== matchId) return m;
        return { ...m, status: nextStatus, ...extra, version: m.version + 1 };
      })
    );
    if (nextStatus === 'IN_PROGRESS') {
      setLineups((prev) =>
        prev.map((l) => (l.matchId === matchId ? { ...l, lockedAt: new Date().toISOString() } : l))
      );
    }
    appendAudit('MATCH_STATUS_TRANSITION', 'MATCH', matchId, { status: nextStatus }, reason);
    addToast(`Đã chuyển trạng thái trận đấu sang ${nextStatus}.`, 'success');
  };

  const saveMatchResult = (matchId, { scoreFor, scoreAgainst, actualDurationSeconds, events, stats }, confirm = false) => {
    const now = new Date().toISOString();
    setMatchEvents((prev) => [...prev.filter((e) => e.matchId !== matchId), ...events]);
    setPlayerMatchStats((prev) => [...prev.filter((s) => s.matchId !== matchId), ...stats]);
    setMatches((prev) =>
      prev.map((m) => {
        if (m._id !== matchId) return m;
        return {
          ...m,
          scoreFor: Number(scoreFor),
          scoreAgainst: Number(scoreAgainst),
          actualDurationSeconds: Number(actualDurationSeconds),
          resultState: confirm ? 'CONFIRMED' : 'DRAFT',
          confirmedAt: confirm ? now : null,
          confirmedBy: confirm ? currentUser?._id : null,
          version: m.version + 1,
        };
      })
    );
    appendAudit(
      confirm ? 'CONFIRM_MATCH_RESULT' : 'SAVE_MATCH_RESULT_DRAFT',
      'MATCH',
      matchId,
      { score: `${scoreFor}-${scoreAgainst}`, resultState: confirm ? 'CONFIRMED' : 'DRAFT' }
    );
    addToast(
      confirm ? 'Đã xác nhận kết quả trận đấu và cập nhật thống kê mùa!' : 'Đã lưu nháp kết quả trận đấu.',
      'success'
    );
  };

  const reopenMatchResult = (matchId, reason) => {
    setMatches((prev) =>
      prev.map((m) =>
        m._id === matchId
          ? { ...m, resultState: 'DRAFT', confirmedAt: null, confirmedBy: null, version: m.version + 1 }
          : m
      )
    );
    appendAudit('REOPEN_MATCH_RESULT', 'MATCH', matchId, { resultState: 'CONFIRMED -> DRAFT' }, reason);
    addToast('Đã mở lại kết quả để điều chỉnh. Trận này tạm loại khỏi thống kê.', 'warning');
  };

  // Training & Attendance Actions
  const createTraining = (payload, conflictReason = null) => {
    const newSession = {
      _id: `tr_${Date.now()}`,
      seasonId: selectedSeasonId,
      ...payload,
      status: 'DRAFT',
      attendanceState: 'OPEN',
      version: 1,
    };
    setTrainings((prev) => [newSession, ...prev]);
    appendAudit('CREATE_TRAINING', 'TRAINING_SESSION', newSession._id, { title: newSession.title }, conflictReason);
    addToast('Đã tạo buổi tập mới (Nháp).', 'success');
    return newSession;
  };

  const transitionTrainingStatus = (sessionId, nextStatus, reason = null) => {
    let target = null;
    setTrainings((prev) =>
      prev.map((t) => {
        if (t._id === sessionId) {
          target = { ...t, status: nextStatus, version: t.version + 1 };
          return target;
        }
        return t;
      })
    );
    if (nextStatus === 'PUBLISHED' || (nextStatus === 'CANCELLED' && target)) {
      const invitedUsers = users
        .filter((u) => u.role === 'PLAYER' && target?.participantIds.includes(u.playerId))
        .map((u) => u._id);
      if (invitedUsers.length > 0) {
        pushNotificationToPlayers(
          invitedUsers,
          nextStatus === 'PUBLISHED' ? 'TRAINING_PUBLISHED' : 'TRAINING_CANCELLED',
          'TRAINING',
          sessionId,
          nextStatus === 'PUBLISHED' ? `Lịch tập mới: ${target.title}` : `Hủy buổi tập: ${target.title}`,
          reason || `Địa điểm: ${target.venue}`
        );
      }
    }
    appendAudit('TRAINING_STATUS_TRANSITION', 'TRAINING_SESSION', sessionId, { status: nextStatus }, reason);
    addToast(`Đã cập nhật trạng thái buổi tập: ${nextStatus}.`, 'success');
  };

  const saveAttendances = (sessionId, recordsByPlayerId) => {
    setAttendances((prev) => {
      const others = prev.filter((a) => a.trainingSessionId !== sessionId);
      const updated = Object.entries(recordsByPlayerId).map(([playerId, val]) => ({
        _id: `att_${sessionId}_${playerId}`,
        trainingSessionId: sessionId,
        playerId,
        status: val.status,
        note: val.note || null,
        markedBy: currentUser?._id,
      }));
      return [...others, ...updated];
    });
    addToast('Đã lưu danh sách điểm danh.', 'success');
  };

  const finalizeAttendance = (sessionId) => {
    setTrainings((prev) =>
      prev.map((t) => (t._id === sessionId ? { ...t, attendanceState: 'FINALIZED', version: t.version + 1 } : t))
    );
    appendAudit('FINALIZE_ATTENDANCE', 'TRAINING_SESSION', sessionId, { attendanceState: 'FINALIZED' });
    addToast('Đã chốt điểm danh buổi tập!', 'success');
  };

  const reopenAttendance = (sessionId, reason) => {
    setTrainings((prev) =>
      prev.map((t) => (t._id === sessionId ? { ...t, attendanceState: 'OPEN', version: t.version + 1 } : t))
    );
    appendAudit('REOPEN_ATTENDANCE', 'TRAINING_SESSION', sessionId, { attendanceState: 'FINALIZED -> OPEN' }, reason);
    addToast('Đã mở lại điểm danh để chỉnh sửa.', 'warning');
  };

  // Notifications
  const markNotificationRead = (id) => {
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, readAt: n.readAt || now } : n)));
  };

  const markAllNotificationsRead = () => {
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.recipientId === currentUser?._id && !n.readAt ? { ...n, readAt: now } : n))
    );
    addToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
  };

  // Admin Actions
  const updateTeam = (updates) => {
    setTeam((prev) => ({ ...prev, ...updates, version: prev.version + 1 }));
    appendAudit('UPDATE_TEAM', 'TEAM', team._id, updates);
    addToast('Đã cập nhật thông tin đội bóng.', 'success');
  };

  const createSeason = (payload) => {
    const newSeason = {
      _id: `season_${Date.now()}`,
      teamId: team._id,
      ...payload,
      status: 'PLANNED',
      version: 1,
    };
    setSeasons((prev) => [newSeason, ...prev]);
    appendAudit('CREATE_SEASON', 'SEASON', newSeason._id, { name: newSeason.name });
    addToast(`Đã tạo mùa giải ${newSeason.name}.`, 'success');
  };

  const activateSeason = (seasonId) => {
    const activeExists = seasons.find((s) => s.status === 'ACTIVE' && s._id !== seasonId);
    if (activeExists) {
      addToast(`Không thể kích hoạt vì "${activeExists.name}" đang ACTIVE. Hãy đóng mùa cũ trước.`, 'error');
      return;
    }
    setSeasons((prev) => prev.map((s) => (s._id === seasonId ? { ...s, status: 'ACTIVE', version: s.version + 1 } : s)));
    appendAudit('ACTIVATE_SEASON', 'SEASON', seasonId, { status: 'ACTIVE' });
    addToast('Đã kích hoạt mùa giải.', 'success');
  };

  const closeSeason = (seasonId) => {
    // Check FR-T04 conditions
    const badMatch = matches.find(
      (m) =>
        m.seasonId === seasonId &&
        ((m.status !== 'COMPLETED' && m.status !== 'CANCELLED') ||
          (m.status === 'COMPLETED' && m.resultState !== 'CONFIRMED'))
    );
    if (badMatch) {
      addToast(`Chưa thể đóng mùa: Trận gặp ${badMatch.opponent} chưa hoàn tất hoặc chưa xác nhận kết quả.`, 'error');
      return false;
    }
    const badTraining = trainings.find(
      (t) =>
        t.seasonId === seasonId &&
        ((t.status !== 'COMPLETED' && t.status !== 'CANCELLED') ||
          (t.status === 'COMPLETED' && t.attendanceState !== 'FINALIZED'))
    );
    if (badTraining) {
      addToast(`Chưa thể đóng mùa: Buổi tập "${badTraining.title}" chưa chốt điểm danh.`, 'error');
      return false;
    }
    setSeasons((prev) => prev.map((s) => (s._id === seasonId ? { ...s, status: 'CLOSED', version: s.version + 1 } : s)));
    appendAudit('CLOSE_SEASON', 'SEASON', seasonId, { status: 'CLOSED' });
    addToast('Đã đóng mùa giải thành công.', 'success');
    return true;
  };

  const reopenSeason = (seasonId, reason) => {
    const activeExists = seasons.find((s) => s.status === 'ACTIVE' && s._id !== seasonId);
    if (activeExists) {
      addToast(`Không thể mở lại khi "${activeExists.name}" đang ACTIVE.`, 'error');
      return false;
    }
    setSeasons((prev) => prev.map((s) => (s._id === seasonId ? { ...s, status: 'ACTIVE', version: s.version + 1 } : s)));
    appendAudit('REOPEN_SEASON', 'SEASON', seasonId, { status: 'CLOSED -> ACTIVE' }, reason);
    addToast('Đã mở lại mùa giải.', 'warning');
    return true;
  };

  const createUser = (payload) => {
    if (users.some((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase())) {
      addToast('Email đã tồn tại trong hệ thống.', 'error');
      return false;
    }
    const newUser = {
      _id: `u_${Date.now()}`,
      email: payload.email.trim().toLowerCase(),
      fullName: payload.fullName.trim(),
      role: payload.role,
      playerId: payload.role === 'PLAYER' ? payload.playerId : null,
      status: 'ACTIVE',
      mustChangePassword: true,
      version: 1,
    };
    setUsers((prev) => [newUser, ...prev]);
    appendAudit('CREATE_USER', 'USER', newUser._id, { email: newUser.email, role: newUser.role });
    addToast(`Đã tạo tài khoản ${newUser.email} (Mật khẩu tạm thời yêu cầu đổi khi đăng nhập).`, 'success');
    return true;
  };

  const toggleUserLock = (userId) => {
    const target = users.find((u) => u._id === userId);
    if (!target) return;
    if (target.role === 'ADMIN' && target.status === 'ACTIVE') {
      const activeAdmins = users.filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE');
      if (activeAdmins.length <= 1) {
        addToast('Không thể khóa Admin hoạt động cuối cùng của hệ thống (Mục 2.2).', 'error');
        return;
      }
    }
    const nextStatus = target.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    setUsers((prev) => prev.map((u) => (u._id === userId ? { ...u, status: nextStatus, version: u.version + 1 } : u)));
    appendAudit('TOGGLE_USER_STATUS', 'USER', userId, { status: nextStatus });
    addToast(`Tài khoản ${target.email} đã chuyển sang ${nextStatus}.`, 'warning');
  };

  const createSuspension = (payload) => {
    const newSusp = {
      _id: `susp_${Date.now()}`,
      seasonId: selectedSeasonId,
      ...payload,
      status: 'ACTIVE',
    };
    setSuspensions((prev) => [newSusp, ...prev]);
    appendAudit('CREATE_SUSPENSION', 'SUSPENSION', newSusp._id, payload, payload.reason);
    addToast('Đã ghi nhận án treo giò.', 'success');
  };

  const revokeSuspension = (suspId, reason) => {
    setSuspensions((prev) => prev.map((s) => (s._id === suspId ? { ...s, status: 'REVOKED' } : s)));
    appendAudit('REVOKE_SUSPENSION', 'SUSPENSION', suspId, { status: 'REVOKED' }, reason);
    addToast('Đã thu hồi án treo giò.', 'info');
  };

  // Computed Season Stats helper (Section 5.3)
  const seasonStats = useMemo(() => {
    const seasonMatches = matches.filter((m) => m.seasonId === selectedSeasonId);
    const confirmedMatches = seasonMatches.filter(
      (m) => m.status === 'COMPLETED' && m.resultState === 'CONFIRMED'
    );
    const confirmedIds = new Set(confirmedMatches.map((m) => m._id));

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;

    confirmedMatches.forEach((m) => {
      goalsFor += m.scoreFor || 0;
      goalsAgainst += m.scoreAgainst || 0;
      if (m.scoreFor > m.scoreAgainst) wins += 1;
      else if (m.scoreFor === m.scoreAgainst) draws += 1;
      else losses += 1;
    });

    const playerStatsMap = {};
    const ensurePlayerStat = (pid) => {
      if (!playerStatsMap[pid]) {
        playerStatsMap[pid] = {
          playerId: pid,
          appearances: 0,
          starts: 0,
          goals: 0,
          assists: 0,
          yellowCards: 0,
          directRedCards: 0,
          secondYellowCards: 0,
          minutesPlayed: 0,
          passesCompleted: 0,
          passesAttempted: 0,
          passMatchCount: 0,
        };
      }
      return playerStatsMap[pid];
    };

    playerMatchStats.forEach((s) => {
      if (!confirmedIds.has(s.matchId)) return;
      const st = ensurePlayerStat(s.playerId);
      if (s.played) st.appearances += 1;
      if (s.started) st.starts += 1;
      st.minutesPlayed += s.minutesPlayed || 0;
      if (s.passesAttempted != null && s.passesCompleted != null) {
        st.passesCompleted += s.passesCompleted;
        st.passesAttempted += s.passesAttempted;
        st.passMatchCount += 1;
      }
    });

    matchEvents.forEach((ev) => {
      if (!confirmedIds.has(ev.matchId) || ev.side !== 'TEAM') return;
      if (ev.eventType === 'GOAL' && ev.playerId) {
        ensurePlayerStat(ev.playerId).goals += 1;
        if (ev.assistPlayerId) ensurePlayerStat(ev.assistPlayerId).assists += 1;
      } else if (ev.eventType === 'YELLOW' && ev.playerId) {
        ensurePlayerStat(ev.playerId).yellowCards += 1;
      } else if (ev.eventType === 'SECOND_YELLOW' && ev.playerId) {
        ensurePlayerStat(ev.playerId).yellowCards += 1;
        ensurePlayerStat(ev.playerId).secondYellowCards += 1;
      } else if (ev.eventType === 'RED' && ev.playerId) {
        ensurePlayerStat(ev.playerId).directRedCards += 1;
      }
    });

    // Attendance rate across finalized completed sessions in season
    const finalizedTrainingIds = new Set(
      trainings
        .filter((t) => t.seasonId === selectedSeasonId && t.status === 'COMPLETED' && t.attendanceState === 'FINALIZED')
        .map((t) => t._id)
    );
    let attPresentLate = 0;
    let attTotalDenom = 0;
    attendances.forEach((a) => {
      if (!finalizedTrainingIds.has(a.trainingSessionId)) return;
      if (a.status === 'PRESENT' || a.status === 'LATE') {
        attPresentLate += 1;
        attTotalDenom += 1;
      } else if (a.status === 'ABSENT') {
        attTotalDenom += 1;
      }
    });

    return {
      confirmedMatches,
      totalConfirmed: confirmedMatches.length,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      playerStatsMap,
      attPresentLate,
      attTotalDenom,
    };
  }, [matches, selectedSeasonId, playerMatchStats, matchEvents, trainings, attendances]);

  const value = {
    team,
    seasons,
    selectedSeason,
    selectedSeasonId,
    setSelectedSeasonId,
    isSeasonClosed,
    players,
    registrations,
    ratings,
    suspensions,
    tactics,
    matches,
    lineups,
    matchEvents,
    playerMatchStats,
    trainings,
    attendances,
    users,
    notifications,
    auditLogs,
    currentUser,
    isAdmin,
    isManager,
    isPlayer,
    canManageSport,
    seasonStats,
    // Actions
    login,
    logout,
    switchDemoRole,
    changePassword,
    createPlayerWithRegistration,
    updatePlayer,
    archivePlayer,
    upsertRating,
    saveLineup,
    saveTacticTemplate,
    createMatch,
    publishMatch,
    transitionMatchStatus,
    saveMatchResult,
    reopenMatchResult,
    createTraining,
    transitionTrainingStatus,
    saveAttendances,
    finalizeAttendance,
    reopenAttendance,
    markNotificationRead,
    markAllNotificationsRead,
    updateTeam,
    createSeason,
    activateSeason,
    closeSeason,
    reopenSeason,
    createUser,
    toggleUserLock,
    createSuspension,
    revokeSuspension,
  };

  return <PitchProContext.Provider value={value}>{children}</PitchProContext.Provider>;
}

