// The film about the kit, taken frame by frame in Chrome and put together with ffmpeg.
//   npm run video                        public/media/enigma-kit.mp4, a poster and the loop for the README
//   npm run video -- --at 1,5,9.5        only these moments, as pictures into shots/video/
//   npm run video -- --fps 30            quicker, to look at the movement
// Needs ffmpeg, and img2webp (brew install webp) for the loop.
// Several pages work side by side, each on its own part of the film.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { config } from "../stage/vite.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const fps = Number(flag("--fps", 60));
const moments = flag("--at", "")?.split(",").filter(Boolean).map(Number);
const OUT = "public/media";
const began = Date.now();

const dir = mkdtempSync(join(tmpdir(), "enigma-film-"));
const cacheDir = `node_modules/.vite/film-${process.pid}`;
process.on("exit", () => { rmSync(cacheDir, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
const server = await createServer({ ...config, cacheDir, optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "@hugeicons/react"], noDiscovery: true }, server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = `${server.resolvedUrls.local[0]}scripts/video/index.html`;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const problems = new Set();

async function open(live) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, colorScheme: "dark" });
  page.on("pageerror", (e) => problems.add(e.message));
  page.on("console", (m) => m.type() === "error" && problems.add(m.text().slice(0, 200)));
  // Components that run get a clock that only moves when it is told to
  if (live) await page.clock.install({ time: new Date("2026-01-05T10:00:00") });
  await page.goto(url);
  // Left alone it would run on by itself while the pictures are taken
  if (live) await page.clock.pauseAt(new Date("2026-01-05T10:10:00"));
  await page.waitForFunction(() => window.film);
  await page.evaluate(() => window.film.loaded);
  if (live) {
    await page.evaluate(() => { window.film.start().then(() => (window.running = true)); });
    for (let i = 0; i < 400 && !(await page.evaluate(() => window.running)); i++) await turn(page, 50);
  }
  return page;
}
/** Moves timers, and then CSS animations, by the same amount */
async function turn(page, ms) {
  await page.clock.runFor(ms);
  await page.evaluate(async (ms) => {
    // React works through its own queue, which is not on the clock
    for (let i = 0; i < 3; i++) await new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0); });
    for (const a of document.getAnimations()) {
      a.pause();
      const next = Number(a.currentTime ?? 0) + ms;
      const over = Number(a.effect.getComputedTiming().endTime);
      if (next >= over && Number.isFinite(over)) a.finish();
      else a.currentTime = next;
    }
  }, ms);
}

const first = await open(false);
const { T, SHOT, numbers } = await first.evaluate(() => ({ T: window.film.T, SHOT: window.film.SHOT, numbers: window.film.numbers }));
const isLive = (t) => t >= T.live - 0.1 && t < T.end + 0.1;
const press = T.live + SHOT * 2 + 0.45;

/** Takes the moments of one part, in order. A live part begins with the scene, whatever is wanted from it */
async function take(page, live, list, name, type) {
  let clock = T.live - 0.1;
  let pressed = false;
  for (const t of list) {
    while (live && clock < t - 1e-6) {
      const by = Math.min(1 / fps, t - clock);
      clock += by;
      await turn(page, Math.max(1, Math.round(clock * 1000) - Math.round((clock - by) * 1000)));
      if (!pressed && clock >= press) {
        pressed = true;
        await page.evaluate(() => [...document.querySelectorAll('[data-stage="component/approval-card"] button')].find((b) => /^(Approve|Allow)/.test(b.textContent.trim()))?.click());
      }
    }
    await page.evaluate((t) => window.film.seek(t), t);
    await page.screenshot({ path: name(t), type, ...(type === "jpeg" ? { quality: 96 } : {}) });
  }
}

if (moments.length) {
  mkdirSync("shots/video", { recursive: true });
  const name = (t) => `shots/video/${t.toFixed(2)}.png`;
  const [still, moving] = [moments.filter((t) => !isLive(t)), moments.filter(isLive).sort((a, b) => a - b)];
  await Promise.all([take(first, false, still, name, "png"), moving.length && open(true).then((p) => take(p, true, moving, name, "png"))]);
  console.log(moments.map(name).join("\n"));
} else {
  const total = Math.round(T.over * fps);
  const all = Array.from({ length: total }, (_, i) => i);
  const name = (t) => join(dir, `${String(Math.round(t * fps)).padStart(5, "0")}.jpg`);
  const moving = all.filter((i) => isLive(i / fps));
  const still = all.filter((i) => !isLive(i / fps));
  // One page has the live scene. The others help themselves to short pieces of the rest until nothing is left
  const pieces = [];
  while (still.length) pieces.push(still.splice(0, 30));
  const others = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));
  await Promise.all([
    open(true).then((p) => take(p, true, moving.map((i) => i / fps), name, "jpeg")),
    ...Array.from({ length: others }, async (_, n) => {
      const page = n ? await open(false) : first;
      while (pieces.length) await take(page, false, pieces.shift().map((i) => i / fps), name, "jpeg");
    }),
  ]);
  mkdirSync(OUT, { recursive: true });
  const ffmpeg = (...a) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a], { stdio: "inherit" });
  const frames = ["-framerate", String(fps), "-i", join(dir, "%05d.jpg")];
  ffmpeg(...frames, "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-pix_fmt", "yuv420p", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", `${OUT}/enigma-kit.mp4`);
  ffmpeg("-i", name(1), "-q:v", "3", `${OUT}/enigma-kit.jpg`);
  // GitHub shows no video from a repository, but it does play a WebP: the wall and the breakdown, small
  const slow = 15;
  mkdirSync(join(dir, "loop"));
  ffmpeg("-t", String(T.live), ...frames, "-vf", `fps=${slow},scale=960:-1:flags=lanczos`, join(dir, "loop", "%04d.png"));
  execFileSync("img2webp", ["-loop", "0", "-d", String(Math.round(1000 / slow)), "-lossy", "-q", "50", "-m", "4", ...readdirSync(join(dir, "loop")).sort().map((f) => join(dir, "loop", f)), "-o", `${OUT}/enigma-kit.webp`]);
  console.log(`${OUT}/enigma-kit.mp4, ${T.over.toFixed(1)} s at ${fps} fps`);
}
await browser.close();
await server.close();
for (const p of problems) console.log(`✗ ${p}`);
console.log(`${JSON.stringify(numbers.families)} ${numbers.agents} of ${numbers.all}. Took ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(problems.size ? 1 : 0);
