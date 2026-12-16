import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client';
import { AccessRequest } from '../api/types';
import { useAuth } from '../context/AuthContext';

function formatCountdown(expiresAt: string, nowMs: number, daySeconds: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  if (diffSec === 0) return 'Expired';

  if (daySeconds < 86400) {
    // Fast-test mode (e.g. DAY_SECONDS=5): show logical days + raw seconds
    const logicalDays = (diffSec / daySeconds).toFixed(1);
    return `${logicalDays}d (${diffSec}s left)`;
  }

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${days}d ${hours}h ${mins}m ${secs}s`;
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>My Access Requests</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Live status updates automatically when owners approve, deny, revoke, or access expires.
          </p>
        </div>
        <Link to="/datasets" className="btn btn-primary">
          Browse Datasets
        </Link>
      </div>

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
          {data.items.map((req) => (
            <article key={req.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
                    <Link to={`/datasets/${req.dataset_id}`} style={{ textDecoration: 'none' }}>
                      {req.dataset_name || req.dataset_id}
                    </Link>
                  </h2>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    Request #{req.id} · Requested: <strong>{req.requested_days}d</strong>
                    {req.granted_days !== null && (
                      <>
                        {' '}· Granted: <strong>{req.granted_days}d</strong>
                      </>
                    )}
                  </div>
                </div>
                <span className={`badge badge-${req.status}`}>{req.status}</span>
              </div>

              <p style={{ margin: '0.5rem 0', fontSize: '0.92rem' }}>{req.purpose}</p>

              {req.status === 'approved' && req.expires_at && (
                <div
                  style={{
                    background: 'var(--success-bg)',
                    color: 'var(--success)',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 'var(--radius)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                  }}
                >
                  Expires in: {formatCountdown(req.expires_at, nowMs, daySeconds)}
                </div>
              )}

              {req.decision_reason && req.status !== 'pending' && (
                <p style={{ margin: '0.45rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Decision note ({req.acted_by_name || 'system'}): {req.decision_reason}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
