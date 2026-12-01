import { useMemo, useState } from 'react';
import {
  Plus,
  Dumbbell,
  Send,
  CheckCircle2,
  Lock,
  RotateCcw,
  Clock,
  MapPin,
  AlertTriangle,
  Users,
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import {
  ATTENDANCE_META,
  TRAINING_STATUS_META,
  formatDate,
  formatPercent,
  formatTime24,
  hasTimeOverlap,
} from '../utils/format';

export function TrainingsPage() {
  const {
    team,
    trainings,
    matches,
    attendances,
    players,
    registrations,
    selectedSeasonId,
    selectedSeason,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    currentUser,
    createTraining,
    transitionTrainingStatus,
    saveAttendances,
    finalizeAttendance,
    reopenAttendance,
  } = usePitchPro();
  const { addToast } = useToast();

  const [selectedId, setSelectedId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [reopenDialog, setReopenDialog] = useState({ open: false, reason: '' });
  const [cancelDialog, setCancelDialog] = useState({ open: false, reason: '' });

  const regMap = useMemo(
    () =>
      new Map(
        registrations.filter((r) => r.seasonId === selectedSeasonId).map((r) => [r.playerId, r])
      ),
    [registrations, selectedSeasonId]
  );

  const activePlayers = useMemo(
    () => players.filter((p) => !p.archivedAt && regMap.get(p._id)?.status === 'ACTIVE'),
    [players, regMap]
  );

  const visibleTrainings = useMemo(() => {
    return trainings
      .filter((t) => {
        if (t.seasonId !== selectedSeasonId) return false;
        if (isPlayer) {
          if (t.status === 'DRAFT') return false;
          if (currentUser?.playerId && !t.participantIds.includes(currentUser.playerId)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
  }, [trainings, selectedSeasonId, isPlayer, currentUser]);

  const activeSession =
    visibleTrainings.find((t) => t._id === selectedId) || visibleTrainings[0] || null;

  // Local draft attendance map for activeSession
  const [localAttendance, setLocalAttendance] = useState({});

  const sessionAttendanceMap = useMemo(() => {
    if (!activeSession) return {};
    const map = {};
    activeSession.participantIds.forEach((pid) => {
      const saved = attendances.find(
        (a) => a.trainingSessionId === activeSession._id && a.playerId === pid
      );
      const local = localAttendance[`${activeSession._id}_${pid}`];
      map[pid] = local || {
        status: saved?.status || 'UNMARKED',
        note: saved?.note || '',
      };
    });
    return map;
  }, [activeSession, attendances, localAttendance]);

  const setPlayerAttendance = (pid, field, value) => {
    if (!activeSession) return;
    const key = `${activeSession._id}_${pid}`;
    const prev = sessionAttendanceMap[pid] || { status: 'UNMARKED', note: '' };
    setLocalAttendance((curr) => ({
      ...curr,
      [key]: { ...prev, [field]: value },
    }));
  };

  const handleSaveAttendance = () => {
    if (!activeSession) return;
    saveAttendances(activeSession._id, sessionAttendanceMap);
  };

  const handleFinalize = () => {
    if (!activeSession) return;
    const unmarked = Object.values(sessionAttendanceMap).filter((v) => v.status === 'UNMARKED');
    if (unmarked.length > 0) {
      addToast(
        `Còn ${unmarked.length} cầu thủ chưa điểm danh (UNMARKED). Phải hoàn tất trước khi chốt (FR-R05).`,
        'error'
      );
      return;
    }
    saveAttendances(activeSession._id, sessionAttendanceMap);
    finalizeAttendance(activeSession._id);
  };

  // Create form
  const [form, setForm] = useState({
    title: '',
    objective: '',
    date: '2026-12-09',
    startTime: '08:30',
    endTime: '10:30',
    venue: team.defaultVenue || '',
    participantIds: activePlayers.map((p) => p._id),
  });
  const [conflictReason, setConflictReason] = useState('');

  const createConflicts = useMemo(() => {
    const start = new Date(`${form.date}T${form.startTime}:00+07:00`);
    const end = new Date(`${form.date}T${form.endTime}:00+07:00`);
    if (Number.isNaN(start.getTime()) || end <= start) return [];
    const list = [];
    matches.forEach((m) => {
      if (m.status === 'CANCELLED') return;
      const mEnd = m.expectedEndsAt || new Date(new Date(m.scheduledAt).getTime() + 7200000);
      if (hasTimeOverlap(start, end, m.scheduledAt, mEnd)) {
        list.push(`Trùng trận vs ${m.opponent}`);
      }
    });
    trainings.forEach((t) => {
      if (t.status === 'CANCELLED') return;
      if (hasTimeOverlap(start, end, t.startsAt, t.endsAt)) {
        list.push(`Trùng buổi tập "${t.title}"`);
      }
    });
    return list;
  }, [form.date, form.startTime, form.endTime, matches, trainings]);

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.venue.trim()) {
      addToast('Vui lòng nhập tiêu đề và địa điểm buổi tập.', 'error');
      return;
    }
    const start = new Date(`${form.date}T${form.startTime}:00+07:00`);
    const end = new Date(`${form.date}T${form.endTime}:00+07:00`);
    if (end <= start) {
      addToast('Giờ kết thúc phải sau giờ bắt đầu (BR-21).', 'error');
      return;
    }
    if (createConflicts.length > 0 && conflictReason.trim().length < 3) {
      addToast('Phát hiện trùng lịch! Vui lòng nhập lý do xác nhận.', 'error');
      return;
    }
    const created = createTraining(
      {
        title: form.title.trim(),
        objective: form.objective.trim() || null,
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        venue: form.venue.trim(),
        participantIds: form.participantIds,
      },
      createConflicts.length > 0 ? conflictReason.trim() : null
    );
    setSelectedId(created._id);
    setCreateOpen(false);
    setConflictReason('');
    setForm((f) => ({ ...f, title: '', objective: '' }));
  };

  // Attendance summary for activeSession
  const attSummary = useMemo(() => {
    const vals = Object.values(sessionAttendanceMap);
    const present = vals.filter((v) => v.status === 'PRESENT').length;
    const late = vals.filter((v) => v.status === 'LATE').length;
    const excused = vals.filter((v) => v.status === 'EXCUSED').length;
    const absent = vals.filter((v) => v.status === 'ABSENT').length;
    const unmarked = vals.filter((v) => v.status === 'UNMARKED').length;
    const rate = formatPercent(present + late, present + late + absent);
    return { present, late, excused, absent, unmarked, rate };
  }, [sessionAttendanceMap]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Lịch tập & Điểm danh
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {selectedSeason?.name} · Tỷ lệ chuyên cần = (Có mặt + Đi muộn) / (Có mặt + Đi muộn + Vắng mặt)
          </p>
        </div>
        {canManageSport && !isSeasonClosed && (
          <Button
            onClick={() => {
              setForm((f) => ({ ...f, participantIds: activePlayers.map((p) => p._id) }));
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tạo buổi tập
          </Button>
        )}
      </div>

      {visibleTrainings.length === 0 ? (
        <EmptyState
          icon={Dumbbell}
          title="Chưa có buổi tập nào"
          description="Các buổi tập trong mùa giải sẽ hiển thị tại đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left list */}
          <div className="space-y-3 lg:col-span-5">
            {visibleTrainings.map((t) => {
              const meta = TRAINING_STATUS_META[t.status];
              const isSelected = activeSession?._id === t._id;
              return (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => setSelectedId(t._id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-600 dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <Badge tone={t.attendanceState === 'FINALIZED' ? 'emerald' : 'slate'}>
                      {t.attendanceState === 'FINALIZED' ? 'Đã chốt ĐD' : 'Mở ĐD'}
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">{t.title}</h3>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {formatDate(t.startsAt, team.timezone)} {formatTime24(t.startsAt, team.timezone)}–
                      {formatTime24(t.endsAt, team.timezone)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.participantIds.length} cầu thủ
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right detail & attendance panel */}
          {activeSession && (
            <Card className="lg:col-span-7">
              <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center">
                <div>
                  <CardTitle>{activeSession.title}</CardTitle>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeSession.venue} · {formatDate(activeSession.startsAt, team.timezone)}
                  </p>
                </div>

                {canManageSport && !isSeasonClosed && (
                  <div className="flex flex-wrap gap-2">
                    {activeSession.status === 'DRAFT' && (
                      <Button
                        size="sm"
                        onClick={() => transitionTrainingStatus(activeSession._id, 'PUBLISHED')}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Công bố
                      </Button>
                    )}
                    {activeSession.status === 'PUBLISHED' && (
                      <Button
                        size="sm"
                        onClick={() => transitionTrainingStatus(activeSession._id, 'COMPLETED')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hoàn tất buổi
                      </Button>
                    )}
                    {(activeSession.status === 'DRAFT' || activeSession.status === 'PUBLISHED') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setCancelDialog({ open: true, reason: '' })}
                      >
                        Hủy buổi
                      </Button>
                    )}
                  </div>
                )}
              </CardHeader>

              <CardContent className="space-y-4">
                {activeSession.objective && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                    <strong>Mục tiêu:</strong> {activeSession.objective}
                  </div>
                )}

                {/* Summary Badges */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone="emerald">Có mặt: {attSummary.present}</Badge>
                    <Badge tone="amber">Muộn: {attSummary.late}</Badge>
                    <Badge tone="sky">Có phép: {attSummary.excused}</Badge>
                    <Badge tone="rose">Vắng: {attSummary.absent}</Badge>
                    {attSummary.unmarked > 0 && (
                      <Badge tone="slate">Chưa ĐD: {attSummary.unmarked}</Badge>
                    )}
                  </div>
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    Chuyên cần: {attSummary.rate ?? 'Chưa có dữ liệu'}
                  </span>
                </div>

                {/* Attendance Table */}
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {activeSession.participantIds.map((pid) => {
                    if (isPlayer && currentUser?.playerId !== pid) return null;
                    const p = players.find((pl) => pl._id === pid);
                    const reg = regMap.get(pid);
                    const val = sessionAttendanceMap[pid] || { status: 'UNMARKED', note: '' };
                    const meta = ATTENDANCE_META[val.status];
                    const canMark =
                      canManageSport &&
                      !isSeasonClosed &&
                      activeSession.status !== 'CANCELLED' &&
                      activeSession.attendanceState === 'OPEN';

                    return (
                      <div
                        key={pid}
                        className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <ShirtBadge number={reg?.shirtNumber} size="sm" />
                          <PlayerAvatar src={p?.avatarUrl} name={p?.fullName} size="sm" />
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {p?.fullName}
                            </p>
                            {val.note && (
                              <p className="text-[11px] text-slate-500">{val.note}</p>
                            )}
                          </div>
                        </div>

                        {canMark ? (
                          <div className="flex items-center gap-2">
                            <Select
                              value={val.status}
                              onChange={(e) => setPlayerAttendance(pid, 'status', e.target.value)}
                              className="h-8 w-36 text-xs"
                              aria-label={`Điểm danh ${p?.fullName}`}
                            >
                              {Object.entries(ATTENDANCE_META).map(([k, m]) => (
                                <option key={k} value={k}>{m.label}</option>
                              ))}
                            </Select>
                            <Input
                              value={val.note}
                              onChange={(e) => setPlayerAttendance(pid, 'note', e.target.value)}
                              placeholder="Ghi chú..."
                              className="h-8 w-32 text-xs"
                            />
                          </div>
                        ) : (
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Attendance Actions */}
                {canManageSport && !isSeasonClosed && activeSession.status !== 'CANCELLED' && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                    {activeSession.attendanceState === 'OPEN' ? (
                      <>
                        <Button variant="secondary" size="sm" onClick={handleSaveAttendance}>
                          Lưu điểm danh
                        </Button>
                        {activeSession.status === 'COMPLETED' && (
                          <Button size="sm" onClick={handleFinalize}>
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            Chốt điểm danh (FINALIZED)
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button
                        variant="warning"
                        size="sm"
                        onClick={() => setReopenDialog({ open: true, reason: '' })}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Mở lại điểm danh
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Create Training Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tạo buổi tập mới"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <Field label="Tiêu đề buổi tập" required>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="VD: Tập chiến thuật phòng ngự khu vực"
            />
          </Field>
          <Field label="Mục tiêu chuyên môn">
            <Textarea
              rows={2}
              value={form.objective}
              onChange={(e) => setForm({ ...form, objective: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Ngày tập" required>
              <Input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label="Bắt đầu" required>
              <Input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              />
            </Field>
            <Field label="Kết thúc" required>
              <Input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Địa điểm" required>
            <Input
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
            />
          </Field>

          {createConflicts.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Cảnh báo trùng lịch: {createConflicts.join(', ')}
              </div>
              <Textarea
                rows={2}
                value={conflictReason}
                onChange={(e) => setConflictReason(e.target.value)}
                placeholder="Nhập lý do tiếp tục..."
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button type="submit">Tạo buổi tập (Nháp)</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={reopenDialog.open}
        onClose={() => setReopenDialog({ open: false, reason: '' })}
        onConfirm={() => {
          reopenAttendance(activeSession._id, reopenDialog.reason);
          setReopenDialog({ open: false, reason: '' });
        }}
        title="Mở lại điểm danh buổi tập"
        description="Buổi tập sẽ tạm loại khỏi thống kê chuyên cần cho đến khi được chốt lại (Mục 6.5)."
        variant="warning"
        confirmLabel="Mở lại điểm danh"
        requireReason
        reason={reopenDialog.reason}
        onReasonChange={(r) => setReopenDialog({ open: true, reason: r })}
      />

      <ConfirmDialog
        open={cancelDialog.open}
        onClose={() => setCancelDialog({ open: false, reason: '' })}
        onConfirm={() => {
          transitionTrainingStatus(activeSession._id, 'CANCELLED', cancelDialog.reason);
          setCancelDialog({ open: false, reason: '' });
        }}
        title="Hủy buổi tập"
        description={`Xác nhận hủy buổi tập "${activeSession?.title}"?`}
        variant="danger"
        confirmLabel="Xác nhận hủy"
        requireReason
        reason={cancelDialog.reason}
        onReasonChange={(r) => setCancelDialog({ open: true, reason: r })}
      />
    </div>
  );
}

