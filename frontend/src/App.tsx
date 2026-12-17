import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SseProvider } from './context/SseContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { DatasetDetailPage } from './pages/DatasetDetailPage';
import { MyRequestsPage } from './pages/MyRequestsPage';
import { InboxPage } from './pages/InboxPage';
import { AuditPage } from './pages/AuditPage';
import { UserRole } from './api/types';

const LineagePage = lazy(() =>
  import('./pages/LineagePage').then((mod) => ({ default: mod.LineagePage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireAuth({
  children,
  roles,
}: {
  children: React.ReactElement;
  roles?: UserRole[];
}) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (roles && !roles.includes(user.role)) {
    if (user.role === 'owner') return <Navigate to="/inbox" replace />;
    if (user.role === 'auditor') return <Navigate to="/audit" replace />;
    return <Navigate to="/datasets" replace />;
  }

  return children;
}

function LandingOrRedirect() {
  const { user } = useAuth();
  if (!user) return <LandingPage />;
  if (user.role === 'owner') return <Navigate to="/inbox" replace />;
  if (user.role === 'auditor') return <Navigate to="/audit" replace />;
  return <Navigate to="/datasets" replace />;
}

function DefaultRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'owner') return <Navigate to="/inbox" replace />;
  if (user.role === 'auditor') return <Navigate to="/audit" replace />;
  return <Navigate to="/datasets" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domAnimation}>
          <ThemeProvider>
            <AuthProvider>
              <SseProvider>
            <Routes>
              <Route path="/" element={<LandingOrRedirect />} />
              <Route path="/landing" element={<LandingPage />} />
              <Route element={<Layout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/datasets"
                element={
                  <RequireAuth>
                    <DatasetsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/datasets/:id"
                element={
                  <RequireAuth>
                    <DatasetDetailPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/my-requests"
                element={
                  <RequireAuth roles={['consumer']}>
                    <MyRequestsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/inbox"
                element={
                  <RequireAuth roles={['owner']}>
                    <InboxPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/lineage"
                element={
                  <RequireAuth>
                    <Suspense
                      fallback={
                        <div className="panel" aria-busy="true" aria-label="Loading lineage explorer">
                          <div className="skeleton" style={{ height: 480 }} />
                        </div>
                      }
                    >
                      <LineagePage />
                    </Suspense>
                  </RequireAuth>
                }
              />
              <Route
                path="/audit"
                element={
                  <RequireAuth roles={['auditor']}>
                    <AuditPage />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<DefaultRedirect />} />
            </Route>
          </Routes>
              </SseProvider>
            </AuthProvider>
          </ThemeProvider>
        </LazyMotion>
      </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;
