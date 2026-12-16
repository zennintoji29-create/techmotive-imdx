import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { API_URL, apiFetch, getToken } from '../api/client';
import { AuditEvent } from '../api/types';

const PAGE_SIZE = 25;

export function AuditPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [actor, setActor] = useState(searchParams.get('actor') || '');
  const [state, setState] = useState(searchParams.get('state') || '');
  const [datasetId, setDatasetId] = useState(searchParams.get('dataset_id') || '');
  const [from, setFrom] = useState(searchParams.get('from') || '');
  const [to, setTo] = useState(searchParams.get('to') || '');
  const [page, setPage] = useState(0);

  const buildQueryString = (includePaging: boolean) => {
    const params = new URLSearchParams();
    if (actor.trim()) params.set('actor', actor.trim());
    if (state) params.set('state', state);
    if (datasetId.trim()) params.set('dataset_id', datasetId.trim());
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (includePaging) {
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(page * PAGE_SIZE));
    }
    return params.toString();
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['audit', actor, state, datasetId, from, to, page],
    queryFn: () =>
      apiFetch<{ items: AuditEvent[]; total: number }>(
        `/audit?${buildQueryString(true)}`
      ),
  });

  const applyUrlFilters = () => {
    const params: Record<string, string> = {};
    if (actor.trim()) params.actor = actor.trim();
    if (state) params.state = state;
    if (datasetId.trim()) params.dataset_id = datasetId.trim();
    if (from) params.from = from;
    if (to) params.to = to;
    setSearchParams(params);
    setPage(0);
  };

  const handleExportCsv = async () => {
    const token = getToken();
    const res = await fetch(`${API_URL}/audit/export?${buildQueryString(false)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'imdx-audit-log.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Immutable Audit Timeline</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Append-only log of all access request submissions, approvals, denials, revocations, and system expiries.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExportCsv}>
          Export CSV
        </button>
      </div>

      <div
        className="card"
        style={{
          marginBottom: '1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <div>
          <label htmlFor="audit-actor" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>
            Actor
          </label>
          <input
            id="audit-actor"
            className="input"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            placeholder="Name or system..."
          />
        </div>

        <div>
          <label htmlFor="audit-state" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>
            State
          </label>
          <select
            id="audit-state"
            className="select"
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All states</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="denied">Denied</option>
            <option value="revoked">Revoked</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        <div>
          <label htmlFor="audit-dataset" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>
            Dataset ID
          </label>
          <input
            id="audit-dataset"
            className="input"
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
            placeholder="e.g. n0001"
          />
        </div>

        <div>
          <label htmlFor="audit-from" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>
            From (ISO/date)
          </label>
          <input
            id="audit-from"
            type="date"
            className="input"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="audit-to" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem' }}>
            To (ISO/date)
          </label>
          <input
            id="audit-to"
            type="date"
            className="input"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>

        <button type="button" className="btn" onClick={applyUrlFilters}>
          Apply Filters
        </button>
      </div>

      {isLoading && (
        <div className="card" aria-busy="true">
          <div className="skeleton" style={{ height: 24, width: '50%', marginBottom: 10 }} />
          <div className="skeleton" style={{ height: 120, width: '100%' }} />
        </div>
      )}

      {isError && (
        <div className="banner banner-danger" role="alert">
          <span>{error instanceof Error ? error.message : 'Failed to load audit log.'}</span>
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          No audit events match the selected filters.
        </div>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                <th style={{ padding: '0.5rem' }}>ID</th>
                <th style={{ padding: '0.5rem' }}>Timestamp</th>
                <th style={{ padding: '0.5rem' }}>Dataset</th>
                <th style={{ padding: '0.5rem' }}>Actor</th>
                <th style={{ padding: '0.5rem' }}>Transition</th>
                <th style={{ padding: '0.5rem' }}>Days</th>
                <th style={{ padding: '0.5rem' }}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((ev) => (
                <tr key={ev.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '0.5rem' }}>#{ev.id}</td>
                  <td style={{ padding: '0.5rem', whiteSpace: 'nowrap' }}>
                    {new Date(ev.at).toLocaleString()}
                  </td>
                  <td style={{ padding: '0.5rem' }}>
                    {ev.dataset_name || ev.dataset_id}
                  </td>
                  <td style={{ padding: '0.5rem' }}>
                    {ev.actor_name} <span style={{ color: 'var(--text-muted)' }}>({ev.actor_role})</span>
                  </td>
                  <td style={{ padding: '0.5rem' }}>
                    <span>{ev.from_state || 'new'} → </span>
                    <span className={`badge badge-${ev.to_state}`}>{ev.to_state}</span>
                  </td>
                  <td style={{ padding: '0.5rem' }}>
                    {ev.granted_days ?? ev.requested_days}d
                  </td>
                  <td style={{ padding: '0.5rem' }}>{ev.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
            <button
              type="button"
              className="btn"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <span style={{ color: 'var(--text-muted)' }}>
              Page {page + 1} of {Math.max(1, totalPages)} ({data.total} events)
            </span>
            <button
              type="button"
              className="btn"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
