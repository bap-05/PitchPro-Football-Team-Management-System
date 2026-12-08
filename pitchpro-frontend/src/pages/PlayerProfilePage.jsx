import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Edit3,
  Upload,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge, ShirtBadge } from '../components/ui/Badge';
import { EmptyState, PlayerAvatar } from '../components/ui/Feedback';
import { Field, Input, Select } from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import {
  FOOT_LABELS,
  POSITIONS,
  POSITION_LABELS,
  formatDate,
  formatDateTime,
  formatPercent,
} from '../utils/format';

const RATING_KEYS = [
  { key: 'pace', label: 'Tốc độ (Pace)' },
  { key: 'shooting', label: 'Dứt điểm (Shooting)' },
  { key: 'passing', label: 'Chuyền bóng (Passing)' },
  { key: 'stamina', label: 'Thể lực (Stamina)' },
  { key: 'defending', label: 'Phòng ngự (Defending)' },
  { key: 'tackling', label: 'Tắc bóng (Tackling)' },
];

export function PlayerProfilePage() {
  const { id } = useParams();
  const {
    team,
    players,
    registrations,
    ratings,
    suspensions,
    seasons,
    selectedSeasonId,
    selectedSeason,
    isSeasonClosed,
    canManageSport,
    isPlayer,
    currentUser,
    seasonStats,
    updatePlayer,
    uploadPlayerAvatar,
    upsertRating,
  } = usePitchPro();
  const { addToast } = useToast();

  const player = players.find((p) => p._id === id);
  const isSelf = isPlayer && currentUser?.playerId === id;
  const canViewPrivate = canManageSport || isSelf;

  const reg = registrations.find((r) => r.seasonId === selectedSeasonId && r.playerId === id);
  const playerHistoryRegs = registrations.filter((r) => r.playerId === id);
  const playerRating = ratings.find((r) => r.playerId === id && r.seasonId === selectedSeasonId);
  const playerSusps = suspensions.filter((s) => s.playerId === id && s.seasonId === selectedSeasonId);
  const stats = seasonStats.playerStatsMap[id] || {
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

  const [editOpen, setEditOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingRevision, setRatingRevision] = useState(playerRating?.editRevision ?? 0);
  const [avatarError, setAvatarError] = useState(false);

  const [editForm, setEditForm] = useState(() => ({
    fullName: player?.fullName || '',
    dob: player?.dob?.slice(0, 10) || '',
    nationality: player?.nationality || '',
    secondaryPositions: player?.secondaryPositions || [],
    primaryPosition: player?.primaryPosition || 'CM',
    fitnessStatus: player?.fitnessStatus || 'FIT',
    preferredFoot: player?.preferredFoot || 'RIGHT',
    heightCm: player?.heightCm || '',
    weightKg: player?.weightKg || '',
    shirtNumber: reg?.shirtNumber || '',
    regStatus: reg?.status || 'ACTIVE',
    joinedOn: reg?.joinedOn?.slice(0, 10) || '',
    leftOn: reg?.leftOn?.slice(0, 10) || '',
    profileRevision: player?.profileRevision ?? 0,
    registrationRevision: reg?.registrationRevision ?? 0,
  }));
  const [editErr, setEditErr] = useState({});

  const [ratingForm, setRatingForm] = useState(() => ({
    pace: playerRating?.pace ?? '',
    shooting: playerRating?.shooting ?? '',
    passing: playerRating?.passing ?? '',
    stamina: playerRating?.stamina ?? '',
    defending: playerRating?.defending ?? '',
    tackling: playerRating?.tackling ?? '',
  }));

  const passAccuracy = useMemo(
    () => formatPercent(stats.passesCompleted, stats.passesAttempted),
    [stats.passesCompleted, stats.passesAttempted]
  );

  if (!player) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Không tìm thấy cầu thủ"
        description="Hồ sơ cầu thủ không tồn tại hoặc mã định danh không hợp lệ."
        action={
          <Link to="/players">
            <Button variant="secondary">Quay lại danh sách</Button>
          </Link>
        }
      />
    );
  }

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(false);
    // NFR-09 check
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError(true);
      addToast('Chỉ chấp nhận định dạng JPG, PNG hoặc WebP (NFR-09). Ảnh cũ được giữ nguyên.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError(true);
      addToast('Dung lượng ảnh vượt quá 5 MB (NFR-09). Ảnh cũ được giữ nguyên.', 'error');
      return;
    }
    const result = await uploadPlayerAvatar(player._id, file);
    if (!result.ok) setAvatarError(true);
    e.target.value = '';
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const res = await updatePlayer(
      player._id,
      {
        fullName: editForm.fullName.trim(),
        dob: editForm.dob,
        nationality: editForm.nationality.trim() || null,
        secondaryPositions: editForm.secondaryPositions,
        primaryPosition: editForm.primaryPosition,
        fitnessStatus: editForm.fitnessStatus,
        preferredFoot: editForm.preferredFoot,
        heightCm: editForm.heightCm ? Number(editForm.heightCm) : null,
        weightKg: editForm.weightKg ? Number(editForm.weightKg) : null,
      },
      reg && !isSeasonClosed
        ? {
            shirtNumber: Number(editForm.shirtNumber),
            status: editForm.regStatus,
            joinedOn: editForm.joinedOn,
            leftOn: editForm.leftOn || null,
            registrationRevision: editForm.registrationRevision,
          }
        : null,
      editForm.profileRevision
    );
    if (!res.ok) {
      if (res.fieldError) setEditErr(res.fieldError);
      return;
    }
    setEditErr({});
    setEditOpen(false);
  };

  const handleSaveRatings = async (e) => {
    e.preventDefault();
    const parsed = {};
    for (const item of RATING_KEYS) {
      const raw = ratingForm[item.key];
      if (raw === '' || raw === null) {
        parsed[item.key] = null;
      } else {
        const num = Math.min(99, Math.max(1, Math.round(Number(raw))));
        parsed[item.key] = num;
      }
    }
    const result = await upsertRating(player._id, selectedSeasonId, parsed, ratingRevision);
    if (result.ok) setRatingOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/players"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Danh sách cầu thủ
        </Link>

        {canManageSport && !player.archivedAt && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditForm({
                  fullName: player.fullName,
                  dob: player.dob?.slice(0, 10) || '',
                  nationality: player.nationality || '',
                  secondaryPositions: player.secondaryPositions || [],
                  primaryPosition: player.primaryPosition,
                  fitnessStatus: player.fitnessStatus,
                  preferredFoot: player.preferredFoot,
                  heightCm: player.heightCm || '',
                  weightKg: player.weightKg || '',
                  shirtNumber: reg?.shirtNumber || '',
                  regStatus: reg?.status || 'ACTIVE',
                  joinedOn: reg?.joinedOn?.slice(0, 10) || '',
                  leftOn: reg?.leftOn?.slice(0, 10) || '',
                  profileRevision: player.profileRevision ?? 0,
                  registrationRevision: reg?.registrationRevision ?? 0,
                });
                setEditOpen(true);
              }}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Sửa hồ sơ
            </Button>
            {!isSeasonClosed && (
              <Button
                size="sm"
                onClick={() => {
                  setRatingForm({
                    pace: playerRating?.pace ?? '',
                    shooting: playerRating?.shooting ?? '',
                    passing: playerRating?.passing ?? '',
                    stamina: playerRating?.stamina ?? '',
                    defending: playerRating?.defending ?? '',
                    tackling: playerRating?.tackling ?? '',
                  });
                  setRatingRevision(playerRating?.editRevision ?? 0);
                  setRatingOpen(true);
                }}
              >
                <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                Đánh giá 1–99
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Hero Header Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative">
                <PlayerAvatar src={player.avatarUrl} name={player.fullName} size="xl" />
                {canManageSport && (
                  <label
                    title="Thay ảnh đại diện (JPG/PNG/WebP ≤ 5MB)"
                    className="absolute -right-1 -bottom-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <input type="file" accept="image/*" className="sr-only" onChange={handleAvatarUpload} />
                  </label>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
                    {player.fullName}
                  </h1>
                  {reg && (
                    <ShirtBadge number={reg.shirtNumber} isGk={player.primaryPosition === 'GK'} size="sm" />
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {player.primaryPosition} — {POSITION_LABELS[player.primaryPosition]}
                  {player.secondaryPositions?.length > 0 && ` · Phụ: ${player.secondaryPositions.join(', ')}`}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Badge tone={reg?.status === 'ACTIVE' ? 'emerald' : 'slate'}>
                    {reg ? `Mùa ${selectedSeason?.name}: ${reg.status}` : 'Chưa đăng ký mùa này'}
                  </Badge>
                  {canViewPrivate && (
                    <Badge tone={player.fitnessStatus === 'FIT' ? 'emerald' : 'rose'}>
                      {player.fitnessStatus}
                    </Badge>
                  )}
                  {player.archivedAt && <Badge tone="slate">Đã lưu trữ</Badge>}
                </div>
                {avatarError && (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                    Upload ảnh thất bại. Ảnh cũ vẫn được giữ nguyên (FR-P06).
                  </p>
                )}
              </div>
            </div>

            {canViewPrivate && (
              <div className="grid grid-cols-2 gap-x-8 gap-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Ngày sinh</span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatDate(player.dob, team.timezone, true)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Chân thuận</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {FOOT_LABELS[player.preferredFoot]}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Chiều cao / Nặng</span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {player.heightCm ? `${player.heightCm} cm` : '—'} / {player.weightKg ? `${player.weightKg} kg` : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Quốc tịch</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {player.nationality || '—'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {!canViewPrivate ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Theo quy định bảo mật (Mục 2.1), tài khoản Cầu thủ chỉ xem được tên, số áo, vị trí, ảnh của đồng đội và bảng xếp hạng tổng hợp của đội. Không hiển thị hồ sơ thống kê chi tiết, ngày sinh hoặc chỉ số kỹ thuật của cầu thủ khác.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Season Statistics (FR-S02) */}
          <Card>
            <CardHeader>
              <CardTitle>Thống kê mùa giải ({selectedSeason?.name})</CardTitle>
              <Badge tone="slate">Chỉ trận CONFIRMED</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatBox label="Ra sân" value={stats.appearances} sub={`Đá chính: ${stats.starts}`} />
                <StatBox label="Bàn thắng" value={stats.goals} accent="emerald" />
                <StatBox label="Kiến tạo" value={stats.assists} accent="emerald" />
                <StatBox label="Phút thi đấu" value={stats.minuteMatchCount ? `${stats.minutesPlayed}'` : '—'} />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Thẻ phạt</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone="yellowCard">{stats.yellowCards} Thẻ vàng</Badge>
                    <Badge tone="redCard">{stats.directRedCards} Đỏ trực tiếp</Badge>
                    {stats.secondYellowCards > 0 && (
                      <Badge tone="amber">{stats.secondYellowCards} 2 thẻ vàng</Badge>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Tỷ lệ chuyền chính xác
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    {passAccuracy ?? 'Chưa có dữ liệu'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {stats.passMatchCount > 0
                      ? `${stats.passesCompleted}/${stats.passesAttempted} đường chuyền · Độ phủ ${stats.passMatchCount} trận`
                      : 'Chưa có trận thu thập dữ liệu chuyền'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Technical Ratings 1-99 (FR-P04) */}
          <Card>
            <CardHeader>
              <CardTitle>Chỉ số kỹ thuật (1–99)</CardTitle>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {playerRating?.evaluatedAt
                  ? `Cập nhật: ${formatDateTime(playerRating.evaluatedAt, team.timezone)}`
                  : 'HLV chưa đánh giá'}
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              {RATING_KEYS.map((item) => {
                const val = playerRating?.[item.key] ?? null;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{item.label}</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {val != null ? val : 'Chưa đánh giá'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${val != null ? val : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Chỉ số kỹ thuật do HLV nhập và đánh giá chuyên môn; giá trị chưa đánh giá lưu null, không mặc định 0.
              </p>
            </CardContent>
          </Card>

          {/* Suspensions & Participation History */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Lịch sử tham gia mùa giải & Án treo giò</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Lịch sử đăng ký các mùa
                </p>
                {playerHistoryRegs.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có lịch sử đăng ký mùa giải.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {playerHistoryRegs.map((r) => {
                      const s = seasons.find((ss) => ss._id === r.seasonId);
                      return (
                        <div key={r._id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{s?.name}</p>
                            <p className="text-slate-500">
                              Từ {formatDate(r.joinedOn, team.timezone, true)}
                              {r.leftOn ? ` đến ${formatDate(r.leftOn, team.timezone, true)}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <ShirtBadge number={r.shirtNumber} size="sm" />
                            <Badge tone={r.status === 'ACTIVE' ? 'emerald' : 'slate'}>{r.status}</Badge>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Án treo giò trong {selectedSeason?.name}
                </p>
                {playerSusps.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                    Không có án treo giò trong mùa giải này.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {playerSusps.map((sp) => (
                      <div
                        key={sp._id}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/30"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            Trạng thái: {sp.status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {sp.matchIds.length} trận
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{sp.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit Profile Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Cập nhật hồ sơ cầu thủ">
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <Field label="Họ và tên" required>
            <Input
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ngày sinh" required><Input type="date" required value={editForm.dob} onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })} /></Field>
            <Field label="Quốc tịch"><Input value={editForm.nationality} onChange={(e) => setEditForm({ ...editForm, nationality: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Chiều cao (cm)" htmlFor="player-height" hint="Từ 100 đến 230 cm; có thể để trống.">
              <Input id="player-height" type="number" min={100} max={230} step="any" inputMode="decimal" value={editForm.heightCm} onChange={(e) => setEditForm({ ...editForm, heightCm: e.target.value })} placeholder="Ví dụ: 175" />
            </Field>
            <Field label="Cân nặng (kg)" htmlFor="player-weight" hint="Từ 25 đến 200 kg; có thể để trống.">
              <Input id="player-weight" type="number" min={25} max={200} step="any" inputMode="decimal" value={editForm.weightKg} onChange={(e) => setEditForm({ ...editForm, weightKg: e.target.value })} placeholder="Ví dụ: 70" />
            </Field>
          </div>
          <Field label="Vị trí phụ"><div className="flex flex-wrap gap-2">{POSITIONS.map((position) => <label key={position} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={editForm.secondaryPositions.includes(position)} onChange={(e) => setEditForm((old) => ({ ...old, secondaryPositions: e.target.checked ? [...old.secondaryPositions, position] : old.secondaryPositions.filter((p) => p !== position) }))} />{position}</label>)}</div></Field>
          <Field label="Chân thuận"><Select value={editForm.preferredFoot} onChange={(e) => setEditForm({ ...editForm, preferredFoot: e.target.value })}>{Object.entries(FOOT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vị trí chính">
              <Select
                value={editForm.primaryPosition}
                onChange={(e) => setEditForm({ ...editForm, primaryPosition: e.target.value })}
              >
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </Select>
            </Field>
            <Field label="Thể lực (BR-07)">
              <Select
                value={editForm.fitnessStatus}
                onChange={(e) => setEditForm({ ...editForm, fitnessStatus: e.target.value })}
              >
                <option value="FIT">FIT</option>
                <option value="INJURED">INJURED</option>
              </Select>
            </Field>
            {reg && !isSeasonClosed && (
              <>
                <Field label="Số áo mùa này" error={editErr.shirtNumber}>
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={editForm.shirtNumber}
                    onChange={(e) => setEditForm({ ...editForm, shirtNumber: e.target.value })}
                  />
                </Field>
                <Field label="Trạng thái đăng ký">
                  <Select
                    value={editForm.regStatus}
                    onChange={(e) => setEditForm({ ...editForm, regStatus: e.target.value })}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="ON_LOAN">ON_LOAN</option>
                    <option value="LEFT">LEFT</option>
                  </Select>
                </Field>
                <Field label="Ngày tham gia"><Input type="date" required value={editForm.joinedOn} onChange={(e) => setEditForm({ ...editForm, joinedOn: e.target.value })} /></Field>
                <Field label="Ngày rời đội (nếu có)"><Input type="date" min={editForm.joinedOn || undefined} value={editForm.leftOn} onChange={(e) => setEditForm({ ...editForm, leftOn: e.target.value })} /></Field>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>Hủy</Button>
            <Button type="submit">Lưu thay đổi</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Ratings Modal */}
      <Modal
        open={ratingOpen}
        onClose={() => setRatingOpen(false)}
        title="Đánh giá chỉ số kỹ thuật (1–99)"
        subtitle="Để trống nếu chưa đánh giá (lưu null)."
      >
        <form onSubmit={handleSaveRatings} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {RATING_KEYS.map((item) => (
              <Field key={item.key} label={item.label}>
                <Input
                  type="number"
                  min={1}
                  max={99}
                  placeholder="Chưa đánh giá"
                  value={ratingForm[item.key]}
                  onChange={(e) => setRatingForm({ ...ratingForm, [item.key]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRatingOpen(false)}>Hủy</Button>
            <Button type="submit">Lưu đánh giá</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function StatBox({ label, value, sub, accent }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
          accent === 'emerald'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </p>
      {sub && <p className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

