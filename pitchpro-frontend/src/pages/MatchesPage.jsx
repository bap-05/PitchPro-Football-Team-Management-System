import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useListMotion } from '../hooks/useListMotion';
import { useActionFeedback } from '../hooks/useActionFeedback';
import {
  Plus,
  Calendar as CalendarIcon,
  List,
  MapPin,
  Send,
  AlertTriangle,
  Eye,
  Search,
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
  dateTimeInZone,
  cn,
} from '../utils/format';

export function MatchesPage() {
  const listMotionRef = useListMotion();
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
  const [quickFilter, setQuickFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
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
        if (quickFilter === 'UPCOMING' && (m.status !== 'SCHEDULED' || !m.scheduledAt || new Date(m.scheduledAt).getTime() < now)) return false;
        if (quickFilter === 'COMPLETED' && m.status !== 'COMPLETED') return false;
        if (!m.opponent.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))) return false;
        return true;
      })
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  }, [matches, selectedSeasonId, isPlayer, statusFilter, quickFilter, search, now]);

  const featuredMatch = [...visibleMatches]
    .filter((m) => m.status === 'SCHEDULED' && m.scheduledAt && new Date(m.scheduledAt).getTime() >= now)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))[0];
  const remainingMatches = visibleMatches.filter((m) => m._id !== featuredMatch?._id);
  const matchGroups = [
    { key: 'live', title: 'Đang diễn ra', matches: remainingMatches.filter((m) => m.status === 'IN_PROGRESS') },
    { key: 'upcoming', title: 'Sắp diễn ra', matches: remainingMatches.filter((m) => m.status === 'SCHEDULED' && m.scheduledAt && new Date(m.scheduledAt).getTime() >= now).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)) },
    { key: 'overdue', title: 'Chưa cập nhật trạng thái', matches: remainingMatches.filter((m) => m.status === 'SCHEDULED' && (!m.scheduledAt || new Date(m.scheduledAt).getTime() < now)) },
    { key: 'completed', title: 'Đã kết thúc', matches: remainingMatches.filter((m) => m.status === 'COMPLETED') },
    { key: 'other', title: 'Đã hoãn hoặc hủy', matches: remainingMatches.filter((m) => m.status === 'POSTPONED' || m.status === 'CANCELLED') },
  ].filter((group) => group.matches.length > 0);

  // BR-22 Schedule conflict check against active matches and trainings
  const detectedConflicts = useMemo(() => {
    if (!form.date || !form.time) return [];
    const start = dateTimeInZone(form.date, form.time, team.timezone);
    const end = new Date(start.getTime() + Number(form.durationHours) * 3600 * 1000);
    if (Number.isNaN(start.getTime())) return [];

    const conflicts = [];
    matches.forEach((m) => {
      if (m.status === 'CANCELLED' || (m.status === 'POSTPONED' && !m.scheduledAt)) return;
      const mEnd = m.expectedEndsAt || new Date(new Date(m.scheduledAt).getTime() + 2 * 3600 * 1000);
      if (hasTimeOverlap(start, end, m.scheduledAt, mEnd)) {
        conflicts.push(`Trùng lịch trận vs ${m.opponent} (${formatDate(m.scheduledAt, team.timezone)} ${formatTime24(m.scheduledAt, team.timezone)})`);
      }
    });
    trainings.forEach((t) => {
      if (t.status === 'CANCELLED') return;
      if (hasTimeOverlap(start, end, t.startsAt, t.endsAt)) {
        conflicts.push(`Trùng buổi tập "${t.title}" (${formatDate(t.startsAt, team.timezone)} ${formatTime24(t.startsAt, team.timezone)})`);
      }
    });
    return conflicts;
  }, [form.date, form.time, form.durationHours, matches, trainings, team.timezone]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.opponent.trim() || !form.venue.trim()) {
      setFormError('Vui lòng nhập tên đối thủ và địa điểm thi đấu.');
      return;
    }
    const start = dateTimeInZone(form.date, form.time, team.timezone);
    const end = new Date(start.getTime() + Number(form.durationHours) * 3600 * 1000);
    if (!Number.isFinite(+start)) { setFormError('Ngày giờ không hợp lệ trong múi giờ của đội.'); return; }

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

    const result = await createMatch(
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
    if (!result.ok) return;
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
            onChange={(e) => { setStatusFilter(e.target.value); setQuickFilter('ALL'); }}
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
              aria-pressed={viewMode === 'list'}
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
              aria-label="Dạng thẻ theo ngày"
              aria-pressed={viewMode === 'calendar'}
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

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc nhanh trận đấu">
          {[['ALL', 'Tất cả'], ['UPCOMING', 'Sắp diễn ra'], ['COMPLETED', 'Đã kết thúc']].map(([value, label]) => <button key={value} type="button" onClick={() => { setQuickFilter(value); setStatusFilter('ALL'); }} aria-pressed={quickFilter === value && statusFilter === 'ALL'} className={cn('rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-500', quickFilter === value && statusFilter === 'ALL' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800')}>{label}</button>)}
        </div>
        <label className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"><Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true"/><input className="h-10 w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 sm:w-44 dark:text-slate-100" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm đối thủ..." aria-label="Tìm theo tên đối thủ"/></label>
      </div>

      {visibleMatches.length === 0 ? <EmptyState icon={CalendarIcon} title="Chưa có trận đấu phù hợp" description="Thử thay đổi bộ lọc hoặc tìm theo tên đối thủ khác." /> : <div ref={listMotionRef} className="space-y-6">
        {featuredMatch && <section aria-label="Trận đấu gần nhất"><div className="mb-2 flex items-center gap-2"><span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Trận đấu gần nhất</span><span className="h-px flex-1 bg-emerald-100 dark:bg-emerald-900"/></div><MatchCard match={featuredMatch} team={team} isPlayer={isPlayer} canManageSport={canManageSport} isSeasonClosed={isSeasonClosed} publishMatch={publishMatch} now={now} featured /></section>}
        <div key={viewMode} className="match-view-enter space-y-7">
          {matchGroups.map((group) => <section key={group.key} aria-label={group.title}><div className="mb-3 flex items-center gap-3"><h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{group.title}</h2><span className="text-xs text-slate-400">{group.matches.length} trận</span><div className="h-px flex-1 bg-slate-200 dark:bg-slate-800"/></div><GroupedMatches matches={group.matches} viewMode={viewMode} team={team} isPlayer={isPlayer} canManageSport={canManageSport} isSeasonClosed={isSeasonClosed} publishMatch={publishMatch} now={now}/></section>)}
        </div>
      </div>}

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


const VENUE_LABELS = { HOME: 'Sân nhà', AWAY: 'Sân khách', NEUTRAL: 'Sân trung lập' };

function GroupedMatches({ matches, viewMode, ...props }) {
  const groups = new Map();
  for (const match of matches) {
    const date = formatDate(match.scheduledAt, props.team.timezone);
    const parts = date.split('/');
    const key = date === '—' ? 'Chưa có ngày' : viewMode === 'calendar' ? date : `Tháng ${parts[1]}/${parts[2]}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }
  const showHeaders = groups.size > 1 || viewMode === 'calendar';
  return <div className="space-y-4">{[...groups.entries()].map(([label, items]) => <div key={label}>
    {showHeaders && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</h3>}
    <div className={viewMode === 'calendar' ? 'grid grid-cols-1 gap-3 md:grid-cols-2' : 'space-y-3'}>{items.map((match) => <MatchCard key={match._id} match={match} compact={viewMode === 'calendar'} {...props}/>)}</div>
  </div>)}</div>;
}

function MatchCard({ match: m, team, isPlayer, canManageSport, isSeasonClosed, publishMatch, now, featured = false, compact = false }) {
  const { run, pending } = useActionFeedback();
  const meta = m.status === 'SCHEDULED' && (!m.scheduledAt || new Date(m.scheduledAt).getTime() < now) ? { label: 'Chưa cập nhật', tone: 'amber' } : MATCH_STATUS_META[m.status] || MATCH_STATUS_META.SCHEDULED;
  const date = formatDate(m.scheduledAt, team.timezone);
  const dateParts = date.split('/');
  const hideDraftResult = isPlayer && m.status === 'COMPLETED' && m.resultState === 'DRAFT';
  const score = m.status === 'COMPLETED' && !hideDraftResult && m.scoreFor != null && m.scoreAgainst != null ? `${m.scoreFor} – ${m.scoreAgainst}` : null;
  return <Card data-motion-id={m._id} className={cn('interactive-card match-card overflow-hidden', featured && 'match-featured border-emerald-200 dark:border-emerald-800')}>
    <CardContent className={cn('flex flex-col gap-3 p-4 sm:flex-row sm:items-center', featured && 'sm:p-5', compact && 'md:flex-col md:items-stretch')}>
      <div className="flex items-center gap-3 sm:flex-col sm:justify-center sm:gap-0 sm:self-stretch sm:border-r sm:border-slate-200 sm:pr-5 dark:sm:border-slate-700 md:min-w-20">
        <span className="font-mono text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">{date === '—' ? '—' : dateParts[0]}</span>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{date === '—' ? 'Chưa có lịch' : `Thg ${dateParts[1]} · ${dateParts[2]}`}</span>
        <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">{formatTime24(m.scheduledAt, team.timezone)}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5"><div className="flex flex-wrap items-center gap-1.5"><Badge tone={meta.tone}>{m.status === 'IN_PROGRESS' && <span className="live-indicator" aria-hidden="true"/>}{meta.label}</Badge><Badge tone="slate">{m.competition}</Badge><Badge tone="slate">{VENUE_LABELS[m.venueType] || 'Chưa xác định sân'}</Badge>{canManageSport && m.publicationState === 'DRAFT' && <Badge tone="amber">Chưa công bố</Badge>}{m.status === 'COMPLETED' && <Badge tone={m.resultState === 'CONFIRMED' ? 'emerald' : 'amber'}>{m.resultState === 'CONFIRMED' ? 'Đã xác nhận kết quả' : 'Kết quả đang điều chỉnh'}</Badge>}</div><h3 className={cn('text-sm font-bold text-slate-900 dark:text-slate-100', featured && 'sm:text-lg')}>{team.name} <span className="font-medium text-slate-400">vs</span> {m.opponent}</h3><p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/><span>{m.venue || 'Chưa có địa điểm'}</span></p></div>
      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end"><div className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">{score || <span className="font-sans text-xs font-semibold text-slate-400">{hideDraftResult ? 'Kết quả đang điều chỉnh' : m.status === 'IN_PROGRESS' ? 'Đang thi đấu' : m.status === 'POSTPONED' ? 'Tạm hoãn' : m.status === 'CANCELLED' ? 'Đã hủy' : m.status === 'COMPLETED' ? 'Chưa có tỷ số' : 'Chưa thi đấu'}</span>}</div><div className="flex items-center gap-2">{canManageSport && m.publicationState === 'DRAFT' && !isSeasonClosed && <Button size="sm" variant="secondary" loading={pending} onClick={() => run('publish', () => publishMatch(m._id))}><Send className="h-3.5 w-3.5" aria-hidden="true"/>Công bố</Button>}<Link to={`/matches/${m._id}`} className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-600"><Eye className="h-3.5 w-3.5" aria-hidden="true"/>Chi tiết</Link></div></div>
    </CardContent>
  </Card>;
}
