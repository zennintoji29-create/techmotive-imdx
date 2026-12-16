import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { apiFetch } from '../api/client';
import { AccessRequest } from '../api/types';
import { StatusBadge } from '../components/Badge';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';

function formatCountdown(expiresAt: string, nowMs: number, daySeconds: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  if (diffSec === 0) return 'Expired';

  if (daySeconds < 86400) {
    const logicalDays = (diffSec / daySeconds).toFixed(1);
    return `${logicalDays}d (${diffSec}s left)`;
  }

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${days}d ${hours}h ${mins}m ${secs}s`;
}

function getProgressPercent(expiresAt: string, grantedDays: number | null, nowMs: number, daySeconds: number): number {
  if (!grantedDays || grantedDays <= 0) return 0;
  const totalMs = grantedDays * daySeconds * 1000;
  const remainingMs = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  return Math.min(100, Math.max(0, Math.round((remainingMs / totalMs) * 100)));
}

export function MyRequestsPage() {
  const { daySeconds, serverOffsetMs } = useAuth();
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    setNowMs(Date.now() + serverOffsetMs);
    const t = setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
    return () => clearInterval(t);
  }, [serverOffsetMs]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['requests', 'my'],
    queryFn: () => apiFetch<{ items: AccessRequest[] }>('/requests'),
  });

  return (
    <div>
      <PageHeader
        title="My Access Requests"
        subtitle="Live status updates automatically when owners approve, deny, revoke, or access expires."
        actions={
          <Link to="/datasets" className="btn btn-primary">
            Browse Datasets
          </Link>
        }
      />

      {isLoading && (
        <div className="card" aria-busy="true">
          <div className="skeleton" style={{ height: 24, width: '40%', marginBottom: 12 }} />
          <div className="skeleton" style={{ height: 60, width: '100%' }} />
        </div>
      )}

      {isError && (
        <div className="banner banner-danger" role="alert">
          <span>{error instanceof Error ? error.message : 'Failed to load requests.'}</span>
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <p style={{ margin: 0 }}>You have not submitted any access requests yet.</p>
          <Link to="/datasets" className="btn btn-primary" style={{ marginTop: '0.75rem' }}>
            Explore Catalog
          </Link>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {data.items.map((req) => {
            const pct =
              req.status === 'approved' && req.expires_at
                ? getProgressPercent(req.expires_at, req.granted_days, nowMs, daySeconds)
                : 0;

            return (
              <article key={req.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
                      <Link to={`/datasets/${req.dataset_id}`} style={{ textDecoration: 'none' }}>
                        {req.dataset_name || req.dataset_id}
                      </Link>
                    </h2>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)' }} className="tabular-nums">
                      Request #{req.id} · Requested: <strong>{req.requested_days}d</strong>
                      {req.granted_days !== null && (
                        <>
                          {' '}· Granted: <strong>{req.granted_days}d</strong>
                        </>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={req.status} />
                </div>

                <p style={{ margin: '0.5rem 0', fontSize: '0.92rem' }}>{req.purpose}</p>

                {req.status === 'approved' && req.expires_at && (
                  <div
                    style={{
                      background: 'var(--color-success-bg)',
                      color: 'var(--color-success)',
                      padding: '0.5rem 0.75rem',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '0.86rem',
                      fontWeight: 600,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }} className="tabular-nums">
                      <Clock size={14} aria-hidden />
                      <span>Expires in: {formatCountdown(req.expires_at, nowMs, daySeconds)}</span>
                    </div>
                    <div
                      style={{
                        marginTop: 6,
                        height: 5,
                        borderRadius: 9999,
                        background: '#bbf7d0',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: 'var(--color-success)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {req.decision_reason && req.status !== 'pending' && (
                  <p style={{ margin: '0.45rem 0 0', fontSize: '0.85rem', color: 'var(--color-muted-fg)' }}>
                    Decision note ({req.acted_by_name || 'system'}): {req.decision_reason}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
