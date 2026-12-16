import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import cytoscape, { Core } from 'cytoscape';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { GraphEdge, GraphNode, ImpactResponse, Layer } from '../api/types';
import { SensitivityBadge } from '../components/Badge';
import { PageHeader } from '../components/PageHeader';

const LAYERS: Layer[] = ['source', 'raw', 'clean', 'joined', 'mart', 'export'];
const COL_SPACING = 220;
const ROW_SPACING = 28;

const SENSITIVITY_COLORS: Record<string, string> = {
  public: '#15803d',
  internal: '#0369a1',
  personal: '#b45309',
  restricted: '#b91c1c',
};

/**
 * Orders nodes within each of the 6 layers using 2-pass barycenter heuristic
 * (left-to-right then right-to-left) to minimize edge crossings.
 */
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

  const byLayer = new Map<Layer, GraphNode[]>();
  for (const l of LAYERS) byLayer.set(l, []);
  for (const n of finalNodes) {
    byLayer.get(n.layer)?.push(n);
  }

  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  for (const e of finalEdges) {
    if (!children.has(e.source)) children.set(e.source, []);
    children.get(e.source)!.push(e.target);
    if (!parents.has(e.target)) parents.set(e.target, []);
    parents.get(e.target)!.push(e.source);
  }

  const orderIndex = new Map<string, number>();
  const refreshIndices = () => {
    for (const l of LAYERS) {
      const list = byLayer.get(l)!;
      list.forEach((n, idx) => orderIndex.set(n.id, idx));
    }
  };
  refreshIndices();

  const sortByBarycenter = (
    list: GraphNode[],
    neighborMap: Map<string, string[]>
  ) => {
    const scores = new Map<string, number>();
    list.forEach((n, idx) => {
      const nbrs = neighborMap.get(n.id) || [];
      const valid = nbrs
        .map((id) => orderIndex.get(id))
        .filter((v): v is number => v !== undefined);
      if (valid.length === 0) {
        scores.set(n.id, idx);
      } else {
        scores.set(
          n.id,
          valid.reduce((a, b) => a + b, 0) / valid.length
        );
      }
    });
    list.sort((a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0));
  };

  // Sweep left-to-right then right-to-left
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < LAYERS.length; i++) {
      sortByBarycenter(byLayer.get(LAYERS[i])!, parents);
      refreshIndices();
    }
    for (let i = LAYERS.length - 2; i >= 0; i--) {
      sortByBarycenter(byLayer.get(LAYERS[i])!, children);
      refreshIndices();
    }
  }

  const elements: cytoscape.ElementDefinition[] = [];
  LAYERS.forEach((layer, colIdx) => {
    const list = byLayer.get(layer) || [];
    const yOffset = ((list.length - 1) * ROW_SPACING) / 2;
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
          x: colIdx * COL_SPACING,
          y: rowIdx * ROW_SPACING - yOffset,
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

  return {
    elements,
    nodeCount: finalNodes.length,
    edgeCount: finalEdges.length,
    finalNodes,
  };
}

export function LineagePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus') || '';
  const [duplicateTo1000, setDuplicateTo1000] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [lastHighlightMs, setLastHighlightMs] = useState<number | null>(null);
  const [headerXs, setHeaderXs] = useState<number[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);

  const { data: graphData, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['graph'],
    queryFn: () => apiFetch<{ nodes: GraphNode[]; edges: GraphEdge[] }>('/graph'),
    staleTime: 60_000,
  });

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

  const updateLayerHeaders = (cy: Core) => {
    const panX = cy.pan().x;
    const zoom = cy.zoom();
    setHeaderXs(LAYERS.map((_, colIdx) => panX + colIdx * COL_SPACING * zoom));
  };

  const highlightNode = (cy: Core, nodeId: string, fitNeighborhood = true) => {
    const t0 = performance.now();
    const target = cy.getElementById(nodeId);
    if (target.empty()) return;

    const upstream = target.predecessors();
    const downstream = target.successors();
    const activeSet = target.union(upstream).union(downstream);

    cy.batch(() => {
      cy.elements()
        .removeClass('highlighted selected-node upstream downstream')
        .addClass('dimmed');
      upstream.removeClass('dimmed').addClass('highlighted upstream');
      downstream.removeClass('dimmed').addClass('highlighted downstream');
      target.removeClass('dimmed').addClass('highlighted selected-node');
    });

    if (fitNeighborhood) {
      const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
      cy.animate(
        { fit: { eles: activeSet, padding: 60 } },
        { duration: reducedMotion ? 0 : 250 }
      );
    }

    const elapsed = Number((performance.now() - t0).toFixed(2));
    setLastHighlightMs(elapsed);
  };

  useEffect(() => {
    if (!containerRef.current || !computed) return;

    const isLargeGraph = computed.nodeCount > 500;

    const cy = cytoscape({
      container: containerRef.current,
      elements: computed.elements,
      layout: { name: 'preset' },
      textureOnViewport: true,
      hideEdgesOnViewport: true,
      pixelRatio: 1,
      minZoom: 0.12,
      maxZoom: 3.0,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            width: 14,
            height: 14,
            label: '',
            'font-size': 10,
            'min-zoomed-font-size': 8,
            'text-valign': 'top',
            'text-margin-y': -4,
            color: '#0f172a',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'node.zoom-labels, node.highlighted, node.selected-node',
          style: {
            label: 'data(label)',
          },
        },
        {
          selector: 'edge',
          style: isLargeGraph
            ? {
                width: 0.9,
                'line-color': '#94a3b8',
                'target-arrow-shape': 'none',
                'curve-style': 'haystack',
                opacity: 0.18,
              }
            : {
                width: 1.1,
                'line-color': '#94a3b8',
                'target-arrow-color': '#94a3b8',
                'target-arrow-shape': 'triangle',
                'arrow-scale': 0.7,
                'curve-style': 'bezier',
                opacity: 0.25,
              },
        },
        {
          selector: 'edge.pan-hidden',
          style: {
            display: 'none',
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.12,
          },
        },
        {
          selector: 'node.upstream',
          style: {
            'background-color': '#0284c7',
            opacity: 1,
          },
        },
        {
          selector: 'edge.upstream',
          style: {
            'line-color': '#0284c7',
            'target-arrow-color': '#0284c7',
            width: 2,
            opacity: 0.9,
          },
        },
        {
          selector: 'node.downstream',
          style: {
            'background-color': '#d97706',
            opacity: 1,
          },
        },
        {
          selector: 'edge.downstream',
          style: {
            'line-color': '#d97706',
            'target-arrow-color': '#d97706',
            width: 2,
            opacity: 0.9,
          },
        },
        {
          selector: '.selected-node',
          style: {
            'border-width': 3.5,
            'border-color': '#0f172a',
            width: 20,
            height: 20,
            opacity: 1,
            'z-index': 10,
          },
        },
      ],
    });

    cy.fit(undefined, 40);
    updateLayerHeaders(cy);

    let labelsVisibleByZoom = cy.zoom() > 1.0;
    if (labelsVisibleByZoom) {
      cy.nodes().addClass('zoom-labels');
    }

    let panRestoreTimer: number | null = null;
    let edgesHiddenForPan = false;

    cy.on('pan zoom', () => {
      updateLayerHeaders(cy);
      if (isLargeGraph) {
        if (!edgesHiddenForPan) {
          edgesHiddenForPan = true;
          cy.edges().addClass('pan-hidden');
        }
        if (panRestoreTimer !== null) window.clearTimeout(panRestoreTimer);
        panRestoreTimer = window.setTimeout(() => {
          edgesHiddenForPan = false;
          cy.edges().removeClass('pan-hidden');
        }, 120);
      }
      const shouldShow = cy.zoom() > 1.0;
      if (shouldShow !== labelsVisibleByZoom) {
        labelsVisibleByZoom = shouldShow;
        cy.batch(() => {
          if (shouldShow) {
            cy.nodes().addClass('zoom-labels');
          } else {
            cy.nodes().removeClass('zoom-labels');
          }
        });
      }
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      setSearchParams({ focus: id });
      highlightNode(cy, id, true);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.batch(() => {
          cy.elements().removeClass(
            'dimmed highlighted selected-node upstream downstream'
          );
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
      <PageHeader
        title="Dataset Lineage & Impact"
        subtitle={
          (computed
            ? `${computed.nodeCount} nodes · ${computed.edgeCount} edges (barycenter-ordered across 6 layers)`
            : 'Loading graph...') +
          (lastHighlightMs !== null ? ` · Last highlight: ${lastHighlightMs}ms` : '')
        }
        actions={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minHeight: 44, cursor: 'pointer', paddingRight: '0.35rem' }}>
              <input
                type="checkbox"
                checked={duplicateTo1000}
                onChange={(e) => setDuplicateTo1000(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                Duplicate to 1000 nodes
              </span>
            </label>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom in"
              onClick={() => {
                if (!cyRef.current) return;
                cyRef.current.zoom(cyRef.current.zoom() * 1.25);
              }}
            >
              <ZoomIn size={15} aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom out"
              onClick={() => {
                if (!cyRef.current) return;
                cyRef.current.zoom(cyRef.current.zoom() * 0.8);
              }}
            >
              <ZoomOut size={15} aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (!cyRef.current) return;
                cyRef.current.batch(() => {
                  cyRef.current!.elements().removeClass(
                    'dimmed highlighted selected-node upstream downstream'
                  );
                });
                setSearchParams({});
                cyRef.current.fit(undefined, 40);
                updateLayerHeaders(cyRef.current);
              }}
            >
              <Maximize2 size={14} aria-hidden />
              <span>Reset View</span>
            </button>
          </div>
        }
      />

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
          {/* Search & keyboard-accessible node selector + Legend */}
          <div className="card" style={{ padding: '0.75rem' }}>
            <label htmlFor="lineage-search" style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Search &amp; focus dataset (keyboard accessible)
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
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

            <div
              aria-label="Lineage legend"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.85rem',
                fontSize: '0.78rem',
                color: 'var(--text-muted)',
                alignItems: 'center',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: 11, height: 11, borderRadius: '50%', border: '2.5px solid #0f172a', display: 'inline-block' }} />
                Focused
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#0284c7', display: 'inline-block' }} />
                Upstream
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
                Downstream
              </span>
              <span style={{ color: 'var(--border)' }}>|</span>
              {Object.entries(SENSITIVITY_COLORS).map(([sens, col]) => (
                <span key={sens} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: col, display: 'inline-block' }} />
                  {sens}
                </span>
              ))}
            </div>
          </div>

          <div
            style={{
              height: 'calc(100vh - 260px)',
              minHeight: '600px',
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Layer column headers synchronized with Cytoscape pan/zoom */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 28,
                background: 'rgba(248, 250, 252, 0.92)',
                borderBottom: '1px solid var(--border)',
                zIndex: 5,
                pointerEvents: 'none',
              }}
            >
              {LAYERS.map((layer, idx) => (
                <span
                  key={layer}
                  style={{
                    position: 'absolute',
                    left: headerXs[idx] ?? idx * 140 + 40,
                    top: 5,
                    transform: 'translateX(-50%)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {layer}
                </span>
              ))}
            </div>

            <div
              ref={containerRef}
              data-testid="lineage-canvas"
              style={{ width: '100%', height: '100%' }}
            >
              {isLoading && (
                <div style={{ padding: '3rem', textAlign: 'center' }}>
                  Loading 300-node lineage canvas...
                </div>
              )}
            </div>
          </div>
        </div>

        <aside className="card" aria-label="Dataset details and downstream impact">
          <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>Impact &amp; Details</h2>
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
