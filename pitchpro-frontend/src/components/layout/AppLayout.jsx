import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Shield,
  CalendarDays,
  Dumbbell,
  Bell,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Lock,
  KeyRound,
  ChevronDown,
} from 'lucide-react';
import { usePitchPro, useTheme } from '../../context/contexts';
import { Badge } from '../ui/Badge';
import { cn, getInitials } from '../../utils/format';

function SidebarContent({ teamName, navItems, currentUser, isAdmin, onNavigate, onChangePassword, onLogout }) {
  return (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5 dark:border-slate-800">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <line x1="12" y1="5" x2="12" y2="19" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {teamName}
          </p>
          <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
            PitchPro System
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Điều hướng chính" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  'focus:outline-none focus:ring-2 focus:ring-emerald-500/30',
                  isActive
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {item.badge > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 font-mono text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950 tabular-nums">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Current User Footer */}
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {getInitials(currentUser?.fullName || currentUser?.email)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {currentUser?.fullName}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <Badge tone={isAdmin ? 'amber' : currentUser?.role === 'MANAGER' ? 'emerald' : 'slate'}>
                  {currentUser?.role}
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onChangePassword}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <KeyRound className="h-3 w-3" aria-hidden="true" />
              Đổi MK
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:border-slate-800 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              Thoát
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const {
    team,
    seasons,
    selectedSeasonId,
    setSelectedSeasonId,
    selectedSeason,
    currentUser,
    users,
    switchDemoRole,
    logout,
    notifications,
    isAdmin,
  } = usePitchPro();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const navigate = useNavigate();

  const unreadCount = notifications.filter(
    (n) => n.recipientId === currentUser?._id && !n.readAt
  ).length;

  const navItems = [
    { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
    { to: '/players', label: 'Cầu thủ', icon: Users },
    { to: '/lineups', label: 'Đội hình', icon: Shield },
    { to: '/matches', label: 'Trận đấu', icon: CalendarDays },
    { to: '/trainings', label: 'Lịch tập', icon: Dumbbell },
    { to: '/notifications', label: 'Thông báo', icon: Bell, badge: unreadCount },
    ...(isAdmin ? [{ to: '/admin', label: 'Quản trị', icon: Settings }] : []),
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 h-screen">
          <SidebarContent
            teamName={team.name}
            navItems={navItems}
            currentUser={currentUser}
            isAdmin={isAdmin}
            onChangePassword={() => navigate('/change-password')}
            onLogout={handleLogout}
          />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[85vw] border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              aria-label="Đóng menu"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <SidebarContent
              teamName={team.name}
              navItems={navItems}
              currentUser={currentUser}
              isAdmin={isAdmin}
              onNavigate={() => setMobileOpen(false)}
              onChangePassword={() => {
                setMobileOpen(false);
                navigate('/change-password');
              }}
              onLogout={handleLogout}
            />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Season Selector */}
            <div className="flex items-center gap-2">
              <label htmlFor="global-season-select" className="sr-only">
                Chọn mùa giải
              </label>
              <select
                id="global-season-select"
                value={selectedSeasonId}
                onChange={(e) => setSelectedSeasonId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 cursor-pointer"
              >
                {seasons.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>

              {selectedSeason?.status === 'CLOSED' && (
                <Badge tone="amber" className="hidden sm:inline-flex">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Đã đóng (Chỉ xem)
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Demo Role Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRoleMenuOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400">Xem vai trò:</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {currentUser?.role}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {roleMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setRoleMenuOpen(false)} />
                  <div className="absolute right-0 z-20 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                    <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Chuyển nhanh tài khoản Demo
                    </p>
                    {users
                      .filter((u) => u.status === 'ACTIVE')
                      .map((u) => (
                        <button
                          key={u._id}
                          type="button"
                          onClick={() => {
                            switchDemoRole(u._id);
                            setRoleMenuOpen(false);
                          }}
                          className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                            u._id === currentUser?._id
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 font-semibold'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          )}
                        >
                          <div className="min-w-0 pr-2">
                            <p className="truncate font-medium">{u.fullName}</p>
                            <p className="truncate text-[10px] text-slate-400">{u.email}</p>
                          </div>
                          <Badge tone={u.role === 'ADMIN' ? 'amber' : u.role === 'MANAGER' ? 'emerald' : 'slate'}>
                            {u.role}
                          </Badge>
                        </button>
                      ))}
                  </div>
                </>
              )}
            </div>

            {/* Notification Quick Button */}
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label={`Thông báo (${unreadCount} chưa đọc)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Dark/Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
