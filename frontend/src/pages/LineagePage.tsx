import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import cytoscape, { Core } from 'cytoscape';
import { apiFetch } from '../api/client';
import { GraphEdge, GraphNode, ImpactResponse, Layer } from '../api/types';

const LAYERS: Layer[] = ['source', 'raw', 'clean', 'joined', 'mart', 'export'];

const SENSITIVITY_COLORS: Record<string, string> = {
  public: '#15803d',
  internal: '#0369a1',
  personal: '#b45309',
  restricted: '#b91c1c',
};

function computeLayeredElements(
  nodes: GraphNode[],
  edges: GraphEdge[],
  duplicateTo1000: boolean
) {
  let finalNodes = nodes;
  let finalEdges = edges;

  if (duplicateTo1000 && nodes.length > 0) {
    const expandedNodes: GraphNode[] = [...nodes];
    const expandedEdges: GraphEdge[] = [...edges];
    let copyIdx = 1;
    while (expandedNodes.length < 1000) {
      const suffix = `_c${copyIdx}`;
      for (const n of nodes) {
        if (expandedNodes.length >= 1000) break;
        expandedNodes.push({
          ...n,
          id: `${n.id}${suffix}`,
          name: `${n.name}${suffix}`,
        });
      }
      for (const e of edges) {
        const sId = `${e.source}${suffix}`;
        const tId = `${e.target}${suffix}`;
        if (
          expandedNodes.some((x) => x.id === sId) &&
          expandedNodes.some((x) => x.id === tId)
        ) {
          expandedEdges.push({ source: sId, target: tId });
        }
      }
      copyIdx++;
    }
    finalNodes = expandedNodes;
    finalEdges = expandedEdges;
  }

  const byLayer = new Map<string, GraphNode[]>();
  for (const l of LAYERS) byLayer.set(l, []);
  for (const n of finalNodes) {
    const arr = byLayer.get(n.layer) || [];
    arr.push(n);
    byLayer.set(n.layer, arr);
  }

  const elements: cytoscape.ElementDefinition[] = [];
  LAYERS.forEach((layer, colIdx) => {
    const list = byLayer.get(layer) || [];
    list.forEach((node, rowIdx) => {
      elements.push({
        group: 'nodes',
        data: {
          id: node.id,
          label: node.name,
          layer: node.layer,
          sensitivity: node.sensitivity,
          owner_team: node.owner_team,
          color: SENSITIVITY_COLORS[node.sensitivity] || '#475569',
        },
        position: {
          x: colIdx * 360,
          y: rowIdx * 54,
        },
      });
    });
  });

  finalEdges.forEach((edge, idx) => {
    elements.push({
      group: 'edges',
      data: {
        id: `e_${idx}_${edge.source}_${edge.target}`,
        source: edge.source,
        target: edge.target,
      },
    });
  });

  return { elements, nodeCount: finalNodes.length, edgeCount: finalEdges.length, finalNodes };
}

