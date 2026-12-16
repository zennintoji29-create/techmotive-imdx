import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client';
import { Dataset, Sensitivity } from '../api/types';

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
      <div style={{ marginBottom: '1rem' }}>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.5rem' }}>
          Dataset Catalog
        </h1>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>
          Browse 300 datasets across 6 pipeline layers. Select a dataset to inspect details or request access.
        </p>
      </div>

      <div
        className="card"
        style={{
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'end',
        }}
      >
        <div style={{ flex: '1 1 220px' }}>
          <label
            htmlFor="dataset-search"
            style={{ display: 'block', fontWeight: 600, marginBottom: '0.25rem' }}
          >
            Search datasets
          </label>
          <input
            id="dataset-search"
            type="search"
            className="input"
            placeholder="Name or description..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <div style={{ flex: '0 1 190px', minWidth: '160px' }}>
          <label
            htmlFor="sensitivity-filter"
            style={{ display: 'block', fontWeight: 600, marginBottom: '0.25rem' }}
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

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minHeight: 44, cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}>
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
              setPage(0);
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data.total)} of{' '}
            {data.total} datasets
          </p>

          <div className="grid-cards">
            {data.items.map((ds) => (
              <article key={ds.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <h2 style={{ margin: 0, fontSize: '1.05rem', wordBreak: 'break-word' }}>
                    <Link to={`/datasets/${ds.id}`} style={{ textDecoration: 'none' }}>
                      {ds.name}
                    </Link>
                  </h2>
                  <span className={`badge badge-${ds.sensitivity}`}>
                    {ds.sensitivity}
                  </span>
                </div>

                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                  <span>
                    Layer: <strong>{ds.layer}</strong> · Owners:{' '}
                    <strong>{ds.owner_team.join(', ')}</strong>
                  </span>
                  {ds.owner_team.some((m) => m === 'alice' || m === 'bob') ? (
                    <span className="badge badge-approved" style={{ fontSize: '0.68rem' }}>
                      Approvers available
                    </span>
                  ) : (
                    <span className="badge badge-expired" style={{ fontSize: '0.68rem' }}>
                      Demo: no owner login
                    </span>
                  )}
                </div>

                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text)' }}>
                  {ds.description}
                </p>

                <div style={{ marginTop: 'auto', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.25rem' }}>
                  <Link to={`/datasets/${ds.id}`} className="btn btn-primary" style={{ flex: 1 }}>
                    View / Request
                  </Link>
                  <Link to={`/lineage?focus=${ds.id}`} className="btn">
                    Lineage
                  </Link>
                </div>
              </article>
            ))}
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
            <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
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
