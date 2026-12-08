import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldAlert, LogOut } from 'lucide-react';
import { usePitchPro } from '../context/contexts';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Field, Input } from '../components/ui/FormControls';

export function ChangePasswordPage() {
  const { currentUser, changePassword, logout } = usePitchPro();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setLoading(true);
    const res = await changePassword(currentPassword, newPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Đổi mật khẩu
          </CardTitle>
        </CardHeader>
        <CardContent>
          {currentUser?.mustChangePassword && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Tài khoản đang sử dụng mật khẩu tạm thời. Bạn phải đổi mật khẩu trước khi truy cập các chức năng khác (Mục 2.2).
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </div>
            )}

            <Field label="Mật khẩu hiện tại" htmlFor="cp-current" required>
              <Input
                id="cp-current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Nhập mật khẩu hiện tại"
              />
            </Field>

            <Field
              label="Mật khẩu mới"
              htmlFor="cp-new"
              hint="Tối thiểu 10 ký tự, tối đa 72 byte UTF-8 (NFR-05)."
              required
            >
              <Input
                id="cp-new"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới"
              />
            </Field>

            <Field label="Xác nhận mật khẩu mới" htmlFor="cp-confirm" required>
              <Input
                id="cp-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
              />
            </Field>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" loading={loading} className="flex-1">
                Cập nhật mật khẩu
              </Button>
              {!currentUser?.mustChangePassword ? (
                <Button variant="secondary" onClick={() => navigate(-1)}>
                  Quay lại
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Đăng xuất
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

