import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import {
  ArrowUpRight,
  ClipboardList,
  Database,
  FileSearch,
  GitFork,
  Inbox,
  Lock,
  Moon,
  Play,
  Shield,
  Sun,
  Zap,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { BlurText } from '../components/reactbits/BlurText';
import { SpotlightCard } from '../components/reactbits/SpotlightCard';
import { AnimatedContent } from '../components/reactbits/AnimatedContent';
import { CountUp } from '../components/reactbits/CountUp';

const LAYERS = ['source', 'raw', 'clean', 'joined', 'mart', 'export'];

const PREVIEW_NAV = [
  { label: 'Overview', icon: Shield, active: true },
  { label: 'Datasets', icon: Database, active: false },
  { label: 'My Requests', icon: ClipboardList, active: false },
  { label: 'Owner Inbox', icon: Inbox, active: false },
  { label: 'Lineage', icon: GitFork, active: false },
  { label: 'Audit Log', icon: FileSearch, active: false },
];

const CHART_POINTS = [
  { x: 0, y: 85, label: 'Source', count: '50 nodes' },
  { x: 120, y: 74, label: 'Raw', count: '100 nodes' },
  { x: 240, y: 52, label: 'Clean', count: '150 nodes' },
  { x: 360, y: 40, label: 'Joined', count: '210 nodes' },
  { x: 480, y: 34, label: 'Mart', count: '260 nodes' },
  { x: 600, y: 22, label: 'Export', count: '300 nodes' },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [activeNav, setActiveNav] = useState<'home' | 'capabilities' | 'layers'>('home');
  const [hoveredIdx, setHoveredIdx] = useState<number>(3);

  return (
    <div className="landing-root">
      <div className="landing-nav-wrap">
        <header className="landing-nav">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <span className="sidebar-brand-mark" aria-hidden="true">
              <Shield size={16} />
            </span>
            <span style={{ fontWeight: 700, letterSpacing: '-0.02em' }}>IMDX</span>
          </div>

          <nav className="landing-nav-links" aria-label="Landing navigation">
            {[
              { id: 'home' as const, href: '#top', label: 'Home' },
              { id: 'capabilities' as const, href: '#capabilities', label: 'Capabilities' },
              { id: 'layers' as const, href: '#layers', label: 'Lineage' },
            ].map((item) => {
              const isActive = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => setActiveNav(item.id)}
                  className={isActive ? 'landing-nav-active' : ''}
                >
                  {isActive && (
                    <m.span
                      layoutId="landing-nav-pill"
                      className="landing-nav-pill-bg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      aria-hidden="true"
                    />
                  )}
                  <span style={{ position: 'relative', zIndex: 1 }}>{item.label}</span>
                </a>
              );
            })}
            <Link to="/login">Demo</Link>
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
            <Link to="/login" className="btn btn-sm" style={{ textDecoration: 'none' }}>
              <span>Sign In</span>
            </Link>
            <Link to="/login" className="btn btn-sm btn-primary" style={{ textDecoration: 'none' }}>
              <span>Open Console</span>
              <ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>
        </header>
      </div>

      <main id="top">
        <section className="landing-hero">
          <div className="landing-pill">
            <span className="badge badge-approved" style={{ padding: '0.1rem 0.45rem' }}>
              Live
            </span>
            <span>300 datasets · 573 lineage edges · PostgreSQL audit</span>
          </div>

          <h1>
            <BlurText text="Govern Data Access" />{' '}
            <span className="landing-hero-gradient">
              <BlurText text="That Actually Scales." delayMs={65} />
            </span>
          </h1>
          <p
            style={{
              maxWidth: 620,
              margin: '0 auto 1.75rem',
              color: 'var(--color-muted-fg)',
              fontSize: '1.02rem',
            }}
          >
            Role-scoped dataset discovery, atomic race-safe owner approvals, live SSE updates, and
            6-layer transitive impact analysis — built without heavy ORM overhead.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to="/login" className="btn btn-primary" style={{ textDecoration: 'none' }}>
              <span>Open Console</span>
              <ArrowUpRight size={16} aria-hidden />
            </Link>
            <a href="#capabilities" className="btn" style={{ textDecoration: 'none' }}>
              <Play size={14} aria-hidden />
              <span>Explore Platform</span>
            </a>
          </div>

          <AnimatedContent delayMs={120}>
            <div className="landing-preview" aria-label="Console preview">
              <div className="landing-preview-shell">
                <div className="landing-preview-sidebar" aria-hidden="true">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.25rem 0.4rem 0.65rem',
                      fontWeight: 700,
                    }}
                  >
                    <Shield size={15} style={{ color: 'var(--color-accent)' }} />
                    <span>IMDX</span>
                  </div>
                  {PREVIEW_NAV.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          padding: '0.4rem 0.55rem',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: item.active ? 600 : 500,
                          background: item.active ? 'var(--color-primary)' : 'transparent',
                          color: item.active ? 'var(--color-on-primary)' : 'var(--color-muted-fg)',
                        }}
                      >
                        <Icon size={13} />
                        <span>{item.label}</span>
                      </div>
                    );
                  })}
                </div>

                <div style={{ padding: '1.1rem 1.25rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.9rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                        Welcome back, Governance Team
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-fg)' }}>
                        Monitor dataset access, approvals, and lineage impact in real time.
                      </div>
                    </div>
                    <span className="badge badge-approved">SSE Connected</span>
                  </div>

                  <div className="landing-preview-grid" style={{ padding: 0, marginBottom: '0.9rem' }}>
                    <SpotlightCard className="card" style={{ padding: '0.75rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-fg)' }}>
                        Total Datasets
                      </div>
                      <div className="tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                        <CountUp to={300} />
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-success)' }}>
                        6 layers · 573 edges
                      </div>
                    </SpotlightCard>
                    <SpotlightCard className="card" style={{ padding: '0.75rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-fg)' }}>
                        Race Protection
                      </div>
                      <div className="tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                        <CountUp to={409} />
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-muted-fg)' }}>
                        Atomic conditional UPDATE
                      </div>
                    </SpotlightCard>
                    <SpotlightCard className="card" style={{ padding: '0.75rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-fg)' }}>
                        Audit Integrity
                      </div>
                      <div className="tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                        <CountUp to={100} suffix="%" />
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-success)' }}>
                        Append-only triggers
                      </div>
                    </SpotlightCard>
                  </div>

                  <div className="card" style={{ padding: '0.85rem', position: 'relative' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        marginBottom: '0.5rem',
                      }}
                    >
                      <span>Access &amp; Lineage Throughput</span>
                      <span className="mono tabular-nums" style={{ color: 'var(--color-muted-fg)' }}>
                        {CHART_POINTS[hoveredIdx].label}: {CHART_POINTS[hoveredIdx].count}
                      </span>
                    </div>
                    <svg viewBox="0 0 600 110" width="100%" height="92" aria-hidden="true">
                      <defs>
                        <linearGradient id="imdxArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      <g style={{ color: 'var(--color-accent)' }}>
                        <path
                          d="M0,85 C60,78 90,78 120,74 C160,65 200,58 240,52 C280,46 320,44 360,40 C400,36 440,37 480,34 C520,30 560,26 600,22 L600,110 L0,110 Z"
                          fill="url(#imdxArea)"
                        />
                        <path
                          d="M0,85 C60,78 90,78 120,74 C160,65 200,58 240,52 C280,46 320,44 360,40 C400,36 440,37 480,34 C520,30 560,26 600,22"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                        />
                        <line
                          x1={CHART_POINTS[hoveredIdx].x}
                          y1={0}
                          x2={CHART_POINTS[hoveredIdx].x}
                          y2={110}
                          stroke="currentColor"
                          strokeOpacity="0.25"
                          strokeDasharray="3 3"
                        />
                        {CHART_POINTS.map((pt, idx) => (
                          <circle
                            key={pt.label}
                            cx={pt.x}
                            cy={pt.y}
                            r={idx === hoveredIdx ? 6 : 4}
                            fill={idx === hoveredIdx ? 'currentColor' : 'var(--color-card)'}
                            stroke="currentColor"
                            strokeWidth="2"
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredIdx(idx)}
                          />
                        ))}
                      </g>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </AnimatedContent>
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
          <p
            style={{
              fontSize: '0.82rem',
              color: 'var(--color-muted-fg)',
              fontWeight: 600,
              marginBottom: '0.75rem',
            }}
          >
            TRUSTED ACROSS ALL 6 DATA LAYERS
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {LAYERS.map((layer, idx) => (
              <m.span
                key={layer}
                className="badge badge-internal mono"
                initial={{ opacity: 0, y: 8 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.5 }}
                transition={{ duration: 0.25, delay: idx * 0.06 }}
              >
                {layer}
              </m.span>
            ))}
          </div>
        </section>

        <section
          id="capabilities"
          style={{ maxWidth: 1120, margin: '3rem auto 0', padding: '0 1rem 3rem' }}
          aria-label="Platform capabilities"
        >
          <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
            <span className="landing-pill" style={{ marginBottom: '0.6rem' }}>
              Platform Overview
            </span>
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Every Capability You&apos;ll Ever Need
            </h2>
            <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.95rem' }}>
              Built for strict role isolation, race-safe approvals, and full auditability.
            </p>
          </div>

          <div className="landing-cap-grid" style={{ margin: 0, padding: 0 }}>
            <AnimatedContent delayMs={0}>
              <SpotlightCard className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <Lock size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
                  <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Role-Based Access &amp; IDOR Protection</h3>
                </div>
                <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
                  Server-enforced consumer, owner, and read-only auditor boundaries. Consumers receive
                  404 on other users&apos; requests to prevent ID enumeration.
                </p>
              </SpotlightCard>
            </AnimatedContent>

            <AnimatedContent delayMs={70}>
              <SpotlightCard className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <Zap size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
                  <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Race-Safe Inbox &amp; Bulk Decisions</h3>
                </div>
                <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
                  Optimistic multi-select up to 50 requests with per-item day clamping, partial
                  rollback, and 409 conflict banners naming who acted.
                </p>
              </SpotlightCard>
            </AnimatedContent>

            <AnimatedContent delayMs={140}>
              <SpotlightCard className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <GitFork size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
                  <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Cytoscape Canvas Lineage &amp; Impact</h3>
                </div>
                <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
                  Barycenter-ordered 6-column DAG supporting 300 to 1,000 nodes smoothly, paired with
                  a single recursive CTE `/impact` query.
                </p>
              </SpotlightCard>
            </AnimatedContent>

            <AnimatedContent delayMs={210}>
              <SpotlightCard className="card">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <FileSearch size={18} aria-hidden style={{ color: 'var(--color-accent)' }} />
                  <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Immutable Audit Log &amp; CSV Export</h3>
                </div>
                <p style={{ margin: 0, color: 'var(--color-muted-fg)', fontSize: '0.92rem' }}>
                  PostgreSQL `BEFORE UPDATE/DELETE/TRUNCATE` triggers plus least-privilege `imdx_app`
                  grants and formula-injection-escaped CSV streaming.
                </p>
              </SpotlightCard>
            </AnimatedContent>
          </div>
        </section>
      </main>

      <footer
        style={{
          maxWidth: 1120,
          margin: '0 auto',
          padding: '1.5rem 1rem 2.5rem',
          borderTop: '1px solid var(--color-border)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          fontSize: '0.85rem',
          color: 'var(--color-muted-fg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Shield size={15} aria-hidden style={{ color: 'var(--color-accent)' }} />
          <span style={{ fontWeight: 600, color: 'var(--color-fg)' }}>IMDX Data Access Console</span>
        </div>
        <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
          <Link to="/login">Sign In</Link>
          <Link to="/datasets">Datasets</Link>
          <Link to="/lineage">Lineage</Link>
        </div>
      </footer>
    </div>
  );
}
