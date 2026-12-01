import { useState } from 'react';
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
} from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../components/ui/FormControls';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { formatDate, formatDateTime } from '../utils/format';

export function AdminPage() {
  const {
    isAdmin,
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
    toggleUserLock,
    createSuspension,
    revokeSuspension,
  } = usePitchPro();

  const [tab, setTab] = useState('users');

  // Team Form
  const [teamForm, setTeamForm] = useState({
    name: team.name,
    defaultVenue: team.defaultVenue || '',
    timezone: team.timezone,
  });

  // Modals
  const [userModal, setUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    email: '',
    fullName: '',
    role: 'MANAGER',
    playerId: players[0]?._id || '',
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
    playerId: players[0]?._id || '',
    matchId: matches[0]?._id || '',
    reason: '',
  });

  if (!isAdmin) {
    return (
      <EmptyState
        icon={Lock}
        title="Truy cập bị từ chối (403)"
        description="Khu vực Quản trị hệ thống chỉ dành riêng cho vai trò Admin (Mục 2.1)."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
          Quản trị hệ thống
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Quản lý tài khoản, cấu hình đội bóng, vòng đời mùa giải, án treo giò và nhật ký thay đổi.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'users', label: 'Tài khoản', icon: Users },
          { id: 'team', label: 'Đội bóng', icon: Shield },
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
      </div>

      {/* TAB 1: USERS */}
      {tab === 'users' && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Tài khoản nội bộ ({users.length})</CardTitle>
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: TEAM */}
      {tab === 'team' && (
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>Cấu hình đội bóng (FR-T01)</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateTeam(teamForm);
              }}
              className="space-y-4"
            >
              <Field label="Tên đội bóng" required>
                <Input
                  value={teamForm.name}
                  onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                />
              </Field>
              <Field label="Sân nhà mặc định">
                <Input
                  value={teamForm.defaultVenue}
                  onChange={(e) => setTeamForm({ ...teamForm, defaultVenue: e.target.value })}
                />
              </Field>
              <Field label="Múi giờ hiển thị">
                <Select
                  value={teamForm.timezone}
                  onChange={(e) => setTeamForm({ ...teamForm, timezone: e.target.value })}
                >
                  <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                  <option value="UTC">UTC</option>
                </Select>
              </Field>
              <Button type="submit">Lưu cấu hình đội</Button>
            </form>
          </CardContent>
        </Card>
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
      {tab === 'audit' && (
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
      <Modal open={userModal} onClose={() => setUserModal(false)} title="Tạo tài khoản mới">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (createUser(userForm)) {
              setUserModal(false);
              setUserForm({ email: '', fullName: '', role: 'MANAGER', playerId: players[0]?._id || '' });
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
              <option value="ADMIN">ADMIN</option>
              <option value="MANAGER">MANAGER</option>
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
            <Button type="submit">Tạo tài khoản</Button>
          </div>
        </form>
      </Modal>

      {/* Create Season Modal */}
      <Modal open={seasonModal} onClose={() => setSeasonModal(false)} title="Tạo mùa giải mới">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSeason({
              name: seasonForm.name,
              startDate: new Date(seasonForm.startDate).toISOString(),
              endDate: new Date(seasonForm.endDate).toISOString(),
            });
            setSeasonModal(false);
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
          onSubmit={(e) => {
            e.preventDefault();
            if (!suspForm.reason.trim()) return;
            createSuspension({
              playerId: suspForm.playerId,
              matchIds: [suspForm.matchId],
              reason: suspForm.reason.trim(),
            });
            setSuspModal(false);
            setSuspForm((f) => ({ ...f, reason: '' }));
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
              {matches.filter((m) => m.seasonId === selectedSeasonId).map((m) => (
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
        onConfirm={() => {
          reopenSeason(reopenSeasonModal.seasonId, reopenSeasonModal.reason);
          setReopenSeasonModal({ open: false, seasonId: '', reason: '' });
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

