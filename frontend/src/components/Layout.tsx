import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  Database,
  FileSearch,
  GitFork,
  Inbox,
  LogOut,
  Shield,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSse } from '../context/SseContext';
import { SessionExpiredModal } from './SessionExpiredModal';

export function Layout() {
  const { user, logout } = useAuth();
  const { status } = useSse();
  const navigate = useNavigate();

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    to: string
  ) => {
    if (
      typeof document !== 'undefined' &&
      'startViewTransition' in document &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      e.preventDefault();
      (
        document as unknown as { startViewTransition: (cb: () => void) => void }
      ).startViewTransition(() => navigate(to));
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = user
    ? [
        { to: '/datasets', label: 'Datasets', icon: Database },
        ...(user.role === 'consumer'
          ? [{ to: '/my-requests', label: 'My Requests', icon: ClipboardList }]
          : []),
        ...(user.role === 'owner'
          ? [{ to: '/inbox', label: 'Inbox', icon: Inbox }]
          : []),
        { to: '/lineage', label: 'Lineage', icon: GitFork },
        ...(user.role === 'auditor'
          ? [{ to: '/audit', label: 'Audit Log', icon: FileSearch }]
          : []),
      ]
    : [];

  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Shield size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
            <span style={{ fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.01em' }}>
              IMDX Console
            </span>
            {user && (
              <span className="badge badge-internal" title="Signed-in role">
                {user.role}
              </span>
            )}
          </div>

          {user && (
            <nav className="nav-links" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={(e) => handleNavClick(e, item.to)}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={15} aria-hidden />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          )}

          {user && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--color-muted-fg)', fontWeight: 500 }}>
                {user.name}
              </span>
              <button type="button" className="btn btn-sm" onClick={handleLogout}>
                <LogOut size={14} aria-hidden />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {user && status === 'reconnecting' && (
        <div className="container" style={{ paddingBottom: 0 }}>
          <div className="banner banner-warning" role="status">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <WifiOff size={15} aria-hidden />
              <span>Live updates disconnected — reconnecting...</span>
            </span>
          </div>
        </div>
      )}

      <main className="container page-content">
        <Outlet />
      </main>

      {user && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(e) => handleNavClick(e, item.to)}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} aria-hidden />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      <SessionExpiredModal />
    </div>
  );
}
