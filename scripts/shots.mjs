// Takes a picture of demos in light and dark and reports anything the browser complained about.
//   npm run shots                      every demo that exists
//   npm run shots -- agent-trail       one or more slugs
//   npm run shots -- agent-trail --width 380
//   npm run shots -- --film            the same pictures four times as sharp, dark only, for the film (scripts/video)
//   npm run previews                   small pictures for the front page of the gallery, into public/previews/
// Uses the Chrome that is already installed. Set CHROME_PATH if it isn't found.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { config } from "./stage/vite.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const width = Number(flag("--width", 860));
const film = args.includes("--film");
const previews = film || args.includes("--previews");
const out = flag("--out", film ? "shots/film/tiles" : previews ? "public/previews" : "shots");
const wanted = args.filter((a, i) => !a.startsWith("--") && !["--width", "--out"].includes(args[i - 1]));

const catalog = JSON.parse(readFileSync("catalog.json", "utf8"));
const hasDemo = (c) => (c.kind === "beautiful" ? existsSync(c.official) || existsSync(c.file) : existsSync(c.demo));
const list = catalog.filter((c) => hasDemo(c) && (!wanted.length || wanted.includes(c.slug) || wanted.includes(`${c.kind}/${c.slug}`)));
if (!list.length) {
  console.error(wanted.length ? `No demo found for ${wanted.join(", ")}. It has to be at src/gallery/demos/<slug>.tsx` : "No demos found.");
  process.exit(1);
}

