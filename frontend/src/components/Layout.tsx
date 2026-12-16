import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSse } from '../context/SseContext';
import { SessionExpiredModal } from './SessionExpiredModal';

export function Layout() {
  const { user, logout } = useAuth();
  const { status } = useSse();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.01em' }}>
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
              <NavLink
                to="/datasets"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Datasets
              </NavLink>
              {user.role === 'consumer' && (
                <NavLink
                  to="/my-requests"
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  My Requests
                </NavLink>
              )}
              {user.role === 'owner' && (
                <NavLink
                  to="/inbox"
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  Inbox
                </NavLink>
              )}
              <NavLink
                to="/lineage"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                Lineage
              </NavLink>
              {user.role === 'auditor' && (
                <NavLink
                  to="/audit"
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  Audit Log
                </NavLink>
              )}
            </nav>
          )}

          {user && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {user.name}
              </span>
              <button type="button" className="btn" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {user && status === 'reconnecting' && (
        <div className="container" style={{ paddingBottom: 0 }}>
          <div className="banner banner-warning" role="status">
            <span>Live updates disconnected — reconnecting...</span>
          </div>
        </div>
      )}

      <main className="container">
        <Outlet />
      </main>

      <SessionExpiredModal />
    </div>
  );
}
