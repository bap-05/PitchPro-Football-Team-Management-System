import { useMemo, useState } from 'react';
import { useActionFeedback } from '../hooks/useActionFeedback';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Play,
  Flag,
  CheckCircle2,
  RotateCcw,
  Plus,
  Trash2,
  Lock,
  Send,
  AlertCircle,
  CircleDot,
  ArrowDownUp,
  RectangleVertical,
  Clock3,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Save,
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import {
  MATCH_STATUS_META,
  formatDate,
  formatMinute,
  formatTime24,
  dateTimeInZone,
} from '../utils/format';

const EVENT_LABELS = {
  GOAL: 'Bàn thắng',
  OWN_GOAL: 'Phản lưới nhà',
  YELLOW: 'Thẻ vàng',
  SECOND_YELLOW: 'Thẻ vàng thứ hai (Truất quyền)',
  RED: 'Thẻ đỏ trực tiếp',
  SUBSTITUTION: 'Thay người',
};

export function MatchDetailPage() {
  const { id } = useParams();
  const {
    team,
    matches,
    lineups,
    matchEvents,
    playerMatchStats,
    players,
    historicalPlayers,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    publishMatch,
    rescheduleMatch,
    transitionMatchStatus,
    saveMatchResult,
    reopenMatchResult,
    reloadData,
  } = usePitchPro();
  const { addToast } = useToast();
  const { feedback: actionFeedback, run: runAction, pending: actionPending } = useActionFeedback();

  const match = matches.find((m) => m._id === id);
  const lineup = lineups.find((l) => l.matchId === id);

  const initialEvents = useMemo(
    () =>
      matchEvents
        .filter((e) => e.matchId === id)
        .sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.sequence - b.sequence),
    [matchEvents, id]
  );

  const initialStats = useMemo(
    () => playerMatchStats.filter((s) => s.matchId === id),
    [playerMatchStats, id]
  );

  const [tab, setTab] = useState('events');
  const [scoreFor, setScoreFor] = useState(match?.scoreFor ?? 0);
  const [scoreAgainst, setScoreAgainst] = useState(match?.scoreAgainst ?? 0);
  const [actualMinutes, setActualMinutes] = useState(
    match?.actualDurationSeconds ? Math.ceil(match.actualDurationSeconds / 60) : 90
  );
  const [draftEvents, setDraftEvents] = useState(initialEvents);
  const [draftStats, setDraftStats] = useState(initialStats);
  const [resultVersion, setResultVersion] = useState(match?.resultVersion ?? 0);
  const [resultConflict, setResultConflict] = useState(false);
  const resultEditable = canManageSport && !isSeasonClosed && ['IN_PROGRESS', 'COMPLETED'].includes(match?.status) && match?.resultState === 'DRAFT';
  const displayEvents = resultEditable ? draftEvents : initialEvents;
  const displayStats = resultEditable ? draftStats : initialStats;
  const timelineEvents = useMemo(() => {
    return [...displayEvents]
      .sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.sequence - b.sequence)
      .reduce((state, event) => {
        const teamGoals = state.teamGoals + Number((event.eventType === 'GOAL' && event.side === 'TEAM') || (event.eventType === 'OWN_GOAL' && event.side === 'OPPONENT'));
        const opponentGoals = state.opponentGoals + Number((event.eventType === 'GOAL' && event.side === 'OPPONENT') || (event.eventType === 'OWN_GOAL' && event.side === 'TEAM'));
        return { teamGoals, opponentGoals, events: [...state.events, { ...event, score: `${teamGoals} – ${opponentGoals}` }] };
      }, { teamGoals: 0, opponentGoals: 0, events: [] }).events;
  }, [displayEvents]);

  // Add Event inline state
  const [newEvent, setNewEvent] = useState({
    eventType: 'GOAL',
    side: 'TEAM',
    minute: 45,
    playerId: '',
    assistPlayerId: '',
    playerOutId: '',
    playerInId: '',
  });

  // Modals
  const [confirmState, setConfirmState] = useState({ open: false, type: '', reason: '' });
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ scheduledAt: '', expectedEndsAt: '', venue: '', reason: '', conflictReason: '' });

  const playerMap = useMemo(() => new Map([...historicalPlayers, ...players].map((p) => [p._id, p])), [players, historicalPlayers]);
  const activeSquadPlayers = useMemo(
    () => [...(lineup?.starters || []), ...(lineup?.substitutes || [])].map((member) => ({ ...playerMap.get(member.playerId), _id: member.playerId, shirtNumber: member.shirtNumber })).filter((p) => p.fullName),
    [lineup, playerMap]
  );

  if (!match || (isPlayer && match.publicationState !== 'PUBLISHED')) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Không tìm thấy trận đấu"
        description="Trận đấu không tồn tại hoặc chưa được công bố."
        action={
          <Link to="/matches">
            <Button variant="secondary">Quay lại lịch thi đấu</Button>
          </Link>
        }
      />
    );
  }

  const meta = MATCH_STATUS_META[match.status];
  const hideResultForPlayer = isPlayer && match.status === 'COMPLETED' && match.resultState === 'DRAFT';
  const canEditResult = resultEditable;

  const handleAddEvent = async () => {
    const seq = draftEvents.reduce((max, e) => Math.max(max, e.sequence || 0), 0) + 1;
    const elapsedSeconds = Math.max(0, Number(newEvent.minute) * 60);

    if (newEvent.side === 'TEAM' && newEvent.eventType !== 'SUBSTITUTION' && !newEvent.playerId) {
      addToast('Sự kiện của đội nhà phải chọn cầu thủ (BR-28).', 'error');
      return;
    }
    if (newEvent.side === 'TEAM' && newEvent.eventType === 'SUBSTITUTION' && (!newEvent.playerOutId || !newEvent.playerInId)) {
      addToast('Thay người phải chọn cầu thủ ra và cầu thủ vào (BR-12).', 'error');
      return;
    }
    if (
      newEvent.side === 'TEAM' && newEvent.eventType === 'GOAL' &&
      newEvent.assistPlayerId &&
      newEvent.assistPlayerId === newEvent.playerId
    ) {
      addToast('Người kiến tạo phải khác người ghi bàn (BR-14).', 'error');
      return;
    }

    const ev = {
      _id: `ev_tmp_${seq}`,
      matchId: match._id,
      eventType: newEvent.eventType,
      side: newEvent.side,
      playerId: newEvent.side === 'TEAM' ? newEvent.playerId || null : null,
      assistPlayerId:
        newEvent.side === 'TEAM' && newEvent.eventType === 'GOAL'
          ? newEvent.assistPlayerId || null
          : null,
      playerOutId: newEvent.side === 'TEAM' && newEvent.eventType === 'SUBSTITUTION' ? newEvent.playerOutId : null,
      playerInId: newEvent.side === 'TEAM' && newEvent.eventType === 'SUBSTITUTION' ? newEvent.playerInId : null,
      elapsedSeconds,
      sequence: seq,
    };

    const events = [...draftEvents, ev].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.sequence - b.sequence);
    const result = await runAction('event', () => saveMatchResult(match._id, {
      scoreFor: Number(scoreFor), scoreAgainst: Number(scoreAgainst), resultVersion,
      actualDurationSeconds: Math.max(Number(actualMinutes) * 60, elapsedSeconds), events, stats: draftStats,
    }, false));
    if (result.ok) {
      setDraftEvents(result.events);
      setResultVersion(result.match.resultVersion);
      setActualMinutes(Math.max(Number(actualMinutes), Math.ceil(elapsedSeconds / 60)));
    }
    if (result.conflict) setResultConflict(true);
  };

  const handleDeleteEvent = async (eventId) => {
    const events = draftEvents.filter((event) => event._id !== eventId);
    const result = await runAction('delete-event', () => saveMatchResult(match._id, {
      scoreFor: Number(scoreFor), scoreAgainst: Number(scoreAgainst), resultVersion,
      actualDurationSeconds: Number(actualMinutes) * 60, events, stats: draftStats,
    }, false));
    if (result.ok) { setDraftEvents(result.events); setDraftStats(result.stats); setResultVersion(result.match.resultVersion); }
    if (result.conflict) setResultConflict(true);
  };

  // BR-17 score check before confirm
  const validateBeforeConfirm = () => {
    let calcFor = 0;
    let calcAgainst = 0;
    draftEvents.forEach((ev) => {
      if (ev.eventType === 'GOAL') {
        if (ev.side === 'TEAM') calcFor += 1;
        else calcAgainst += 1;
      } else if (ev.eventType === 'OWN_GOAL') {
        if (ev.side === 'TEAM') calcAgainst += 1;
        else calcFor += 1;
      }
    });

    if (Number(scoreFor) !== calcFor || Number(scoreAgainst) !== calcAgainst) {
      addToast(
        `Tỷ số nhập (${scoreFor}-${scoreAgainst}) chưa khớp sự kiện ghi bàn/phản lưới (${calcFor}-${calcAgainst}) (FR-M06, BR-17).`,
        'error'
      );
      return false;
    }
    return true;
  };

  const handleConfirmResult = async () => {
    if (!validateBeforeConfirm()) return false;
    const result = await runAction('confirm', () => saveMatchResult(
      match._id,
      {
        scoreFor,
        scoreAgainst,
        resultVersion,
        actualDurationSeconds: Number(actualMinutes) * 60,
        events: draftEvents,
        stats: draftStats,
      },
      true
    ));
    if (result.ok) setResultVersion(result.match.resultVersion);
    if (result.conflict) setResultConflict(true);
    return result.ok;
  };

  const handleStatChange = (playerId, field, value) => {
    setDraftStats((prev) => {
      const idx = prev.findIndex((s) => s.playerId === playerId);
      const val = value === '' ? null : Math.max(0, Number(value));
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], [field]: val };
        return copy;
      }
      return [
        ...prev,
        {
          _id: `pms_tmp_${playerId}`,
          matchId: match._id,
          playerId,
          started: false,
          played: true,
          minutesPlayed: field === 'minutesPlayed' ? val : null,
          passesCompleted: field === 'passesCompleted' ? val : null,
          passesAttempted: field === 'passesAttempted' ? val : null,
        },
      ];
    });
  };

  const handleSaveDraft = async () => {
    const result = await runAction('draft', () => saveMatchResult(match._id, {
      scoreFor, scoreAgainst, resultVersion, actualDurationSeconds: Number(actualMinutes) * 60,
      events: draftEvents, stats: draftStats,
    }, false));
    if (result.ok) { setResultVersion(result.match.resultVersion); setDraftEvents(result.events); setDraftStats(result.stats); }
    if (result.conflict) setResultConflict(true);
  };

  const lineupMembers = [...(lineup?.starters || []), ...(lineup?.substitutes || [])];
  const statPlayerIds = canEditResult ? lineupMembers.map((member) => member.playerId) : displayStats.map((stat) => stat.playerId);
  const statRows = statPlayerIds.map((playerId) => ({
    playerId,
    player: playerMap.get(playerId),
    member: lineupMembers.find((member) => member.playerId === playerId),
    stat: displayStats.find((stat) => stat.playerId === playerId),
    starts: Boolean(lineup?.starters?.some((member) => member.playerId === playerId)),
  }));

  return (
    <div className="space-y-6">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/matches"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Danh sách trận đấu
        </Link>

        {canManageSport && !isSeasonClosed && (
          <div className="flex flex-wrap gap-2">
            {match.publicationState === 'DRAFT' && (
              <Button size="sm" variant="secondary" loading={actionFeedback.key === 'publish' && actionPending} disabled={actionPending} onClick={() => runAction('publish', () => publishMatch(match._id))}>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Công bố lịch
              </Button>
            )}
            {match.status === 'SCHEDULED' && (
              <>
                <Button size="sm" variant="secondary" onClick={() => setConfirmState({ open: true, type: 'POSTPONE_MATCH', reason: '' })}>Hoãn trận</Button>
                <Button size="sm" onClick={() => transitionMatchStatus(match._id, 'IN_PROGRESS')}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Bắt đầu trận
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmState({ open: true, type: 'CANCEL_MATCH', reason: '' })}
                >
                  Hủy trận
                </Button>
              </>
            )}
            {['SCHEDULED', 'POSTPONED'].includes(match.status) && <Button size="sm" variant="secondary" onClick={() => {
              const localDateTime = (date) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: team.timezone || 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(date)).map(({ type, value }) => [type, value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
              setScheduleForm({ scheduledAt: localDateTime(match.scheduledAt), expectedEndsAt: localDateTime(match.expectedEndsAt || new Date(new Date(match.scheduledAt).getTime() + 7200000)), venue: match.venue, reason: '', conflictReason: '', scheduleRevision: match.scheduleRevision ?? 0 });
              setScheduleOpen(true);
            }}>Đổi lịch</Button>}
            {match.status === 'IN_PROGRESS' && (
              <Button size="sm" onClick={() => transitionMatchStatus(match._id, 'COMPLETED')}>
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                Kết thúc trận
              </Button>
            )}
            {match.status === 'COMPLETED' && match.resultState === 'CONFIRMED' && (
              <Button
                size="sm"
                variant="warning"
                onClick={() => setConfirmState({ open: true, type: 'REOPEN_RESULT', reason: '' })}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Mở lại kết quả
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Scoreboard Header Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={meta.tone}>{meta.label}</Badge>
              <Badge tone="slate">{match.competition}</Badge>
              <Badge tone="slate">{match.venueType}</Badge>
              {match.status === 'COMPLETED' && (
                <Badge tone={match.resultState === 'CONFIRMED' ? 'emerald' : 'amber'}>
                  {match.resultState === 'CONFIRMED' ? 'CONFIRMED' : 'DRAFT (Đang điều chỉnh)'}
                </Badge>
              )}
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {formatDate(match.scheduledAt, team.timezone)} · {formatTime24(match.scheduledAt, team.timezone)} · {match.venue}
            </span>
          </div>

          <div className="grid grid-cols-3 items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-sm font-bold text-slate-900 sm:text-lg dark:text-slate-100">{team.name}</p>
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Đội của bạn</p>
            </div>

            <div>
              {match.status === 'COMPLETED' ? (
                hideResultForPlayer ? (
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    Kết quả đang được điều chỉnh
                  </p>
                ) : (
                  <p className="font-mono text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-4xl dark:text-slate-100">
                    {canEditResult ? `${scoreFor} - ${scoreAgainst}` : `${match.scoreFor} - ${match.scoreAgainst}`}
                  </p>
                )
              ) : (
                <p className="font-mono text-2xl font-bold text-slate-400">VS</p>
              )}
              {match.actualDurationSeconds && !hideResultForPlayer && (
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  {Math.ceil(match.actualDurationSeconds / 60)} phút thi đấu
                </p>
              )}
            </div>

            <div>
              <p className="text-sm font-bold text-slate-900 sm:text-lg dark:text-slate-100">{match.opponent}</p>
              <p className="text-[11px] font-medium text-slate-500">Đối thủ</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {(resultConflict || (canManageSport && (match.resultVersion ?? 0) !== resultVersion)) && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"><span>Kết quả đã thay đổi ở nơi khác. Tải lại sẽ bỏ các chỉnh sửa chưa lưu trên trang này.</span><Button size="sm" variant="secondary" onClick={reloadData}>Bỏ chỉnh sửa và tải lại</Button></div>}
      {hideResultForPlayer ? (
        <EmptyState
          icon={Lock}
          title="Kết quả đang được điều chỉnh"
          description="HLV đang rà soát lại dữ liệu trận đấu. Thống kê và diễn biến chi tiết sẽ hiển thị sau khi được xác nhận."
        />
      ) : (
        <>
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            {[
              { id: 'events', label: `Diễn biến trận đấu (${displayEvents.length})` },
              { id: 'stats', label: 'Chỉ số cầu thủ' },
              { id: 'lineup', label: 'Đội hình trận' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'events' && (
            <div className={canEditResult ? 'grid grid-cols-1 gap-6 lg:grid-cols-3' : 'grid grid-cols-1 gap-6'}>
              {/* Event Timeline */}
              <Card className={canEditResult ? 'lg:col-span-2' : ''}>
                <CardHeader className="flex-wrap gap-3">
                  <div>
                    <CardTitle>Diễn biến theo thời gian</CardTitle>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Những khoảnh khắc đáng chú ý của trận đấu</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{displayEvents.length} sự kiện</span>
                </CardHeader>
                <CardContent>
                  {displayEvents.length === 0 ? (
                    <EmptyState
                      title="Chưa có sự kiện nào"
                      description="Các sự kiện bàn thắng, thẻ phạt và thay người sẽ xuất hiện ở đây."
                    />
                  ) : (
                    <ul className="relative space-y-3 before:absolute before:bottom-5 before:left-[3.625rem] before:top-5 before:w-px before:bg-slate-200 dark:before:bg-slate-700 sm:before:left-[4.375rem]">
                      {timelineEvents.map((ev, index) => {
                        const mainPlayer = playerMap.get(ev.playerId);
                        const assistPlayer = playerMap.get(ev.assistPlayerId);
                        const pOut = playerMap.get(ev.playerOutId);
                        const pIn = playerMap.get(ev.playerInId);
                        const isGoal = ev.eventType === 'GOAL' || ev.eventType === 'OWN_GOAL';
                        const isSubstitution = ev.eventType === 'SUBSTITUTION';
                        const Icon = isGoal ? CircleDot : isSubstitution ? ArrowDownUp : RectangleVertical;
                        const iconColor = isGoal ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' : isSubstitution ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-400' : ev.eventType === 'YELLOW' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400';

                        return (
                          <li key={ev._id} className="match-event-enter relative flex items-start gap-2 text-sm sm:gap-3" style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}>
                              <span className="w-8 shrink-0 pt-3.5 text-right font-mono text-xs font-bold text-slate-500 tabular-nums dark:text-slate-400 sm:w-10">
                                {formatMinute(ev.elapsedSeconds)}
                              </span>
                              <span className={`relative z-10 mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-4 ring-white dark:ring-slate-900 ${isGoal ? 'goal-icon' : ''} ${iconColor}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                              <div className={`min-w-0 flex-1 rounded-xl border px-3.5 py-3 sm:px-4 ${ev.side === 'TEAM' ? 'border-emerald-100 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20' : 'border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-800/40'}`}>
                                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><span className="font-bold text-slate-900 dark:text-slate-100">{EVENT_LABELS[ev.eventType]}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ev.side === 'TEAM' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>{ev.side === 'TEAM' ? team.name : match.opponent}</span></div>
                                  {isGoal && <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100" aria-label={`Tỷ số sau bàn thắng ${ev.score}`}>{ev.score}</span>}
                                </div>
                                {isSubstitution && ev.side === 'TEAM' ? <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium"><span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><ArrowDownLeft className="sub-arrow-in h-3.5 w-3.5" aria-hidden="true" />Vào: {pIn?.fullName || '—'}</span><span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400"><ArrowUpRight className="sub-arrow-out h-3.5 w-3.5" aria-hidden="true" />Ra: {pOut?.fullName || '—'}</span></div> : <p className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">{ev.side === 'TEAM' ? mainPlayer?.fullName || '—' : 'Cầu thủ đối phương'}</p>}
                                {assistPlayer && ev.eventType === 'GOAL' && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Kiến tạo: <span className="font-semibold text-slate-700 dark:text-slate-300">{assistPlayer.fullName}</span></p>}
                              </div>
                              {canEditResult && (
                              <button
                                type="button"
                                aria-label="Xóa sự kiện và lưu bản nháp hiện tại"
                                title="Xóa sự kiện và lưu bản nháp hiện tại"
                                disabled={actionPending}
                                onClick={() => handleDeleteEvent(ev._id)}
                                className="mt-2 rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>

              {/* Coach Result & Event Editor */}
              {canEditResult && (
                <Card>
                  <CardHeader>
                    <CardTitle>Nhập kết quả & Sự kiện</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-3 gap-2">
                      <Field label="Bàn thắng">
                        <Input
                          type="number"
                          min={0}
                          value={scoreFor}
                          onChange={(e) => setScoreFor(e.target.value)}
                        />
                      </Field>
                      <Field label="Bàn thua">
                        <Input
                          type="number"
                          min={0}
                          value={scoreAgainst}
                          onChange={(e) => setScoreAgainst(e.target.value)}
                        />
                      </Field>
                      <Field label="Phút thực">
                        <Input
                          type="number"
                          min={1}
                          value={actualMinutes}
                          onChange={(e) => setActualMinutes(e.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Thêm sự kiện mới
                      </p>
                      <p className="text-xs text-slate-500">Thêm hoặc xóa sự kiện sẽ lưu cả bản nháp tỷ số và chỉ số hiện tại.</p>
                      <div className="grid grid-cols-2 gap-2">
                        <Select
                          value={newEvent.eventType}
                          onChange={(e) => setNewEvent({ ...newEvent, eventType: e.target.value })}
                        >
                          {Object.entries(EVENT_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>{lbl}</option>
                          ))}
                        </Select>
                        <Select
                          value={newEvent.side}
                          onChange={(e) => setNewEvent({ ...newEvent, side: e.target.value })}
                        >
                          <option value="TEAM">{team.name}</option>
                          <option value="OPPONENT">{match.opponent}</option>
                        </Select>
                      </div>

                      <Field label="Phút thi đấu">
                        <Input
                          type="number"
                          min={0}
                          max={130}
                          value={newEvent.minute}
                          onChange={(e) => setNewEvent({ ...newEvent, minute: e.target.value })}
                        />
                      </Field>

                      {newEvent.side === 'TEAM' && newEvent.eventType !== 'SUBSTITUTION' && (
                        <>
                          <Select
                            value={newEvent.playerId}
                            onChange={(e) => setNewEvent({ ...newEvent, playerId: e.target.value })}
                          >
                            <option value="">-- Chọn cầu thủ --</option>
                            {activeSquadPlayers.map((p) => (
                              <option key={p._id} value={p._id}>#{p.shirtNumber} {p.fullName}</option>
                            ))}
                          </Select>
                          {newEvent.eventType === 'GOAL' && (
                            <Select
                              value={newEvent.assistPlayerId}
                              onChange={(e) => setNewEvent({ ...newEvent, assistPlayerId: e.target.value })}
                            >
                              <option value="">-- Kiến tạo (không bắt buộc) --</option>
                              {activeSquadPlayers.map((p) => (
                                <option key={p._id} value={p._id}>#{p.shirtNumber} {p.fullName}</option>
                              ))}
                            </Select>
                          )}
                        </>
                      )}

                      {newEvent.eventType === 'SUBSTITUTION' && newEvent.side === 'TEAM' && (
                        <div className="grid grid-cols-2 gap-2">
                          <Select
                            value={newEvent.playerOutId}
                            onChange={(e) => setNewEvent({ ...newEvent, playerOutId: e.target.value })}
                          >
                            <option value="">Ra sân...</option>
                            {activeSquadPlayers.map((p) => (
                              <option key={p._id} value={p._id}>#{p.shirtNumber} {p.fullName}</option>
                            ))}
                          </Select>
                          <Select
                            value={newEvent.playerInId}
                            onChange={(e) => setNewEvent({ ...newEvent, playerInId: e.target.value })}
                          >
                            <option value="">Vào sân...</option>
                            {activeSquadPlayers.map((p) => (
                              <option key={p._id} value={p._id}>#{p.shirtNumber} {p.fullName}</option>
                            ))}
                          </Select>
                        </div>
                      )}

                      <Button variant="secondary" size="sm" onClick={handleAddEvent} loading={actionFeedback.key === 'event' && actionPending} disabled={actionPending} className="w-full">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Thêm sự kiện
                      </Button>
                    </div>

                    <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <Button
                        variant="secondary"
                        loading={actionFeedback.key === 'draft' && actionPending}
                        disabled={actionPending}
                        onClick={handleSaveDraft}
                      >
                        {actionFeedback.key === 'draft' && actionFeedback.status === 'success' && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                        Lưu nháp kết quả
                      </Button>
                      <Button disabled={match.status !== 'COMPLETED' || actionPending} onClick={() => setConfirmState({ open: true, type: 'CONFIRM_RESULT', reason: '' })}>
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Xác nhận kết quả (CONFIRMED)
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {tab === 'stats' && (
            <section className="space-y-4" aria-label="Chỉ số cầu thủ">
              <Card className="overflow-hidden rounded-2xl">
                <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400"><BarChart3 className="h-5 w-5" aria-hidden="true" /></span>
                    <div><h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Thông số cầu thủ</h2><p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{canEditResult ? 'Chỉ số được lưu cùng bản nháp kết quả và diễn biến trận.' : 'Thời gian thi đấu và hiệu quả chuyền bóng trong trận.'}</p></div>
                  </div>
                  {canEditResult && <Button onClick={handleSaveDraft} loading={actionFeedback.key === 'draft' && actionPending} disabled={actionPending}><Save className="h-4 w-4" aria-hidden="true" />Lưu nháp</Button>}
                </div>
              </Card>

              {statRows.length === 0 ? (
                <EmptyState icon={BarChart3} title="Chưa có chỉ số cầu thủ" description={canEditResult ? 'Cần công bố đội hình trận trước khi nhập chỉ số.' : 'Chỉ số thi đấu sẽ xuất hiện khi có dữ liệu.'} />
              ) : (
                <Card className="overflow-hidden rounded-2xl">
                  <div className="hidden grid-cols-[minmax(210px,2fr)_minmax(120px,1fr)_minmax(105px,0.8fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_minmax(135px,1fr)] gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3 text-[11px] font-bold uppercase tracking-wide text-slate-500 lg:grid dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400"><span>Cầu thủ</span><span>Vai trò</span><span>Phút thi đấu</span><span>Chuyền đúng</span><span>Tổng chuyền</span><span>Chính xác</span></div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {statRows.map(({ playerId, player, member, stat, starts }) => {
                      const accuracy = stat?.passesCompleted != null && stat?.passesAttempted > 0 && stat.passesCompleted <= stat.passesAttempted ? Math.round(stat.passesCompleted / stat.passesAttempted * 100) : null;
                      const name = player?.fullName || 'Cầu thủ';
                      return (
                        <li key={playerId} className="match-stat-row grid gap-3 px-5 py-4 transition-colors hover:bg-emerald-50/30 lg:grid-cols-[minmax(210px,2fr)_minmax(120px,1fr)_minmax(105px,0.8fr)_minmax(110px,0.8fr)_minmax(110px,0.8fr)_minmax(135px,1fr)] lg:items-center dark:hover:bg-emerald-950/10">
                          <div className="flex min-w-0 items-center gap-3"><PlayerAvatar src={player?.avatarUrl} name={name} size="md" /><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{name}</p><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{member?.shirtNumber != null ? `#${member.shirtNumber}` : 'Cầu thủ'}{member?.position ? ` · ${member.position}` : ''}</p></div></div>
                          <div><Badge tone={(starts || stat?.started) ? 'emerald' : 'slate'}>{(starts || stat?.started) ? 'Đá chính' : stat?.played ? 'Dự bị vào sân' : stat ? 'Không ra sân' : 'Chưa có chỉ số'}</Badge></div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:contents">
                            <div><span className="mb-1 block text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Phút thi đấu</span>{canEditResult ? <Input type="number" min={0} step={1} aria-label={`Phút thi đấu của ${name}`} className="h-9 max-w-24 font-mono tabular-nums" placeholder="—" value={stat?.minutesPlayed ?? ''} onChange={(e) => handleStatChange(playerId, 'minutesPlayed', e.target.value)} /> : <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-200">{stat?.minutesPlayed != null ? `${stat.minutesPlayed}′` : '—'}</span>}</div>
                            <div><span className="mb-1 block text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Chuyền đúng</span>{canEditResult ? <Input type="number" min={0} step={1} aria-label={`Chuyền đúng của ${name}`} className="h-9 max-w-24 font-mono tabular-nums" placeholder="—" value={stat?.passesCompleted ?? ''} onChange={(e) => handleStatChange(playerId, 'passesCompleted', e.target.value)} /> : <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-200">{stat?.passesCompleted ?? '—'}</span>}</div>
                            <div><span className="mb-1 block text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Tổng chuyền</span>{canEditResult ? <Input type="number" min={0} step={1} aria-label={`Tổng đường chuyền của ${name}`} className="h-9 max-w-24 font-mono tabular-nums" placeholder="—" value={stat?.passesAttempted ?? ''} onChange={(e) => handleStatChange(playerId, 'passesAttempted', e.target.value)} /> : <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-200">{stat?.passesAttempted ?? '—'}</span>}</div>
                            <div><span className="mb-1 block text-[10px] font-semibold uppercase text-slate-400 lg:hidden">Chính xác</span><div className="flex items-center gap-2"><span className="min-w-10 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{accuracy == null ? '—' : `${accuracy}%`}</span>{accuracy != null && <span className="h-1.5 w-14 overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950" aria-hidden="true"><span className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${accuracy}%` }} /></span>}</div></div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}
            </section>
          )}

          {tab === 'lineup' && (
            <Card>
              <CardHeader>
                <CardTitle>Đội hình xuất phát ({lineup?.formation || 'Chưa thiết lập'})</CardTitle>
                <Link to="/lineups" className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
                  Mở sa bàn chiến thuật →
                </Link>
              </CardHeader>
              <CardContent>
                {!lineup || (isPlayer && lineup.status !== 'PUBLISHED') ? (
                  <EmptyState title="Chưa có đội hình công bố" description="Vào mục Đội hình để thiết lập và công bố." />
                ) : (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Đá chính (11)</p>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                        {lineup.starters.map((st) => {
                          const p = playerMap.get(st.playerId);
                          return (
                            <div key={st.playerId} className="flex items-center justify-between px-3 py-2 text-xs">
                              <div className="flex items-center gap-2.5">
                                <ShirtBadge number={st.shirtNumber} isGk={st.position === 'GK'} size="sm" />
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{p?.fullName}</span>
                              </div>
                              <span className="font-mono font-bold text-slate-500">{st.position}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Dự bị</p>
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                        {lineup.substitutes.map((sub) => {
                          const p = playerMap.get(sub.playerId);
                          return (
                            <div key={sub.playerId} className="flex items-center justify-between px-3 py-2 text-xs">
                              <div className="flex items-center gap-2.5">
                                <ShirtBadge number={sub.shirtNumber} isGk={sub.position === 'GK'} size="sm" />
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{p?.fullName}</span>
                              </div>
                              <span className="font-mono text-slate-500">{sub.position}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Modal open={scheduleOpen} onClose={() => setScheduleOpen(false)} title="Đổi lịch trận đấu" maxWidth="max-w-lg">
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          const [startDate, startTime] = scheduleForm.scheduledAt.split('T'), [endDate, endTime] = scheduleForm.expectedEndsAt.split('T');
          const start = dateTimeInZone(startDate, startTime, team.timezone), end = dateTimeInZone(endDate, endTime, team.timezone);
          if (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start) { addToast('Thời gian trận đấu không hợp lệ.', 'error'); return; }
          const result = await runAction('schedule', () => rescheduleMatch(match._id, { ...scheduleForm, scheduledAt: start.toISOString(), expectedEndsAt: end.toISOString() }));
          if (result.ok) setScheduleOpen(false);
        }}>
          <Field label="Bắt đầu" required><Input type="datetime-local" required value={scheduleForm.scheduledAt} onChange={(e) => setScheduleForm({ ...scheduleForm, scheduledAt: e.target.value })} /></Field>
          <Field label="Dự kiến kết thúc" required><Input type="datetime-local" required value={scheduleForm.expectedEndsAt} onChange={(e) => setScheduleForm({ ...scheduleForm, expectedEndsAt: e.target.value })} /></Field>
          <Field label="Địa điểm" required><Input required value={scheduleForm.venue} onChange={(e) => setScheduleForm({ ...scheduleForm, venue: e.target.value })} /></Field>
          <Field label="Lý do đổi lịch" required><Input required minLength={3} value={scheduleForm.reason} onChange={(e) => setScheduleForm({ ...scheduleForm, reason: e.target.value })} /></Field>
          <Field label="Lý do tiếp tục nếu trùng lịch"><Input value={scheduleForm.conflictReason} onChange={(e) => setScheduleForm({ ...scheduleForm, conflictReason: e.target.value })} /></Field>
          <p className="text-xs text-slate-500">Giờ nhập theo múi giờ đội bóng: {team.timezone || 'Asia/Ho_Chi_Minh'}.</p>
          <Button type="submit" loading={actionFeedback.key === 'schedule' && actionPending} disabled={actionPending}>Lưu lịch mới</Button>
        </form>
      </Modal>
      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmState.open}
        loading={actionFeedback.key === 'confirm' && actionPending}
        onClose={() => setConfirmState({ open: false, type: '', reason: '' })}
        onConfirm={async () => {
          if (confirmState.type === 'CONFIRM_RESULT') {
            if (await handleConfirmResult()) setConfirmState({ open: false, type: '', reason: '' });
          } else if (confirmState.type === 'REOPEN_RESULT') {
            const result = await reopenMatchResult(match._id, confirmState.reason);
            if (result.ok) { setResultVersion(result.match.resultVersion); setConfirmState({ open: false, type: '', reason: '' }); }
          } else if (confirmState.type === 'CANCEL_MATCH') {
            const result = await transitionMatchStatus(match._id, 'CANCELLED', confirmState.reason);
            if (result.ok) setConfirmState({ open: false, type: '', reason: '' });
          } else if (confirmState.type === 'POSTPONE_MATCH') {
            const result = await transitionMatchStatus(match._id, 'POSTPONED', confirmState.reason);
            if (result.ok) setConfirmState({ open: false, type: '', reason: '' });
          }
        }}
        title={
          confirmState.type === 'CONFIRM_RESULT'
            ? 'Xác nhận kết quả trận đấu'
            : confirmState.type === 'REOPEN_RESULT'
            ? 'Mở lại kết quả để chỉnh sửa'
            : confirmState.type === 'POSTPONE_MATCH' ? 'Hoãn trận đấu' : 'Hủy trận đấu'
        }
        description={
          confirmState.type === 'CONFIRM_RESULT'
            ? `Xác nhận tỷ số ${scoreFor} - ${scoreAgainst} cho trận gặp ${match.opponent}?`
            : confirmState.type === 'REOPEN_RESULT'
            ? 'Kết quả trận sẽ chuyển về DRAFT và tạm loại khỏi Dashboard cho tới khi được xác nhận lại.'
            : confirmState.type === 'POSTPONE_MATCH' ? 'Bạn có thể đặt lịch mới sau khi hoãn.' : 'Trận CANCELLED là trạng thái cuối và không thể hoàn tác.'
        }
        impactNotice={
          confirmState.type === 'CONFIRM_RESULT'
            ? 'Dữ liệu xác nhận sẽ cập nhật thống kê mùa giải đúng một lần (FR-M06).'
            : undefined
        }
        variant={confirmState.type === 'CONFIRM_RESULT' ? 'primary' : 'danger'}
        confirmLabel={confirmState.type === 'CONFIRM_RESULT' ? 'Xác nhận ngay' : 'Tiếp tục'}
        requireReason={confirmState.type !== 'CONFIRM_RESULT'}
        reason={confirmState.reason}
        onReasonChange={(val) => setConfirmState((s) => ({ ...s, reason: val }))}
      />
    </div>
  );
}

