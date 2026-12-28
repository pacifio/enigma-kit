// How much work every component makes: npm run perf [-- slug…] [--save name] [--against name]
// Builds the gallery with React's profiling version and measures each demo alone in Chrome, live and not frozen:
// what it takes to appear, what it does while nobody touches it, and what a pointer sweeping over it costs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import { build } from "vite";
import { config, PAGE } from "./stage/vite.mjs";

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const slugs = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const DIR = "node_modules/.cache/perf";
const site = flag("--site") ?? `${DIR}/site`;
const LANES = Number(flag("--lanes") ?? 3);
const IDLE = 2000;
mkdirSync(DIR, { recursive: true });

if (!flag("--site")) {
  await build({ ...config, resolve: { alias: [...config.resolve.alias, { find: /^react-dom\/client$/, replacement: "react-dom/profiling" }] }, build: { rollupOptions: { input: PAGE }, outDir: site, emptyOutDir: true, minify: !args.includes("--names") } });
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  const file = join(site, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: "chrome" });

/** Counts React's commits and the time it rendered, through the hook its developer tools use */
const spy = () => {
  window.perf = { commits: 0, ms: 0, max: 0 };
  const seen = (root) => {
    const ms = root.current.actualDuration ?? 0;
    window.perf.commits++;
    window.perf.ms += ms;
    window.perf.max = Math.max(window.perf.max, ms);
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberRoot: (_, root) => seen(root), onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {} };
};

async function measure(id) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await page.addInitScript(spy);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const read = async () => {
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const r = await page.evaluate(() => ({ ...window.perf }));
    return { task: m.TaskDuration * 1000, script: m.ScriptDuration * 1000, style: m.RecalcStyleDuration * 1000, layout: m.LayoutDuration * 1000, styles: m.RecalcStyleCount, layouts: m.LayoutCount, commits: r.commits, react: r.ms };
  };
  const since = (a, b, per = 1) => Object.fromEntries(Object.keys(a).map((k) => [k, Math.round(((b[k] - a[k]) / per) * 10) / 10]));
  try {
    await page.goto(`${base}${PAGE}#shot/${id}?live`);
    await page.waitForSelector("[data-ready]", { timeout: 15_000 });
    const mounted = await read();
    const nodes = await page.evaluate(() => document.querySelectorAll("[data-stage] *").length);
    await page.waitForTimeout(600);
    const a = await read();
    await page.waitForTimeout(IDLE);
    const b = await read();
    // A pointer that goes over everything in sight, on its way down in rows
    for (let i = 0; i < 40; i++) await page.mouse.move(100 + ((i * 197) % 800), 40 + i * 18);
    await page.waitForTimeout(150);
    const c = await read();
    const zero = { task: 0, script: 0, style: 0, layout: 0, styles: 0, layouts: 0, commits: 0, react: 0 };
    return { id, nodes, mount: since(zero, mounted), idle: since(a, b, IDLE / 1000), sweep: since(b, c) };
  } catch (e) {
    return { id, error: e.message.split("\n")[0] };
  } finally {
    await page.close();
  }
}

const catalog = JSON.parse(readFileSync("catalog.json", "utf8")).filter((c) => c.kind !== "beautiful" && (!slugs.length || slugs.includes(c.slug)));
const queue = catalog.map((c) => `${c.kind}/${c.slug}`);
const rows = [];
await Promise.all(Array.from({ length: LANES }, async () => { while (queue.length) rows.push(await measure(queue.shift())); }));
await browser.close();
server.close();

rows.filter((r) => r.error).forEach((r) => console.log(`✗ ${r.id}: ${r.error}`));
const good = rows.filter((r) => !r.error).sort((a, b) => a.id.localeCompare(b.id));
if (flag("--save")) writeFileSync(`${DIR}/${flag("--save")}.json`, JSON.stringify(good));
const old = flag("--against") ? new Map(JSON.parse(readFileSync(`${DIR}/${flag("--against")}.json`, "utf8")).map((r) => [r.id, r])) : null;
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const sum = (list) => list.reduce((s, v) => s + v, 0);
const VIEWS = [["To appear, ms of the main thread", (r) => r.mount.task], ["Idle, ms of work per second", (r) => r.idle.task], ["A pointer sweep, ms of work", (r) => r.sweep.task]];
for (const [title, of] of VIEWS) {
  const both = good.filter((r) => !old || old.has(r.id));
  console.log(`\n${title}: median ${median(both.map(of)).toFixed(1)}, all together ${sum(both.map(of)).toFixed(0)}${old ? ` – before: ${median(both.map((r) => of(old.get(r.id)))).toFixed(1)}, ${sum(both.map((r) => of(old.get(r.id)))).toFixed(0)}` : ""}`);
  for (const r of [...both].sort((a, b) => of(b) - of(a)).slice(0, slugs.length ? 99 : 15)) console.log(`  ${String(of(r).toFixed(1)).padStart(7)}${old ? ` (was ${of(old.get(r.id)).toFixed(1)})` : ""}  ${r.id}`);
}
