import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { m } from 'motion/react';
import {
  ClipboardList,
  Database,
  FileSearch,
  GitFork,
  Inbox,
  LogOut,
  Moon,
  Search,
  Shield,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSse } from '../context/SseContext';
import { useTheme } from '../context/ThemeContext';
import { SessionExpiredModal } from './SessionExpiredModal';

export function Layout() {
  const { user, logout } = useAuth();
  const { status } = useSse();
  const { theme, toggleTheme } = useTheme();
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

  if (!user) {
    return (
      <div>
        <header className="header">
          <div className="header-inner">
            <Link
              to="/"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                textDecoration: 'none',
                color: 'var(--color-fg)',
              }}
            >
              <span className="sidebar-brand-mark" aria-hidden="true">
                <Shield size={16} />
              </span>
              <span style={{ fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.01em' }}>
                IMDX Console
              </span>
            </Link>

            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </header>
        <main className="container page-content">
          <Outlet />
        </main>
        <SessionExpiredModal />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Workspace sidebar">
        <div>
          <Link to="/" className="sidebar-brand">
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <span className="sidebar-brand-mark" aria-hidden="true">
                <Shield size={16} />
              </span>
              <span style={{ fontWeight: 700, fontSize: '0.98rem', letterSpacing: '-0.02em' }}>
                IMDX Console
              </span>
            </span>
            <span className="badge badge-internal" title="Signed-in role">
              {user.role}
            </span>
          </Link>

          <button
            type="button"
            className="sidebar-search-btn"
            onClick={() => navigate('/datasets')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <Search size={14} aria-hidden />
              <span>Search datasets...</span>
            </span>
            <span className="mono" style={{ fontSize: '0.72rem' }}>
              300
            </span>
          </button>

          <div className="sidebar-section-label">Platform</div>
          <nav className="sidebar-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={(e) => handleNavClick(e, item.to)}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <m.span
                          layoutId="sidebar-active-pill"
                          className="sidebar-active-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          aria-hidden="true"
                        />
                      )}
                      <Icon size={16} aria-hidden style={{ position: 'relative', zIndex: 1 }} />
                      <span style={{ position: 'relative', zIndex: 1 }}>{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-status-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
              {status === 'reconnecting' ? (
                <>
                  <WifiOff size={14} aria-hidden style={{ color: 'var(--color-warning)' }} />
                  <span>Reconnecting SSE...</span>
                </>
              ) : (
                <>
                  <Wifi size={14} aria-hidden style={{ color: 'var(--color-success)' }} />
                  <span>Live stream connected</span>
                </>
              )}
            </div>
            <div style={{ color: 'var(--color-muted-fg)', marginTop: '0.15rem', fontSize: '0.74rem' }}>
              {user.name} ({user.username})
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
            <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={handleLogout}>
              <LogOut size={14} aria-hidden />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="mobile-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="sidebar-brand-mark" aria-hidden="true">
              <Shield size={15} />
            </span>
            <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>IMDX Console</span>
            <span className="badge badge-internal">{user.role}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
            </button>
            <button type="button" className="btn btn-sm" onClick={handleLogout} aria-label="Sign out">
              <LogOut size={15} aria-hidden />
            </button>
          </div>
        </header>

        {status === 'reconnecting' && (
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
      </div>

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

      <SessionExpiredModal />
    </div>
  );
}
