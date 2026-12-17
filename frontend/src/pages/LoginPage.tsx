import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;

  const doLogin = async (u: string, p: string) => {
    setError('');
    setSubmitting(true);
    try {
      const user = await login(u, p);
      if (from && from !== '/login') {
        navigate(from, { replace: true });
      } else if (user.role === 'owner') {
        navigate('/inbox', { replace: true });
      } else if (user.role === 'auditor') {
        navigate('/audit', { replace: true });
      } else {
        navigate('/datasets', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    doLogin(username, password);
  };

  return (
    <div style={{ maxWidth: 440, margin: '0 auto', padding: '1rem 0 2rem' }}>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
          <Shield size={22} aria-hidden style={{ color: 'var(--color-accent)' }} />
          <h1 style={{ margin: 0, fontSize: '1.35rem', letterSpacing: '-0.015em' }}>
            IMDX Data Access Console
          </h1>
        </div>
        <p style={{ color: 'var(--color-muted-fg)', marginTop: 0, fontSize: '0.9rem' }}>
          Sign in with your role credentials to browse datasets, manage access requests, or inspect lineage.
        </p>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '0.85rem' }}>
            <label htmlFor="login-username" style={{ display: 'block', fontWeight: 600, marginBottom: '0.25rem', fontSize: '0.86rem' }}>
              Username
            </label>
            <input
              id="login-username"
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div style={{ marginBottom: '0.85rem' }}>
            <label htmlFor="login-password" style={{ display: 'block', fontWeight: 600, marginBottom: '0.25rem', fontSize: '0.86rem' }}>
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <div
              role="alert"
              className="banner banner-danger"
              style={{ marginBottom: '0.85rem' }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
