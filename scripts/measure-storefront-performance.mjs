import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.CJ_PLAYWRIGHT_MODULE || "playwright-core");
const origin = process.env.CJ_ORIGIN || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CJ_BROWSER_EXECUTABLE || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 204800, uploadThroughput: 84375, connectionType: "cellular4g" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    window.__cjMetrics = { lcp: 0, cls: 0, paint: {}, longTasks: [] };
    new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__cjMetrics.lcp = entry.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cjMetrics.cls += entry.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__cjMetrics.paint[entry.name] = entry.startTime; }).observe({ type: "paint", buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__cjMetrics.longTasks.push({ start: entry.startTime, duration: entry.duration }); }).observe({ type: "longtask", buffered: true });
  });
  await page.goto(origin, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForFunction(() => window.__cjMetrics.lcp > 0);
  await page.waitForTimeout(1500);
  const metrics = await page.evaluate(() => {
    const m = window.__cjMetrics;
    const navigation = performance.getEntriesByType("navigation")[0];
    const fcp = m.paint["first-contentful-paint"] || 0;
    return {
      firstContentfulPaintMs: Math.round(fcp), largestContentfulPaintMs: Math.round(m.lcp), cumulativeLayoutShift: m.cls,
      observedStartupBlockingMs: Math.round(m.longTasks.filter(task => task.start >= fcp).reduce((total, task) => total + Math.max(0, task.duration - 50), 0)),
      observationWindowMs: Math.round(performance.now()), documentResponseMs: Math.round(navigation.responseStart),
      resources: performance.getEntriesByType("resource").map(resource => ({ path: new URL(resource.name).pathname, transferBytes: resource.transferSize, durationMs: Math.round(resource.duration) })),
    };
  });
  const report = {
    method: "A single local Chromium navigation measured with PerformanceObserver and CDP throttling. This is not a Lighthouse score or field CWV.",
    timestamp: new Date().toISOString(), origin, viewport: "412x823 @1.75x",
    conditions: { latencyMs: 150, downloadMbps: 1.6384, cpuSlowdown: 4, browserCacheDisabled: true },
    ...metrics,
  };
  const output = path.resolve("artifacts/cullen-redesign");
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "performance-measurements.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, resources: { count: metrics.resources.length, totalTransferBytes: metrics.resources.reduce((total, resource) => total + resource.transferBytes, 0) } }, null, 2));
} finally {
  await browser.close();
}
