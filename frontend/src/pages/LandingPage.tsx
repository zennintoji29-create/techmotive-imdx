import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  FileSearch,
  GitFork,
  Lock,
  Moon,
  Shield,
  Sun,
  Zap,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const LAYERS = ['source', 'raw', 'clean', 'joined', 'mart', 'export'];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="landing-root">
      <div className="landing-nav-wrap">
        <header className="landing-nav">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <span className="sidebar-brand-mark" aria-hidden="true">
              <Shield size={16} />
            </span>
            <span style={{ fontWeight: 700, letterSpacing: '-0.02em' }}>IMDX Console</span>
          </div>

          <nav className="landing-nav-links" aria-label="Landing navigation">
            <a href="#capabilities">Capabilities</a>
            <a href="#layers">6-Layer Graph</a>
            <Link to="/login">Demo Accounts</Link>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={15} aria-hidden /> : <Sun size={15} aria-hidden />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
            <Link to="/login" className="btn btn-sm btn-primary" style={{ textDecoration: 'none' }}>
              <span>Sign In</span>
              <ArrowRight size={14} aria-hidden />
            </Link>
          </div>
        </header>
      </div>

      <main>
        <section className="landing-hero">
          <div className="landing-pill">
            <span className="badge badge-approved" style={{ padding: '0.1rem 0.45rem' }}>
              Live
            </span>
            <span>300 datasets · 573 lineage edges · PostgreSQL append-only audit</span>
          </div>

          <h1>
            Govern Data Access{' '}
            <span className="landing-hero-accent">That Actually Scales.</span>
          </h1>
          <p
            style={{
              maxWidth: 640,
              margin: '0 auto 1.75rem',
              color: 'var(--color-muted-fg)',
              fontSize: '1.05rem',
            }}
          >
            Role-scoped dataset discovery, concurrency-safe owner approvals, real-time SSE status
            updates, and transitive 6-layer impact analysis — built with zero ORM overhead.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to="/login" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              <span>Open Console</span>
              <ArrowRight size={16} aria-hidden />
            </Link>
            <a href="#capabilities" className="btn" style={{ textDecoration: 'none' }}>
              <span>Explore Architecture</span>
            </a>
          </div>

          <div className="landing-preview" aria-label="Console preview">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1.25rem',
                borderBottom: '1px solid var(--color-border)',
                background: 'var(--color-muted)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                <Shield size={15} aria-hidden style={{ color: 'var(--color-accent)' }} />
                <span>Governance Overview</span>
              </div>
              <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--color-muted-fg)' }}>
                SSE · Last-Event-ID Replay
              </span>
            </div>

            <div className="landing-preview-grid">
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Cataloged Nodes</div>
                <div className="tabular-nums" style={{ fontSize: '1.75rem', fontWeight: 700, marginTop: '0.25rem' }}>
                  300
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-success)', marginTop: '0.25rem' }}>
                  6 layers · 573 edges
                </div>
              </div>
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Conflict Resolution</div>
                <div className="tabular-nums" style={{ fontSize: '1.75rem', fontWeight: 700, marginTop: '0.25rem' }}>
                  409
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-fg)', marginTop: '0.25rem' }}>
                  Atomic conditional UPDATE
                </div>
              </div>
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Audit Integrity</div>
                <div className="tabular-nums" style={{ fontSize: '1.75rem', fontWeight: 700, marginTop: '0.25rem' }}>
                  100%
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-success)', marginTop: '0.25rem' }}>
                  Trigger + role append-only
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="layers"
          style={{
            maxWidth: 960,
            margin: '0 auto',
            padding: '1rem 1rem 0',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)', fontWeight: 600, marginBottom: '0.75rem' }}>
            TRANSITIVE LINEAGE ACROSS ALL 6 DATA LAYERS
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {LAYERS.map((layer) => (
              <span key={layer} className="badge badge-internal mono">
                {layer}
              </span>
            ))}
          </div>
        </section>

        <section id="capabilities" className="landing-cap-grid" aria-label="Platform capabilities">
          <article className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <Lock size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Role-Based Access & IDOR Protection</h2>
            </div>
            <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
              Server-enforced consumer, owner, and read-only auditor boundaries. Consumers receive 404
              on other users&apos; requests to prevent ID enumeration.
            </p>
          </article>

          <article className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <Zap size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Race-Safe Inbox & Bulk Decisions</h2>
            </div>
            <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
              Optimistic multi-select up to 50 requests with per-item day clamping, partial rollback,
              and 409 conflict banners naming who acted.
            </p>
          </article>

          <article className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <GitFork size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Cytoscape Canvas Lineage & Impact</h2>
            </div>
            <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
              Barycenter-ordered 6-column DAG supporting 300 to 1,000 nodes smoothly, paired with a
              single recursive CTE `/impact` query.
            </p>
          </article>

          <article className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <FileSearch size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Immutable Audit Log & CSV Export</h2>
            </div>
            <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
              PostgreSQL `BEFORE UPDATE/DELETE/TRUNCATE` triggers plus least-privilege `imdx_app`
              grants and formula-injection-escaped CSV streaming.
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
