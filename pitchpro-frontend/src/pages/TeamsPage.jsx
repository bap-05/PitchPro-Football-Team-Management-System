import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Plus, ArrowRight, Mail } from 'lucide-react';
import { apiClient } from '../api/client';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';

export function TeamsPage() {
  const { teams, setTeams, selectTeam, selectedTeamId, logout, currentUser } = usePitchPro();
  const systemAdmin = currentUser?.systemRole === 'ADMIN';
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', defaultVenue: '', timezone: 'Asia/Ho_Chi_Minh' });
  const load = async () => {
    setLoading(true); setError('');
    try {
      const [teamResult, invitationResult] = await Promise.all([apiClient.get('/teams'), apiClient.get('/teams/invitations')]);
      setTeams(teamResult.data.teams); setInvitations(invitationResult.data.invitations);
    } catch (e) { setError(e.response?.data?.error?.message || 'Không tải được danh sách đội. Vui lòng thử lại.'); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    let active = true;
    Promise.all([apiClient.get('/teams'), apiClient.get('/teams/invitations')]).then(([teamResult, invitationResult]) => {
      if (active) { setTeams(teamResult.data.teams); setInvitations(invitationResult.data.invitations); }
    }).catch((e) => { if (active && e.code !== 'STALE_TEAM_RESPONSE') setError(e.response?.data?.error?.message || 'Không tải được danh sách đội.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [setTeams]);
  const respond = async (id, action) => {
    setBusy(true);
    try { await apiClient.post(`/teams/invitations/${id}/respond`, { action }); await load(); addToast(action === 'accept' ? 'Đã tham gia đội.' : 'Đã từ chối lời mời.', 'success'); }
    catch (e) { addToast(e.response?.data?.error?.message || 'Không xử lý được lời mời.', 'error'); }
    finally { setBusy(false); }
  };
  const input = 'mt-2 w-full rounded-xl border border-slate-200 bg-transparent p-3 dark:border-slate-700';
  return <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-sm font-bold text-emerald-600">PITCHPRO</p><h1 className="mt-2 text-3xl font-bold">Đội bóng của bạn</h1><p className="mt-2 text-slate-500">Chọn đội để quản lý cầu thủ, lịch thi đấu và thành viên.</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={async () => { if ((await logout()).ok) navigate('/login'); }}>Đăng xuất</Button>{systemAdmin && <><Button variant="secondary" onClick={() => navigate(selectedTeamId ? '/admin' : '/system')}>Quản trị hệ thống</Button><Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Tạo đội mới</Button></>}</div>
      </header>
      {error && <div role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-700">{error} <button onClick={load} className="underline">Thử lại</button></div>}
      {loading ? <p role="status">Đang tải danh sách đội…</p> : <div className="grid gap-4 sm:grid-cols-2">
        {teams.map((entry) => <button key={entry._id} onClick={() => { if (selectTeam(entry)) navigate('/'); }} className="group rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-1 hover:border-emerald-500 hover:shadow-md motion-reduce:transform-none dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between"><Shield className="h-9 w-9 text-emerald-600" /><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-700">{entry.membership.role}</span></div>
          <h2 className="mt-5 text-xl font-bold">{entry.name}</h2><p className="mt-2 text-sm text-slate-500">{entry.defaultVenue || 'Chưa thiết lập sân nhà'}</p>
          <p className="mt-5 flex items-center gap-2 text-sm font-semibold text-emerald-600">{entry._id === selectedTeamId ? 'Tiếp tục với đội này' : 'Mở đội bóng'}<ArrowRight className="h-4 w-4" /></p>
        </button>)}
        {!teams.length && <div className="rounded-2xl border border-dashed border-slate-300 p-8 sm:col-span-2"><h2 className="font-semibold">Bạn chưa có đội bóng</h2><p className="mt-2 text-sm text-slate-500">{systemAdmin ? 'Tạo đội mới để bắt đầu.' : 'Liên hệ ADMIN để được phân công đội, hoặc chấp nhận lời mời bên dưới.'}</p></div>}
      </div>}
      {!!invitations.length && <section className="space-y-3"><h2 className="flex items-center gap-2 text-lg font-bold"><Mail className="h-5 w-5" />Lời mời tham gia</h2>{invitations.map((invite) => <div key={invite._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"><div><p className="font-semibold">{invite.teamId?.name || 'Đội bóng'}</p><p className="text-sm text-slate-500">Vai trò {invite.role} · Hết hạn {new Date(invite.expiresAt).toLocaleDateString('vi-VN')}</p></div><div className="flex gap-2"><Button variant="secondary" disabled={busy} onClick={() => respond(invite._id, 'decline')}>Từ chối</Button><Button disabled={busy} onClick={() => respond(invite._id, 'accept')}>Tham gia</Button></div></div>)}</section>}
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Tạo đội bóng">
        <form className="space-y-4 p-5" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true);
          try { const { data } = await apiClient.post('/teams', form); setTeams((old) => [...old, data.team]); if (selectTeam(data.team)) navigate('/admin'); }
          catch (err) { addToast(err.response?.data?.error?.message || 'Không tạo được đội.', 'error'); }
          finally { setBusy(false); }
        }}>
          <label className="block text-sm font-medium">Tên đội bóng<input className={input} required minLength={2} maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="block text-sm font-medium">Sân nhà<input className={input} maxLength={200} value={form.defaultVenue} onChange={(e) => setForm({ ...form, defaultVenue: e.target.value })} /></label>
          <label className="block text-sm font-medium">Múi giờ<select className={input} value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}><option value="Asia/Ho_Chi_Minh">Việt Nam (GMT+7)</option><option value="UTC">UTC</option></select></label>
          <p className="text-sm text-slate-500">Sau khi tạo, vào Quản trị hệ thống để tạo tài khoản và phân công MANAGER cho đội này.</p><Button type="submit" loading={busy}>Tạo đội bóng</Button>
        </form>
      </Modal>
    </div>
  </main>;
}
