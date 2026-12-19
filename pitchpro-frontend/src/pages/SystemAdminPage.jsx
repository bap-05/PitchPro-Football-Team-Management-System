import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { Field, Input, Select } from '../components/ui/FormControls';

export function SystemAdminPage({ embedded = false, section }) {
  const { currentUser, selectedTeamId, selectTeam, setTeams } = usePitchPro();
  const { addToast } = useToast();
  const [data, setData] = useState({ users: [], teams: [], memberships: [], auditLogs: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [localTab, setTab] = useState('users');
  const tab = section || localTab;
  const [createTeam, setCreateTeam] = useState(false);
  const [teamForm, setTeamForm] = useState({ name: '', defaultVenue: '', timezone: 'Asia/Ho_Chi_Minh' });
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState({ fullName: '', email: '', role: 'MANAGER' });
  const [credentials, setCredentials] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [deleteTeam, setDeleteTeam] = useState(null);
  const [confirmName, setConfirmName] = useState('');
  const [memberUser, setMemberUser] = useState(null);
  const [memberForm, setMemberForm] = useState({ teamId: '', role: 'MANAGER', playerId: '', status: 'ACTIVE' });
  const [players, setPlayers] = useState([]);
  const [playerError, setPlayerError] = useState('');
  const [playerLoading, setPlayerLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    const result = await apiClient.get('/system/overview');
    setData(result.data); setError(''); return result.data;
  }, []);
  useEffect(() => {
    let active = true;
    apiClient.get('/system/overview').then(({ data: result }) => { if (active) { setData(result); setError(''); } })
      .catch((e) => { if (active) setError(e.response?.data?.error?.message || 'Không tải được dữ liệu hệ thống.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);
  useEffect(() => {
    if (!memberForm.teamId) return undefined;
    let active = true;
    apiClient.get(`/system/teams/${memberForm.teamId}/players`).then(({ data }) => { if (active) { setPlayers(data.players); setPlayerError(''); } })
      .catch((e) => { if (active) setPlayerError(e.response?.data?.error?.message || 'Không tải được cầu thủ.'); })
      .finally(() => { if (active) setPlayerLoading(false); });
    return () => { active = false; };
  }, [memberForm.teamId]);
  if (currentUser?.systemRole !== 'ADMIN') return <Navigate to="/teams" replace />;
  const perform = async (work, message) => {
    setBusy(true);
    try { await work(); await load(); addToast(message, 'success'); return true; }
    catch (e) { addToast(e.response?.data?.error?.message || 'Thao tác thất bại. Vui lòng thử lại.', 'error'); return false; }
    finally { setBusy(false); }
  };
  const chooseMemberTeam = (user, teamId) => {
    const old = data.memberships.find((m) => m.userId === user._id && m.teamId === teamId);
    setMemberForm({ teamId, role: old?.role === 'PLAYER' ? 'PLAYER' : 'MANAGER', playerId: old?.playerId || '', status: old?.status || 'ACTIVE' });
    if (teamId !== memberForm.teamId) { setPlayerLoading(Boolean(teamId)); setPlayers([]); setPlayerError(''); }
  };
  const membership = data.memberships.find((m) => m.userId === memberUser?._id && m.teamId === memberForm.teamId);
  const saveMembership = async (remove = false) => {
    const ok = await perform(() => apiClient.put(`/system/users/${memberUser._id}/memberships`, {
      ...memberForm, remove, version: memberUser.version, membershipVersion: membership?.version ?? null,
    }), remove ? 'Đã gỡ thành viên khỏi đội.' : 'Đã lưu phân công đội.');
    if (ok) setMemberUser(null);
  };
  const visible = data.users.filter((u) => `${u.fullName} ${u.email}`.toLowerCase().includes(query.toLowerCase()));
  return <section className={embedded ? 'text-slate-900 dark:text-slate-100' : 'min-h-screen bg-slate-50 px-4 py-8 text-slate-900 dark:bg-slate-950 dark:text-slate-100'}>
    <div className="mx-auto max-w-7xl space-y-6">
      {!embedded && <>
      <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">PitchPro · ADMIN</p><h1 className="mt-2 text-3xl font-bold">Quản trị toàn hệ thống</h1><p className="mt-2 text-sm text-slate-500">Quản lý đội bóng, tài khoản và phân công Manager.</p></div><Link to="/teams" className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Danh sách đội / Tạo đội</Link></header>
      <div className="grid grid-cols-2 gap-4"><div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Đội đang sử dụng</p><p className="mt-2 text-3xl font-bold">{data.teams.length}</p></div><div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><p className="text-sm text-slate-500">Tài khoản hệ thống</p><p className="mt-2 text-3xl font-bold">{data.users.length}</p></div></div>
      <nav className="flex flex-wrap gap-2" aria-label="Quản trị hệ thống">{[['users', 'Tất cả tài khoản'], ['teams', 'Quản lý đội'], ['logs', 'Nhật ký hệ thống']].map(([key, label]) => <Button key={key} variant={tab === key ? 'primary' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>)}</nav>
      </>}
      {tab === 'teams' && <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Quản lý đội bóng ({data.teams.length})</h2><p className="mt-1 text-sm text-slate-500">Thêm, chọn hoặc xóa đội bóng trong hệ thống. Thông tin đội do MANAGER phụ trách.</p></div><Button onClick={() => setCreateTeam(true)}>Tạo đội mới</Button></div>}
      {error && <p role="alert" className="text-rose-600">{error} <button onClick={() => { setLoading(true); setRevision((r) => r + 1); }} className="underline">Thử lại</button></p>}
      {loading && <p role="status">Đang tải…</p>}
      {!loading && tab === 'users' && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Input aria-label="Tìm tài khoản" placeholder="Tìm tên hoặc email…" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-sm" /><Button onClick={() => { setForm({ fullName: '', email: '', role: 'MANAGER' }); setEditor({}); }}>Tạo tài khoản hệ thống</Button></div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr><th className="p-3">Tài khoản</th><th className="p-3">Quyền / Trạng thái</th><th className="p-3">Đội tham gia</th><th className="p-3">Thao tác</th></tr></thead><tbody>{visible.map((user) => <tr key={user._id} className="border-b border-slate-100 dark:border-slate-800"><td className="p-3"><p className="font-semibold">{user.fullName}</p><p className="text-xs text-slate-500">{user.email}</p></td><td className="p-3"><p>{user.systemRole === 'ADMIN' ? 'ADMIN hệ thống' : user.role}</p><span className={user.status === 'ACTIVE' ? 'text-emerald-600' : 'text-rose-600'}>{user.status}</span></td><td className="p-3 text-xs">{user.systemRole === 'ADMIN' ? 'Tất cả đội' : data.memberships.filter((m) => m.userId === user._id && data.teams.some((t) => t._id === m.teamId)).map((m) => `${data.teams.find((t) => t._id === m.teamId)?.name} (${m.role})`).join(', ') || 'Chưa phân công'}</td><td className="p-3"><div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => { setEditor(user); setForm({ fullName: user.fullName, email: user.email, role: user.systemRole === 'ADMIN' ? 'ADMIN' : user.role }); }}>Sửa tài khoản</Button>{user.systemRole !== 'ADMIN' && <Button size="sm" variant="secondary" onClick={() => { setMemberUser(user); chooseMemberTeam(user, data.teams[0]?._id || ''); }}>Phân công đội</Button>}{user._id !== currentUser._id && <><Button size="sm" variant="secondary" onClick={() => setConfirm({ user, action: 'toggle-lock', label: user.status === 'ACTIVE' ? 'Khóa toàn hệ thống' : 'Mở khóa tài khoản' })}>{user.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}</Button><Button size="sm" variant="secondary" onClick={() => setConfirm({ user, action: 'reset-password', label: 'Đặt lại mật khẩu' })}>Đặt lại MK</Button><Button size="sm" variant="danger" onClick={() => setConfirm({ user, action: 'delete', label: 'Xóa tài khoản khỏi hệ thống' })}>Xóa tài khoản</Button></>}</div></td></tr>)}</tbody></table></div>{!visible.length && <p className="p-6 text-center text-slate-500">Không có tài khoản phù hợp.</p>}
      </section>}
      {!loading && tab === 'teams' && <section className="grid gap-4 md:grid-cols-2">{data.teams.map((team) => <article key={team._id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><h2 className="text-lg font-bold">{team.name}</h2><p className="my-3 text-sm text-slate-500">{team.defaultVenue || 'Chưa có sân nhà'}</p><p className="mb-4 text-sm">{data.memberships.filter((m) => m.teamId === team._id && m.status === 'ACTIVE').length} thành viên hoạt động</p><Button variant="secondary" size="sm" className="mr-2" onClick={() => selectTeam({ ...team, membership: { role: 'ADMIN', playerId: null } })}>{team._id === selectedTeamId ? 'Đội đang chọn' : 'Chọn đội'}</Button><Button variant="danger" size="sm" onClick={() => { setDeleteTeam(team); setConfirmName(''); }}>Xóa đội bóng</Button></article>)}{!data.teams.length && <p>Chưa có đội bóng. Bấm Danh sách đội / Tạo đội để bắt đầu.</p>}</section>}
      {!loading && tab === 'logs' && <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="mb-4 text-sm text-slate-500">500 thao tác gần nhất trên toàn hệ thống.</p><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Thời gian</th><th className="p-2">Người thực hiện</th><th className="p-2">Đội / Phạm vi</th><th className="p-2">Thao tác</th></tr></thead><tbody>{data.auditLogs.map((log) => <tr key={log._id} className="border-t border-slate-100 dark:border-slate-800"><td className="p-2">{new Date(log.createdAt).toLocaleString('vi-VN')}</td><td className="p-2">{data.users.find((u) => u._id === log.actorId)?.fullName || 'Tài khoản cũ / Hệ thống'}</td><td className="p-2">{log.teamId ? data.teams.find((t) => t._id === log.teamId)?.name || 'Đội đã xóa' : 'Toàn hệ thống'}</td><td className="p-2">{log.action}</td></tr>)}</tbody></table></section>}
      <Modal open={Boolean(editor)} onClose={() => !busy && setEditor(null)} title={editor?._id ? 'Sửa tài khoản hệ thống' : 'Tạo tài khoản hệ thống'}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const ok = await perform(async () => { const result = editor._id ? await apiClient.put(`/system/users/${editor._id}`, { ...form, version: editor.version }) : await apiClient.post('/system/users', form); if (result.data.temporaryPassword) setCredentials(result.data.temporaryPassword); }, 'Đã lưu tài khoản.'); if (ok) setEditor(null); }}><Field label="Họ tên" required><Input required minLength={2} maxLength={100} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field><Field label="Email" required><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field><Field label="Vai trò hệ thống"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="MANAGER">MANAGER</option><option value="PLAYER">PLAYER</option><option value="ADMIN">ADMIN — quản lý tất cả đội và tài khoản</option></Select></Field><p className="text-xs text-slate-500">MANAGER và PLAYER chỉ truy cập đội được phân công. Vai trò cụ thể từng đội được đặt tại Phân công đội.</p><Button type="submit" loading={busy}>Lưu tài khoản</Button></form></Modal>
      <Modal open={Boolean(memberUser)} onClose={() => !busy && setMemberUser(null)} title={`Phân công đội · ${memberUser?.fullName || ''}`}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveMembership(); }}><Field label="Đội bóng"><Select required value={memberForm.teamId} onChange={(e) => chooseMemberTeam(memberUser, e.target.value)}><option value="">Chọn đội</option>{data.teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select></Field><Field label="Quyền trong đội"><Select value={memberForm.role} onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}><option value="MANAGER">MANAGER</option><option value="PLAYER">PLAYER</option></Select></Field>{memberForm.role === 'PLAYER' && <Field label="Hồ sơ cầu thủ" required><Select required disabled={playerLoading} value={memberForm.playerId} onChange={(e) => setMemberForm({ ...memberForm, playerId: e.target.value })}><option value="">{playerLoading ? 'Đang tải…' : 'Chọn cầu thủ'}</option>{players.map((p) => <option key={p._id} value={p._id}>{p.fullName}</option>)}</Select>{playerError && <p role="alert" className="text-rose-600">{playerError}</p>}</Field>}<Field label="Trạng thái thành viên"><Select value={memberForm.status} onChange={(e) => setMemberForm({ ...memberForm, status: e.target.value })}><option value="ACTIVE">Hoạt động</option><option value="LOCKED">Khóa trong đội</option></Select></Field><div className="flex gap-2"><Button type="submit" loading={busy} disabled={!memberForm.teamId || (memberForm.role === 'PLAYER' && (playerLoading || Boolean(playerError)))}>Lưu phân công</Button>{membership && <Button variant="danger" disabled={busy} onClick={() => setConfirm({ action: 'remove-membership', label: 'Gỡ thành viên khỏi đội', user: memberUser })}>Gỡ khỏi đội</Button>}</div></form></Modal>
      <ConfirmDialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} title={confirm?.label} description={`${confirm?.user.fullName || ''} (${confirm?.user.email || ''})`} impactNotice={confirm?.action === 'remove-membership' ? 'Chỉ gỡ quyền trong đội đang chọn.' : 'Thao tác áp dụng cho tài khoản trên toàn bộ hệ thống; các phiên đăng nhập sẽ bị thu hồi.'} loading={busy} onConfirm={async () => { if (confirm.action === 'remove-membership') { await saveMembership(true); setConfirm(null); return; } const ok = await perform(async () => { const { data } = await apiClient.post(`/system/users/${confirm.user._id}/${confirm.action}`, { version: confirm.user.version }); if (data.temporaryPassword) setCredentials(data.temporaryPassword); }, 'Đã cập nhật tài khoản.'); if (ok) setConfirm(null); }} />
      <Modal open={Boolean(deleteTeam)} onClose={() => !busy && setDeleteTeam(null)} title="Xóa đội bóng"><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const target = deleteTeam; const ok = await perform(() => apiClient.delete(`/system/teams/${target._id}`, { data: { confirmName, version: target.version } }), 'Đã xóa đội khỏi sử dụng.'); if (ok) { setTeams((old) => old.filter((t) => t._id !== target._id)); if (selectedTeamId === target._id) selectTeam(null); setDeleteTeam(null); } }}><p className="text-sm text-slate-600 dark:text-slate-300">Đội sẽ không còn truy cập được. Lịch sử được giữ trong database; tài khoản thành viên vẫn dùng được ở đội khác.</p><Field label={`Nhập chính xác: ${deleteTeam?.name || ''}`}><Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} required /></Field><Button type="submit" variant="danger" loading={busy} disabled={confirmName !== deleteTeam?.name}>Xác nhận xóa đội</Button></form></Modal>
      <Modal open={Boolean(credentials)} onClose={() => setCredentials(null)} title="Mật khẩu tạm thời"><p className="font-mono text-xl font-bold">{credentials}</p><p className="mt-3 text-sm">Người dùng phải đổi mật khẩu khi đăng nhập.</p></Modal>
      <Modal open={createTeam} onClose={() => !busy && setCreateTeam(false)} title="Tạo đội bóng">
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await perform(async () => {
            const { data } = await apiClient.post('/teams', teamForm);
            setTeams((old) => [...old.filter((entry) => entry._id !== data.team._id), data.team]);
          }, 'Đã tạo đội bóng. Bạn có thể phân công MANAGER tại tab Tài khoản.');
          if (ok) { setCreateTeam(false); setTeamForm({ name: '', defaultVenue: '', timezone: 'Asia/Ho_Chi_Minh' }); }
        }}>
          <Field label="Tên đội bóng" htmlFor="new-team-name" required><Input id="new-team-name" required minLength={2} maxLength={100} value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} /></Field>
          <Field label="Sân nhà" htmlFor="new-team-venue"><Input id="new-team-venue" maxLength={200} value={teamForm.defaultVenue} onChange={(e) => setTeamForm({ ...teamForm, defaultVenue: e.target.value })} /></Field>
          <Field label="Múi giờ" htmlFor="new-team-timezone"><Select id="new-team-timezone" value={teamForm.timezone} onChange={(e) => setTeamForm({ ...teamForm, timezone: e.target.value })}><option value="Asia/Ho_Chi_Minh">Việt Nam (GMT+7)</option><option value="UTC">UTC</option></Select></Field>
          <Button type="submit" loading={busy}>Tạo đội bóng</Button>
        </form>
      </Modal>
    </div>
  </section>;
}
