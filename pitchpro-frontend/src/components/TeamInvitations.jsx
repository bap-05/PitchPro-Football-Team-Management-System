import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { usePitchPro, useToast } from '../context/contexts';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Field, Input, Select } from './ui/FormControls';

export function TeamInvitations() {
  const { players, selectedTeamId, isAdmin } = usePitchPro();
  const { addToast } = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ email: '', role: isAdmin ? 'MANAGER' : 'PLAYER', playerId: '' });
  const load = useCallback(async () => {
    try { const { data } = await apiClient.get('/teams/members/invitations'); setItems(data.invitations); setError(''); }
    catch (e) { setError(e.response?.data?.error?.message || 'Không tải được lời mời.'); }
  }, []);
  useEffect(() => {
    let active = true;
    apiClient.get('/teams/members/invitations').then(({ data }) => { if (active) setItems(data.invitations); })
      .catch((e) => { if (active) setError(e.response?.data?.error?.message || 'Không tải được lời mời.'); });
    return () => { active = false; };
  }, [selectedTeamId]);
  return <section className="border-t border-slate-200 p-4 dark:border-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Mời thành viên đã có tài khoản</h3><p className="mt-1 text-xs text-slate-500">Lời mời hiển thị trong mục Quản lý đội của người nhận, có hiệu lực 7 ngày.</p></div><Button variant="secondary" onClick={() => setOpen(true)}>Mời thành viên</Button></div>
    {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error} <button className="underline" onClick={load}>Thử lại</button></p>}
    {items.map((item) => <div key={item._id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-950"><span>{item.email} · {item.role} · Chờ chấp nhận</span><Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await apiClient.delete(`/teams/members/invitations/${item._id}`); await load(); } catch (e) { addToast(e.response?.data?.error?.message || 'Không thu hồi được lời mời.', 'error'); } finally { setBusy(false); } }}>Thu hồi</Button></div>)}
    <Modal open={open} onClose={() => !busy && setOpen(false)} title="Mời thành viên vào đội">
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await apiClient.post('/teams/members/invitations', form); setOpen(false); await load(); addToast('Đã tạo lời mời. Người nhận có thể chấp nhận trong Quản lý đội.', 'success'); } catch (err) { addToast(err.response?.data?.error?.message || 'Không tạo được lời mời.', 'error'); } finally { setBusy(false); } }}>
        <Field label="Email" required><Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Vai trò"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="MANAGER">Huấn luyện viên</option><option value="ADMIN">Quản trị viên</option><option value="PLAYER">Cầu thủ</option></Select></Field>
        {form.role === 'PLAYER' && <Field label="Hồ sơ cầu thủ" required><Select required value={form.playerId} onChange={(e) => setForm({ ...form, playerId: e.target.value })}><option value="">Chọn cầu thủ</option>{players.filter((p) => !p.archivedAt).map((p) => <option key={p._id} value={p._id}>{p.fullName}</option>)}</Select></Field>}
        <Button type="submit" loading={busy}>Tạo lời mời</Button>
      </form>
    </Modal>
  </section>;
}
