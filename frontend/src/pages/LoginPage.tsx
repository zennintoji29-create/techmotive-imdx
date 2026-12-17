import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Lock,
  Shield,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SpotlightCard } from '../components/reactbits/SpotlightCard';
import { BlurText } from '../components/reactbits/BlurText';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="login-shell">
      <div className="login-split">
          <section className="login-brand-panel" aria-label="IMDX overview" style={{ height: '100%' }}>
            <div>
              <div className="landing-pill" style={{ marginBottom: '1.25rem' }}>
                <span className="badge badge-approved" style={{ padding: '0.1rem 0.45rem' }}>
                  RBAC
                </span>
                <span>Role-Scoped Governance</span>
              </div>

              <h1 style={{ margin: '0 0 0.75rem', fontSize: '1.9rem', lineHeight: 1.15, letterSpacing: '-0.025em' }}>
                <BlurText text="Welcome back to" />{' '}
                <span className="landing-hero-gradient">
                  <BlurText text="IMDX Console." delayMs={60} />
                </span>
              </h1>
              <p style={{ margin: '0 0 1.75rem', color: 'var(--color-muted-fg)', fontSize: '0.95rem' }}>
                Inspect 300 datasets across 6 layers, coordinate race-safe approvals, and verify
                every transition in an append-only audit log.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
                  <Lock size={17} aria-hidden style={{ color: 'var(--color-accent)', marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Strict Role &amp; IDOR Isolation</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)' }}>
                      Consumer, owner, and read-only auditor boundaries enforced in PostgreSQL &amp; API.
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
                  <Zap size={17} aria-hidden style={{ color: 'var(--color-accent)', marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Atomic 409 Conflict &amp; Live SSE</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)' }}>
                      Single-use SSE tickets with Last-Event-ID replay and instant status updates.
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
                  <FileSearch size={17} aria-hidden style={{ color: 'var(--color-accent)', marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Immutable Audit Trail</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)' }}>
                      Trigger-protected audit events with formula-safe CSV export.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ paddingTop: '1.5rem', borderTop: '1px solid var(--color-border)', marginTop: '1.5rem' }}>
              <Link
                to="/"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <ArrowLeft size={14} aria-hidden />
                <span>Back to overview</span>
              </Link>
            </div>
          </section>

          <SpotlightCard
            className="card"
            style={{
              padding: '2rem',
              borderRadius: '14px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.5rem' }}>
              <span className="sidebar-brand-mark" aria-hidden="true">
                <Shield size={16} />
              </span>
              <h2 style={{ margin: 0, fontSize: '1.35rem', letterSpacing: '-0.015em' }}>
                Sign in
              </h2>
            </div>
            <p style={{ color: 'var(--color-muted-fg)', margin: '0 0 1.35rem', fontSize: '0.9rem' }}>
              Enter your workspace credentials to continue.
            </p>

            <form onSubmit={handleSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label
                  htmlFor="login-username"
                  style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem', fontSize: '0.86rem' }}
                >
                  Username
                </label>
                <div style={{ position: 'relative' }}>
                  <UserIcon
                    size={15}
                    aria-hidden
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--color-muted-fg)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    id="login-username"
                    className="input"
                    style={{ paddingLeft: '2.25rem' }}
                    placeholder="e.g. consumer1"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div style={{ marginBottom: '1.1rem' }}>
                <label
                  htmlFor="login-password"
                  style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem', fontSize: '0.86rem' }}
                >
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <KeyRound
                    size={15}
                    aria-hidden
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--color-muted-fg)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    className="input"
                    style={{ paddingLeft: '2.25rem', paddingRight: '2.75rem' }}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 4,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 0,
                      color: 'var(--color-muted-fg)',
                      cursor: 'pointer',
                      minWidth: 36,
                      minHeight: 36,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '6px',
                    }}
                  >
                    {showPassword ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="banner banner-danger"
                  style={{ marginBottom: '1rem' }}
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
                <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
                {!submitting && <ArrowRight size={15} aria-hidden />}
              </button>
            </form>

            <p style={{ margin: '1.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-muted-fg)', textAlign: 'center' }}>
              Protected by short-lived HS256 JWTs and per-account rate limiting.
            </p>
          </SpotlightCard>
      </div>
    </div>
  );
}
