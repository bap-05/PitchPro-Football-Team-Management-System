import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Calendar as CalendarIcon,
  List,
  MapPin,
  Send,
  AlertTriangle,
  Eye,
  Clock,
} from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import {
  MATCH_STATUS_META,
  formatDate,
  formatTime24,
  hasTimeOverlap,
  cn,
} from '../utils/format';

export function MatchesPage() {
  const {
    team,
    matches,
    trainings,
    selectedSeasonId,
    selectedSeason,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    createMatch,
    publishMatch,
  } = usePitchPro();

  const [viewMode, setViewMode] = useState('list');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    opponent: '',
    competition: 'V-League 1',
    date: '2026-12-15',
    time: '19:15',
    durationHours: 2,
    venue: team.defaultVenue || '',
    venueType: 'HOME',
    regulationMinutes: 90,
    maxSubstitutes: 9,
    maxSubstitutions: 5,
  });
  const [conflictReason, setConflictReason] = useState('');
  const [formError, setFormError] = useState('');

  const visibleMatches = useMemo(() => {
    return matches
      .filter((m) => {
        if (m.seasonId !== selectedSeasonId) return false;
        if (isPlayer && m.publicationState !== 'PUBLISHED') return false;
        if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  }, [matches, selectedSeasonId, isPlayer, statusFilter]);

  // BR-22 Schedule conflict check against active matches and trainings
  const detectedConflicts = useMemo(() => {
    if (!form.date || !form.time) return [];
    const start = new Date(`${form.date}T${form.time}:00+07:00`);
    const end = new Date(start.getTime() + Number(form.durationHours) * 3600 * 1000);
    if (Number.isNaN(start.getTime())) return [];

    const conflicts = [];
    matches.forEach((m) => {
      if (m.status === 'CANCELLED' || (m.status === 'POSTPONED' && !m.scheduledAt)) return;
      const mEnd = m.expectedEndsAt || new Date(new Date(m.scheduledAt).getTime() + 2 * 3600 * 1000);
      if (hasTimeOverlap(start, end, m.scheduledAt, mEnd)) {
        conflicts.push(`Trùng lịch trận vs ${m.opponent} (${formatDate(m.scheduledAt)} ${formatTime24(m.scheduledAt)})`);
      }
    });
    trainings.forEach((t) => {
      if (t.status === 'CANCELLED') return;
      if (hasTimeOverlap(start, end, t.startsAt, t.endsAt)) {
        conflicts.push(`Trùng buổi tập "${t.title}" (${formatDate(t.startsAt)} ${formatTime24(t.startsAt)})`);
      }
    });
    return conflicts;
  }, [form.date, form.time, form.durationHours, matches, trainings]);

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.opponent.trim() || !form.venue.trim()) {
      setFormError('Vui lòng nhập tên đối thủ và địa điểm thi đấu.');
      return;
    }
    const start = new Date(`${form.date}T${form.time}:00+07:00`);
    const end = new Date(start.getTime() + Number(form.durationHours) * 3600 * 1000);

    // Check season range BR-21
    if (
      selectedSeason &&
      (start < new Date(selectedSeason.startDate) || end > new Date(selectedSeason.endDate))
    ) {
      setFormError('Thời gian trận đấu phải nằm trong khoảng ngày của mùa giải (BR-21).');
      return;
    }
    if (detectedConflicts.length > 0 && conflictReason.trim().length < 3) {
      setFormError('Phát hiện trùng lịch! Vui lòng nhập lý do xác nhận tiếp tục (BR-22).');
      return;
    }

    createMatch(
      {
        opponent: form.opponent.trim(),
        competition: form.competition.trim() || 'Giao hữu',
        scheduledAt: start.toISOString(),
        expectedEndsAt: end.toISOString(),
        venue: form.venue.trim(),
        venueType: form.venueType,
        regulationMinutes: Number(form.regulationMinutes) || 90,
        maxSubstitutes: Number(form.maxSubstitutes) || 9,
        maxSubstitutions: Number(form.maxSubstitutions) || 5,
      },
      detectedConflicts.length > 0 ? conflictReason.trim() : null
    );
    setCreateOpen(false);
    setConflictReason('');
    setForm((prev) => ({ ...prev, opponent: '' }));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Lịch thi đấu & Kết quả
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {selectedSeason?.name} · Hiển thị theo múi giờ {team.timezone}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Lọc trạng thái trận đấu"
            className="w-44"
          >
            <option value="ALL">Mọi trạng thái</option>
            {Object.entries(MATCH_STATUS_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </Select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Danh sách"
              className={cn(
                'rounded-md p-2 cursor-pointer',
                viewMode === 'list'
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500'
              )}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              aria-label="Dạng lịch nhóm theo ngày"
              className={cn(
                'rounded-md p-2 cursor-pointer',
                viewMode === 'calendar'
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500'
              )}
            >
              <CalendarIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {canManageSport && !isSeasonClosed && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo lịch trận
            </Button>
          )}
        </div>
      </div>

      {/* Matches List / Grouped Calendar */}
      {visibleMatches.length === 0 ? (
        <EmptyState
          icon={CalendarIcon}
          title="Chưa có trận đấu phù hợp"
          description="Thử chọn trạng thái khác hoặc tạo lịch thi đấu mới cho mùa giải."
        />
      ) : viewMode === 'list' ? (
        <div className="space-y-3">
          {visibleMatches.map((m) => {
            const meta = MATCH_STATUS_META[m.status] || MATCH_STATUS_META.SCHEDULED;
            const hideDraftResult = isPlayer && m.status === 'COMPLETED' && m.resultState === 'DRAFT';

            return (
              <Card
                key={m._id}
                className="transition-colors hover:border-emerald-300 dark:hover:border-emerald-800"
              >
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <Badge tone="slate">{m.competition}</Badge>
                      <Badge tone="slate">{m.venueType}</Badge>
                      {canManageSport && m.publicationState === 'DRAFT' && (
                        <Badge tone="amber">Chưa công bố (DRAFT)</Badge>
                      )}
                      {m.status === 'COMPLETED' && (
                        <Badge tone={m.resultState === 'CONFIRMED' ? 'emerald' : 'amber'}>
                          {m.resultState === 'CONFIRMED' ? 'Đã xác nhận KQ' : 'KQ đang điều chỉnh'}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {team.name} vs {m.opponent}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDate(m.scheduledAt, team.timezone)} · {formatTime24(m.scheduledAt, team.timezone)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {m.venue}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    {/* Scoreboard snippet */}
                    <div className="text-right">
                      {m.status === 'COMPLETED' ? (
                        hideDraftResult ? (
                          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                            Kết quả đang được điều chỉnh
                          </span>
                        ) : (
                          <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
                            {m.scoreFor} - {m.scoreAgainst}
                          </span>
                        )
                      ) : (
                        <span className="font-mono text-xs font-semibold text-slate-400">CHƯA ĐÁ</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {canManageSport && m.publicationState === 'DRAFT' && !isSeasonClosed && (
                        <Button size="sm" variant="secondary" onClick={() => publishMatch(m._id)}>
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          Công bố
                        </Button>
                      )}
                      <Link to={`/matches/${m._id}`}>
                        <Button size="sm">
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Chi tiết
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleMatches.map((m) => {
            const meta = MATCH_STATUS_META[m.status];
            return (
              <Card key={m._id}>
                <CardContent className="flex h-full flex-col justify-between p-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                        {formatDate(m.scheduledAt, team.timezone)} · {formatTime24(m.scheduledAt, team.timezone)}
                      </span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      vs {m.opponent}
                    </h3>
                    <p className="text-xs text-slate-500">{m.competition} · {m.venue}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                    <span className="font-mono text-lg font-bold tabular-nums">
                      {m.status === 'COMPLETED' && !(isPlayer && m.resultState === 'DRAFT')
                        ? `${m.scoreFor} - ${m.scoreAgainst}`
                        : '— : —'}
                    </span>
                    <Link to={`/matches/${m._id}`} className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
                      Mở trận đấu →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Match Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tạo lịch thi đấu mới"
        subtitle="Lịch mới ở trạng thái DRAFT; kiểm tra trùng lịch theo BR-22."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Đối thủ" required className="sm:col-span-2">
              <Input
                value={form.opponent}
                onChange={(e) => setForm({ ...form, opponent: e.target.value })}
                placeholder="VD: CLB Sông Lam Nghệ An"
              />
            </Field>
            <Field label="Giải đấu / Giao hữu" required>
              <Input
                value={form.competition}
                onChange={(e) => setForm({ ...form, competition: e.target.value })}
              />
            </Field>
            <Field label="Loại sân">
              <Select
                value={form.venueType}
                onChange={(e) => setForm({ ...form, venueType: e.target.value })}
              >
                <option value="HOME">Sân nhà (HOME)</option>
                <option value="AWAY">Sân khách (AWAY)</option>
                <option value="NEUTRAL">Trung lập (NEUTRAL)</option>
              </Select>
            </Field>
            <Field label="Ngày thi đấu" required>
              <Input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label="Giờ bắt đầu (24h)" required>
              <Input
                type="time"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
            </Field>
            <Field label="Địa điểm" required className="sm:col-span-2">
              <Input
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
              />
            </Field>
            <Field label="Giới hạn dự bị">
              <Input
                type="number"
                min={1}
                max={15}
                value={form.maxSubstitutes}
                onChange={(e) => setForm({ ...form, maxSubstitutes: e.target.value })}
              />
            </Field>
            <Field label="Giới hạn lượt thay người">
              <Input
                type="number"
                min={1}
                max={11}
                value={form.maxSubstitutions}
                onChange={(e) => setForm({ ...form, maxSubstitutions: e.target.value })}
              />
            </Field>
          </div>

          {detectedConflicts.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Cảnh báo trùng lịch (BR-22)
              </div>
              <ul className="list-disc space-y-0.5 pl-4">
                {detectedConflicts.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
              <Textarea
                value={conflictReason}
                onChange={(e) => setConflictReason(e.target.value)}
                placeholder="Nhập lý do xác nhận vẫn tạo lịch trùng (ghi nhật ký audit)..."
                rows={2}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button type="submit">Tạo lịch (Nháp)</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

