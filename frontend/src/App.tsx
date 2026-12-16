import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SseProvider } from './context/SseContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { DatasetDetailPage } from './pages/DatasetDetailPage';
import { MyRequestsPage } from './pages/MyRequestsPage';
import { InboxPage } from './pages/InboxPage';
import { LineagePage } from './pages/LineagePage';
import { AuditPage } from './pages/AuditPage';
import { UserRole } from './api/types';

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
      <AuthProvider>
        <SseProvider>
          <Routes>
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
                    <LineagePage />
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
    </QueryClientProvider>
  );
}

export default App;
