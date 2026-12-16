import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { AccessRequest, BulkItemResult } from '../api/types';
import { SensitivityBadge, StatusBadge } from '../components/Badge';
import { PageHeader } from '../components/PageHeader';
import { useSse } from '../context/SseContext';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'just now';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export function InboxPage() {
  const queryClient = useQueryClient();
  const { announce } = useSse();
  const [tab, setTab] = useState<'pending' | 'approved'>('pending');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [capWarning, setCapWarning] = useState('');

  const [bulkReason, setBulkReason] = useState('');
  const [bulkDays, setBulkDays] = useState('');
  const [bulkSummary, setBulkSummary] = useState<BulkItemResult[] | null>(null);
  const summaryDialogRef = useRef<HTMLDialogElement>(null);

  const [rowDays, setRowDays] = useState<Record<number, string>>({});
  const [rowReason, setRowReason] = useState<Record<number, string>>({});
  const [rowError, setRowError] = useState<Record<number, string>>({});
  const [conflictBanner, setConflictBanner] = useState<string>('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['requests', 'inbox', tab],
    queryFn: () => apiFetch<{ items: AccessRequest[] }>(`/requests?status=${tab}`),
  });

  const singleMutation = useMutation({
    mutationFn: (vars: {
      id: number;
      action: 'approve' | 'deny' | 'revoke';
      reason?: string;
      granted_days?: number;
    }) =>
      apiFetch(`/requests/${vars.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          action: vars.action,
          reason: vars.reason,
          granted_days: vars.granted_days,
        }),
      }),
    onSuccess: (_data, vars) => {
      setRowError((prev) => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
    },
    onError: (err, vars) => {
      if (err instanceof ApiError && err.status === 409) {
        const actedBy = (err.rawBody.acted_by as string) || 'Another owner';
        const action = (err.rawBody.action as string) || 'acted on';
        const actedAt = err.rawBody.acted_at as string | null;
        const msg = `${actedBy} already ${action} this ${formatRelativeTime(actedAt)}.`;
        setConflictBanner(msg);
        setRowError((prev) => ({
          ...prev,
          [vars.id]: msg,
        }));
        queryClient.invalidateQueries({ queryKey: ['requests'] });
      } else {
        setRowError((prev) => ({
          ...prev,
          [vars.id]: err instanceof Error ? err.message : 'Action failed.',
        }));
      }
    },
  });

  const bulkMutation = useMutation({
    mutationFn: async (vars: {
      ids: number[];
      action: 'approve' | 'deny';
      reason: string;
      granted_days?: number;
    }) => {
      return apiFetch<{ results: BulkItemResult[] }>('/requests/bulk', {
        method: 'POST',
        body: JSON.stringify(vars),
      });
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: ['requests', 'inbox', 'pending'] });
      const previous = queryClient.getQueryData<{ items: AccessRequest[] }>([
        'requests',
        'inbox',
        'pending',
      ]);
      if (previous) {
        queryClient.setQueryData<{ items: AccessRequest[] }>(
          ['requests', 'inbox', 'pending'],
          {
            items: previous.items.filter((item) => !vars.ids.includes(item.id)),
          }
        );
      }
      return { previous };
    },
    onSuccess: (res, _vars, context) => {
      const failedIds = new Set(
        res.results.filter((r) => r.status !== 'ok').map((r) => r.id)
      );
      if (context?.previous && failedIds.size > 0) {
        const rolledBack = context.previous.items.filter((item) =>
          failedIds.has(item.id)
        );
        queryClient.setQueryData<{ items: AccessRequest[] }>(
          ['requests', 'inbox', 'pending'],
          (curr) => ({
            items: [...rolledBack, ...(curr?.items || [])],
          })
        );
      }
      setSelectedIds([]);
      setBulkSummary(res.results);
      summaryDialogRef.current?.showModal();
      queryClient.invalidateQueries({ queryKey: ['requests'] });
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          ['requests', 'inbox', 'pending'],
          context.previous
        );
      }
    },
  });

  const toggleSelect = (id: number) => {
    setCapWarning('');
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 50) {
        const msg = 'Maximum 50 requests per batch.';
        setCapWarning(msg);
        announce(msg);
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleBulk = (action: 'approve' | 'deny') => {
    if (selectedIds.length === 0 || !bulkReason.trim()) return;
    const gd = bulkDays.trim() ? Number(bulkDays) : undefined;
    bulkMutation.mutate({
      ids: selectedIds,
      action,
      reason: bulkReason.trim(),
      granted_days: gd,
    });
  };

  const items = data?.items || [];

  return (
    <div>
      <PageHeader
        title="Owner Approval Inbox"
        subtitle="Review and act on access requests for datasets owned by your team."
        actions={
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className={`btn ${tab === 'pending' ? 'btn-primary' : ''}`}
              onClick={() => {
                setTab('pending');
                setSelectedIds([]);
              }}
            >
              Pending
            </button>
            <button
              type="button"
              className={`btn ${tab === 'approved' ? 'btn-primary' : ''}`}
              onClick={() => {
                setTab('approved');
                setSelectedIds([]);
              }}
            >
              Active Approved
            </button>
          </div>
        }
      />

      {conflictBanner && (
        <div
          className="banner banner-danger"
          role="alert"
          data-testid="conflict-banner"
          style={{ marginBottom: '1rem' }}
        >
          <span>{conflictBanner}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setConflictBanner('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {tab === 'pending' && selectedIds.length > 0 && (
        <div
          className="panel"
          style={{
            marginBottom: '1rem',
            borderColor: 'var(--color-accent)',
            position: 'sticky',
            top: 64,
            zIndex: 'var(--z-sticky)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: '0.5rem' }} className="tabular-nums">
            {selectedIds.length} selected (max 50 per batch)
          </div>
          {capWarning && (
            <p role="alert" style={{ color: 'var(--color-warning)', margin: '0 0 0.5rem', fontSize: '0.88rem', fontWeight: 600 }}>
              {capWarning}
            </p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
            <div style={{ flex: '1 1 240px' }}>
              <label htmlFor="bulk-reason" style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem' }}>
                Reason (required)
              </label>
              <input
                id="bulk-reason"
                className="input"
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                placeholder="Reason for bulk decision..."
              />
            </div>
            <div style={{ width: 150 }}>
              <label htmlFor="bulk-days" style={{ display: 'block', fontWeight: 600, fontSize: '0.84rem' }}>
                Granted days (opt)
              </label>
              <input
                id="bulk-days"
                type="number"
                min={1}
                max={90}
                className="input"
                value={bulkDays}
                onChange={(e) => setBulkDays(e.target.value)}
                placeholder="Cap per req"
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!bulkReason.trim() || bulkMutation.isPending}
                onClick={() => handleBulk('approve')}
              >
                <Check size={15} aria-hidden />
                <span>Bulk Approve</span>
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={!bulkReason.trim() || bulkMutation.isPending}
                onClick={() => handleBulk('deny')}
              >
                <X size={15} aria-hidden />
                <span>Bulk Deny</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="card" aria-busy="true">
          <div className="skeleton" style={{ height: 24, width: '50%', marginBottom: 12 }} />
          <div className="skeleton" style={{ height: 80, width: '100%' }} />
        </div>
      )}

      {isError && (
        <div className="banner banner-danger" role="alert">
          <span>{error instanceof Error ? error.message : 'Failed to load inbox.'}</span>
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && items.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <p style={{ margin: 0 }}>No {tab} requests for your team&apos;s datasets.</p>
        </div>
      )}

      {!isLoading && !isError && items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {items.map((req) => {
            const isSelected = selectedIds.includes(req.id);
            const daysVal = rowDays[req.id] ?? String(req.requested_days);
            const reasonVal = rowReason[req.id] ?? '';
            const errMsg = rowError[req.id];

            return (
              <article
                key={req.id}
                className="card"
                style={{
                  borderColor: isSelected ? 'var(--color-accent)' : 'var(--color-border)',
                }}
              >
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  {tab === 'pending' && (
                    <input
                      type="checkbox"
                      aria-label={`Select request ${req.id} for ${req.dataset_name}`}
                      checked={isSelected}
                      onChange={() => toggleSelect(req.id)}
                      style={{ width: 22, height: 22, marginTop: 4, cursor: 'pointer' }}
                    />
                  )}

                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <h2 style={{ margin: 0, fontSize: '1.02rem' }}>
                          {req.dataset_name || req.dataset_id}
                        </h2>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-muted-fg)', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', marginTop: '0.2rem' }} className="tabular-nums">
                          <span>
                            Requester: <strong>{req.requester_name}</strong> · Requested:{' '}
                            <strong>{req.requested_days} days</strong>
                          </span>
                          {req.dataset_sensitivity && (
                            <SensitivityBadge sensitivity={req.dataset_sensitivity} />
                          )}
                        </div>
                      </div>
                      <StatusBadge status={req.status} />
                    </div>

                    <p style={{ margin: '0.5rem 0', fontSize: '0.9rem' }}>{req.purpose}</p>

                    {errMsg && (
                      <div className="banner banner-danger" role="alert" style={{ marginBottom: '0.5rem' }}>
                        {errMsg}
                      </div>
                    )}

                    {tab === 'pending' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginTop: '0.5rem' }}>
                        <label className="sr-only" htmlFor={`days-${req.id}`}>
                          Grant days for request {req.id}
                        </label>
                        <input
                          id={`days-${req.id}`}
                          type="number"
                          min={1}
                          max={req.requested_days}
                          className="input"
                          style={{ width: 90 }}
                          value={daysVal}
                          onChange={(e) =>
                            setRowDays((p) => ({ ...p, [req.id]: e.target.value }))
                          }
                          title={`Granted days (1..${req.requested_days})`}
                        />
                        <label className="sr-only" htmlFor={`reason-${req.id}`}>
                          Reason for request {req.id}
                        </label>
                        <input
                          id={`reason-${req.id}`}
                          className="input"
                          style={{ flex: '1 1 200px' }}
                          value={reasonVal}
                          onChange={(e) =>
                            setRowReason((p) => ({ ...p, [req.id]: e.target.value }))
                          }
                          placeholder="Reason (required for deny)..."
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={singleMutation.isPending}
                          onClick={() =>
                            singleMutation.mutate({
                              id: req.id,
                              action: 'approve',
                              granted_days: Number(daysVal) || req.requested_days,
                              reason: reasonVal.trim() || 'Approved',
                            })
                          }
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={singleMutation.isPending}
                          onClick={() => {
                            if (!reasonVal.trim()) {
                              setRowError((p) => ({
                                ...p,
                                [req.id]: 'Please enter a reason before denying.',
                              }));
                              return;
                            }
                            singleMutation.mutate({
                              id: req.id,
                              action: 'deny',
                              reason: reasonVal.trim(),
                            });
                          }}
                        >
                          Deny
                        </button>
                      </div>
                    )}

                    {tab === 'approved' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginTop: '0.5rem' }}>
                        <input
                          className="input"
                          style={{ flex: '1 1 200px' }}
                          value={reasonVal}
                          onChange={(e) =>
                            setRowReason((p) => ({ ...p, [req.id]: e.target.value }))
                          }
                          placeholder="Revocation reason..."
                        />
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={singleMutation.isPending}
                          onClick={() => {
                            if (!reasonVal.trim()) {
                              setRowError((p) => ({
                                ...p,
                                [req.id]: 'Please enter a reason before revoking.',
                              }));
                              return;
                            }
                            singleMutation.mutate({
                              id: req.id,
                              action: 'revoke',
                              reason: reasonVal.trim(),
                            });
                          }}
                        >
                          Revoke Access
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <dialog
        ref={summaryDialogRef}
        className="modal"
        aria-labelledby="bulk-summary-title"
      >
        <h2 id="bulk-summary-title" style={{ marginTop: 0 }}>
          Bulk Action Summary
        </h2>
        {bulkSummary && (
          <>
            <p style={{ fontWeight: 600 }} className="tabular-nums">
              {bulkSummary.filter((r) => r.status === 'ok').length} succeeded,{' '}
              {bulkSummary.filter((r) => r.status !== 'ok').length} failed
            </p>
            <ul style={{ paddingLeft: '1.2rem', maxHeight: 280, overflowY: 'auto' }}>
              {bulkSummary.map((r) => (
                <li key={r.id} style={{ marginBottom: '0.4rem' }}>
                  <strong>{r.dataset_name}</strong> (#{r.id}):{' '}
                  {r.status === 'ok' ? (
                    <span style={{ color: 'var(--color-success)' }}>
                      OK{r.granted_days ? ` (${r.granted_days}d${r.clamped ? ', clamped' : ''})` : ''}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--color-destructive)' }}>
                      {r.status.toUpperCase()} —{' '}
                      {r.conflict?.acted_by
                        ? `already ${r.conflict.action} by ${r.conflict.acted_by} (${formatRelativeTime(r.conflict.acted_at)})`
                        : r.message}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => summaryDialogRef.current?.close()}
          >
            Close
          </button>
        </div>
      </dialog>
    </div>
  );
}
