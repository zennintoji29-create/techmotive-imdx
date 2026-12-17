import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitFork, Search, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { Dataset, Sensitivity } from '../api/types';
import { SensitivityBadge } from '../components/Badge';
import { PageHeader } from '../components/PageHeader';
import { SpotlightCard } from '../components/reactbits/SpotlightCard';
import { CountUp } from '../components/reactbits/CountUp';

const PAGE_SIZE = 18;

export function DatasetsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sensitivity, setSensitivity] = useState<Sensitivity | ''>('');
  const [approvableOnly, setApprovableOnly] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(searchInput);
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['datasets', debouncedQ, sensitivity, approvableOnly, page],
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (debouncedQ) params.set('q', debouncedQ);
      if (sensitivity) params.set('sensitivity', sensitivity);
      if (approvableOnly) params.set('approvable', 'true');
      return apiFetch<{ items: Dataset[]; total: number }>(
        `/datasets?${params.toString()}`
      );
    },
  });

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div>
      <PageHeader
        title="Dataset Catalog"
        subtitle="Browse 300 datasets across 6 pipeline layers. Select a dataset to inspect lineage or request access."
      />

      <div className="kpi-grid" aria-label="Catalog summary">
        <SpotlightCard className="kpi-card">
          <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Matching Datasets</div>
          <div className="tabular-nums" style={{ fontSize: '1.55rem', fontWeight: 700, marginTop: '0.2rem' }}>
            <CountUp to={data?.total ?? 300} />
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-success)', marginTop: '0.15rem' }}>
            6 layers · 573 lineage edges
          </div>
        </SpotlightCard>
        <SpotlightCard className="kpi-card">
          <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Active Filter</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>
            {sensitivity ? sensitivity.toUpperCase() : 'ALL LEVELS'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-muted-fg)', marginTop: '0.15rem' }}>
            {approvableOnly ? 'Approvable now only' : 'All owner teams'}
          </div>
        </SpotlightCard>
        <SpotlightCard className="kpi-card">
          <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)' }}>Page Window</div>
          <div className="tabular-nums" style={{ fontSize: '1.55rem', fontWeight: 700, marginTop: '0.2rem' }}>
            {data ? `${page + 1} / ${Math.max(1, Math.ceil(data.total / PAGE_SIZE))}` : '1 / 15'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-muted-fg)', marginTop: '0.15rem' }}>
            20 rows per page
          </div>
        </SpotlightCard>
      </div>

      <div
        className="panel"
        style={{
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <div style={{ flex: '1 1 240px' }}>
          <label
            htmlFor="dataset-search"
            style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem', marginBottom: '0.25rem' }}
          >
            Search datasets
          </label>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              aria-hidden
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-muted-fg)',
                pointerEvents: 'none',
              }}
            />
            <input
              id="dataset-search"
              type="search"
              className="input"
              style={{ paddingLeft: '2.1rem' }}
              placeholder="Name or description..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
        </div>

        <div style={{ flex: '0 1 190px', minWidth: '160px' }}>
          <label
            htmlFor="sensitivity-filter"
            style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem', marginBottom: '0.25rem' }}
          >
            Sensitivity
          </label>
          <select
            id="sensitivity-filter"
            className="select"
            value={sensitivity}
            onChange={(e) => {
              setSensitivity(e.target.value as Sensitivity | '');
              setPage(0);
            }}
          >
            <option value="">All levels</option>
            <option value="public">Public</option>
            <option value="internal">Internal</option>
            <option value="personal">Personal</option>
            <option value="restricted">Restricted</option>
          </select>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            minHeight: 44,
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.875rem',
            padding: '0 0.5rem',
            borderRadius: 'var(--radius-md)',
            border: approvableOnly
              ? '1px solid var(--color-accent)'
              : '1px solid var(--color-border-strong)',
            background: approvableOnly ? 'var(--color-info-bg)' : 'var(--color-card)',
          }}
        >
          <input
            type="checkbox"
            checked={approvableOnly}
            onChange={(e) => {
              setApprovableOnly(e.target.checked);
              setPage(0);
            }}
            style={{ width: 18, height: 18 }}
          />
          <span>Approvable now</span>
        </label>
      </div>

      {isLoading && (
        <div className="grid-cards" aria-busy="true" aria-label="Loading datasets">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card">
              <div className="skeleton" style={{ height: 22, width: '65%', marginBottom: 10 }} />
              <div className="skeleton" style={{ height: 14, width: '40%', marginBottom: 12 }} />
              <div className="skeleton" style={{ height: 40, width: '100%' }} />
            </div>
          ))}
        </div>
      )}

      {isError && (
        <div className="banner banner-danger" role="alert">
          <span>
            Failed to load datasets:{' '}
            {error instanceof Error ? error.message : 'Unknown error'}
          </span>
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <p style={{ margin: 0, fontWeight: 600 }}>No datasets match your filters.</p>
          <button
            type="button"
            className="btn"
            style={{ marginTop: '0.75rem' }}
            onClick={() => {
              setSearchInput('');
              setDebouncedQ('');
              setSensitivity('');
              setApprovableOnly(false);
              setPage(0);
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-muted-fg)', marginTop: 0 }} className="tabular-nums">
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data.total)} of{' '}
            {data.total} datasets
          </p>

          {/* Desktop DataTable */}
          <div className="desktop-only table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Layer</th>
                  <th>Sensitivity</th>
                  <th>Owner Team</th>
                  <th>Approver</th>
                  <th style={{ textAlign: 'right' }}>Rows</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((ds) => {
                  const approvable = ds.owner_team.some(
                    (m) => m === 'alice' || m === 'bob'
                  );
                  return (
                    <tr key={ds.id}>
                      <td>
                        <Link
                          to={`/datasets/${ds.id}`}
                          style={{ fontWeight: 600, textDecoration: 'none' }}
                        >
                          {ds.name}
                        </Link>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-muted-fg)' }}>
                          {ds.description}
                        </div>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{ds.layer}</td>
                      <td>
                        <SensitivityBadge sensitivity={ds.sensitivity} />
                      </td>
                      <td className="mono" style={{ fontSize: '0.8rem' }}>
                        {ds.owner_team.join(', ')}
                      </td>
                      <td>
                        {approvable ? (
                          <span className="badge badge-approved" style={{ fontSize: '0.68rem' }}>
                            <CheckCircle2 size={11} aria-hidden />
                            <span>Approvers available</span>
                          </span>
                        ) : (
                          <span className="badge badge-expired" style={{ fontSize: '0.68rem' }}>
                            <AlertCircle size={11} aria-hidden />
                            <span>Demo: no owner login</span>
                          </span>
                        )}
                      </td>
                      <td className="tabular-nums" style={{ textAlign: 'right' }}>
                        {ds.row_count_approx.toLocaleString()}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <Link to={`/datasets/${ds.id}`} className="btn btn-primary btn-sm">
                            Request
                          </Link>
                          <Link
                            to={`/lineage?focus=${ds.id}`}
                            className="btn btn-sm"
                            aria-label={`View lineage for ${ds.name}`}
                          >
                            <GitFork size={14} aria-hidden />
                            <span>Lineage</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="mobile-only">
            <div className="grid-cards">
              {data.items.map((ds) => {
                const approvable = ds.owner_team.some(
                  (m) => m === 'alice' || m === 'bob'
                );
                return (
                  <article
                    key={ds.id}
                    className="card"
                    style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <h2 style={{ margin: 0, fontSize: '1.02rem', wordBreak: 'break-word' }}>
                        <Link to={`/datasets/${ds.id}`} style={{ textDecoration: 'none' }}>
                          {ds.name}
                        </Link>
                      </h2>
                      <SensitivityBadge sensitivity={ds.sensitivity} />
                    </div>

                    <div style={{ fontSize: '0.8rem', color: 'var(--color-muted-fg)', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                      <span>
                        Layer: <strong>{ds.layer}</strong> · Owners:{' '}
                        <strong>{ds.owner_team.join(', ')}</strong>
                      </span>
                      {approvable ? (
                        <span className="badge badge-approved" style={{ fontSize: '0.68rem' }}>
                          Approvers available
                        </span>
                      ) : (
                        <span className="badge badge-expired" style={{ fontSize: '0.68rem' }}>
                          Demo: no owner login
                        </span>
                      )}
                    </div>

                    <p style={{ margin: 0, fontSize: '0.88rem' }}>{ds.description}</p>

                    <div style={{ marginTop: 'auto', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.25rem' }}>
                      <Link to={`/datasets/${ds.id}`} className="btn btn-primary" style={{ flex: 1 }}>
                        View / Request
                      </Link>
                      <Link to={`/lineage?focus=${ds.id}`} className="btn">
                        Lineage
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '1.25rem',
              gap: '0.5rem',
            }}
          >
            <button
              type="button"
              className="btn"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <span className="tabular-nums" style={{ fontSize: '0.88rem', color: 'var(--color-muted-fg)' }}>
              Page {page + 1} of {Math.max(1, totalPages)}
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
        </>
      )}
    </div>
  );
}
