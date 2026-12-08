import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useListMotion } from '../hooks/useListMotion';
import {
  Search,
  Plus,
  LayoutGrid,
  List,
  Archive,
  Users,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { FOOT_LABELS, POSITIONS, POSITION_LABELS, cn } from '../utils/format';

export function PlayersPage() {
  const listMotionRef = useListMotion();
  const {
    players,
    registrations,
    suspensions,
    selectedSeasonId,
    selectedSeason,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    currentUser,
    createPlayerWithRegistration,
    registerExistingPlayer,
    archivePlayer,
  } = usePitchPro();

  const [viewMode, setViewMode] = useState('grid');
  const [search, setSearch] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [fitnessFilter, setFitnessFilter] = useState('ALL');
  const [regFilter, setRegFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState('shirtNumber');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [createOpen, setCreateOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registrationForm, setRegistrationForm] = useState({ playerId: '', shirtNumber: '', joinedOn: '', leftOn: '' });
  const [registering, setRegistering] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState('');

  // Form state for adding player
  const [form, setForm] = useState({
    fullName: '',
    dob: '2000-01-15',
    nationality: 'Việt Nam',
    primaryPosition: 'CM',
    secondaryPositions: [],
    heightCm: '175',
    weightKg: '70',
    preferredFoot: 'RIGHT',
    shirtNumber: '',
    fitnessStatus: 'FIT',
  });
  const [formErrors, setFormErrors] = useState({});

  const regByPlayer = useMemo(() => {
    const map = new Map();
    registrations
      .filter((r) => r.seasonId === selectedSeasonId)
      .forEach((r) => map.set(r.playerId, r));
    return map;
  }, [registrations, selectedSeasonId]);

  const activeSuspByPlayer = useMemo(() => {
    const set = new Set();
    suspensions
      .filter((s) => s.seasonId === selectedSeasonId && s.status === 'ACTIVE')
      .forEach((s) => set.add(s.playerId));
    return set;
  }, [suspensions, selectedSeasonId]);

  const filteredPlayers = useMemo(() => {
    return players
      .map((p) => ({ ...p, reg: regByPlayer.get(p._id) || null }))
      .filter((p) => {
        if (!showArchived && p.archivedAt) return false;
        if (showArchived && !p.archivedAt) return false;
        if (positionFilter !== 'ALL' && p.primaryPosition !== positionFilter) return false;
        if (!isPlayer && fitnessFilter !== 'ALL' && p.fitnessStatus !== fitnessFilter) return false;
        if (regFilter !== 'ALL') {
          if (regFilter === 'UNREGISTERED' && p.reg) return false;
          if (regFilter !== 'UNREGISTERED' && p.reg?.status !== regFilter) return false;
        }
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const nameMatch = p.fullName.toLowerCase().includes(q);
          const shirtMatch = p.reg?.shirtNumber != null && String(p.reg.shirtNumber).includes(q);
          if (!nameMatch && !shirtMatch) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'shirtNumber') {
          return (a.reg?.shirtNumber ?? 999) - (b.reg?.shirtNumber ?? 999);
        }
        if (sortBy === 'position') {
          return POSITIONS.indexOf(a.primaryPosition) - POSITIONS.indexOf(b.primaryPosition);
        }
        return a.fullName.localeCompare(b.fullName, 'vi');
      });
  }, [players, regByPlayer, showArchived, positionFilter, fitnessFilter, regFilter, search, sortBy, isPlayer]);

  const totalPages = Math.max(1, Math.ceil(filteredPlayers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPlayers = filteredPlayers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    const trimmedName = form.fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      errs.fullName = 'Họ tên phải từ 2 đến 100 ký tự (BR-01).';
    }
    if (!form.dob || new Date(form.dob) > new Date()) {
      errs.dob = 'Ngày sinh hợp lệ và không sau ngày hiện tại (BR-02).';
    }
    const shirt = Number(form.shirtNumber);
    if (!Number.isInteger(shirt) || shirt < 1 || shirt > 99) {
      errs.shirtNumber = 'Số áo phải là số nguyên từ 1 đến 99 (BR-04).';
    }
    if (form.heightCm && (Number(form.heightCm) < 100 || Number(form.heightCm) > 230)) {
      errs.heightCm = 'Chiều cao phải trong khoảng 100–230 cm (BR-05).';
    }
    if (form.weightKg && (Number(form.weightKg) < 25 || Number(form.weightKg) > 200)) {
      errs.weightKg = 'Cân nặng phải trong khoảng 25–200 kg (BR-05).';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    const res = await createPlayerWithRegistration(form);
    if (!res.ok) {
      if (res.fieldError) setFormErrors(res.fieldError);
      return;
    }
    setCreateOpen(false);
    setFormErrors({});
    setForm({
      fullName: '',
      dob: '2000-01-15',
      nationality: 'Việt Nam',
      primaryPosition: 'CM',
      secondaryPositions: [],
      heightCm: '175',
      weightKg: '70',
      preferredFoot: 'RIGHT',
      shirtNumber: '',
      fitnessStatus: 'FIT',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Danh sách cầu thủ
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {selectedSeason?.name} · Tổng {filteredPlayers.length} hồ sơ
            {isPlayer && ' · Chế độ Cầu thủ chỉ hiển thị thông tin cơ bản của đồng đội (Mục 2.1)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageSport && !isSeasonClosed && <Button variant="secondary" onClick={() => { setRegistrationForm({ playerId: '', shirtNumber: '', joinedOn: '', leftOn: '' }); setRegisterOpen(true); }}>Đăng ký cầu thủ có sẵn</Button>}
          {canManageSport && !isSeasonClosed && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm cầu thủ
            </Button>
          )}
        </div>
      </div>

      <Modal open={registerOpen} onClose={() => setRegisterOpen(false)} title="Đăng ký cầu thủ vào mùa giải">
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault(); setRegistering(true);
          try { const result = await registerExistingPlayer(registrationForm.playerId, registrationForm); if (result.ok) setRegisterOpen(false); } finally { setRegistering(false); }
        }}>
          <Field label="Cầu thủ" required><Select required value={registrationForm.playerId} onChange={(e) => setRegistrationForm({ ...registrationForm, playerId: e.target.value })}>
            <option value="">Chọn cầu thủ</option>
            {players.filter((p) => !p.archivedAt && !regByPlayer.has(p._id)).map((p) => <option key={p._id} value={p._id}>{p.fullName}</option>)}
          </Select></Field>
          <Field label="Số áo" required><Input type="number" min={1} max={99} required value={registrationForm.shirtNumber} onChange={(e) => setRegistrationForm({ ...registrationForm, shirtNumber: e.target.value })} /></Field>
          <Field label="Ngày tham gia (để trống dùng ngày bắt đầu mùa)"><Input type="date" value={registrationForm.joinedOn} onChange={(e) => setRegistrationForm({ ...registrationForm, joinedOn: e.target.value })} /></Field>
          <Field label="Ngày rời đội (nếu có)"><Input type="date" value={registrationForm.leftOn} onChange={(e) => setRegistrationForm({ ...registrationForm, leftOn: e.target.value })} /></Field>
          <Button type="submit" loading={registering} disabled={registering}>Đăng ký</Button>
        </form>
      </Modal>
      {/* Filters Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo tên hoặc số áo..."
                aria-label="Tìm theo tên hoặc số áo"
                className="pl-9"
              />
            </div>

            <Select
              value={positionFilter}
              onChange={(e) => {
                setPositionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo vị trí"
            >
              <option value="ALL">Tất cả vị trí</option>
              {POSITIONS.map((pos) => (
                <option key={pos} value={pos}>
                  {pos} — {POSITION_LABELS[pos]}
                </option>
              ))}
            </Select>

            {!isPlayer && (
              <Select
                value={fitnessFilter}
                onChange={(e) => {
                  setFitnessFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc tình trạng thể lực"
              >
                <option value="ALL">Mọi thể lực</option>
                <option value="FIT">Sẵn sàng (FIT)</option>
                <option value="INJURED">Chấn thương (INJURED)</option>
              </Select>
            )}

            <Select
              value={regFilter}
              onChange={(e) => {
                setRegFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc trạng thái đăng ký"
            >
              <option value="ALL">Mọi đăng ký mùa</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="ON_LOAN">ON_LOAN</option>
              <option value="LEFT">LEFT</option>
              <option value="UNREGISTERED">Chưa đăng ký mùa</option>
            </Select>

            <div className="flex items-center justify-between gap-2">
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sắp xếp"
                className="flex-1"
              >
                <option value="shirtNumber">Số áo</option>
                <option value="name">Tên A-Z</option>
                <option value="position">Vị trí</option>
              </Select>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Hiển thị dạng thẻ"
                  className={cn(
                    'rounded-md p-1.5 cursor-pointer',
                    viewMode === 'grid'
                      ? 'bg-white text-emerald-600 shadow-xs dark:bg-slate-800 dark:text-emerald-400'
                      : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Hiển thị dạng bảng"
                  className={cn(
                    'rounded-md p-1.5 cursor-pointer',
                    viewMode === 'table'
                      ? 'bg-white text-emerald-600 shadow-xs dark:bg-slate-800 dark:text-emerald-400'
                      : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {canManageSport && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => {
                    setShowArchived(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Hiển thị cầu thủ đã lưu trữ (Archived)
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Player List */}
      {pagedPlayers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Không tìm thấy cầu thủ phù hợp"
          description="Thử thay đổi bộ lọc tìm kiếm hoặc đăng ký cầu thủ mới cho mùa giải."
        />
      ) : viewMode === 'grid' ? (
        <div ref={listMotionRef} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pagedPlayers.map((p) => {
            const isSelf = isPlayer && currentUser?.playerId === p._id;
            const showPrivate = canManageSport || isSelf;
            const isSuspended = activeSuspByPlayer.has(p._id);

            return (
              <Card
                key={p._id}
                data-motion-id={p._id}
                className="interactive-card flex flex-col justify-between transition-colors hover:border-emerald-300 dark:hover:border-emerald-800"
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <PlayerAvatar src={p.avatarUrl} name={p.fullName} size="md" />
                      <div className="min-w-0">
                        <Link
                          to={`/players/${p._id}`}
                          className="block truncate text-sm font-bold text-slate-900 hover:text-emerald-600 dark:text-slate-100 dark:hover:text-emerald-400"
                        >
                          {p.fullName}
                        </Link>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {p.primaryPosition} · {POSITION_LABELS[p.primaryPosition]}
                        </p>
                      </div>
                    </div>
                    <ShirtBadge number={p.reg?.shirtNumber} isGk={p.primaryPosition === 'GK'} size="sm" />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    {p.reg ? (
                      <Badge tone={p.reg.status === 'ACTIVE' ? 'emerald' : 'slate'}>
                        {p.reg.status}
                      </Badge>
                    ) : (
                      <Badge tone="slate">Chưa ĐK mùa</Badge>
                    )}

                    {showPrivate && (
                      <Badge tone={p.fitnessStatus === 'FIT' ? 'emerald' : 'rose'}>
                        {p.fitnessStatus}
                      </Badge>
                    )}

                    {showPrivate && isSuspended && (
                      <Badge tone="amber">
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                        Treo giò
                      </Badge>
                    )}

                    {p.archivedAt && <Badge tone="slate">Đã lưu trữ</Badge>}
                  </div>

                  {showPrivate && (
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <span>Chiều cao: <strong className="font-mono text-slate-800 dark:text-slate-200">{p.heightCm ? `${p.heightCm} cm` : '—'}</strong></span>
                      <span>Chân: <strong className="text-slate-800 dark:text-slate-200">{FOOT_LABELS[p.preferredFoot]}</strong></span>
                    </div>
                  )}
                </CardContent>

                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
                  <Link
                    to={`/players/${p._id}`}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                  >
                    {showPrivate ? 'Xem hồ sơ & chỉ số' : 'Xem thông tin cơ bản'}
                  </Link>
                  {canManageSport && !p.archivedAt && (
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveTarget(p);
                        setArchiveReason('');
                      }}
                      aria-label={`Lưu trữ ${p.fullName}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Số áo</th>
                  <th className="px-4 py-3">Cầu thủ</th>
                  <th className="px-4 py-3">Vị trí</th>
                  <th className="px-4 py-3">Đăng ký mùa</th>
                  {!isPlayer && <th className="px-4 py-3">Thể lực</th>}
                  {!isPlayer && <th className="px-4 py-3">Chân thuận</th>}
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedPlayers.map((p) => {
                  const isSelf = isPlayer && currentUser?.playerId === p._id;
                  const showPrivate = canManageSport || isSelf;
                  return (
                    <tr key={p._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <ShirtBadge number={p.reg?.shirtNumber} isGk={p.primaryPosition === 'GK'} size="sm" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar src={p.avatarUrl} name={p.fullName} size="sm" />
                          <Link
                            to={`/players/${p._id}`}
                            className="font-semibold text-slate-900 hover:text-emerald-600 dark:text-slate-100 dark:hover:text-emerald-400"
                          >
                            {p.fullName}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {p.primaryPosition}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={p.reg?.status === 'ACTIVE' ? 'emerald' : 'slate'}>
                          {p.reg?.status || 'Chưa ĐK'}
                        </Badge>
                      </td>
                      {!isPlayer && (
                        <td className="px-4 py-3">
                          <Badge tone={p.fitnessStatus === 'FIT' ? 'emerald' : 'rose'}>
                            {p.fitnessStatus}
                          </Badge>
                        </td>
                      )}
                      {!isPlayer && (
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {showPrivate ? FOOT_LABELS[p.preferredFoot] : '—'}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/players/${p._id}`}
                          className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          Chi tiết
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Trang {safePage} / {totalPages}
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Trước
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Add Player Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm cầu thủ & Đăng ký mùa"
        subtitle={`Thao tác nguyên tử vào ${selectedSeason?.name} (FR-P01, Mục 6.1)`}
        maxWidth="max-w-xl"
      >
        <form id="create-player-form" onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Họ và tên" required error={formErrors.fullName} className="sm:col-span-2">
              <Input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="VD: Nguyễn Quang Hải"
              />
            </Field>

            <Field label="Ngày sinh" required error={formErrors.dob}>
              <Input
                type="date"
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
              />
            </Field>

            <Field label="Số áo (1–99)" required error={formErrors.shirtNumber}>
              <Input
                type="number"
                min={1}
                max={99}
                value={form.shirtNumber}
                onChange={(e) => setForm({ ...form, shirtNumber: e.target.value })}
                placeholder="VD: 19"
              />
            </Field>

            <Field label="Vị trí chính" required>
              <Select
                value={form.primaryPosition}
                onChange={(e) => setForm({ ...form, primaryPosition: e.target.value })}
              >
                {POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos} — {POSITION_LABELS[pos]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Chân thuận" required>
              <Select
                value={form.preferredFoot}
                onChange={(e) => setForm({ ...form, preferredFoot: e.target.value })}
              >
                <option value="RIGHT">Chân phải (RIGHT)</option>
                <option value="LEFT">Chân trái (LEFT)</option>
                <option value="BOTH">Hai chân (BOTH)</option>
              </Select>
            </Field>

            <Field label="Chiều cao (cm)" error={formErrors.heightCm}>
              <Input
                type="number"
                value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
              />
            </Field>

            <Field label="Cân nặng (kg)" error={formErrors.weightKg}>
              <Input
                type="number"
                value={form.weightKg}
                onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
              />
            </Field>

            <Field label="Quốc tịch">
              <Input
                value={form.nationality}
                onChange={(e) => setForm({ ...form, nationality: e.target.value })}
              />
            </Field>

            <Field label="Thể lực ban đầu">
              <Select
                value={form.fitnessStatus}
                onChange={(e) => setForm({ ...form, fitnessStatus: e.target.value })}
              >
                <option value="FIT">Sẵn sàng (FIT)</option>
                <option value="INJURED">Chấn thương (INJURED)</option>
              </Select>
            </Field>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Hủy
            </Button>
            <Button type="submit">Lưu hồ sơ & Đăng ký</Button>
          </div>
        </form>
      </Modal>

      {/* Archive Player Confirmation */}
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={async () => {
          const result = await archivePlayer(archiveTarget._id, archiveReason);
          if (result.ok) setArchiveTarget(null);
        }}
        title="Lưu trữ hồ sơ cầu thủ"
        description={`Bạn muốn lưu trữ hồ sơ của ${archiveTarget?.fullName}?`}
        impactNotice="Hồ sơ lưu trữ sẽ không thể chọn vào đội hình mới và tài khoản Player liên kết (nếu có) sẽ bị khóa. Dữ liệu trận đấu cũ vẫn được giữ nguyên (FR-P05)."
        confirmLabel="Xác nhận lưu trữ"
        requireReason
        reason={archiveReason}
        onReasonChange={setArchiveReason}
      />
    </div>
  );
}

