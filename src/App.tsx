import { MotionConfig, motion } from 'motion/react';
import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Icons } from './components/Icons';
import { Layout } from './components/Layout';
import { LoginPage } from './components/LoginPage';
import { Onboarding } from './components/Onboarding';
import { CardsSkeleton, DashboardSkeleton } from './components/Skeletons';
import { I18nProvider, useI18n } from './context/I18nContext';
import { NotificationProvider } from './context/NotificationContext';
import { api, getAuthToken, setUnauthorizedHandler } from './services/api';

const Dashboard = lazy(() =>
  import('./components/Dashboard').then((m) => ({ default: m.Dashboard }))
);
const Monitoring = lazy(() =>
  import('./components/Monitoring').then((m) => ({ default: m.Monitoring }))
);
const Claims = lazy(() => import('./components/Claims').then((m) => ({ default: m.Claims })));
const Profile = lazy(() => import('./components/Profile').then((m) => ({ default: m.Profile })));
const NotificationsPage = lazy(() =>
  import('./components/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const AdminConsole = lazy(() =>
  import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole }))
);
const Wallet = lazy(() =>
  import('./components/Wallet').then((m) => ({ default: m.Wallet }))
);
const PublicTriggers = lazy(() =>
  import('./components/PublicTriggers').then((m) => ({ default: m.PublicTriggers }))
);
const PartnerPortal = lazy(() =>
  import('./components/PartnerPortal').then((m) => ({ default: m.PartnerPortal }))
);

export interface SessionUser {
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: 'worker' | 'admin' | 'partner';
  onboarded?: boolean;
}

export function AdminRouteGuard({
  user,
  children,
}: {
  user: SessionUser | null;
  children: ReactNode;
}) {
  if (user?.role !== 'admin') {
    return (
      <div className="p-8 text-center space-y-4 bg-surface-container-lowest rounded-3xl border border-error/20 max-w-lg mx-auto mt-8">
        <Icons.ShieldCheck className="w-10 h-10 text-error mx-auto" />
        <h2 className="font-headline font-bold text-xl text-on-surface">Admin Access Required</h2>
        <p className="text-sm text-secondary">
          You do not have administrator permissions to access this route.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

const THEME_KEY = 'insparx_theme';

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18n();

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authBannerError, setAuthBannerError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', darkMode ? '#080d1a' : '#003fb1');
    }
  }, [darkMode]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setIsLoggedIn(false);
      setIsOnboarded(false);
      setCurrentUser(null);
      navigate('/', { replace: true });
    });

    const hash = window.location.hash || '';
    const hashParams = hash.startsWith('#') ? new URLSearchParams(hash.slice(1)) : null;
    const oauthAccessToken = hashParams?.get('access_token');
    if (oauthAccessToken) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      api
        .loginWithGoogle({ accessToken: oauthAccessToken })
        .then((res) => {
          if (res?.user) {
            setAuthBannerError(null);
            setIsLoggedIn(true);
            setIsOnboarded(Boolean(res.user.onboarded));
            setCurrentUser(res.user);
          }
        })
        .catch((err) => {
          setAuthBannerError((err as Error)?.message || 'Google sign-in could not be completed.');
        })
        .finally(() => {
          setCheckingSession(false);
        });
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    api
      .getMe()
      .then((res) => {
        if (res?.user) {
          setIsLoggedIn(true);
          setIsOnboarded(Boolean(res.user.onboarded));
          setCurrentUser(res.user);
        }
      })
      .catch(() => {
        api.logout();
        setIsLoggedIn(false);
        setIsOnboarded(false);
        setCurrentUser(null);
      })
      .finally(() => {
        setCheckingSession(false);
      });
  }, [navigate]);

  const handleLogin = (user?: SessionUser) => {
    setIsLoggedIn(true);
    setIsOnboarded(Boolean(user?.onboarded));
    setCurrentUser(user || null);
  };

  const handleLogout = () => {
    api.logout();
    setIsLoggedIn(false);
    setIsOnboarded(false);
    setCurrentUser(null);
    navigate('/', { replace: true });
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3 text-primary">
        <Icons.Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm font-bold text-secondary">Restoring your InsparX session...</p>
      </div>
    );
  }

  if (location.pathname === '/triggers' && !isLoggedIn) {
    return (
      <Suspense fallback={<CardsSkeleton />}>
        <PublicTriggers isLoggedIn={false} />
      </Suspense>
    );
  }

  if (!isLoggedIn) {
    return (
      <>
        <Toaster position="top-right" offset={{ top: 72 }} richColors closeButton />
        <LoginPage onLogin={handleLogin} initialError={authBannerError} />
      </>
    );
  }

  if (!isOnboarded) {
    return (
      <>
        <Toaster position="top-right" offset={{ top: 72 }} richColors closeButton />
        <Onboarding initialName={currentUser?.name} onComplete={() => setIsOnboarded(true)} />
      </>
    );
  }

  return (
    <NotificationProvider enabled={isLoggedIn && isOnboarded}>
      <Toaster position="top-right" offset={{ top: 72 }} richColors closeButton />
      <Layout
        onLogout={handleLogout}
        isAdmin={currentUser?.role === 'admin'}
        isPartner={currentUser?.role === 'partner'}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        labels={{
          home: t('nav.home'),
          monitoring: t('nav.monitoring'),
          claims: t('nav.claims'),
          wallet: t('nav.wallet'),
          profile: t('nav.profile'),
          admin: t('nav.admin'),
          partner: t('nav.partner'),
          triggers: t('nav.triggers'),
          logout: t('nav.logout'),
        }}
      >
        <ErrorBoundary>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            <Routes>
              <Route
                path="/"
                element={
                  <Suspense fallback={<DashboardSkeleton />}>
                    <Dashboard />
                  </Suspense>
                }
              />
              <Route
                path="/monitoring"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <Monitoring />
                  </Suspense>
                }
              />
              <Route
                path="/claims"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <Claims />
                  </Suspense>
                }
              />
              <Route
                path="/wallet"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <Wallet />
                  </Suspense>
                }
              />
              <Route
                path="/triggers"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <PublicTriggers isLoggedIn />
                  </Suspense>
                }
              />
              <Route
                path="/partner"
                element={
                  currentUser?.role === 'partner' || currentUser?.role === 'admin' ? (
                    <Suspense fallback={<CardsSkeleton />}>
                      <PartnerPortal />
                    </Suspense>
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />
              <Route
                path="/profile"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <Profile onLogout={handleLogout} />
                  </Suspense>
                }
              />
              <Route
                path="/notifications"
                element={
                  <Suspense fallback={<CardsSkeleton />}>
                    <NotificationsPage />
                  </Suspense>
                }
              />
              <Route
                path="/admin"
                element={
                  <AdminRouteGuard user={currentUser}>
                    <Suspense fallback={<CardsSkeleton count={4} />}>
                      <AdminConsole />
                    </Suspense>
                  </AdminRouteGuard>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </motion.div>
        </ErrorBoundary>
      </Layout>
    </NotificationProvider>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <AppShell />
      </I18nProvider>
    </MotionConfig>
  );
}