mkdirSync(out, { recursive: true });
// Several runs side by side: each has its own cache, or they rebuild a shared one under each other and wait forever.
// Nothing is watched, so a file someone saves meanwhile doesn't reload the page under the camera
const cacheDir = `node_modules/.vite/shots-${process.pid}`;
process.on("exit", () => rmSync(cacheDir, { recursive: true, force: true }));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
// Every package the source uses, prepared before the first page opens: one found later would swap React under an open page.
// Vite would look for them itself, but reads every demo for it and gets stuck on a file someone is still writing
const include = new Set(["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"]);
for (const f of readdirSync("src", { recursive: true })) {
  // src/app is the Next.js site, which isn't on this stage
  if (!/\.tsx?$/.test(f) || /\.test\.|test-setup|^app[\\/]/.test(f)) continue;
  for (const [, name] of readFileSync(`src/${f}`, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^."'][^"'\s]*)["']/g)) {
    // Icons are loaded one by one, see scripts/icons.mjs
    if (!name.startsWith("@/") && !/^(@hugeicons\/core-free-icons|iconoir-react)$/.test(name) && existsSync(`node_modules/${name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/")}`)) include.add(name);
  }
}
// Starting takes 2 seconds. Should Vite or Chrome ever not come up, say so instead of waiting forever
const stuck = setTimeout(() => {
  console.error("Vite or Chrome did not start within 40 seconds. Run it again.");
  process.exit(1);
}, 40_000);
const server = await createServer({ ...config, cacheDir, optimizeDeps: { include: [...include], noDiscovery: true }, server: { port: 0, hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
clearTimeout(stuck);
let bad = 0;
/** What a preview shows where the first example of the demo isn't the one: it begins with a caption, or with a switch */
const SHOW = { "running-now": "div > div:nth-child(3)", "support-sidebar": ".ds-side", "command-menu": ".ds-cmdk__card", "stat-card": "div > div:nth-child(2)", separator: "div", "icon-button": "div", "gooey-button": "div", "hover-card": "span" };
/** Of the previews: height by width, and whether the example goes on below */
const sizes = {};
const LIMIT = 45_000;
async function demo(c) {
  const notes = new Set();
  // Light and dark at the same time, in pages of their own
  await Promise.all((film ? ["dark"] : ["light", "dark"]).map(async (theme) => {
    let late;
    const page = await browser.newPage({ viewport: { width, height: previews ? 1400 : 560 }, deviceScaleFactor: film ? 4 : 2, colorScheme: theme });
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && !m.text().includes("GL Driver Message") && notes.add(m.text().split("\n")[0].slice(0, 200)));
    page.on("pageerror", (e) => notes.add(`Crash: ${e.message.slice(0, 200)}${e.stack?.match(/\/(src|node_modules)\/[^\s)?]+/)?.[0].replace(/^/, " in ") ?? ""}`));
    const shoot = async () => {
      await page.goto(`${base}#shot/${c.kind}/${c.slug}?${theme}`);
      await page.waitForSelector("[data-ready]", { timeout: 20_000 }).catch(() => notes.add("Not ready after 20 seconds"));
      if (await page.locator("[data-error]").count()) notes.add(await page.locator("[data-error]").first().innerText());
      // A demo wider than its page scrolls sideways on a phone too
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) notes.add(`${over}px wider than the page at ${width}px`);
      if (previews) {
        // Only the first example, in the middle and as tall as it is. The front page needs the height before the picture
        const { cut, ...from } = await page.evaluate(async (show) => {
          const stage = document.querySelector("[data-stage]");
          const one = (show && stage.querySelector(show.startsWith(".") ? show : `:scope > ${show}`)) || window.gallery.firstExample(stage) || stage;
          // What stands around it would show in the margins
          for (let at = one; at !== stage; at = at.parentElement) {
            if (at !== one) Object.assign(at.style, { boxShadow: "none", borderColor: "transparent" });
            for (const other of at.parentElement.children) if (other !== at && other.tagName !== "STYLE") other.style.visibility = "hidden";
          }
          Object.assign(stage.style, { boxSizing: "content-box", width: `${stage.clientWidth - 48}px`, paddingBlock: "400px" });
          // Open menus follow their buttons
          dispatchEvent(new Event("resize"));
          await new Promise((done) => setTimeout(done, 200));
          const boxes = [one, ...document.querySelectorAll(":popover-open")].filter((e) => getComputedStyle(e).visibility === "visible").map((e) => e.getBoundingClientRect()).filter((b) => b.height && b.width);
          const [left, right, top, bottom] = [Math.min(...boxes.map((b) => b.left)), Math.max(...boxes.map((b) => b.right)), Math.min(...boxes.map((b) => b.top)), Math.max(...boxes.map((b) => b.bottom))];
          const w = Math.min(innerWidth, Math.max(440, right - left + 56));
          const h = bottom - top + 56;
          const height = Math.round(Math.max(w * 0.42, Math.min(w * 1.2, h)));
          return { x: Math.max(0, Math.min(innerWidth - w, (left + right - w) / 2)), y: scrollY + (h > height ? top - 28 : (top + bottom - height) / 2), width: w, height, cut: h > height + 8 ? 1 : 0 };
        }, c.kind === "beautiful" ? undefined : SHOW[c.slug]);
        if (theme === "light") sizes[`${c.kind}-${c.slug}`] = [Math.round((from.height / from.width) * 1000) / 1000, cut];
        const png = await page.screenshot({ animations: "disabled", clip: from, fullPage: true });
        const webp = await page.evaluate(async ([src, wide, quality]) => {
          const img = await createImageBitmap(await (await fetch(src)).blob());
          const c = Object.assign(document.createElement("canvas"), { width: wide, height: Math.round((wide * img.height) / img.width) });
          const pen = c.getContext("2d");
          pen.imageSmoothingQuality = "high";
          pen.drawImage(img, 0, 0, c.width, c.height);
          return c.toDataURL("image/webp", quality).split(",")[1];
        }, [`data:image/png;base64,${png.toString("base64")}`, film ? 1760 : 800, film ? 0.95 : 0.8]);
        return writeFileSync(`${out}/${c.kind}-${c.slug}-${theme}.webp`, Buffer.from(webp, "base64"));
      }
      await page.locator("[data-stage]").screenshot({ animations: "disabled", path: `${out}/${c.kind === "beautiful" ? "beautiful-" : ""}${c.slug}-${theme}${width === 860 ? "" : `-${width}`}.png` }).catch(() => notes.add("Nothing to photograph"));
    };
    await Promise.race([shoot(), new Promise((_, no) => (late = setTimeout(() => no(new Error(`Gave up after ${LIMIT / 1000} seconds`)), LIMIT)))]).catch((e) => notes.add(e.message.split("\n")[0]));
    clearTimeout(late);
    await page.close();
  }));
  if (notes.size) bad++;
  console.log(`${notes.size ? "✗" : "✓"} ${c.kind}/${c.slug}${[...notes].map((n) => `\n    ${n}`).join("")}`);
}
// A few demos at a time: one server and one browser do the work, and the machine stays usable
const queue = [...list];
await Promise.all((film ? [1, 2, 3, 4] : [1, 2, 3]).map(async () => {
  while (queue.length) await demo(queue.shift());
}));
await browser.close();
await server.close();
if (previews && !film) {
  const file = "src/gallery/previews.json";
  const all = { ...(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}), ...sizes };
  writeFileSync(file, `{\n${Object.keys(all).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(all[k])}`).join(",\n")}\n}\n`);
}
console.log(`\n${list.length} demos in ${out}/, ${bad ? `${bad} with problems` : "no problems"}`);
process.exit(bad ? 1 : 0);
