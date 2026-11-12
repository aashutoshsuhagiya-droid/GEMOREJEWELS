import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const origin = process.env.CJ_ORIGIN || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
assert.ok(process.env.CJ_LIGHTHOUSE_MODULE, "Set CJ_LIGHTHOUSE_MODULE to the installed Chrome DevTools MCP third_party/index.js.");
const { puppeteer, lighthouseNavigation, generateReport } = await import(pathToFileURL(process.env.CJ_LIGHTHOUSE_MODULE));
const browser = await puppeteer.launch({ headless: true, executablePath: process.env.CJ_BROWSER_EXECUTABLE || undefined, args: ["--no-sandbox"] });
const output = path.resolve("artifacts/cullen-redesign");
await mkdir(output, { recursive: true });
try {
  const page = await browser.newPage();
  await page.goto(origin, { waitUntil: "networkidle0" });
  const result = await lighthouseNavigation(page, origin, { flags: {
    // The bundled runner intentionally excludes FCP/LCP/TBT/SI. A performance
    // category would misleadingly score only CLS, so do not request it.
    onlyCategories: ["accessibility", "best-practices", "seo"],
    formFactor: "mobile",
    screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
    emulatedUserAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36",
    maxWaitForLoad: 45000,
  } });
  assert.ok(result?.lhr, "Lighthouse must return an audit.");
  const report = result.lhr;
  await writeFile(path.join(output, "lighthouse-mobile.json"), JSON.stringify(report, null, 2));
  await writeFile(path.join(output, "lighthouse-mobile.html"), await generateReport(report, "html"));
  assert.ok(!report.runtimeError, report.runtimeError?.message);
  console.log(JSON.stringify({
    url: report.finalDisplayedUrl, lighthouseVersion: report.lighthouseVersion,
    performanceAvailable: false,
    performanceLimitation: "The installed DevTools bundle omits the main performance audits; a full Lighthouse performance score is not available.",
    scores: Object.fromEntries(Object.entries(report.categories).map(([key, category]) => [key, Math.round(category.score * 100)])),
    metrics: Object.fromEntries(["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"].map(key => [key, report.audits[key]?.displayValue])),
    findings: Object.values(report.audits).filter(audit => audit.score !== null && audit.score < 1).map(audit => ({ id: audit.id, title: audit.title, value: audit.displayValue })),
  }, null, 2));
} finally {
  await browser.close();
}