export function LineagePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus') || '';
  const [duplicateTo1000, setDuplicateTo1000] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [lastHighlightMs, setLastHighlightMs] = useState<number | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);

  const { data: graphData, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['graph'],
    queryFn: () => apiFetch<{ nodes: GraphNode[]; edges: GraphEdge[] }>('/graph'),
    staleTime: 60_000,
  });

  // Strip any _cN suffix when querying backend /impact for duplicated dev nodes
  const realFocusId = focusId.replace(/_c\d+$/, '');

  const {
    data: impactData,
    isLoading: impactLoading,
    isError: impactError,
  } = useQuery({
    queryKey: ['impact', realFocusId],
    queryFn: () => apiFetch<ImpactResponse>(`/datasets/${realFocusId}/impact`),
    enabled: Boolean(realFocusId),
  });

  const computed = useMemo(() => {
    if (!graphData) return null;
    return computeLayeredElements(graphData.nodes, graphData.edges, duplicateTo1000);
  }, [graphData, duplicateTo1000]);

  const highlightNode = (cy: Core, nodeId: string, animateCenter = false) => {
    const t0 = performance.now();
    const target = cy.getElementById(nodeId);
    if (target.empty()) return;

    const upstream = target.predecessors();
    const downstream = target.successors();
    const activeSet = target.union(upstream).union(downstream);

    cy.batch(() => {
      cy.elements().removeClass('highlighted selected-node').addClass('dimmed');
      activeSet.removeClass('dimmed').addClass('highlighted');
      target.addClass('selected-node');
    });

    if (animateCenter) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      cy.animate(
        { center: { eles: target }, zoom: 0.95 },
        { duration: reducedMotion ? 0 : 250 }
      );
    }

    const elapsed = Number((performance.now() - t0).toFixed(2));
    setLastHighlightMs(elapsed);
  };

  useEffect(() => {
    if (!containerRef.current || !computed) return;

    const cy = cytoscape({
      container: containerRef.current,
      elements: computed.elements,
      layout: { name: 'preset' },
      textureOnViewport: true,
      hideEdgesOnViewport: true,
      pixelRatio: 1,
      minZoom: 0.12,
      maxZoom: 2.5,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            width: 24,
            height: 24,
            label: 'data(label)',
            'font-size': 11,
            'min-zoomed-font-size': 8,
            'text-valign': 'top',
            'text-margin-y': -4,
            color: '#0f172a',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.4,
            'line-color': '#94a3b8',
            'target-arrow-color': '#94a3b8',
            'target-arrow-shape': 'triangle',
            'curve-style': 'straight',
            opacity: 0.65,
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.12,
          },
        },
        {
          selector: '.highlighted',
          style: {
            opacity: 1,
          },
        },
        {
          selector: 'edge.highlighted',
          style: {
            'line-color': '#1d4ed8',
            'target-arrow-color': '#1d4ed8',
            width: 2.2,
          },
        },
        {
          selector: '.selected-node',
          style: {
            'border-width': 3,
            'border-color': '#0f172a',
            width: 32,
            height: 32,
          },
        },
      ],
    });

    cy.fit(undefined, 30);

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      setSearchParams({ focus: id });
      highlightNode(cy, id, false);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.batch(() => {
          cy.elements().removeClass('dimmed highlighted selected-node');
        });
        setSearchParams({});
      }
    });

    cyRef.current = cy;
    (window as unknown as { __imdxCy?: Core }).__imdxCy = cy;

    if (focusId) {
      highlightNode(cy, focusId, true);
    }

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [computed]);

  useEffect(() => {
    if (cyRef.current && focusId) {
      highlightNode(cyRef.current, focusId, true);
    }
  }, [focusId]);

  const filteredAccessibleNodes = useMemo(() => {
    if (!computed) return [];
    const q = searchTerm.trim().toLowerCase();
    const list = q
      ? computed.finalNodes.filter(
          (n) => n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)
        )
      : computed.finalNodes;
    return list.slice(0, 40);
  }, [computed, searchTerm]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Dataset Lineage & Impact</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            {computed
              ? `${computed.nodeCount} nodes · ${computed.edgeCount} edges (left-to-right by layer)`
              : 'Loading graph...'}
            {lastHighlightMs !== null && ` · Last highlight: ${lastHighlightMs}ms`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: 44, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={duplicateTo1000}
              onChange={(e) => setDuplicateTo1000(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
              Duplicate to 1000 nodes
            </span>
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => cyRef.current?.fit(undefined, 30)}
          >
            Reset View
          </button>
        </div>
      </div>

      {isError && (
        <div className="banner banner-danger" role="alert">
          <span>{error instanceof Error ? error.message : 'Failed to load lineage graph.'}</span>
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 340px',
          gap: '1rem',
          alignItems: 'start',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {/* Search & keyboard-accessible node selector */}
          <div className="card" style={{ padding: '0.75rem' }}>
            <label htmlFor="lineage-search" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Search & focus dataset (keyboard accessible)
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                id="lineage-search"
                type="search"
                className="input"
                style={{ flex: '1 1 200px' }}
                placeholder="Filter by dataset name or ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <select
                aria-label="Select dataset to focus"
                className="select"
                style={{ flex: '1 1 220px' }}
                value={focusId}
                onChange={(e) => {
                  if (e.target.value) setSearchParams({ focus: e.target.value });
                }}
              >
                <option value="">Choose a dataset ({filteredAccessibleNodes.length} shown)...</option>
                {filteredAccessibleNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.layer} · {n.sensitivity})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            ref={containerRef}
            data-testid="lineage-canvas"
            style={{
              height: '560px',
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              position: 'relative',
            }}
          >
            {isLoading && (
              <div style={{ padding: '2rem', textAlign: 'center' }}>
                Loading 300-node lineage canvas...
              </div>
            )}
          </div>
        </div>

        <aside className="card" aria-label="Dataset details and downstream impact">
          <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>Impact & Details</h2>
          {!realFocusId && (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Click any node on the canvas or select one from the dropdown to inspect upstream/downstream lineage and active access grants.
            </p>
          )}

          {realFocusId && impactLoading && (
            <div aria-busy="true">
              <div className="skeleton" style={{ height: 22, width: '70%', marginBottom: 10 }} />
              <div className="skeleton" style={{ height: 60, width: '100%' }} />
            </div>
          )}

          {realFocusId && impactError && (
            <p role="alert" style={{ color: 'var(--danger)' }}>
              Could not load impact data.
            </p>
          )}

          {realFocusId && impactData && (
            <div>
              <div style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong style={{ wordBreak: 'break-word' }}>{impactData.dataset.name}</strong>
                  <span className={`badge badge-${impactData.dataset.sensitivity}`}>
                    {impactData.dataset.sensitivity}
                  </span>
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  Layer: <strong>{impactData.dataset.layer}</strong> · Owners:{' '}
                  <strong>{impactData.dataset.owner_team.join(', ')}</strong>
                </div>
                <Link
                  to={`/datasets/${impactData.dataset.id}`}
                  className="btn btn-primary"
                  style={{ marginTop: '0.6rem', width: '100%' }}
                >
                  Open Dataset Page
                </Link>
              </div>

              <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '0.75rem 0' }} />

              <h3 style={{ fontSize: '0.95rem', margin: '0 0 0.4rem' }}>
                Transitive Downstream ({impactData.downstream.length})
              </h3>
              {impactData.downstream.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
                  No downstream datasets.
                </p>
              ) : (
                <ul style={{ paddingLeft: '1.1rem', maxHeight: 160, overflowY: 'auto', fontSize: '0.85rem', marginTop: 0 }}>
                  {impactData.downstream.map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        style={{
                          background: 'none',
                          border: 0,
                          color: 'var(--primary)',
                          cursor: 'pointer',
                          padding: 0,
                          textAlign: 'left',
                          font: 'inherit',
                        }}
                        onClick={() => setSearchParams({ focus: d.id })}
                      >
                        {d.name}
                      </button>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        (depth {d.min_depth}, {d.sensitivity})
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <h3 style={{ fontSize: '0.95rem', margin: '0.75rem 0 0.4rem' }}>
                Active Approved Grants ({impactData.active_requests.length})
              </h3>
              {impactData.active_requests.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
                  No active approved access requests on this dataset or its downstream.
                </p>
              ) : (
                <ul style={{ paddingLeft: '1.1rem', maxHeight: 160, overflowY: 'auto', fontSize: '0.85rem', marginTop: 0 }}>
                  {impactData.active_requests.map((r) => (
                    <li key={r.id}>
                      <strong>{r.requester_name}</strong> on {r.dataset_name} ({r.granted_days}d)
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
