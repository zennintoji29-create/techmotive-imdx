import { test, expect } from '@playwright/test';

test('lineage canvas perf at 300 vs 1000 nodes', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#login-username', 'auditor');
  await page.fill('#login-password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/audit');

  await page.goto('/lineage');
  await page.waitForFunction(() => Boolean((window as unknown as { __imdxCy?: unknown }).__imdxCy));

  const measurePerf = async () => {
    return page.evaluate(async () => {
      const cy = (window as unknown as { __imdxCy: {
        nodes: () => { length: number; first: () => { id: () => string; predecessors: () => unknown; successors: () => unknown; union: (x: unknown) => { removeClass: (c: string) => { addClass: (c: string) => void } } } };
        elements: () => { removeClass: (c: string) => { addClass: (c: string) => void } };
        batch: (fn: () => void) => void;
        panBy: (p: { x: number; y: number }) => void;
      } }).__imdxCy;

      const nodeCount = cy.nodes().length;

      // Measure highlight latency
      const t0 = performance.now();
      const target = cy.nodes().first();
      const upstream = target.predecessors();
      const downstream = target.successors();
      const activeSet = (target as unknown as { union: (x: unknown) => { union: (y: unknown) => { removeClass: (c: string) => { addClass: (c: string) => void } } } }).union(upstream).union(downstream);
      cy.batch(() => {
        cy.elements().removeClass('highlighted selected-node').addClass('dimmed');
        activeSet.removeClass('dimmed').addClass('highlighted');
      });
      const highlightMs = Number((performance.now() - t0).toFixed(2));

      // Measure pan frame times across 20 animation frames
      const frameDeltas: number[] = [];
      let prev = performance.now();
      for (let i = 0; i < 20; i++) {
        await new Promise<void>((resolve) => {
          requestAnimationFrame((now) => {
            cy.panBy({ x: 8, y: 4 });
            frameDeltas.push(now - prev);
            prev = now;
            resolve();
          });
        });
      }
      const avgFrameMs = Number(
        (frameDeltas.reduce((a, b) => a + b, 0) / frameDeltas.length).toFixed(2)
      );
      const fps = Number((1000 / Math.max(1, avgFrameMs)).toFixed(1));
      return { nodeCount, highlightMs, avgFrameMs, fps };
    });
  };

  const perf300 = await measurePerf();
  expect(perf300.nodeCount).toBe(300);

  // Toggle Duplicate to 1000 nodes
  await page.getByLabel('Duplicate to 1000 nodes').check();
  await page.waitForFunction(
    () => (window as unknown as { __imdxCy?: { nodes: () => { length: number } } }).__imdxCy?.nodes().length === 1000
  );

  const perf1000 = await measurePerf();
  expect(perf1000.nodeCount).toBe(1000);

  console.log('PERF_300:', JSON.stringify(perf300));
  console.log('PERF_1000:', JSON.stringify(perf1000));
});
