import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { PitchProProvider } from './context/PitchProContext';
import { usePitchPro } from './context/contexts';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { PlayersPage } from './pages/PlayersPage';
import { PlayerProfilePage } from './pages/PlayerProfilePage';
import { LineupsPage } from './pages/LineupsPage';
import { MatchesPage } from './pages/MatchesPage';
import { MatchDetailPage } from './pages/MatchDetailPage';
import { TrainingsPage } from './pages/TrainingsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AdminPage } from './pages/AdminPage';
import { TeamsPage } from './pages/TeamsPage';
import { SystemAdminPage } from './pages/SystemAdminPage';

function ProtectedRoute({ children }) {
  const { currentUser, dataLoading, dataError, reloadData, selectedTeamId, teamsLoaded } = usePitchPro();
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }
  if (!teamsLoaded) return <div className="p-8 text-center">Đang tải đội bóng…</div>;
  if (!selectedTeamId) return <Navigate to="/teams" replace />;
  if (dataLoading) return <div className="p-8 text-center">Đang tải dữ liệu…</div>;
  if (dataError) return <div className="p-8 text-center" role="alert"><p>{dataError}</p><button type="button" onClick={reloadData} className="mt-3 text-emerald-600 underline">Thử lại</button><a href="/teams" className="ml-4 text-emerald-600 underline">Chọn đội khác</a></div>;
  return children;
}

function ChangePasswordGuard({ children }) {
  const { currentUser } = usePitchPro();
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function AppRoutes() {
  const { currentUser, authLoading } = usePitchPro();
  if (authLoading) return <div className="p-8 text-center">Đang kiểm tra phiên đăng nhập…</div>;

  return (
    <Routes>
      <Route path="/system" element={!currentUser ? <Navigate to="/login" replace /> : currentUser.mustChangePassword ? <Navigate to="/change-password" replace /> : <SystemAdminPage />} />
      <Route path="/teams" element={!currentUser ? <Navigate to="/login" replace /> : currentUser.mustChangePassword ? <Navigate to="/change-password" replace /> : <TeamsPage />} />
      <Route
        path="/login"
        element={currentUser && !currentUser.mustChangePassword ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/change-password"
        element={
          <ChangePasswordGuard>
            <div className="min-h-screen bg-slate-50 px-4 dark:bg-slate-950">
              <ChangePasswordPage />
            </div>
          </ChangePasswordGuard>
        }
      />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="players" element={<PlayersPage />} />
        <Route path="players/:id" element={<PlayerProfilePage />} />
        <Route path="lineups" element={<LineupsPage />} />
        <Route path="matches" element={<MatchesPage />} />
        <Route path="matches/:id" element={<MatchDetailPage />} />
        <Route path="trainings" element={<TrainingsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <PitchProProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </PitchProProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
