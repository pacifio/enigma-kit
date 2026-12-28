// The film about the kit, in 4K. Every picture is computed from its moment, taken in Chrome and put together by ffmpeg.
//   npm run video                        shots/film/enigma-kit-4k.mp4 to post, and what the README shows in public/media/
//   npm run video -- --at 1,5,9.5        only these moments, as pictures into shots/film/at/
//   npm run video -- --fresh             after a component changed: takes the pictures of all of them again
//   npm run video -- --loop              only the README's loop again, out of the film that is there
//   npm run video -- --keep              leaves the running components as they were filmed last time
// Needs ffmpeg, and img2webp (brew install webp) for the loop. In between it takes about 3 GB of disk.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { config } from "../stage/vite.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const fps = 60;
const moments = flag("--at", "").split(",").filter(Boolean).map(Number);
const FILM = "shots/film";
const OUT = "public/media";
const began = Date.now();
const ffmpeg = (...a) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a], { stdio: "inherit" });
const say = (what) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)} s  ${what}`);

/* ---------- One sharp picture of every component ---------- */

const tiles = JSON.parse(readFileSync("catalog.json", "utf8")).filter((c) => args.includes("--fresh") || !existsSync(`${FILM}/tiles/${c.kind}-${c.slug}-dark.webp`));
if (tiles.length) {
  const done = spawnSync("node", ["scripts/shots.mjs", "--film", ...tiles.map((c) => `${c.kind}/${c.slug}`)], { encoding: "utf8" });
  if (done.status) throw new Error(`Some pictures failed:\n${done.stdout.split("\n").filter((l) => !l.startsWith("✓")).join("\n")}${done.stderr}`);
  say(`${tiles.length} pictures taken`);
}

const dir = mkdtempSync(join(tmpdir(), "enigma-film-"));
const cacheDir = `node_modules/.vite/film-${process.pid}`;
process.on("exit", () => { rmSync(cacheDir, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
const server = await createServer({ ...config, cacheDir, optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "@hugeicons/react"], noDiscovery: true }, server: { port: 0, hmr: false, watch: null } });
await server.listen();
const base = `${server.resolvedUrls.local[0]}scripts/video/`;
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }), args: ["--force-color-profile=srgb"] });
const problems = new Set();
/** Chrome can get stuck without a word when memory is short. Then say so instead of waiting forever */
const within = (seconds, what, work) => {
  let late;
  return Promise.race([work, new Promise((_, no) => { late = setTimeout(() => no(new Error(`${what} took longer than ${seconds} seconds. Close some programs and run it again.${[...problems].map((p) => `\n  ${p}`).join("")}`)), seconds * 1000); })]).finally(() => clearTimeout(late));
};
async function open(url, options) {
  const page = await browser.newPage({ colorScheme: "dark", ...options });
  page.on("pageerror", (e) => problems.add(e.message));
  page.on("console", (m) => m.type() === "error" && problems.add(m.text().slice(0, 200)));
  return { page, go: () => page.goto(base + url) };
}
async function stage() {
  const { page, go } = await open("index.html", { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await go();
  await page.waitForFunction(() => window.film);
  await within(90, "Loading the pictures", page.evaluate(() => window.film.loaded));
  return page;
}
const first = await stage();
const { T, SHOT, FILMED, takes, numbers } = await first.evaluate(() => { const { T, SHOT, FILMED, takes, numbers } = window.film; return { T, SHOT, FILMED, takes, numbers }; });
say("the wall is up");

/* ---------- The loop in the README ---------- */

/**
 * GitHub shows no video from a repository, but it does play a WebP. It is as wide as the column of a README on a sharp
 * screen. Nearly every picture in it is stored whole, so it leaves out what can be left out: it ends with the
 * breakdown, and hurries while the wall only drifts.
 */
function loop() {
  const to = join(dir, "loop");
  mkdirSync(to);
  const slow = 15;
  const parts = [{ from: 0.9, until: 4.8, speed: 1 }, { from: 4.8, until: T.agents - 0.2, speed: 2.5 }, { from: T.agents - 0.2, until: T.rest + 0.1, speed: 1 }];
  parts.forEach((p, n) => ffmpeg("-ss", String(p.from), "-t", String(p.until - p.from), "-i", `${FILM}/enigma-kit-4k.mp4`, "-vf", `setpts=(PTS-STARTPTS)/${p.speed},fps=${slow},scale=1920:-1:flags=lanczos`, join(to, `${n}-%04d.png`)));
  const pictures = readdirSync(to).sort().map((f) => join(to, f));
  // Every picture whole (kmax 1): otherwise it keeps what is nearly the same from the one before, which on black leaves ghosts
  execFileSync("img2webp", ["-loop", "0", "-kmin", "0", "-kmax", "1", "-d", String(Math.round(1000 / slow)), "-lossy", "-q", "52", "-m", "5", ...pictures, "-o", `${OUT}/enigma-kit.webp`], { stdio: "ignore" });
  say(`${OUT}/enigma-kit.webp, ${(pictures.length / slow).toFixed(1)} s, ${(statSync(`${OUT}/enigma-kit.webp`).size / 1e6).toFixed(1)} MB`);
}
if (args.includes("--loop")) {
  loop();
  await browser.close();
  await server.close();
  process.exit(0);
}

/* ---------- The components that run, filmed flat with four pixels to one ---------- */

async function film(id) {
  const to = `${FILM}/takes/${id}`;
  const count = Math.ceil((SHOT + 0.3) * FILMED);
  if (args.includes("--keep") && existsSync(`${to}/${String(count - 1).padStart(4, "0")}.png`)) return;
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const { page, go } = await open(`take.html?${id}`, { viewport: { width: 900, height: 900 }, deviceScaleFactor: 4 });
  // Its clock stands still unless it is moved from here
  await page.clock.install({ time: new Date("2026-01-05T10:00:00") });
  await go();
  await page.waitForFunction(() => window.begin);
  await page.clock.pauseAt(new Date("2026-01-05T10:10:00"));
  await page.evaluate(() => window.begin());
  await page.waitForSelector("#take > *");
  let clock = 0;
  const turn = async (ms) => {
    const whole = Math.round(clock + ms) - Math.round(clock);
    clock += ms;
    if (whole) await page.clock.runFor(whole);
    await page.evaluate(async ([now, ms]) => {
      window.tick(now);
      // React works through its own queue, which is not on the clock
      for (let i = 0; i < 3; i++) await new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0); });
      for (const a of document.getAnimations()) {
        a.pause();
        const next = Number(a.currentTime ?? 0) + ms;
        const over = Number(a.effect.getComputedTiming().endTime);
        if (next >= over && Number.isFinite(over)) a.finish();
        else a.currentTime = next;
      }
    }, [clock, ms]);
  };
  for (let i = 0; i < 20; i++) await turn(50);
  // All pictures have one size: the largest it will need
  const box = await page.evaluate(async ([now, after]) => {
    const root = document.getElementById("take");
    const high = [];
    for (const t of [now, now + after]) { window.tick(t); high.push(root.offsetHeight); }
    window.tick(now);
    return { x: 0, y: 0, width: root.offsetWidth, height: Math.max(...high) };
  }, [clock, count * 1000 / FILMED]);
  await page.setViewportSize({ width: box.width, height: box.height });
  for (let i = 0; i < count; i++) {
    if (id === "approval" && i === Math.round(FILMED * 1.05)) await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Approve").click());
    await turn(1000 / FILMED);
    await page.screenshot({ path: `${to}/${String(i).padStart(4, "0")}.png`, clip: box, omitBackground: true });
  }
  await page.close();
}
if (!moments.length || moments.some((t) => t > T.live - 0.2 && t < T.end + 0.2)) {
  await Promise.all(takes.map(film));
  say(`${takes.length} running components filmed`);
}

/* ---------- The film ---------- */

async function take(page, t, path, options) {
  await within(60, `The picture at ${t.toFixed(2)} s`, page.evaluate((t) => window.film.seek(t), t));
  await page.screenshot({ path, ...options });
}
if (moments.length) {
  mkdirSync(`${FILM}/at`, { recursive: true });
  for (const t of moments) await take(first, t, `${FILM}/at/${t.toFixed(3).padStart(6, "0")}.png`);
} else {
  const total = Math.round(T.over * fps);
  const name = (i) => join(dir, `${String(i).padStart(5, "0")}.jpg`);
  // Each page helps itself to a short piece until nothing is left. More pages would need more memory than they save time
  const pieces = Array.from({ length: Math.ceil(total / 30) }, (_, n) => Array.from({ length: Math.min(30, total - n * 30) }, (_, i) => n * 30 + i));
  await Promise.all([0, 1, 2].map(async (n) => {
    const page = n ? await stage() : first;
    while (pieces.length) {
      for (const i of pieces.shift()) await take(page, i / fps, name(i), { type: "jpeg", quality: 97 });
      if (pieces.length % 15 === 0) say(`${pieces.length} of ${Math.ceil(total / 30)} pieces left`);
    }
  }));
  say(`${total} pictures in 3840 × 2160`);
  await browser.close();
  mkdirSync(OUT, { recursive: true });
  const frames = ["-framerate", String(fps), "-i", join(dir, "%05d.jpg")];
  const film = (crf, high, to) => ffmpeg(...frames, "-vf", `scale=-2:${high}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-x264-params", "aq-mode=3", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", to);
  film(18, 2160, `${FILM}/enigma-kit-4k.mp4`);
  // GitHub warns above 50 MB
  film(27, 2160, `${OUT}/enigma-kit.mp4`);
  say(`${FILM}/enigma-kit-4k.mp4, ${T.over.toFixed(1)} s at ${fps} fps`);
  ffmpeg("-i", name(Math.round((T.agents - 0.6) * fps)), "-q:v", "2", `${OUT}/enigma-kit.jpg`);
  loop();
}
await browser.close();
await server.close();
for (const p of problems) console.log(`✗ ${p}`);
say(`${numbers.agents} of ${numbers.all} for agents`);
process.exit(problems.size ? 1 : 0);
