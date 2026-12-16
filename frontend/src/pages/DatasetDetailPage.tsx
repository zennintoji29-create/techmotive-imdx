import React, { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, GitFork } from 'lucide-react';
import { apiFetch } from '../api/client';
import { Dataset } from '../api/types';
import { SensitivityBadge } from '../components/Badge';
import { useAuth } from '../context/AuthContext';
import { useSse } from '../context/SseContext';

const DAY_PRESETS = [7, 14, 30, 90];

export function DatasetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { announce } = useSse();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [purpose, setPurpose] = useState('');
  const [days, setDays] = useState('14');
  const [touched, setTouched] = useState(false);
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dataset', id],
    queryFn: () => apiFetch<{ dataset: Dataset }>(`/datasets/${id}`),
    enabled: Boolean(id),
  });

  const trimmedPurpose = purpose.trim();
  const parsedDays = Number(days);
  const purposeValid = trimmedPurpose.length >= 20;
  const daysValid = Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 90;

  const mutation = useMutation({
    mutationFn: () =>
      apiFetch('/requests', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          dataset_id: id,
          purpose: trimmedPurpose,
          days: parsedDays,
        }),
      }),
    onSuccess: () => {
      announce(`Access request submitted for ${data?.dataset.name || id}.`);
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      navigate('/my-requests');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mutation.isPending) return;
    setTouched(true);
    if (!purposeValid || !daysValid) return;
    mutation.mutate();
  };

  if (isLoading) {
    return (
      <div className="card" aria-busy="true">
        <div className="skeleton" style={{ height: 28, width: '50%', marginBottom: 12 }} />
        <div className="skeleton" style={{ height: 80, width: '100%' }} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="banner banner-danger" role="alert">
        <span>
          {error instanceof Error ? error.message : 'Dataset could not be loaded.'}
        </span>
        <button type="button" className="btn" onClick={() => refetch()}>
          Retry
        </button>
      </div>
    );
  }

  const ds = data.dataset;

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <div style={{ marginBottom: '0.75rem' }}>
        <Link to="/datasets" className="btn">
          <ArrowLeft size={15} aria-hidden />
          <span>Back to Catalog</span>
        </Link>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.4rem', wordBreak: 'break-word' }}>{ds.name}</h1>
          <SensitivityBadge sensitivity={ds.sensitivity} />
        </div>
        <p style={{ color: 'var(--color-muted-fg)', margin: '0.5rem 0', fontSize: '0.88rem' }}>
          ID: <code>{ds.id}</code> · Layer: <strong>{ds.layer}</strong> · Owner Team:{' '}
          <strong className="mono">{ds.owner_team.join(', ')}</strong>
        </p>
        <p style={{ margin: '0.5rem 0' }}>{ds.description}</p>
        <p style={{ margin: '0.5rem 0', fontSize: '0.86rem', color: 'var(--color-muted-fg)' }} className="tabular-nums">
          Approx rows: {ds.row_count_approx.toLocaleString()} · Last updated:{' '}
          {String(ds.last_updated).slice(0, 10)}
          {ds.upstream_count !== undefined && ds.downstream_count !== undefined && (
            <>
              {' '}· Upstream: <strong>{ds.upstream_count}</strong> · Downstream:{' '}
              <strong>{ds.downstream_count}</strong>
            </>
          )}
        </p>
        <div style={{ marginTop: '0.75rem' }}>
          <Link to={`/lineage?focus=${ds.id}`} className="btn">
            <GitFork size={15} aria-hidden />
            <span>Open in lineage</span>
          </Link>
        </div>
      </div>

      {user?.role === 'consumer' && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>Request Access</h2>
          {!ds.owner_team.some((m) => m === 'alice' || m === 'bob') && (
            <div className="banner banner-warning" role="status" style={{ marginBottom: '1rem' }}>
              <span>
                No owner login is seeded for <strong>{ds.owner_team.join(', ')}</strong> in this demo. Only datasets owned by <strong>alice</strong> or <strong>bob</strong> can be approved via the Owner Inbox.
              </span>
            </div>
          )}
          <form onSubmit={handleSubmit} noValidate>
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <label htmlFor="req-purpose" style={{ fontWeight: 600 }}>
                  Business Purpose (min 20 characters)
                </label>
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: purposeValid ? 'var(--color-success)' : 'var(--color-muted-fg)',
                  }}
                >
                  {trimmedPurpose.length}/20 chars
                </span>
              </div>
              <textarea
                id="req-purpose"
                className="textarea"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={touched && !purposeValid}
                aria-describedby="purpose-error"
                placeholder="Explain why you need access and how the data will be used..."
                required
              />
              {touched && !purposeValid && (
                <p
                  id="purpose-error"
                  role="alert"
                  style={{ color: 'var(--color-destructive)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}
                >
                  Please enter at least 20 characters explaining your purpose.
                </p>
              )}
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label htmlFor="req-days" style={{ display: 'block', fontWeight: 600, marginBottom: '0.25rem' }}>
                Requested Duration (1–90 days)
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  id="req-days"
                  type="number"
                  min={1}
                  max={90}
                  className="input"
                  style={{ width: 120 }}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  aria-invalid={touched && !daysValid}
                  aria-describedby="days-error"
                  required
                />
                {DAY_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`btn btn-sm ${Number(days) === p ? 'btn-primary' : ''}`}
                    onClick={() => setDays(String(p))}
                  >
                    {p}d
                  </button>
                ))}
              </div>
              {touched && !daysValid && (
                <p
                  id="days-error"
                  role="alert"
                  style={{ color: 'var(--color-destructive)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}
                >
                  Duration must be a whole number between 1 and 90 days.
                </p>
              )}
            </div>

            {mutation.isError && (
              <div className="banner banner-danger" role="alert" style={{ marginBottom: '1rem' }}>
                {mutation.error instanceof Error
                  ? mutation.error.message
                  : 'Failed to submit request.'}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Submitting...' : 'Submit Access Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
