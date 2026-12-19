import { useState } from 'react';
import { TeamInvitations } from '../components/TeamInvitations';
import { SystemAdminPage } from './SystemAdminPage';
import {
  Users,
  Shield,
  CalendarRange,
  ShieldAlert,
  FileClock,
  Plus,
  Lock,
  Unlock,
  RotateCcw,
  Trash2,
  Camera,
  MapPin,
  Globe2,
  Check,
  Save,
  Sparkles,
} from 'lucide-react';
import { usePitchPro, useToast } from '../context/contexts';
import { apiClient } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { formatDate, formatDateTime } from '../utils/format';

export function AdminPage() {
  const { addToast } = useToast();
  const [profileTarget, setProfileTarget] = useState(null);
  const [profileForm, setProfileForm] = useState({ fullName: '', email: '' });
  const {
    isAdmin,
    isManager,
    reloadData,
    team,
    seasons,
    users,
    players,
    matches,
    suspensions,
    auditLogs,
    selectedSeasonId,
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
  } = usePitchPro();

  const [tab, setTab] = useState('users');

  // Team Form
  const [teamForm, setTeamForm] = useState({
    name: team.name,
    defaultVenue: team.defaultVenue || '',
    timezone: team.timezone,
    configRevision: team.configRevision ?? 0,
  });
  const [savingTeam, setSavingTeam] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Modals
  const [userModal, setUserModal] = useState(false);
  const [newCredentials, setNewCredentials] = useState(null);
  const [accessTarget, setAccessTarget] = useState(null);
  const [accessForm, setAccessForm] = useState({ role: isAdmin ? 'MANAGER' : 'PLAYER', playerId: '' });
  const [resetTarget, setResetTarget] = useState(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [userForm, setUserForm] = useState({
    email: '',
    fullName: '',
    role: isAdmin ? 'MANAGER' : 'PLAYER',
    playerId: players.find((p) => !p.archivedAt)?._id || '',
  });

  const [seasonModal, setSeasonModal] = useState(false);
  const [seasonForm, setSeasonForm] = useState({
    name: 'Mùa giải 2027',
    startDate: '2027-01-15',
    endDate: '2027-11-30',
  });

  const [reopenSeasonModal, setReopenSeasonModal] = useState({ open: false, seasonId: '', reason: '' });

  const [suspModal, setSuspModal] = useState(false);
  const [suspForm, setSuspForm] = useState({
    playerId: players.find((p) => !p.archivedAt)?._id || '',
    matchId: matches.find((m) => m.seasonId === selectedSeasonId && m.status === 'SCHEDULED')?._id || '',
    reason: '',
  });

  if (!isAdmin && !isManager) {
    return (
      <EmptyState
        icon={Lock}
        title="Truy cập bị từ chối (403)"
        description="Khu vực này dành cho ADMIN hệ thống hoặc MANAGER của đội đang chọn."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
          {isAdmin ? 'Quản trị hệ thống' : 'Quản lý đội bóng'}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {isAdmin ? 'Quản lý tất cả tài khoản, đội bóng và nhật ký hệ thống. Mùa giải và án treo giò áp dụng cho đội đang chọn.' : 'Quản lý tài khoản cầu thủ, cấu hình đội bóng, mùa giải, án treo giò và nhật ký của đội mình.'}
        </p>
      </div>

      {/* Tabs */}
      <nav aria-label="Các mục quản trị" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'users', label: 'Tài khoản', icon: Users },
          { id: 'team', label: isAdmin ? 'Quản lý đội' : 'Đội bóng', icon: Shield },
          { id: 'seasons', label: 'Mùa giải', icon: CalendarRange },
          { id: 'suspensions', label: 'Án treo giò', icon: ShieldAlert },
          { id: 'audit', label: 'Nhật ký thay đổi', icon: FileClock },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: USERS */}
      {!seasons.length && (!isAdmin || tab === 'seasons') && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><p>Đội mới chưa có mùa giải. Tạo mùa giải để thêm cầu thủ và lập lịch thi đấu.</p><Button size="sm" onClick={() => setSeasonModal(true)}>Tạo mùa giải đầu tiên</Button></div>}
      {isAdmin && ['users', 'team', 'audit'].includes(tab) && <SystemAdminPage key={tab} embedded section={{ users: 'users', team: 'teams', audit: 'logs' }[tab]} />}
      {!isAdmin && tab === 'users' && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Thành viên đội {team.name} ({users.length})</CardTitle>
            <Button size="sm" onClick={() => setUserModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tạo tài khoản
            </Button>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Họ tên / Email</th>
                  <th className="px-4 py-3">Vai trò</th>
                  <th className="px-4 py-3">Liên kết cầu thủ</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const linked = players.find((p) => p._id === u.playerId);
                  return (
                    <tr key={u._id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{u.fullName}</p>
                        <p className="font-mono text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={u.role === 'ADMIN' ? 'amber' : u.role === 'MANAGER' ? 'emerald' : 'slate'}>
                          {u.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {linked ? linked.fullName : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={u.status === 'ACTIVE' ? 'emerald' : 'rose'}>{u.status}</Badge>
                          {u.mustChangePassword && <Badge tone="amber">Phải đổi MK</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="secondary" size="sm" onClick={() => { setProfileTarget(u); setProfileForm({ fullName: u.fullName, email: u.email }); }}>Sửa tài khoản</Button>{' '}
                        <Button variant="secondary" size="sm" onClick={() => { setAccessTarget(u); setAccessForm({ role: u.role, playerId: u.playerId || '' }); }}>Sửa quyền</Button>{' '}
                        <Button variant="secondary" size="sm" onClick={() => setResetTarget(u)}>Đặt lại MK</Button>{' '}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => toggleUserLock(u._id)}
                        >
                          {u.status === 'ACTIVE' ? (
                            <>
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              Khóa
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                              Mở khóa
                            </>
                          )}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(u)}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Gỡ khỏi đội
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TeamInvitations />
        </Card>
      )}

      {/* TAB 2: TEAM */}
      {!isAdmin && tab === 'team' && (
        <div className="admin-team-layout grid gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <section aria-label="Xem trước đội bóng" className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm dark:border-emerald-900/60 dark:bg-slate-900">
            <div className="relative overflow-hidden bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-600 px-6 pb-16 pt-6 text-white sm:px-8">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full border border-white/15" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-12 h-48 w-48 rounded-full border border-white/10" />
              <div className="relative flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-100"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Hồ sơ đội bóng</span>
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/90">Xem trước</span>
              </div>
              <p className="relative mt-5 max-w-xs text-sm leading-6 text-emerald-50/85">Thông tin đại diện cho đội bóng của bạn trên PitchPro.</p>
            </div>
            <div className="relative px-6 pb-6 sm:px-8 sm:pb-8">
              <div className="-mt-10 flex items-end justify-between gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-emerald-50 text-emerald-600 shadow-md dark:border-slate-900 dark:bg-emerald-950 dark:text-emerald-400">
                  {team.logoUrl ? <img src={team.logoUrl.startsWith('/') ? new URL(team.logoUrl, import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:5000')).href : team.logoUrl} alt={`Logo ${team.name}`} className="h-full w-full object-contain p-1" /> : <Shield className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" />}
                </div>
                <label className={`inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:text-emerald-700 focus-within:ring-2 focus-within:ring-emerald-500/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 ${uploadingLogo ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>
                  <Camera className="h-4 w-4" aria-hidden="true" />{uploadingLogo ? 'Đang tải...' : team.logoUrl ? 'Đổi logo' : 'Tải logo'}
                  <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingLogo} onChange={async (e) => { const input = e.currentTarget; const file = input.files?.[0]; if (!file) return; setUploadingLogo(true); try { await uploadTeamLogo(file); } finally { input.value = ''; setUploadingLogo(false); } }} />
                </label>
              </div>
              <h2 className="mt-5 break-words text-xl font-bold tracking-tight text-slate-900 dark:text-white">{teamForm.name.trim() || 'Tên đội bóng'}</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Hình ảnh và thông tin đội bóng</p>
              <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div className="flex items-start gap-3 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /><span className="min-w-0 break-words text-slate-600 dark:text-slate-300">{teamForm.defaultVenue.trim() || 'Chưa thêm sân nhà'}</span></div>
                <div className="flex items-start gap-3 text-sm"><Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /><span className="min-w-0 break-words text-slate-600 dark:text-slate-300">{teamForm.timezone}</span></div>
              </div>
              <p className="mt-6 rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">Logo được lưu ngay sau khi tải lên. Các thông tin bên cạnh cần được lưu để áp dụng.</p>
              <p className="mt-2 text-[11px] text-slate-400">JPG, PNG hoặc WebP · tối đa 5 MB</p>
            </div>
          </section>

          <Card className="overflow-hidden rounded-2xl shadow-sm">
            <CardHeader className="flex-col items-start gap-1 border-b border-slate-100 px-6 py-5 sm:px-8 dark:border-slate-800">
              <CardTitle>Thông tin đội bóng</CardTitle>
              <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">Cập nhật thông tin cơ bản và cài đặt hiển thị của đội.</p>
            </CardHeader>
            <CardContent className="px-6 py-6 sm:px-8 sm:py-7">
              <form onSubmit={async (e) => { e.preventDefault(); if (savingTeam) return; setSavingTeam(true); try { const result = await updateTeam(teamForm); if (result.ok) setTeamForm((old) => ({ ...old, configRevision: result.team.configRevision ?? 0 })); } finally { setSavingTeam(false); } }} className="space-y-6">
                <Field label="Tên đội bóng" htmlFor="team-name" required hint="Tên này sẽ xuất hiện trên các trang của đội.">
                  <Input id="team-name" required maxLength={100} value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} className="min-h-11" />
                </Field>
                <Field label="Sân nhà mặc định" htmlFor="team-venue" hint="Địa điểm mặc định khi tạo lịch cho đội.">
                  <Input id="team-venue" value={teamForm.defaultVenue} onChange={(e) => setTeamForm({ ...teamForm, defaultVenue: e.target.value })} placeholder="Nhập tên sân nhà" className="min-h-11" />
                </Field>
                <Field label="Múi giờ hiển thị" htmlFor="team-timezone" hint="Dùng để hiển thị thời gian của trận đấu và buổi tập.">
                  <Select id="team-timezone" value={teamForm.timezone} onChange={(e) => setTeamForm({ ...teamForm, timezone: e.target.value })} className="min-h-11">
                    <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                    <option value="UTC">UTC</option>
                  </Select>
                </Field>
                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><Check className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Kiểm tra thông tin trước khi lưu</p>
                  <Button type="submit" loading={savingTeam} disabled={savingTeam} className="min-h-11"><Save className="h-4 w-4" aria-hidden="true" />{savingTeam ? 'Đang lưu...' : 'Lưu thay đổi'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: SEASONS */}
      {tab === 'seasons' && (
        <Card>
          <CardHeader>
            <CardTitle>Danh sách mùa giải (Tối đa 1 mùa ACTIVE)</CardTitle>
            <Button size="sm" onClick={() => setSeasonModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tạo mùa mới
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {seasons.map((s) => (
              <div
                key={s._id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-900 dark:text-slate-100">{s.name}</h4>
                    <Badge
                      tone={
                        s.status === 'ACTIVE' ? 'emerald' : s.status === 'PLANNED' ? 'sky' : 'slate'
                      }
                    >
                      {s.status}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {formatDate(s.startDate, team.timezone)} → {formatDate(s.endDate, team.timezone)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {s.status === 'PLANNED' && (
                    <Button size="sm" onClick={() => activateSeason(s._id)}>
                      Kích hoạt (ACTIVE)
                    </Button>
                  )}
                  {s.status === 'ACTIVE' && (
                    <Button size="sm" variant="secondary" onClick={() => closeSeason(s._id)}>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Đóng mùa giải
                    </Button>
                  )}
                  {s.status === 'CLOSED' && (
                    <Button
                      size="sm"
                      variant="warning"
                      onClick={() => setReopenSeasonModal({ open: true, seasonId: s._id, reason: '' })}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Mở lại mùa
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: SUSPENSIONS */}
      {tab === 'suspensions' && (
        <Card>
          <CardHeader>
            <CardTitle>Quản lý án treo giò (BR-09)</CardTitle>
            <Button size="sm" onClick={() => setSuspModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Ghi nhận treo giò
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {suspensions.map((sp) => {
              const p = players.find((pl) => pl._id === sp.playerId);
              return (
                <div
                  key={sp._id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{p?.fullName}</span>
                      <Badge tone={sp.status === 'ACTIVE' ? 'amber' : 'slate'}>{sp.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{sp.reason}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      Áp dụng {sp.matchIds.length} trận
                    </p>
                  </div>
                  {sp.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => revokeSuspension(sp._id, 'Admin thu hồi án treo giò')}
                    >
                      Thu hồi
                    </Button>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: AUDIT LOGS */}
      {!isAdmin && tab === 'audit' && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Nhật ký thay đổi hệ thống (Chỉ đọc - FR-N03)</CardTitle>
            <span className="text-xs text-slate-500">{auditLogs.length} bản ghi</span>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Người thao tác</th>
                  <th className="px-4 py-3">Hành động</th>
                  <th className="px-4 py-3">Đối tượng</th>
                  <th className="px-4 py-3">Lý do / Thay đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((log) => {
                  const actor = users.find((u) => u._id === log.actorId);
                  return (
                    <tr key={log._id}>
                      <td className="px-4 py-3 font-mono whitespace-nowrap text-slate-500">
                        {formatDateTime(log.createdAt, team.timezone)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                        {actor?.fullName || 'System'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="slate">{log.action}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                        {log.entityType} ({log.entityId})
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {log.reason && <p className="font-semibold text-amber-600 dark:text-amber-400">Lý do: {log.reason}</p>}
                        <code className="text-[11px] text-slate-500">{JSON.stringify(log.changedFields)}</code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create User Modal */}
      <Modal open={Boolean(profileTarget)} onClose={() => !accountBusy && setProfileTarget(null)} title="Sửa tài khoản cầu thủ">
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setAccountBusy(true);
          try { await apiClient.put(`/admin/users/${profileTarget._id}/profile`, { ...profileForm, membershipVersion: profileTarget.membershipVersion, identityVersion: profileTarget.version }); setProfileTarget(null); reloadData(); addToast('Đã lưu thông tin tài khoản.', 'success'); }
          catch (error) { addToast(error.response?.data?.error?.message || 'Không lưu được tài khoản.', 'error'); }
          finally { setAccountBusy(false); }
        }}>
          <Field label="Họ tên" required><Input required minLength={2} maxLength={100} value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} /></Field>
          <Field label="Email" required><Input required type="email" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} /></Field>
          <p className="text-xs text-slate-500">Tài khoản dùng chung nhiều đội cần ADMIN hệ thống sửa thông tin đăng nhập.</p>
          <Button type="submit" loading={accountBusy}>Lưu thông tin</Button>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Gỡ thành viên khỏi đội"
        description={`Gỡ ${deleteTarget?.email || ''} khỏi đội ${team.name}?`}
        impactNotice="Thành viên sẽ mất quyền truy cập đội này. Tài khoản, các đội khác và lịch sử hoạt động vẫn được giữ lại."
        confirmLabel="Gỡ khỏi đội"
        loading={deletingUser}
        onConfirm={async () => {
          if (!deleteTarget || deletingUser) return;
          setDeletingUser(true);
          const result = await deleteUser(deleteTarget._id);
          setDeletingUser(false);
          if (result.ok) setDeleteTarget(null);
        }}
      />
      <Modal open={Boolean(accessTarget)} onClose={() => setAccessTarget(null)} title="Sửa quyền tài khoản">
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setAccountBusy(true); try { const result = await updateUserAccess(accessTarget._id, accessForm); if (result.ok) setAccessTarget(null); } finally { setAccountBusy(false); } }}>
          <p className="text-sm">{accessTarget?.email}. Quyền này chỉ áp dụng trong đội đang chọn.</p>
          <Field label="Vai trò" required><Select value={accessForm.role} onChange={(e) => setAccessForm({ ...accessForm, role: e.target.value })}>{isAdmin && <option value="MANAGER">MANAGER</option>}<option value="PLAYER">PLAYER</option></Select></Field>
          {accessForm.role === 'PLAYER' && <Field label="Cầu thủ" required><Select required value={accessForm.playerId} onChange={(e) => setAccessForm({ ...accessForm, playerId: e.target.value })}><option value="">Chọn cầu thủ</option>{players.filter((p) => !p.archivedAt).map((p) => <option key={p._id} value={p._id}>{p.fullName}</option>)}</Select></Field>}
          <Button type="submit" loading={accountBusy} disabled={accountBusy}>Lưu quyền</Button>
        </form>
      </Modal>
      <ConfirmDialog open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} title="Đặt lại mật khẩu" description={`Đặt lại mật khẩu cho ${resetTarget?.email || ''}? Người dùng cần đổi mật khẩu khi đăng nhập lại.`} confirmLabel="Đặt lại" loading={accountBusy} onConfirm={async () => { setAccountBusy(true); try { const result = await resetUserPassword(resetTarget._id); if (result) { setResetTarget(null); setNewCredentials(result); } } finally { setAccountBusy(false); } }} />
      <Modal open={userModal} onClose={() => setUserModal(false)} title="Tạo tài khoản mới">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (creatingUser) return;
            setCreatingUser(true);
            const result = await createUser(userForm);
            setCreatingUser(false);
            if (result) {
              setNewCredentials(result);
              setUserModal(false);
              setUserForm({ email: '', fullName: '', role: isAdmin ? 'MANAGER' : 'PLAYER', playerId: players.find((p) => !p.archivedAt)?._id || '' });
            }
          }}
          className="space-y-4"
        >
          <Field label="Họ tên" required>
            <Input
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
            />
          </Field>
          <Field label="Email" required>
            <Input
              type="email"
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
            />
          </Field>
          <Field label="Vai trò" required>
            <Select
              value={userForm.role}
              onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
            >

              {isAdmin && <option value="MANAGER">MANAGER</option>}
              <option value="PLAYER">PLAYER</option>
            </Select>
          </Field>
          {userForm.role === 'PLAYER' && (
            <Field label="Liên kết hồ sơ cầu thủ">
              <Select
                value={userForm.playerId}
                onChange={(e) => setUserForm({ ...userForm, playerId: e.target.value })}
              >
                {players.filter((p) => !p.archivedAt).map((p) => (
                  <option key={p._id} value={p._id}>{p.fullName}</option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setUserModal(false)}>Hủy</Button>
            <Button type="submit" loading={creatingUser}>Tạo tài khoản</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(newCredentials)} onClose={() => setNewCredentials(null)} title="Mật khẩu tạm thời">
        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
          <p>Gửi mật khẩu tạm thời cho người dùng qua kênh nội bộ. Mật khẩu chỉ hiển thị lần này; người dùng phải đổi khi đăng nhập.</p>
          <p>Email: <strong>{newCredentials?.user.email}</strong></p>
          <p>Mật khẩu tạm thời: <code className="select-all break-all font-bold">{newCredentials?.temporaryPassword}</code></p>
          <div className="flex justify-end"><Button onClick={() => setNewCredentials(null)}>Đã lưu lại</Button></div>
        </div>
      </Modal>

      {/* Create Season Modal */}
      <Modal open={seasonModal} onClose={() => setSeasonModal(false)} title="Tạo mùa giải mới">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await createSeason({
              name: seasonForm.name,
              startDate: new Date(seasonForm.startDate).toISOString(),
              endDate: new Date(seasonForm.endDate).toISOString(),
            });
            if (result.ok) setSeasonModal(false);
          }}
          className="space-y-4"
        >
          <Field label="Tên mùa giải" required>
            <Input
              value={seasonForm.name}
              onChange={(e) => setSeasonForm({ ...seasonForm, name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ngày bắt đầu" required>
              <Input
                type="date"
                value={seasonForm.startDate}
                onChange={(e) => setSeasonForm({ ...seasonForm, startDate: e.target.value })}
              />
            </Field>
            <Field label="Ngày kết thúc" required>
              <Input
                type="date"
                value={seasonForm.endDate}
                onChange={(e) => setSeasonForm({ ...seasonForm, endDate: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSeasonModal(false)}>Hủy</Button>
            <Button type="submit">Tạo mùa (PLANNED)</Button>
          </div>
        </form>
      </Modal>

      {/* Create Suspension Modal */}
      <Modal open={suspModal} onClose={() => setSuspModal(false)} title="Ghi nhận án treo giò">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!suspForm.reason.trim()) return;
            const result = await createSuspension({
              playerId: suspForm.playerId,
              matchIds: [suspForm.matchId],
              reason: suspForm.reason.trim(),
            });
            if (result.ok) { setSuspModal(false); setSuspForm((f) => ({ ...f, reason: '' })); }
          }}
          className="space-y-4"
        >
          <Field label="Cầu thủ">
            <Select
              value={suspForm.playerId}
              onChange={(e) => setSuspForm({ ...suspForm, playerId: e.target.value })}
            >
              {players.filter((p) => !p.archivedAt).map((p) => (
                <option key={p._id} value={p._id}>{p.fullName}</option>
              ))}
            </Select>
          </Field>
          <Field label="Trận bị cấm thi đấu">
            <Select
              value={suspForm.matchId}
              onChange={(e) => setSuspForm({ ...suspForm, matchId: e.target.value })}
            >
              {matches.filter((m) => m.seasonId === selectedSeasonId && m.status === 'SCHEDULED').map((m) => (
                <option key={m._id} value={m._id}>vs {m.opponent}</option>
              ))}
            </Select>
          </Field>
          <Field label="Lý do" required>
            <Textarea
              rows={2}
              value={suspForm.reason}
              onChange={(e) => setSuspForm({ ...suspForm, reason: e.target.value })}
              placeholder="VD: Nhận thẻ đỏ trực tiếp vòng trước"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSuspModal(false)}>Hủy</Button>
            <Button type="submit">Lưu án treo giò</Button>
          </div>
        </form>
      </Modal>

      {/* Reopen Season Dialog */}
      <ConfirmDialog
        open={reopenSeasonModal.open}
        onClose={() => setReopenSeasonModal({ open: false, seasonId: '', reason: '' })}
        onConfirm={async () => {
          const result = await reopenSeason(reopenSeasonModal.seasonId, reopenSeasonModal.reason);
          if (result.ok) setReopenSeasonModal({ open: false, seasonId: '', reason: '' });
        }}
        title="Mở lại mùa giải đã đóng"
        description="Mùa giải sẽ chuyển về trạng thái ACTIVE (nếu không có mùa ACTIVE khác)."
        variant="warning"
        confirmLabel="Mở lại mùa"
        requireReason
        reason={reopenSeasonModal.reason}
        onReasonChange={(r) => setReopenSeasonModal((s) => ({ ...s, reason: r }))}
      />
    </div>
  );
}
