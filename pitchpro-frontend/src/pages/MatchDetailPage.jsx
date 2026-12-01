import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { ConfirmDialog } from '../components/ui/Modal';
import {
  MATCH_STATUS_META,
  formatDate,
  formatMinute,
  formatTime24,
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
    registrations,
    selectedSeasonId,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    publishMatch,
    transitionMatchStatus,
    saveMatchResult,
    reopenMatchResult,
  } = usePitchPro();
  const { addToast } = useToast();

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

  const playerMap = useMemo(() => new Map(players.map((p) => [p._id, p])), [players]);
  const regMap = useMemo(
    () =>
      new Map(
        registrations.filter((r) => r.seasonId === match?.seasonId || r.seasonId === selectedSeasonId).map((r) => [r.playerId, r])
      ),
    [registrations, match?.seasonId, selectedSeasonId]
  );

  const activeSquadPlayers = useMemo(
    () => players.filter((p) => !p.archivedAt && regMap.has(p._id)),
    [players, regMap]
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
  const canEditResult =
    canManageSport &&
    !isSeasonClosed &&
    match.status === 'COMPLETED' &&
    match.resultState === 'DRAFT';

  const handleAddEvent = () => {
    const seq = draftEvents.reduce((max, e) => Math.max(max, e.sequence || 0), 0) + 1;
    const elapsedSeconds = Math.max(0, Number(newEvent.minute) * 60);

    if (newEvent.side === 'TEAM' && newEvent.eventType !== 'SUBSTITUTION' && !newEvent.playerId) {
      addToast('Sự kiện của đội nhà phải chọn cầu thủ (BR-28).', 'error');
      return;
    }
    if (newEvent.eventType === 'SUBSTITUTION' && (!newEvent.playerOutId || !newEvent.playerInId)) {
      addToast('Thay người phải chọn cầu thủ ra và cầu thủ vào (BR-12).', 'error');
      return;
    }
    if (
      newEvent.eventType === 'GOAL' &&
      newEvent.assistPlayerId &&
      newEvent.assistPlayerId === newEvent.playerId
    ) {
      addToast('Người kiến tạo phải khác người ghi bàn (BR-14).', 'error');
      return;
    }

    const ev = {
      _id: `ev_tmp_${Date.now()}`,
      matchId: match._id,
      eventType: newEvent.eventType,
      side: newEvent.side,
      playerId: newEvent.side === 'TEAM' ? newEvent.playerId || null : null,
      assistPlayerId:
        newEvent.side === 'TEAM' && newEvent.eventType === 'GOAL'
          ? newEvent.assistPlayerId || null
          : null,
      playerOutId: newEvent.eventType === 'SUBSTITUTION' ? newEvent.playerOutId : null,
      playerInId: newEvent.eventType === 'SUBSTITUTION' ? newEvent.playerInId : null,
      elapsedSeconds,
      sequence: seq,
    };

    setDraftEvents((prev) =>
      [...prev, ev].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.sequence - b.sequence)
    );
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

  const handleConfirmResult = () => {
    if (!validateBeforeConfirm()) return;
    saveMatchResult(
      match._id,
      {
        scoreFor,
        scoreAgainst,
        actualDurationSeconds: Number(actualMinutes) * 60,
        events: draftEvents,
        stats: draftStats,
      },
      true
    );
    setConfirmState({ open: false, type: '', reason: '' });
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
          minutesPlayed: field === 'minutesPlayed' ? val || 0 : 0,
          passesCompleted: field === 'passesCompleted' ? val : null,
          passesAttempted: field === 'passesAttempted' ? val : null,
        },
      ];
    });
  };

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
              <Button size="sm" variant="secondary" onClick={() => publishMatch(match._id)}>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Công bố lịch
              </Button>
            )}
            {match.status === 'SCHEDULED' && (
              <>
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
              { id: 'events', label: `Diễn biến trận đấu (${draftEvents.length})` },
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Event Timeline */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Diễn biến theo thời gian</CardTitle>
                </CardHeader>
                <CardContent>
                  {draftEvents.length === 0 ? (
                    <EmptyState
                      title="Chưa có sự kiện nào"
                      description="Các sự kiện bàn thắng, thẻ phạt và thay người sẽ xuất hiện ở đây."
                    />
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {draftEvents.map((ev) => {
                        const mainPlayer = playerMap.get(ev.playerId);
                        const assistPlayer = playerMap.get(ev.assistPlayerId);
                        const pOut = playerMap.get(ev.playerOutId);
                        const pIn = playerMap.get(ev.playerInId);

                        return (
                          <li key={ev._id} className="flex items-center justify-between gap-3 py-3 text-sm">
                            <div className="flex items-center gap-3">
                              <span className="w-10 font-mono text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                                {formatMinute(ev.elapsedSeconds)}
                              </span>
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    tone={
                                      ev.eventType === 'GOAL'
                                        ? 'emerald'
                                        : ev.eventType === 'YELLOW'
                                        ? 'yellowCard'
                                        : ev.eventType === 'RED' || ev.eventType === 'SECOND_YELLOW'
                                        ? 'redCard'
                                        : 'slate'
                                    }
                                  >
                                    {EVENT_LABELS[ev.eventType]}
                                  </Badge>
                                  <span className="text-xs font-semibold text-slate-500">
                                    ({ev.side === 'TEAM' ? team.name : match.opponent})
                                  </span>
                                </div>
                                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                                  {ev.eventType === 'SUBSTITUTION'
                                    ? `Vào: ${pIn?.fullName || '—'} · Ra: ${pOut?.fullName || '—'}`
                                    : ev.side === 'TEAM'
                                    ? `${mainPlayer?.fullName || '—'}${
                                        assistPlayer ? ` (Kiến tạo: ${assistPlayer.fullName})` : ''
                                      }`
                                    : 'Cầu thủ đối phương'}
                                </p>
                              </div>
                            </div>

                            {canEditResult && (
                              <button
                                type="button"
                                aria-label="Xóa sự kiện"
                                onClick={() => setDraftEvents((prev) => prev.filter((x) => x._id !== ev._id))}
                                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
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
                              <option key={p._id} value={p._id}>{p.fullName}</option>
                            ))}
                          </Select>
                          {newEvent.eventType === 'GOAL' && (
                            <Select
                              value={newEvent.assistPlayerId}
                              onChange={(e) => setNewEvent({ ...newEvent, assistPlayerId: e.target.value })}
                            >
                              <option value="">-- Kiến tạo (không bắt buộc) --</option>
                              {activeSquadPlayers.map((p) => (
                                <option key={p._id} value={p._id}>{p.fullName}</option>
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
                              <option key={p._id} value={p._id}>{p.fullName}</option>
                            ))}
                          </Select>
                          <Select
                            value={newEvent.playerInId}
                            onChange={(e) => setNewEvent({ ...newEvent, playerInId: e.target.value })}
                          >
                            <option value="">Vào sân...</option>
                            {activeSquadPlayers.map((p) => (
                              <option key={p._id} value={p._id}>{p.fullName}</option>
                            ))}
                          </Select>
                        </div>
                      )}

                      <Button variant="secondary" size="sm" onClick={handleAddEvent} className="w-full">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Thêm sự kiện
                      </Button>
                    </div>

                    <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <Button
                        variant="secondary"
                        onClick={() =>
                          saveMatchResult(
                            match._id,
                            {
                              scoreFor,
                              scoreAgainst,
                              actualDurationSeconds: Number(actualMinutes) * 60,
                              events: draftEvents,
                              stats: draftStats,
                            },
                            false
                          )
                        }
                      >
                        Lưu nháp kết quả
                      </Button>
                      <Button onClick={() => setConfirmState({ open: true, type: 'CONFIRM_RESULT', reason: '' })}>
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
            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle>Thông số thi đấu & Chuyền bóng từng cầu thủ</CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Cầu thủ</th>
                      <th className="px-4 py-3">Vai trò</th>
                      <th className="px-4 py-3">Phút thi đấu</th>
                      <th className="px-4 py-3">Chuyền đúng</th>
                      <th className="px-4 py-3">Tổng đường chuyền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeSquadPlayers.map((p) => {
                      const st = draftStats.find((s) => s.playerId === p._id);
                      if (!canEditResult && !st) return null;
                      return (
                        <tr key={p._id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {p.fullName}
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            <Badge tone={st?.started ? 'emerald' : 'slate'}>
                              {st?.started ? 'Đá chính' : st?.played ? 'Dự bị vào sân' : 'Không ra sân'}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {canEditResult ? (
                              <Input
                                type="number"
                                className="h-8 w-20"
                                value={st?.minutesPlayed ?? 0}
                                onChange={(e) => handleStatChange(p._id, 'minutesPlayed', e.target.value)}
                              />
                            ) : (
                              `${st?.minutesPlayed ?? 0}'`
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {canEditResult ? (
                              <Input
                                type="number"
                                className="h-8 w-24"
                                placeholder="null"
                                value={st?.passesCompleted ?? ''}
                                onChange={(e) => handleStatChange(p._id, 'passesCompleted', e.target.value)}
                              />
                            ) : (
                              st?.passesCompleted ?? '—'
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {canEditResult ? (
                              <Input
                                type="number"
                                className="h-8 w-24"
                                placeholder="null"
                                value={st?.passesAttempted ?? ''}
                                onChange={(e) => handleStatChange(p._id, 'passesAttempted', e.target.value)}
                              />
                            ) : (
                              st?.passesAttempted ?? '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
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

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState({ open: false, type: '', reason: '' })}
        onConfirm={() => {
          if (confirmState.type === 'CONFIRM_RESULT') {
            handleConfirmResult();
          } else if (confirmState.type === 'REOPEN_RESULT') {
            reopenMatchResult(match._id, confirmState.reason);
            setConfirmState({ open: false, type: '', reason: '' });
          } else if (confirmState.type === 'CANCEL_MATCH') {
            transitionMatchStatus(match._id, 'CANCELLED', confirmState.reason);
            setConfirmState({ open: false, type: '', reason: '' });
          }
        }}
        title={
          confirmState.type === 'CONFIRM_RESULT'
            ? 'Xác nhận kết quả trận đấu'
            : confirmState.type === 'REOPEN_RESULT'
            ? 'Mở lại kết quả để chỉnh sửa'
            : 'Hủy trận đấu'
        }
        description={
          confirmState.type === 'CONFIRM_RESULT'
            ? `Xác nhận tỷ số ${scoreFor} - ${scoreAgainst} cho trận gặp ${match.opponent}?`
            : confirmState.type === 'REOPEN_RESULT'
            ? 'Kết quả trận sẽ chuyển về DRAFT và tạm loại khỏi Dashboard cho tới khi được xác nhận lại.'
            : 'Trận CANCELLED là trạng thái cuối và không thể hoàn tác.'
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

