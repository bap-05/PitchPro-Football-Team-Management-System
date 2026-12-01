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

function ProtectedRoute({ children }) {
  const { currentUser } = usePitchPro();
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }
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
  const { currentUser } = usePitchPro();

  return (
    <Routes>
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
