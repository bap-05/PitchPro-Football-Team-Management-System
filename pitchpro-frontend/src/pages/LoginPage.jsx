import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, Sun, Moon, ArrowRight } from 'lucide-react';
import { usePitchPro, useTheme } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { Field, Input } from '../components/ui/FormControls';

export function LoginPage() {
  const { login, team, users } = usePitchPro();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('hlv@pitchpro.local');
  const [password, setPassword] = useState('PitchPro@2026');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    setLoading(true);
    setTimeout(() => {
      const res = login(email, password);
      setLoading(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      if (res.user.mustChangePassword) {
        navigate('/change-password');
      } else {
        navigate('/');
      }
    }, 300);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Đổi chế độ Sáng/Tối"
        className="fixed top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <line x1="12" y1="5" x2="12" y2="19" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {team.name} — PitchPro
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Hệ thống quản lý đội bóng, chiến thuật và thi đấu
          </p>
        </div>

        <Card>
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              <Field label="Email nội bộ" htmlFor="login-email" required>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ten@pitchpro.local"
                    className="pl-9"
                  />
                </div>
              </Field>

              <Field label="Mật khẩu" htmlFor="login-password" required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                  <Input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="pr-10 pl-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute top-2 right-2.5 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <Button type="submit" loading={loading} className="w-full">
                Đăng nhập hệ thống
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Chọn nhanh tài khoản Demo
              </p>
              <div className="grid grid-cols-2 gap-2">
                {users.map((u) => (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => {
                      setEmail(u.email);
                      setPassword('PitchPro@2026');
                      setError('');
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30 cursor-pointer"
                  >
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {u.role} {u.mustChangePassword ? '(Đổi MK)' : ''}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">{u.email}</p>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

