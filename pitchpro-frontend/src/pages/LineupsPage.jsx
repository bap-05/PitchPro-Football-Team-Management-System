import { useMemo, useState } from 'react';
import { useActionFeedback } from '../hooks/useActionFeedback';
import {
  Save,
  CheckCircle2,
  Send,
  AlertTriangle,
  ShieldAlert,
  Lock,
  Plus,
  Trash2,
  BookmarkPlus,
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { TacticalPitch } from '../components/lineup/TacticalPitch';
import { CircularSquadList } from '../components/lineup/CircularSquadList';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { formatDate, cn, POSITIONS } from '../utils/format';
import { lineupSnapshotPlayers } from '../utils/matchHistory';

export function LineupsPage() {
  const {
    team,
    matches,
    selectedSeasonId,
    isSeasonClosed,
    tactics,
    players,
    historicalPlayers,
    registrations,
    suspensions,
    lineups,
    canManageSport,
    isPlayer,
    saveLineup,
    saveTacticTemplate,
    updateTacticTemplate,
    deleteTacticTemplate,
  } = usePitchPro();
  const { addToast } = useToast();
  const { feedback: saveFeedback, run: runSave, pending: savePending } = useActionFeedback();
  const [draggingPlayerId, setDraggingPlayerId] = useState(null);

  const seasonMatches = useMemo(
    () =>
      matches
        .filter((m) => m.seasonId === selectedSeasonId && (!isPlayer || m.publicationState === 'PUBLISHED'))
        .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt)),
    [matches, selectedSeasonId, isPlayer]
  );

  const [selectedMatchId, setSelectedMatchId] = useState(seasonMatches[0]?._id || '');
  const selectedMatch = seasonMatches.find((m) => m._id === selectedMatchId) || seasonMatches[0];

  const existingLineup = lineups.find((l) => l.matchId === selectedMatch?._id);

  // A match keeps its own coordinates even if its original template is edited or deleted.
  const tacticOptions = useMemo(() => {
    const snapshots = lineups.flatMap((lineup) => {
      const compatible = tactics.some((tactic) => tactic.formation === lineup.formation && lineup.starters.every((starter) => tactic.slots.some((slot) => slot.role === starter.position && slot.x === starter.x && slot.y === starter.y)));
      if (compatible || !lineup.starters.length) return [];
      const slots = lineup.starters.map((starter) => ({ role: starter.position, x: starter.x, y: starter.y }));
      for (const slot of tactics[0]?.slots || []) {
        if (slots.length >= 11) break;
        if (slots.some((item) => item.x === slot.x && item.y === slot.y) || (slot.role === 'GK' && slots.some((item) => item.role === 'GK'))) continue;
        slots.push({ role: slot.role, x: slot.x, y: slot.y });
      }
      while (slots.length < 11) slots.push({ role: 'CM', x: 10 + slots.length * 7, y: 50 });
      return [{ _id: `saved-${lineup._id}`, name: `${lineup.formation} · đội hình đã lưu`, formation: lineup.formation, slots, savedSnapshot: true }];
    });
    return [...tactics, ...snapshots];
  }, [lineups, tactics]);

  const getInitialForMatch = (matchId) => {
    const lu = lineups.find((l) => l.matchId === matchId);
    if (lu) {
      const matchedTac = tacticOptions.find((t) => t._id === `saved-${lu._id}`) || tacticOptions.find((t) => t.formation === lu.formation) || tacticOptions[0];
      const nextSlots = Array(11).fill(null);
      lu.starters.forEach((st) => {
        const index = matchedTac?.slots.findIndex((slot, i) => !nextSlots[i] && slot.role === st.position && slot.x === st.x && slot.y === st.y);
        const fallback = matchedTac?.slots.findIndex((slot, i) => !nextSlots[i] && slot.role === st.position);
        const target = index >= 0 ? index : fallback;
        if (target >= 0) nextSlots[target] = st.playerId;
      });
      return {
        tacticId: matchedTac?._id || '',
        slots: nextSlots,
        subs: lu.substitutes.reduce((slots, sub, index) => {
          slots[sub.benchSlot ?? index] = sub.playerId;
          return slots;
        }, []),
      };
    }
    return {
      tacticId: tactics[0]?._id || '',
      slots: Array(11).fill(null),
      subs: [],
    };
  };

  const initialMatchState = getInitialForMatch(selectedMatch?._id);
  const isLocked = !canManageSport || isSeasonClosed || !selectedMatch || ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(selectedMatch.status);
  const [selectedTacticId, setSelectedTacticId] = useState(initialMatchState.tacticId);
  const currentTactic = useMemo(
    () => tacticOptions.find((t) => t._id === (isLocked ? initialMatchState.tacticId : selectedTacticId)) || tacticOptions[0],
    [tacticOptions, selectedTacticId, isLocked, initialMatchState.tacticId]
  );

  // Slots assignments: array length 11 of playerId or null
  const [slotPlayerIds, setSlotPlayerIds] = useState(initialMatchState.slots);
  const [substituteIds, setSubstituteIds] = useState(initialMatchState.subs);
  const [editVersion, setEditVersion] = useState(existingLineup?.editVersion ?? 0);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(null);
  const [selectedSubIndex, setSelectedSubIndex] = useState(null);
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [editTactic, setEditTactic] = useState(null);
  const [deleteTactic, setDeleteTactic] = useState(null);
  const [tacticBusy, setTacticBusy] = useState(false);

  const handleMatchChange = (nextMatchId) => {
    setSelectedMatchId(nextMatchId);
    const nextInit = getInitialForMatch(nextMatchId);
    setSelectedTacticId(nextInit.tacticId);
    setSlotPlayerIds(nextInit.slots);
    setSubstituteIds(nextInit.subs);
    setEditVersion(lineups.find((l) => l.matchId === nextMatchId)?.editVersion ?? 0);
    setSelectedSlotIndex(null);
    setSelectedSubIndex(null);
  };

  // Squad eligibility calculation (BR-08, BR-25)
  const squad = useMemo(() => {
    const regMap = new Map(
      registrations.filter((r) => r.seasonId === selectedSeasonId).map((r) => [r.playerId, r])
    );
    const suspSet = new Set(
      suspensions
        .filter(
          (s) =>
            s.seasonId === selectedSeasonId &&
            s.status === 'ACTIVE' &&
            (!selectedMatch || s.matchIds.includes(selectedMatch._id))
        )
        .map((s) => s.playerId)
    );

    return players
      .filter((p) => !p.archivedAt && regMap.has(p._id))
      .map((p) => {
        const reg = regMap.get(p._id);
        const isSuspended = suspSet.has(p._id);
        const dateParts = selectedMatch && Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: team.timezone || 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(selectedMatch.scheduledAt)).map(({ type, value }) => [type, value]));
        const matchDay = dateParts && `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
        const dateEligible = !matchDay || ((!reg.joinedOn || reg.joinedOn.slice(0, 10) <= matchDay) && (!reg.leftOn || reg.leftOn.slice(0, 10) >= matchDay));
        const eligible = reg.status === 'ACTIVE' && dateEligible && p.fitnessStatus === 'FIT' && !isSuspended;
        let blockReason = null;
        if (reg.status !== 'ACTIVE') blockReason = `Đăng ký: ${reg.status}`;
        else if (!dateEligible) blockReason = 'Đăng ký không có hiệu lực vào ngày trận';
        else if (p.fitnessStatus === 'INJURED') blockReason = 'Chấn thương (INJURED)';
        else if (isSuspended) blockReason = 'Bị treo giò trận này';
        return {
          ...p,
          shirtNumber: reg.shirtNumber,
          regStatus: reg.status,
          isSuspended,
          eligible,
          blockReason,
        };
      })
      .sort((a, b) => a.shirtNumber - b.shirtNumber);
  }, [players, registrations, suspensions, selectedSeasonId, selectedMatch, team.timezone]);

  const squadById = useMemo(() => new Map(squad.map((p) => [p._id, p])), [squad]);
  const displaySquad = useMemo(() => {
    if (!isLocked || !existingLineup) return squad;
    return lineupSnapshotPlayers(existingLineup, [...historicalPlayers, ...players]);
  }, [isLocked, existingLineup, squad, historicalPlayers, players]);
  const displaySquadById = useMemo(() => new Map(displaySquad.map((p) => [p._id, p])), [displaySquad]);

  const visibleSlots = isLocked ? initialMatchState.slots : slotPlayerIds;
  const visibleSubs = isLocked ? initialMatchState.subs : substituteIds;
  const pitchAssignments = visibleSlots.map((pid) => {
    if (!pid) return null;
    const p = displaySquadById.get(pid);
    if (!p) return null;
    return {
      playerId: p._id,
      shirtNumber: p.shirtNumber,
      playerName: p.fullName,
      primaryPosition: p.primaryPosition,
      secondaryPositions: p.secondaryPositions,
      fitnessStatus: p.fitnessStatus,
      isSuspended: p.isSuspended,
    };
  });

  const usedIds = new Set([...slotPlayerIds.filter(Boolean), ...substituteIds]);

  const handleSelectSlot = (index) => {
    if (isLocked) return;
    setSelectedSubIndex(null);
    if (selectedSlotIndex === null) {
      setSelectedSlotIndex(index);
      return;
    }
    if (selectedSlotIndex === index) {
      setSelectedSlotIndex(null);
      return;
    }
    // Swap two slots
    setSlotPlayerIds((prev) => {
      const next = [...prev];
      const temp = next[selectedSlotIndex];
      next[selectedSlotIndex] = next[index];
      next[index] = temp;
      return next;
    });
    setSelectedSlotIndex(null);
  };

  const assignPlayerToSlot = (playerId, targetIndex) => {
    if (isLocked) return;
    const player = squadById.get(playerId);
    if (!player) return;
    if (!player.eligible) {
      addToast(`Không thể xếp ${player.fullName}: ${player.blockReason} (BR-08).`, 'error');
      return;
    }
    // Remove from subs if present
    setSubstituteIds((prev) => prev.map((id) => id === playerId ? null : id));
    setSlotPlayerIds((prev) => {
      const next = prev.map((id) => (id === playerId ? null : id));
      next[targetIndex] = playerId;
      return next;
    });
    setSelectedSlotIndex(null);
    return true;
  };

  const handleDropOnPitch = ({ targetSlotIndex, playerId, fromSlotIndex }) => {
    if (isLocked) return false;
    if (fromSlotIndex != null && !Number.isNaN(fromSlotIndex)) {
      if (fromSlotIndex === targetSlotIndex) return false;
      setSlotPlayerIds((prev) => {
        const next = [...prev];
        const temp = next[targetSlotIndex];
        next[targetSlotIndex] = next[fromSlotIndex];
        next[fromSlotIndex] = temp;
        return next;
      });
      return true;
    } else if (playerId) {
      return Boolean(assignPlayerToSlot(playerId, targetSlotIndex));
    }
    return false;
  };

  const handleAddSub = (playerId, requestedIndex = null) => {
    if (isLocked) return;
    const player = squadById.get(playerId);
    if (!player?.eligible) {
      addToast(`Không thể đưa vào dự bị: ${player?.blockReason || 'Cầu thủ không hợp lệ'}`, 'error');
      return;
    }
    const maxSubs = selectedMatch?.maxSubstitutes ?? 9;
    const slots = Array.from({ length: maxSubs }, (_, index) => substituteIds[index] || null);
    let targetIndex = requestedIndex;
    if (targetIndex == null) targetIndex = slots.findIndex((id) => !id);
    if (targetIndex < 0 || targetIndex >= maxSubs) {
      addToast(`Danh sách dự bị tối đa ${maxSubs} người (BR-11).`, 'error');
      return;
    }
    const previousIndex = slots.indexOf(playerId);
    const displaced = slots[targetIndex];
    if (previousIndex >= 0 && previousIndex !== targetIndex) slots[previousIndex] = displaced;
    slots[targetIndex] = playerId;
    setSlotPlayerIds((prev) => prev.map((id) => (id === playerId ? null : id)));
    setSubstituteIds(slots);
    setSelectedSlotIndex(null);
    setSelectedSubIndex(null);
  };

  const buildLineupPayload = () => {
    const starters = [];
    currentTactic.slots.forEach((slot, idx) => {
      const pid = slotPlayerIds[idx];
      if (!pid) return;
      const p = squadById.get(pid);
      if (p) {
        starters.push({
          playerId: p._id,
          shirtNumber: p.shirtNumber,
          position: slot.role,
          x: slot.x,
          y: slot.y,
        });
      }
    });
    const substitutes = substituteIds
      .map((pid, benchSlot) => ({ player: squadById.get(pid), benchSlot }))
      .filter(({ player }) => Boolean(player))
      .map(({ player, benchSlot }) => ({
        playerId: player._id,
        shirtNumber: player.shirtNumber,
        position: player.primaryPosition,
        benchSlot,
      }));
    return {
      formation: currentTactic.formation,
      editVersion,
      starters,
      substitutes,
    };
  };

  const persistLineup = async (publish) => {
    const result = await saveLineup(selectedMatch._id, buildLineupPayload(), publish);
    if (result.ok) setEditVersion(result.lineup.editVersion ?? 0);
    return result;
  };

  const handlePublish = () => {
    const filledCount = slotPlayerIds.filter(Boolean).length;
    if (filledCount !== 11) {
      addToast(`Cần đủ 11 cầu thủ đá chính để công bố (Hiện có ${filledCount}/11) (FR-L03).`, 'error');
      return;
    }
    const gkIndex = currentTactic.slots.findIndex((s) => s.role === 'GK');
    if (gkIndex < 0 || !slotPlayerIds[gkIndex]) {
      addToast('Đội hình công bố phải có đúng 1 vị trí Thủ môn (GK) (FR-L03).', 'error');
      return;
    }
    const ineligible = [...slotPlayerIds, ...substituteIds]
      .filter(Boolean)
      .map((pid) => squadById.get(pid))
      .find((p) => p && !p.eligible);
    if (ineligible) {
      addToast(`Cầu thủ ${ineligible.fullName} không đủ điều kiện thi đấu (${ineligible.blockReason}).`, 'error');
      return;
    }
    runSave('publish', () => persistLineup(true));
  };

  // Player sees only published lineup
  const hideDraftFromPlayer = isPlayer && (!existingLineup || existingLineup.status !== 'PUBLISHED');

  return (
    <div className="space-y-5" onDragEnd={() => setDraggingPlayerId(null)} onDropCapture={() => setDraggingPlayerId(null)}>
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Đội hình & Chiến thuật
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Sơ đồ 2D Vector tối giản · Kéo thả trên máy tính hoặc chạm chọn vị trí trên di động (Mục 9.3 D)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedMatch?._id || ''}
            onChange={(e) => handleMatchChange(e.target.value)}
            aria-label="Chọn trận đấu"
            className="w-full sm:w-64"
          >
            {seasonMatches.map((m) => (
              <option key={m._id} value={m._id}>
                vs {m.opponent} ({formatDate(m.scheduledAt, team.timezone)})
              </option>
            ))}
          </Select>

          {canManageSport && (
            <>
              <Select
                value={currentTactic?._id || ''}
                onChange={(e) => setSelectedTacticId(e.target.value)}
                disabled={isLocked}
                aria-label="Chọn sơ đồ chiến thuật"
                className="w-40"
              >
                {tacticOptions.filter((t) => !t.savedSnapshot || t._id === `saved-${existingLineup?._id}`).map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </Select>

              {currentTactic && !currentTactic.savedSnapshot && !isLocked && <>
                <Button variant="secondary" size="sm" onClick={() => setEditTactic({ _id: currentTactic._id, name: currentTactic.name, formation: currentTactic.formation, editRevision: currentTactic.editRevision ?? 0, slots: currentTactic.slots.map(({ role, x, y }) => ({ role, x, y })) })}>Sửa mẫu</Button>
                <Button variant="secondary" size="sm" onClick={() => setDeleteTactic({ _id: currentTactic._id, name: currentTactic.name, editRevision: currentTactic.editRevision ?? 0 })}>Xóa mẫu</Button>
              </>}

              {!isLocked && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={saveFeedback.key === 'draft' && savePending}
                    disabled={savePending}
                    onClick={() => runSave('draft', () => persistLineup(false))}
                  >
                    {saveFeedback.key === 'draft' && saveFeedback.status === 'success' ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                    Lưu nháp
                  </Button>
                  <Button size="sm" onClick={handlePublish} loading={saveFeedback.key === 'publish' && savePending} disabled={savePending}>
                    {saveFeedback.key === 'publish' && saveFeedback.status === 'success' ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    Công bố
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {!selectedMatch ? (
        <EmptyState title="Chưa có trận đấu nào" description="Hãy tạo lịch thi đấu trước khi xếp đội hình." />
      ) : hideDraftFromPlayer ? (
        <EmptyState
          icon={Lock}
          title="Đội hình chưa được công bố"
          description="Huấn luyện viên đang chuẩn bị đội hình cho trận đấu này. Bạn sẽ nhận được thông báo khi đội hình chính thức được công bố."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: 2D Vector Tactical Pitch */}
          <Card className="xl:col-span-7">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  vs {selectedMatch.opponent} · Sơ đồ {currentTactic?.formation}
                </CardTitle>
                <Badge tone={existingLineup?.status === 'PUBLISHED' ? 'emerald' : 'slate'}>
                  {existingLineup?.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                </Badge>
                {isLocked && canManageSport && (
                  <Badge tone="amber">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Đã khóa ({selectedMatch.status})
                  </Badge>
                )}
              </div>
              {canManageSport && !isLocked && (
                <Button variant="ghost" size="sm" onClick={() => setSaveTplOpen(true)}>
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                  Lưu mẫu
                </Button>
              )}
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-6">
              {!isLocked && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <span>
                    {selectedSlotIndex !== null
                      ? `Đang chọn vị trí #${selectedSlotIndex + 1} (${currentTactic.slots[selectedSlotIndex].role}) — Chạm vị trí khác để hoán đổi hoặc chọn cầu thủ bên phải.`
                      : 'Mẹo: Kéo thả cầu thủ vào vòng tròn trên sân, hoặc chạm chọn vị trí rồi bấm gán cầu thủ.'}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    Đá chính: {slotPlayerIds.filter(Boolean).length}/11
                  </span>
                </div>
              )}

              <TacticalPitch
                slots={currentTactic.slots}
                assignments={pitchAssignments}
                selectedSlotIndex={selectedSlotIndex}
                onSelectSlot={handleSelectSlot}
                onDropPlayerToSlot={handleDropOnPitch}
                editable={!isLocked}
                draggingPlayerId={draggingPlayerId}
                onDragPlayerChange={setDraggingPlayerId}
              />

              {/* Substitutes Bench */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Danh sách dự bị ({visibleSubs.filter(Boolean).length}/{selectedMatch.maxSubstitutes ?? 9})
                  </p>
                </div>
                {!isLocked && <p className="text-xs text-slate-500 dark:text-slate-400">Chọn một ô rồi chọn cầu thủ, hoặc kéo cầu thủ vào ô dự bị.</p>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {Array.from({ length: selectedMatch.maxSubstitutes ?? 9 }, (_, index) => {
                    const pid = visibleSubs[index];
                    const player = pid ? displaySquadById.get(pid) : null;
                    const selected = selectedSubIndex === index;
                    return <div key={index} className={cn('relative rounded-lg border transition-colors', selected ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20 dark:bg-emerald-950/40' : 'border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-950/50')}
                      onDragOver={(event) => { if (!isLocked) event.preventDefault(); }}
                      onDrop={(event) => { if (isLocked) return; event.preventDefault(); const playerId = event.dataTransfer.getData('text/playerId'); if (playerId) handleAddSub(playerId, index); }}
                      draggable={!isLocked && Boolean(player)}
                      onDragStart={(event) => { if (player) { setDraggingPlayerId(player._id); event.dataTransfer.setData('text/playerId', player._id); } }}>
                      <button type="button" disabled={isLocked} aria-pressed={!isLocked ? selected : undefined} aria-label={`Ô dự bị ${index + 1}: ${player ? player.fullName : 'trống'}`} onClick={() => { setSelectedSlotIndex(null); setSelectedSubIndex(selected ? null : index); }} className="flex min-h-16 w-full items-center gap-2 rounded-lg px-2.5 py-2 pr-8 text-left focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:cursor-default">
                        {player ? <><ShirtBadge number={player.shirtNumber} isGk={player.primaryPosition === 'GK'} size="sm" /><span className="min-w-0"><span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{player.fullName}</span><span className="font-mono text-[10px] text-slate-500">{player.primaryPosition}</span></span></> : <><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400 text-slate-500"><Plus className="h-3.5 w-3.5" aria-hidden="true" /></span><span className="text-xs text-slate-500">Dự bị {index + 1}</span></>}
                      </button>
                      {player && !isLocked && <button type="button" aria-label={`Bỏ ${player.fullName} khỏi dự bị`} onClick={() => setSubstituteIds((prev) => prev.map((id, i) => i === index ? null : id))} className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-emerald-500"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>}
                    </div>;
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Right: Squad Picker (only Coach/Admin or Read-only summary for Player) */}
          <Card className="flex flex-col xl:col-span-5 xl:h-0 xl:min-h-full">
            <CardHeader>
              <CardTitle>
                {canManageSport ? 'Danh sách cầu thủ mùa giải' : 'Đội hình ra sân chính thức'}
              </CardTitle>
              <span className="text-xs text-slate-500 tabular-nums">{displaySquad.length} cầu thủ</span>
            </CardHeader>
            <CircularSquadList>
              {displaySquad.map((p) => {
                const inStarterIdx = visibleSlots.indexOf(p._id);
                const inSubs = visibleSubs.includes(p._id);
                const assignedSlotRole = inStarterIdx >= 0 ? currentTactic.slots[inStarterIdx]?.role : null;
                const mismatch =
                  assignedSlotRole &&
                  p.primaryPosition !== assignedSlotRole &&
                  !(p.secondaryPositions || []).includes(assignedSlotRole);

                if (isPlayer && inStarterIdx < 0 && !inSubs) return null;

                return (
                  <div
                    key={p._id}
                    draggable={!isLocked && p.eligible}
                    onDragStart={(e) => {
                      setDraggingPlayerId(p._id);
                      e.dataTransfer.setData('text/playerId', p._id);
                    }}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors',
                      usedIds.has(p._id)
                        ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/50 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                      !p.eligible && 'opacity-70'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ShirtBadge number={p.shirtNumber} isGk={p.primaryPosition === 'GK'} size="sm" />
                      <PlayerAvatar src={p.avatarUrl} name={p.fullName} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                          {p.fullName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold">{p.primaryPosition}</span>
                          {assignedSlotRole && (
                            <Badge tone={mismatch ? 'amber' : 'emerald'}>
                              Đá {assignedSlotRole}
                              {mismatch && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                            </Badge>
                          )}
                          {inSubs && <Badge tone="slate">Dự bị</Badge>}
                          {!p.eligible && canManageSport && (
                            <Badge tone="rose">
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                              {p.blockReason}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    {!isLocked && p.eligible && (
                      <div className="flex shrink-0 items-center gap-1">
                        {selectedSubIndex !== null && (
                          <Button size="sm" onClick={() => handleAddSub(p._id, selectedSubIndex)}>Xếp dự bị {selectedSubIndex + 1}</Button>
                        )}
                        {selectedSlotIndex !== null && (
                          <Button
                            size="sm"
                            onClick={() => assignPlayerToSlot(p._id, selectedSlotIndex)}
                          >
                            Xếp vào {currentTactic.slots[selectedSlotIndex].role}
                          </Button>
                        )}
                        {!inSubs && selectedSubIndex === null && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleAddSub(p._id)}
                            title="Thêm vào danh sách dự bị"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Sub
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </CircularSquadList>
          </Card>
        </div>
      )}

      {/* Save Tactic Template Modal */}
      <Modal open={Boolean(editTactic)} onClose={() => setEditTactic(null)} title="Sửa mẫu chiến thuật" subtitle="Đội hình đã lưu trong các trận không bị thay đổi." maxWidth="max-w-xl">
        {editTactic && <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          setTacticBusy(true);
          try { const updated = await updateTacticTemplate(editTactic._id, { ...editTactic, slots: editTactic.slots.map((slot) => ({ ...slot, x: Number(slot.x), y: Number(slot.y) })) }); if (updated) { setSelectedTacticId(updated._id); setEditTactic(null); } } finally { setTacticBusy(false); }
        }}>
          <Field label="Tên mẫu" required><Input required maxLength={100} value={editTactic.name} onChange={(event) => setEditTactic({ ...editTactic, name: event.target.value })} /></Field>
          <Field label="Sơ đồ" required hint="Ví dụ: 4-3-3"><Input required pattern="[0-9](-[0-9]){1,4}" value={editTactic.formation} onChange={(event) => setEditTactic({ ...editTactic, formation: event.target.value })} /></Field>
          <p className="text-sm font-semibold">Vị trí trên sân (tọa độ 0–100)</p>
          {editTactic.slots.map((slot, index) => <div key={index} className="grid grid-cols-[2rem_1fr_1fr_1fr] items-center gap-2">
            <span className="text-xs text-slate-500">{index + 1}</span>
            <Select aria-label={`Vai trò vị trí ${index + 1}`} value={slot.role} onChange={(event) => setEditTactic((old) => ({ ...old, slots: old.slots.map((item, i) => i === index ? { ...item, role: event.target.value } : item) }))}>{POSITIONS.map((position) => <option key={position} value={position}>{position}</option>)}</Select>
            {['x', 'y'].map((axis) => <Input key={axis} aria-label={`${axis.toUpperCase()} vị trí ${index + 1}`} type="number" required min={0} max={100} step="any" value={slot[axis]} onChange={(event) => setEditTactic((old) => ({ ...old, slots: old.slots.map((item, i) => i === index ? { ...item, [axis]: event.target.value } : item) }))} />)}
          </div>)}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditTactic(null)}>Hủy</Button><Button type="submit" loading={tacticBusy} disabled={tacticBusy}>Lưu thay đổi</Button></div>
        </form>}
      </Modal>
      <ConfirmDialog open={Boolean(deleteTactic)} onClose={() => setDeleteTactic(null)} title="Xóa mẫu chiến thuật" description={`Xóa mẫu ${deleteTactic?.name || ''}? Các đội hình đã lưu sẽ được giữ lại.`} confirmLabel="Xóa mẫu" variant="danger" loading={tacticBusy} onConfirm={async () => {
        setTacticBusy(true);
        try { const result = await deleteTacticTemplate(deleteTactic._id, deleteTactic.editRevision); if (result.ok) { setSelectedTacticId(tactics.find((t) => t._id !== deleteTactic._id)?._id || ''); setDeleteTactic(null); } } finally { setTacticBusy(false); }
      }} />
      <Modal
        open={saveTplOpen}
        onClose={() => setSaveTplOpen(false)}
        title="Lưu mẫu sơ đồ chiến thuật"
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!tplName.trim()) return;
            const created = await saveTacticTemplate({
              name: tplName.trim(),
              formation: currentTactic.formation,
              slots: currentTactic.slots,
            });
            if (!created) return;
            setSelectedTacticId(created._id);
            setTplName('');
            setSaveTplOpen(false);
          }}
          className="space-y-4"
        >
          <Field label="Tên mẫu chiến thuật" required>
            <Input
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="VD: 4-3-3 Pressing cao"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSaveTplOpen(false)}>Hủy</Button>
            <Button type="submit">Lưu mẫu</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

