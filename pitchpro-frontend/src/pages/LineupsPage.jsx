import { useMemo, useState } from 'react';
import {
  Save,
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
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import { formatDate, cn } from '../utils/format';

export function LineupsPage() {
  const {
    team,
    matches,
    selectedSeasonId,
    isSeasonClosed,
    tactics,
    players,
    registrations,
    suspensions,
    lineups,
    canManageSport,
    isPlayer,
    saveLineup,
    saveTacticTemplate,
  } = usePitchPro();
  const { addToast } = useToast();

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

  const getInitialForMatch = (matchId) => {
    const lu = lineups.find((l) => l.matchId === matchId);
    if (lu) {
      const matchedTac = tactics.find((t) => t.formation === lu.formation) || tactics[0];
      const nextSlots = Array(11).fill(null);
      lu.starters.forEach((st, idx) => {
        if (idx < 11) nextSlots[idx] = st.playerId;
      });
      return {
        tacticId: matchedTac._id,
        slots: nextSlots,
        subs: lu.substitutes.map((s) => s.playerId),
      };
    }
    return {
      tacticId: tactics[0]?._id || '',
      slots: Array(11).fill(null),
      subs: [],
    };
  };

  const initialMatchState = getInitialForMatch(selectedMatch?._id);
  const [selectedTacticId, setSelectedTacticId] = useState(initialMatchState.tacticId);
  const currentTactic = useMemo(
    () => tactics.find((t) => t._id === selectedTacticId) || tactics[0],
    [tactics, selectedTacticId]
  );

  // Slots assignments: array length 11 of playerId or null
  const [slotPlayerIds, setSlotPlayerIds] = useState(initialMatchState.slots);
  const [substituteIds, setSubstituteIds] = useState(initialMatchState.subs);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(null);
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');

  const handleMatchChange = (nextMatchId) => {
    setSelectedMatchId(nextMatchId);
    const nextInit = getInitialForMatch(nextMatchId);
    setSelectedTacticId(nextInit.tacticId);
    setSlotPlayerIds(nextInit.slots);
    setSubstituteIds(nextInit.subs);
    setSelectedSlotIndex(null);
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
        const eligible = reg.status === 'ACTIVE' && p.fitnessStatus === 'FIT' && !isSuspended;
        let blockReason = null;
        if (reg.status !== 'ACTIVE') blockReason = `Đăng ký: ${reg.status}`;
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
  }, [players, registrations, suspensions, selectedSeasonId, selectedMatch]);

  const squadById = useMemo(() => new Map(squad.map((p) => [p._id, p])), [squad]);

  const isLocked =
    !canManageSport ||
    isSeasonClosed ||
    !selectedMatch ||
    selectedMatch.status === 'IN_PROGRESS' ||
    selectedMatch.status === 'COMPLETED' ||
    selectedMatch.status === 'CANCELLED';

  const pitchAssignments = slotPlayerIds.map((pid) => {
    if (!pid) return null;
    const p = squadById.get(pid);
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
    setSubstituteIds((prev) => prev.filter((id) => id !== playerId));
    setSlotPlayerIds((prev) => {
      const next = prev.map((id) => (id === playerId ? null : id));
      next[targetIndex] = playerId;
      return next;
    });
    setSelectedSlotIndex(null);
  };

  const handleDropOnPitch = ({ targetSlotIndex, playerId, fromSlotIndex }) => {
    if (isLocked) return;
    if (fromSlotIndex != null && !Number.isNaN(fromSlotIndex)) {
      setSlotPlayerIds((prev) => {
        const next = [...prev];
        const temp = next[targetSlotIndex];
        next[targetSlotIndex] = next[fromSlotIndex];
        next[fromSlotIndex] = temp;
        return next;
      });
    } else if (playerId) {
      assignPlayerToSlot(playerId, targetSlotIndex);
    }
  };

  const handleAddSub = (playerId) => {
    if (isLocked) return;
    const player = squadById.get(playerId);
    if (!player?.eligible) {
      addToast(`Không thể đưa vào dự bị: ${player?.blockReason}`, 'error');
      return;
    }
    const maxSubs = selectedMatch?.maxSubstitutes ?? 9;
    if (substituteIds.length >= maxSubs) {
      addToast(`Danh sách dự bị tối đa ${maxSubs} người (BR-11).`, 'error');
      return;
    }
    setSlotPlayerIds((prev) => prev.map((id) => (id === playerId ? null : id)));
    setSubstituteIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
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
      .map((pid) => squadById.get(pid))
      .filter(Boolean)
      .map((p) => ({
        playerId: p._id,
        shirtNumber: p.shirtNumber,
        position: p.primaryPosition,
      }));
    return {
      formation: currentTactic.formation,
      starters,
      substitutes,
    };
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
    saveLineup(selectedMatch._id, buildLineupPayload(), true);
  };

  // Player sees only published lineup
  const hideDraftFromPlayer = isPlayer && (!existingLineup || existingLineup.status !== 'PUBLISHED');

  return (
    <div className="space-y-5">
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
                {tactics.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </Select>

              {!isLocked && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => saveLineup(selectedMatch._id, buildLineupPayload(), false)}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Lưu nháp
                  </Button>
                  <Button size="sm" onClick={handlePublish}>
                    <Send className="h-4 w-4" aria-hidden="true" />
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
              />

              {/* Substitutes Bench */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Danh sách dự bị ({substituteIds.length}/{selectedMatch.maxSubstitutes})
                  </p>
                </div>
                {substituteIds.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-800">
                    Chưa có cầu thủ dự bị.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {substituteIds.map((pid) => {
                      const p = squadById.get(pid);
                      if (!p) return null;
                      return (
                        <div
                          key={pid}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <ShirtBadge number={p.shirtNumber} isGk={p.primaryPosition === 'GK'} size="sm" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{p.fullName}</span>
                          <span className="font-mono text-[10px] text-slate-500">{p.primaryPosition}</span>
                          {!isLocked && (
                            <button
                              type="button"
                              aria-label={`Bỏ ${p.fullName} khỏi dự bị`}
                              onClick={() => setSubstituteIds((prev) => prev.filter((id) => id !== pid))}
                              className="rounded p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Right: Squad Picker (only Coach/Admin or Read-only summary for Player) */}
          <Card className="xl:col-span-5">
            <CardHeader>
              <CardTitle>
                {canManageSport ? 'Danh sách cầu thủ mùa giải' : 'Đội hình ra sân chính thức'}
              </CardTitle>
              <span className="text-xs text-slate-500 tabular-nums">{squad.length} cầu thủ</span>
            </CardHeader>
            <CardContent className="max-h-[700px] space-y-2 overflow-y-auto p-4">
              {squad.map((p) => {
                const inStarterIdx = slotPlayerIds.indexOf(p._id);
                const inSubs = substituteIds.includes(p._id);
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
                        {selectedSlotIndex !== null && (
                          <Button
                            size="sm"
                            onClick={() => assignPlayerToSlot(p._id, selectedSlotIndex)}
                          >
                            Xếp vào {currentTactic.slots[selectedSlotIndex].role}
                          </Button>
                        )}
                        {!inSubs && (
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
            </CardContent>
          </Card>
        </div>
      )}

      {/* Save Tactic Template Modal */}
      <Modal
        open={saveTplOpen}
        onClose={() => setSaveTplOpen(false)}
        title="Lưu mẫu sơ đồ chiến thuật"
        maxWidth="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!tplName.trim()) return;
            const created = saveTacticTemplate({
              name: tplName.trim(),
              formation: currentTactic.formation,
              slots: currentTactic.slots,
            });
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

