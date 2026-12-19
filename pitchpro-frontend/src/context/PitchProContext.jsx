import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient, refreshSession, setAccessToken, getMutationState, setActiveTeam } from '../api/client';
import { PitchProContext, useToast } from './contexts';
import { missingLineupAppearances } from '../utils/matchHistory';

const EMPTY_TEAM = { name: 'PitchPro', timezone: 'Asia/Ho_Chi_Minh', defaultVenue: '' };
const messageFor = (error) => error.response?.data?.error?.message || 'Không thể kết nối backend. Vui lòng kiểm tra server.';
const normalizeUser = (user) => user ? { ...user, fullName: user.fullName || user.email } : null;

export function PitchProProvider({ children }) {
  const { addToast } = useToast();
  const [teams, setTeams] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [team, setTeam] = useState(EMPTY_TEAM);
  const [seasons, setSeasons] = useState([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [players, setPlayers] = useState([]);
  const [historicalPlayers, setHistoricalPlayers] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [suspensions, setSuspensions] = useState([]);
  const [tactics, setTactics] = useState([]);
  const [matches, setMatches] = useState([]);
  const [lineups, setLineups] = useState([]);
  const [matchEvents, setMatchEvents] = useState([]);
  const [playerMatchStats, setPlayerMatchStats] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [attendances, setAttendances] = useState([]);
  const [users, setUsers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationCursor, setNotificationCursor] = useState(undefined);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    refreshSession().then((data) => { if (active) { setDataLoading(!data.user.mustChangePassword); setCurrentUser(normalizeUser(data.user)); } }).catch(() => { if (active) setAccessToken(null); }).finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, []);

  const currentUserId = currentUser?._id;
  const mustChangePassword = currentUser?.mustChangePassword;
  const clearTeamData = useCallback(() => {
    setTeam(EMPTY_TEAM); setSeasons([]); setPlayers([]); setHistoricalPlayers([]); setRegistrations([]); setRatings([]); setSuspensions([]); setTactics([]); setMatches([]); setLineups([]); setMatchEvents([]); setPlayerMatchStats([]); setTrainings([]); setAttendances([]); setUsers([]); setNotifications([]); setUnreadNotificationCount(0); setNotificationCursor(undefined); setAuditLogs([]); setSelectedSeasonId(''); setDataError('');
  }, []);
  const selectTeam = useCallback((entry) => {
    if (getMutationState().pending) { addToast('Vui lòng đợi thao tác lưu hoàn tất trước khi chuyển đội.', 'error'); return false; }
    setActiveTeam(entry?._id);
    clearTeamData();
    setSelectedTeamId(entry?._id || '');
    setCurrentUser((user) => user ? { ...user, role: entry?.membership?.role || null, playerId: entry?.membership?.playerId || null } : user);
    setDataLoading(Boolean(entry));
    if (entry) { setTeam(entry); sessionStorage.setItem(`pitchpro-team:${currentUserId}`, entry._id); }
    setReloadKey((key) => key + 1);
    return true;
  }, [addToast, clearTeamData, currentUserId]);
  const handleTeamAccessError = useCallback((error) => {
    if (error.response?.data?.error?.code !== 'TEAM_ACCESS_DENIED') return false;
    setActiveTeam(null); clearTeamData(); setSelectedTeamId(''); setDataLoading(false);
    setCurrentUser((user) => user ? { ...user, role: null, playerId: null } : null);
    return true;
  }, [clearTeamData]);
  useEffect(() => {
    if (!currentUserId || mustChangePassword) return undefined;
    let active = true;
    apiClient.get('/teams').then(({ data }) => {
      if (!active) return;
      setTeams(data.teams); setTeamsLoaded(true);
      const saved = sessionStorage.getItem(`pitchpro-team:${currentUserId}`);
      const entry = data.teams.find((t) => t._id === saved) || data.teams[0];
      setActiveTeam(entry?._id); setSelectedTeamId(entry?._id || '');
      setCurrentUser((user) => ({ ...user, role: entry?.membership?.role || null, playerId: entry?.membership?.playerId || null }));
      setDataLoading(Boolean(entry));
    }).catch((error) => { if (active) { setDataError(messageFor(error)); setDataLoading(false); setTeamsLoaded(true); } });
    return () => { active = false; };
  }, [currentUserId, mustChangePassword]);
  useEffect(() => {
    if (!currentUserId || mustChangePassword || !selectedTeamId) return undefined;
    let active = true;
    apiClient.get('/bootstrap').then(({ data }) => {
      if (!active) return;
      if (data.currentUser) setCurrentUser(normalizeUser(data.currentUser));
      setTeam(data.team); setSeasons(data.seasons); setPlayers(data.players); setHistoricalPlayers(data.historicalPlayers || []); setRegistrations(data.registrations);
      setRatings(data.ratings); setSuspensions(data.suspensions); setTactics(data.tactics); setMatches(data.matches);
      setLineups(data.lineups); setMatchEvents(data.matchEvents); setPlayerMatchStats(data.playerMatchStats);
      setTrainings(data.trainings); setAttendances(data.attendances); setUsers(data.users.map(normalizeUser));
      setAuditLogs(data.auditLogs);
      setSelectedSeasonId((previous) => data.seasons.some((s) => s._id === previous) ? previous : (data.seasons.find((s) => s.status === 'ACTIVE')?._id || data.seasons[0]?._id || ''));
      setDataError(''); setDataLoading(false);
    }).catch((error) => {
      if (!active) return;
      if (handleTeamAccessError(error)) return;
      setDataError(messageFor(error)); setDataLoading(false);
    });
    return () => { active = false; };
  }, [currentUserId, mustChangePassword, reloadKey, selectedTeamId, handleTeamAccessError]);

  useEffect(() => {
    if (!currentUserId || mustChangePassword || !selectedTeamId) return undefined;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      try { const { data } = await apiClient.get('/notifications'); if (active) { setNotifications((old) => [...data.notifications, ...old.filter((n) => !data.notifications.some((fresh) => fresh._id === n._id))]); setUnreadNotificationCount(data.unreadCount); setNotificationCursor((previous) => previous === undefined ? data.nextCursor : previous); } } catch { /* retry on the next interval */ }
      if (['ADMIN', 'MANAGER'].includes(currentUser?.role)) {
        try { const { data } = await apiClient.get('/admin/audit-logs'); if (active) setAuditLogs(data.auditLogs); } catch { /* retry on the next interval */ }
      }
      const before = getMutationState();
      if (before.pending) return;
      try {
        const { data } = await apiClient.get('/bootstrap');
        const after = getMutationState();
        if (!active || after.pending || before.revision !== after.revision) return;
        if (data.currentUser) setCurrentUser(normalizeUser(data.currentUser));
      setTeam(data.team); setSeasons(data.seasons); setPlayers(data.players); setHistoricalPlayers(data.historicalPlayers || []); setRegistrations(data.registrations);
        setRatings(data.ratings); setSuspensions(data.suspensions); setTactics(data.tactics); setMatches(data.matches);
        setLineups(data.lineups); setMatchEvents(data.matchEvents); setPlayerMatchStats(data.playerMatchStats);
        setTrainings(data.trainings); setAttendances(data.attendances); setUsers(data.users.map(normalizeUser));
        setAuditLogs(data.auditLogs);
      } catch (error) { if (active) handleTeamAccessError(error); }
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [currentUserId, mustChangePassword, currentUser?.role, selectedTeamId, handleTeamAccessError]);

  const selectedSeason = useMemo(() => seasons.find((s) => s._id === selectedSeasonId) || seasons[0], [seasons, selectedSeasonId]);
  const isSeasonClosed = selectedSeason?.status === 'CLOSED';
  const isAdmin = currentUser?.role === 'ADMIN';
  const isManager = currentUser?.role === 'MANAGER';
  const isPlayer = currentUser?.role === 'PLAYER';
  const canManageSport = isAdmin || isManager;
  const reloadData = useCallback(() => { setDataError(''); setDataLoading(true); setReloadKey((n) => n + 1); }, []);
  const refreshNotificationTarget = async (notification) => {
    try {
      const { data } = await apiClient.get('/bootstrap');
      const target = notification.entityType === 'MATCH' ? data.matches.find((m) => m._id === notification.entityId) : notification.entityType === 'TRAINING' ? data.trainings.find((t) => t._id === notification.entityId) : null;
      if (data.currentUser) setCurrentUser(normalizeUser(data.currentUser));
      setTeam(data.team); setSeasons(data.seasons); setPlayers(data.players); setHistoricalPlayers(data.historicalPlayers || []); setRegistrations(data.registrations);
      setRatings(data.ratings); setSuspensions(data.suspensions); setTactics(data.tactics); setMatches(data.matches);
      setLineups(data.lineups); setMatchEvents(data.matchEvents); setPlayerMatchStats(data.playerMatchStats);
      setTrainings(data.trainings); setAttendances(data.attendances); setUsers(data.users.map(normalizeUser)); setAuditLogs(data.auditLogs);
      if (target?.seasonId) setSelectedSeasonId(target.seasonId);
      if (!target && notification.entityType === 'TRAINING') {
        const { data: details } = await apiClient.get(`/notifications/${notification._id}/training`);
        return { training: details.training };
      }
      if (!target) { addToast('Nội dung không còn khả dụng hoặc bạn không có quyền xem.', 'error'); return false; }
      return true;
    } catch (error) { addToast(messageFor(error), 'error'); return false; }
  };
  const login = async (email, password) => {
    try {
      const { data } = await apiClient.post('/auth/login', { email, password });
      setAccessToken(data.accessToken);
      const user = normalizeUser(data.user);
      setDataError(''); setDataLoading(!user.mustChangePassword); setCurrentUser(user);
      return { ok: true, user };
    } catch (error) { return { ok: false, message: messageFor(error) }; }
  };
  const logout = async () => {
    try { await apiClient.post('/auth/logout'); }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
    setActiveTeam(null); setSelectedTeamId(''); setTeams([]); setTeamsLoaded(false);
    setAccessToken(null); setCurrentUser(null); setDataError(''); setDataLoading(false);
    setTeam(EMPTY_TEAM); setSeasons([]); setPlayers([]); setHistoricalPlayers([]); setRegistrations([]); setRatings([]); setSuspensions([]); setTactics([]); setMatches([]); setLineups([]); setMatchEvents([]); setPlayerMatchStats([]); setTrainings([]); setAttendances([]); setUsers([]); setNotifications([]); setUnreadNotificationCount(0); setNotificationCursor(undefined); setAuditLogs([]); setSelectedSeasonId('');
    return { ok: true };
  };
  const changePassword = async (currentPassword, newPassword) => {
    try {
      await apiClient.post('/auth/change-password', { currentPassword, newPassword });
      setActiveTeam(null); setSelectedTeamId(''); setTeams([]); setTeamsLoaded(false); clearTeamData();
      setAccessToken(null); setCurrentUser(null); setDataLoading(false);
      addToast('Đã đổi mật khẩu. Vui lòng đăng nhập lại.', 'success');
      return { ok: true };
    } catch (error) { return { ok: false, message: messageFor(error) }; }
  };
  const createPlayerWithRegistration = async (payload) => {
    try {
      const { data } = await apiClient.post('/players', { ...payload, shirtNumber: Number(payload.shirtNumber), heightCm: payload.heightCm ? Number(payload.heightCm) : null, weightKg: payload.weightKg ? Number(payload.weightKg) : null, seasonId: selectedSeasonId });
      setPlayers((previous) => [data.player, ...previous]); setRegistrations((previous) => [data.registration, ...previous]);
      addToast(`Đã thêm cầu thủ ${data.player.fullName}.`, 'success'); return { ok: true, playerId: data.player._id };
    } catch (error) { const message = messageFor(error); addToast(message, 'error'); return { ok: false, fieldError: error.response?.data?.error?.code === 'SHIRT_NUMBER_TAKEN' ? { shirtNumber: message } : undefined }; }
  };
  const registerExistingPlayer = async (id, payload) => {
    try { const { data } = await apiClient.post(`/players/${id}/registrations`, { ...payload, seasonId: selectedSeasonId, shirtNumber: Number(payload.shirtNumber) }); setRegistrations((old) => [...old, data.registration]); addToast('Đã đăng ký cầu thủ vào mùa giải.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const createMatch = async (payload, conflictReason = null) => {
    try {
      const { data } = await apiClient.post('/matches', { ...payload, seasonId: selectedSeasonId, conflictReason });
      setMatches((previous) => [data.match, ...previous]); addToast('Đã tạo lịch trận.', 'success'); return { ok: true, match: data.match };
    } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const publishMatch = async (id) => {
    try {
      const { data } = await apiClient.post(`/matches/${id}/publish`);
      setMatches((previous) => previous.map((m) => m._id === id ? data.match : m)); addToast('Đã công bố lịch thi đấu.', 'success'); return { ok: true };
    } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const saveLineup = async (matchId, lineupData, publish = false) => {
    try {
      const { data } = await apiClient.put(`/matches/${matchId}/lineup`, { ...lineupData, publish });
      setLineups((previous) => [...previous.filter((l) => l.matchId !== matchId), data.lineup]);
      addToast(publish ? 'Đã công bố đội hình.' : 'Đã lưu đội hình.', 'success'); return { ok: true, lineup: data.lineup };
    } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const markNotificationRead = async (id) => {
    try { const { data } = await apiClient.patch(`/notifications/${id}/read`); if (notifications.some((n) => n._id === id && !n.readAt)) setUnreadNotificationCount((count) => Math.max(0, count - 1)); setNotifications((prev) => prev.map((n) => n._id === id ? data.notification : n)); }
    catch (error) { addToast(messageFor(error), 'error'); }
  };
  const markAllNotificationsRead = async () => {
    try { await apiClient.patch('/notifications/read-all'); const { data } = await apiClient.get('/notifications'); setNotifications((old) => old.map((n) => n.readAt ? n : { ...n, readAt: new Date().toISOString() })); setUnreadNotificationCount(data.unreadCount); addToast('Đã đánh dấu thông báo đã đọc.', 'success'); }
    catch (error) { addToast(messageFor(error), 'error'); }
  };
  const loadMoreNotifications = async () => {
    if (!notificationCursor || loadingNotifications) return;
    setLoadingNotifications(true);
    try { const { data } = await apiClient.get('/notifications', { params: { before: notificationCursor } }); setNotifications((old) => [...old, ...data.notifications.filter((n) => !old.some((item) => item._id === n._id))]); setNotificationCursor(data.nextCursor); setUnreadNotificationCount(data.unreadCount); }
    catch (error) { addToast(messageFor(error), 'error'); } finally { setLoadingNotifications(false); }
  };
  const updatePlayer = async (id, profile, registration = null, profileRevision) => {
    try { const { data } = await apiClient.put(`/players/${id}`, { seasonId: selectedSeasonId, profile, registration, profileRevision }); setPlayers((old) => old.map((p) => p._id === id ? data.player : p)); if (data.registration) setRegistrations((old) => old.map((r) => r._id === data.registration._id ? data.registration : r)); addToast('Đã cập nhật hồ sơ.', 'success'); return { ok: true }; }
    catch (error) { const message = messageFor(error); addToast(message, 'error'); return { ok: false, fieldError: error.response?.data?.error?.code === 'SHIRT_NUMBER_TAKEN' ? { shirtNumber: message } : undefined }; }
  };
  const uploadPlayerAvatar = async (id, file) => {
    try { const form = new FormData(); form.append('avatar', file); const { data } = await apiClient.post(`/players/${id}/avatar`, form, { headers: { 'Content-Type': undefined } }); setPlayers((old) => old.map((p) => p._id === id ? data.player : p)); addToast('Đã cập nhật ảnh cầu thủ.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const archivePlayer = async (id, reason) => {
    try { const { data } = await apiClient.post(`/players/${id}/archive`, { reason }); setPlayers((old) => old.map((p) => p._id === id ? data.player : p)); addToast('Đã lưu trữ cầu thủ.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const upsertRating = async (id, seasonId, ratings, editRevision) => {
    try { const { data } = await apiClient.put(`/players/${id}/ratings`, { seasonId, ratings, editRevision }); setRatings((old) => [...old.filter((r) => !(r.playerId === id && r.seasonId === seasonId)), data.rating]); addToast('Đã cập nhật chỉ số.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const saveTacticTemplate = async (payload) => {
    try { const { data } = await apiClient.post('/tactics', payload); setTactics((old) => [...old, data.tactic]); addToast('Đã lưu mẫu chiến thuật.', 'success'); return data.tactic; }
    catch (error) { addToast(messageFor(error), 'error'); return null; }
  };
  const updateTacticTemplate = async (id, payload) => {
    try { const { data } = await apiClient.patch(`/tactics/${id}`, payload); setTactics((old) => old.map((t) => t._id === id ? data.tactic : t)); addToast('Đã cập nhật mẫu chiến thuật.', 'success'); return data.tactic; }
    catch (error) { addToast(messageFor(error), 'error'); return null; }
  };
  const deleteTacticTemplate = async (id, editRevision) => {
    try { await apiClient.delete(`/tactics/${id}`, { data: { editRevision } }); setTactics((old) => old.filter((t) => t._id !== id)); addToast('Đã xóa mẫu chiến thuật.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const createTraining = async (payload, conflictReason) => {
    try { const { data } = await apiClient.post('/trainings', { ...payload, seasonId: selectedSeasonId, conflictReason }); setTrainings((old) => [data.training, ...old]); addToast('Đã tạo buổi tập.', 'success'); return data.training; }
    catch (error) { addToast(messageFor(error), 'error'); return null; }
  };
  const updateTraining = async (id, payload) => {
    try { const { data } = await apiClient.put(`/trainings/${id}`, payload); setTrainings((old) => old.map((t) => t._id === id ? data.training : t)); addToast('Đã cập nhật buổi tập.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const rescheduleMatch = async (id, payload) => {
    try { const { data } = await apiClient.put(`/matches/${id}/schedule`, payload); setMatches((old) => old.map((m) => m._id === id ? data.match : m)); addToast('Đã đổi lịch trận.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const transitionTrainingStatus = async (id, status, reason) => {
    try { const { data } = await apiClient.post(`/trainings/${id}/status`, { status, reason }); setTrainings((old) => old.map((t) => t._id === id ? data.training : t)); addToast('Đã cập nhật buổi tập.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const saveAttendances = async (id, attendance, finalize = false, attendanceVersion) => {
    try { const { data } = await apiClient.put(`/trainings/${id}/attendance`, { attendance, finalize, attendanceVersion }); setTrainings((old) => old.map((t) => t._id === id ? data.training : t)); setAttendances((old) => [...old.filter((a) => a.trainingSessionId !== id), ...data.attendances]); addToast(finalize ? 'Đã chốt điểm danh.' : 'Đã lưu điểm danh.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const finalizeAttendance = (id, attendance, version) => saveAttendances(id, attendance, true, version);
  const reopenAttendance = async (id, reason) => {
    try { const { data } = await apiClient.post(`/trainings/${id}/attendance/reopen`, { reason }); setTrainings((old) => old.map((t) => t._id === id ? data.training : t)); addToast('Đã mở lại điểm danh.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const transitionMatchStatus = async (id, status, reason) => {
    try { const { data } = await apiClient.post(`/matches/${id}/status`, { status, reason }); setMatches((old) => old.map((m) => m._id === id ? data.match : m)); addToast('Đã cập nhật trận đấu.', 'success'); return { ok: true }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const saveMatchResult = async (id, payload, confirm) => {
    try { const { data } = await apiClient.put(`/matches/${id}/result`, { ...payload, confirm }); setMatches((old) => old.map((m) => m._id === id ? data.match : m)); setMatchEvents((old) => [...old.filter((e) => e.matchId !== id), ...data.events]); setPlayerMatchStats((old) => [...old.filter((s) => s.matchId !== id), ...data.stats]); addToast(confirm ? 'Đã xác nhận kết quả.' : 'Đã lưu nháp kết quả.', 'success'); return { ok: true, ...data }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false, conflict: error.response?.data?.error?.code === 'RESULT_VERSION_CONFLICT' }; }
  };
  const reopenMatchResult = async (id, reason) => {
    try { const { data } = await apiClient.post(`/matches/${id}/result/reopen`, { reason }); setMatches((old) => old.map((m) => m._id === id ? data.match : m)); addToast('Đã mở lại kết quả.', 'success'); return { ok: true, match: data.match }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const createUser = async (payload) => {
    try { const { data } = await apiClient.post('/admin/users', payload); setUsers((old) => [...old, normalizeUser(data.user)]); addToast('Đã tạo tài khoản.', 'success'); return data; }
    catch (error) { addToast(messageFor(error), 'error'); return null; }
  };
  const updateUserAccess = async (id, payload) => {
    try { const { data } = await apiClient.put(`/admin/users/${id}/access`, { ...payload, membershipVersion: users.find((u) => u._id === id)?.membershipVersion }); setUsers((old) => old.map((u) => u._id === id ? normalizeUser(data.user) : u)); addToast('Đã cập nhật quyền tài khoản.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const resetUserPassword = async (id) => {
    try { const { data } = await apiClient.post(`/admin/users/${id}/reset-password`, { membershipVersion: users.find((u) => u._id === id)?.membershipVersion }); setUsers((old) => old.map((u) => u._id === id ? normalizeUser(data.user) : u)); addToast('Đã đặt lại mật khẩu.', 'success'); return data; }
    catch (error) { addToast(messageFor(error), 'error'); return null; }
  };
  const uploadTeamLogo = async (file) => {
    try { const form = new FormData(); form.append('logo', file); const { data } = await apiClient.post('/admin/team/logo', form, { headers: { 'Content-Type': undefined } }); setTeam(data.team); addToast('Đã cập nhật logo đội bóng.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const toggleUserLock = async (id) => {
    try { const { data } = await apiClient.post(`/admin/users/${id}/toggle-lock`, { membershipVersion: users.find((u) => u._id === id)?.membershipVersion }); setUsers((old) => old.map((u) => u._id === id ? normalizeUser(data.user) : u)); addToast('Đã cập nhật tài khoản.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const deleteUser = async (id) => {
    try { await apiClient.delete(`/admin/users/${id}`, { data: { membershipVersion: users.find((u) => u._id === id)?.membershipVersion } }); setUsers((old) => old.filter((user) => user._id !== id)); addToast('Đã gỡ thành viên khỏi đội.', 'success'); return { ok: true }; }
    catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const updateTeam = async (payload) => {
    try { const { data } = await apiClient.put('/admin/team', payload); setTeam(data.team); addToast('Đã cập nhật đội bóng.', 'success'); return { ok: true, team: data.team }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const createSeason = async (payload) => {
    try { const { data } = await apiClient.post('/admin/seasons', payload); setSeasons((old) => [...old, data.season]); addToast('Đã tạo mùa giải.', 'success'); return { ok: true }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const setSeasonStatus = async (id, action, reason) => {
    try { const { data } = await apiClient.post(`/admin/seasons/${id}/status`, { action, reason }); setSeasons((old) => old.map((s) => s._id === id ? data.season : s)); addToast('Đã cập nhật mùa giải.', 'success'); return { ok: true }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const activateSeason = (id) => setSeasonStatus(id, 'activate');
  const closeSeason = (id) => setSeasonStatus(id, 'close');
  const reopenSeason = (id, reason) => setSeasonStatus(id, 'reopen', reason);
  const createSuspension = async (payload) => {
    try { const { data } = await apiClient.post('/admin/suspensions', { ...payload, seasonId: selectedSeasonId }); setSuspensions((old) => [...old, data.suspension]); addToast('Đã lưu án treo giò.', 'success'); return { ok: true }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
  };
  const revokeSuspension = async (id, reason) => {
    try { const { data } = await apiClient.post(`/admin/suspensions/${id}/revoke`, { reason }); setSuspensions((old) => old.map((s) => s._id === id ? data.suspension : s)); addToast('Đã thu hồi án treo giò.', 'success'); return { ok: true }; } catch (error) { addToast(messageFor(error), 'error'); return { ok: false }; }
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
          minuteMatchCount: 0,
          passesCompleted: 0,
          passesAttempted: 0,
          passMatchCount: 0,
        };
      }
      return playerStatsMap[pid];
    };

    const recordedAppearances = new Set();
    playerMatchStats.forEach((s) => {
      if (!confirmedIds.has(s.matchId)) return;
      recordedAppearances.add(`${s.matchId}:${s.playerId}`);
      const st = ensurePlayerStat(s.playerId);
      if (s.played) st.appearances += 1;
      if (s.started) st.starts += 1;
      if (s.minutesPlayed != null) { st.minutesPlayed += s.minutesPlayed; st.minuteMatchCount += 1; }
      if (s.passesAttempted != null && s.passesCompleted != null) {
        st.passesCompleted += s.passesCompleted;
        st.passesAttempted += s.passesAttempted;
        st.passMatchCount += 1;
      }
    });

    // Older confirmed matches may not have a stats row for every participant.
    missingLineupAppearances(lineups, matchEvents, confirmedIds, recordedAppearances).forEach(({ playerId, started }) => { const stats = ensurePlayerStat(playerId); stats.appearances += 1; if (started) stats.starts += 1; });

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
  }, [matches, selectedSeasonId, playerMatchStats, matchEvents, lineups, trainings, attendances]);

  const value = {
    teams, setTeams, selectedTeamId, teamsLoaded, selectTeam,
    team,
    seasons,
    selectedSeason,
    selectedSeasonId,
    setSelectedSeasonId,
    isSeasonClosed,
    players,
    historicalPlayers,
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
    unreadNotificationCount,
    notificationCursor,
    loadingNotifications,
    loadMoreNotifications,
    auditLogs,
    currentUser,
    authLoading,
    dataLoading,
    dataError,
    reloadData,
    refreshNotificationTarget,
    isAdmin,
    isManager,
    isPlayer,
    canManageSport,
    seasonStats,
    // Actions
    login,
    logout,
    changePassword,
    createPlayerWithRegistration,
    registerExistingPlayer,
    updatePlayer,
    uploadPlayerAvatar,
    archivePlayer,
    upsertRating,
    saveLineup,
    saveTacticTemplate,
    updateTacticTemplate,
    deleteTacticTemplate,
    createMatch,
    publishMatch,
    rescheduleMatch,
    transitionMatchStatus,
    saveMatchResult,
    reopenMatchResult,
    createTraining,
    updateTraining,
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
    updateUserAccess,
    resetUserPassword,
    uploadTeamLogo,
    toggleUserLock,
    deleteUser,
    createSuspension,
    revokeSuspension,
  };

  return <PitchProContext.Provider value={value}>{children}</PitchProContext.Provider>;
}

