import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Shield, CalendarDays, Dumbbell, Bell, Settings,
  Sun, Moon, LogOut, Lock, KeyRound, ChevronDown,
} from 'lucide-react';
import { usePitchPro, useTheme } from '../../context/contexts';
import { Badge } from '../ui/Badge';
import { cn, getInitials } from '../../utils/format';

export function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const {
    team, teams, selectTeam, selectedTeamId, seasons, selectedSeasonId, setSelectedSeasonId, selectedSeason,
    currentUser, logout, notifications, unreadNotificationCount, isAdmin, isManager,
  } = usePitchPro();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [headerCompact, setHeaderCompact] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const headerRef = useRef(null);
  const headerInfoRef = useRef(null);
  const navTrackRef = useRef(null);
  useLayoutEffect(() => {
    const header = headerRef.current;
    const info = headerInfoRef.current;
    if (!header || !info) return undefined;
    const update = () => header.style.setProperty('--header-info-height', `${info.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(info);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let lastScroll = Math.max(0, window.scrollY);
    const handleScroll = () => {
      const current = Math.max(0, window.scrollY);
      if (current < 40) {
        setHeaderCompact(false);
        lastScroll = current;
      } else if (Math.abs(current - lastScroll) >= 8) {
        if (current < lastScroll) setHeaderCompact(false);
        else if (!accountMenuOpen) setHeaderCompact(true);
        lastScroll = current;
      }
    };
    const showForKeyboard = (event) => {
      if (event.key === 'Tab') setHeaderCompact(false);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', showForKeyboard);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', showForKeyboard);
    };
  }, [accountMenuOpen]);
  const navIndicatorRef = useRef(null);
  useLayoutEffect(() => {
    const track = navTrackRef.current;
    const indicator = navIndicatorRef.current;
    if (!track || !indicator) return undefined;
    const update = () => {
      const active = track.querySelector('[aria-current="page"]');
      if (!active) { indicator.style.opacity = '0'; return; }
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.transform = `translateX(${active.offsetLeft}px)`;
      indicator.style.opacity = '1';
    };
    update();
    const frame = requestAnimationFrame(() => indicator.classList.add('ready'));
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.querySelectorAll('a').forEach((link) => observer.observe(link));
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [location.pathname, isAdmin, notifications.length, currentUser?._id]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const unreadCount = unreadNotificationCount;
  const navItems = [
    { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
    { to: '/players', label: 'Cầu thủ', icon: Users },
    { to: '/lineups', label: 'Đội hình', icon: Shield },
    { to: '/matches', label: 'Trận đấu', icon: CalendarDays },
    { to: '/trainings', label: 'Lịch tập', icon: Dumbbell },
    { to: '/notifications', label: 'Thông báo', icon: Bell, badge: unreadCount },
    ...((isAdmin || isManager) ? [{ to: '/admin', label: 'Quản trị', icon: Settings }] : []),
  ];

  const handleLogout = async () => {
    const result = await logout();
    if (result.ok) navigate('/login');
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header ref={headerRef} className={cn("scroll-header sticky z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95", headerCompact && "is-compact")}>
        <div ref={headerInfoRef} inert={headerCompact || undefined} aria-hidden={headerCompact || undefined} className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950">
              {team.logoUrl ? <img src={team.logoUrl.startsWith('/') ? new URL(team.logoUrl, import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:5000')).href : team.logoUrl} alt="" className="h-9 w-9 rounded-lg bg-white object-contain" /> : <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <line x1="12" y1="5" x2="12" y2="19" />
                <circle cx="12" cy="12" r="3" />
              </svg>}
            </div>
            <div className="min-w-0">
              <p className="max-w-36 truncate text-sm font-bold tracking-tight text-slate-900 sm:max-w-52 dark:text-slate-100">{team.name}</p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">PitchPro System</p>
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="team-selector">Chọn đội bóng</label>
            <select id="team-selector" value={selectedTeamId} onChange={(e) => { const entry = teams.find((t) => t._id === e.target.value); if (entry && selectTeam(entry)) navigate('/'); }} className="h-9 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900">{teams.map((entry) => <option key={entry._id} value={entry._id}>{entry._id === team._id ? team.name : entry.name}</option>)}</select>
            <span className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-emerald-600 dark:border-slate-800 dark:text-emerald-400">{currentUser?.role}</span>
            <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer">
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" /> : <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />}
            </button>
            <div className="relative">
              <button type="button" onClick={() => { setAccountMenuOpen((v) => !v); }} aria-label="Tài khoản" aria-expanded={accountMenuOpen} aria-haspopup="true" className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-1.5 pr-2 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">{getInitials(currentUser?.fullName || currentUser?.email)}</span>
                <span className="hidden max-w-28 truncate text-xs font-semibold md:inline">{currentUser?.fullName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </button>
              {accountMenuOpen && <>
                <div className="fixed inset-0 z-10" onClick={() => setAccountMenuOpen(false)} />
                <div className="menu-enter absolute right-0 z-20 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-2 py-2 dark:border-slate-800"><p className="truncate text-sm font-semibold">{currentUser?.fullName}</p><p className="mt-1 text-xs text-slate-500">{currentUser?.role}</p></div>
                  <button type="button" onClick={() => { setAccountMenuOpen(false); navigate('/change-password'); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"><KeyRound className="h-4 w-4" aria-hidden="true" />Đổi mật khẩu</button>
                  <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"><LogOut className="h-4 w-4" aria-hidden="true" />Đăng xuất</button>
                </div>
              </>}
            </div>
          </div>

          <div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
            <label htmlFor="global-season-select" className="sr-only">Chọn mùa giải</label>
            <select id="global-season-select" value={selectedSeasonId} onChange={(e) => setSelectedSeasonId(e.target.value)} className="h-9 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 cursor-pointer">
              {!seasons.length && <option value="">Chưa có mùa giải</option>}
              {seasons.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.status})</option>)}
            </select>
            {selectedSeason?.status === 'CLOSED' && <Badge tone="amber"><Lock className="h-3 w-3" aria-hidden="true" />Đã đóng (Chỉ xem)</Badge>}
          </div>
        </div>
        <nav aria-label="Điều hướng chính" className="top-nav-scroll mx-auto max-w-7xl overflow-x-auto px-4 sm:px-6"><div ref={navTrackRef} className="relative flex w-max min-w-full gap-1"><span ref={navIndicatorRef} className="top-nav-indicator" aria-hidden="true" />
          {navItems.map((item) => { const Icon = item.icon; return <NavLink key={item.to} to={item.to} end={item.end} className={({isActive}) => cn('top-nav-link relative flex shrink-0 items-center gap-2 rounded-t-lg px-3 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-500 sm:px-4', isActive ? 'top-nav-link-active font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100')}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{item.label}</span>{item.badge > 0 && <span key={item.badge} className="notification-dot inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 font-mono text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-slate-950 tabular-nums">{item.badge}</span>}
          </NavLink>; })}</div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        <div className="route-enter" key={`${selectedTeamId}:${location.pathname}`}><Outlet /></div>
      </main>
    </div>
  );
}
