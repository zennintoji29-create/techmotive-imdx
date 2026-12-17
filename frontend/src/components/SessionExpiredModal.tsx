import React, { useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import { useAuth } from '../context/AuthContext';

export function SessionExpiredModal() {
  const { sessionExpired, user, login, logout } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [username, setUsername] = useState(user?.username || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setUsername(user?.username || '');
  }, [user]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (sessionExpired && !dialog.open) {
      dialog.showModal();
    } else if (!sessionExpired && dialog.open) {
      dialog.close();
    }
  }, [sessionExpired]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="session-expired-title"
      onCancel={(e) => e.preventDefault()}
    >
      <m.div
        key={sessionExpired ? 'open' : 'closed'}
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      >
      <h2 id="session-expired-title" style={{ marginTop: 0 }}>
        Session Expired
      </h2>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        Your session expired. Sign back in to continue on this page.
      </p>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '0.75rem' }}>
          <label htmlFor="relogin-username" style={{ display: 'block', fontWeight: 600 }}>
            Username
          </label>
          <input
            id="relogin-username"
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div style={{ marginBottom: '0.75rem' }}>
          <label htmlFor="relogin-password" style={{ display: 'block', fontWeight: 600 }}>
            Password
          </label>
          <input
            id="relogin-password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)', fontSize: '0.875rem' }}>
            {error}
          </p>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={logout}>
            Sign out
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Resume Session'}
          </button>
        </div>
      </form>
      </m.div>
    </dialog>
  );
}
