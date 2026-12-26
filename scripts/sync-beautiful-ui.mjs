// Fetches the current Beautiful UI components from the library's own registry (MIT, © Shane Levine) into
// src/beautiful/official/. The gallery then shows them instead of the bundled snapshot.
//   npm run sync:beautiful                  all 27 components and what they share
//   npm run sync:beautiful -- agent-ask     one or more, with their dependencies
//   npm run sync:beautiful -- --dry         only say what would happen
//   npm run sync:beautiful -- --force       also overwrite files you changed
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const REGISTRY = (process.env.BEAUTIFUL_UI_REGISTRY ?? "https://www.beautifului.dev/r").replace(/\/$/, "");
const OUT = "src/beautiful/official";
const LOG = `${OUT}/synced.json`;
const args = process.argv.slice(2);
const dry = args.includes("--dry");
const force = args.includes("--force");
const catalog = JSON.parse(readFileSync("catalog.json", "utf8")).filter((c) => c.kind === "beautiful");
const known = catalog.map((c) => c.slug);
const asked = args.filter((a) => !a.startsWith("--"));
const start = asked.length ? asked : known;

const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : { files: {} };
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const installed = { ...pkg.dependencies, ...pkg.devDependencies };
// foundation.css imports this one without the registry saying so
const EXTRA = { foundation: ["shadow-plugin"] };
const NOT_MIT = { "@central-icons-react/round-outlined-radius-2-stroke-2": "has its own license, not MIT. Read it before you install or ship it" };

/** A dependency is a full URL in this registry, or a plain name. Anything on another host is not followed */
function nameOf(dep) {
  if (!/^https?:/.test(dep)) return /^[\w-]+$/.test(dep) ? dep : null;
  const url = new URL(dep);
  return url.origin === new URL(REGISTRY).origin || url.origin === "https://www.beautifului.dev" ? (url.pathname.match(/\/r\/([\w-]+)\.json$/)?.[1] ?? null) : null;
}

const items = new Map();
const problems = [];
async function load(name, from) {
  if (items.has(name)) return;
  items.set(name, null);
  let item;
  try {
    const res = await fetch(`${REGISTRY}/${name}.json`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    item = await res.json();
    if (!Array.isArray(item.files)) throw new Error("not a registry item");
  } catch (e) {
    problems.push(`${name}${from ? ` (needed by ${from})` : ""}: ${e.cause?.code ?? e.message}`);
    return;
  }
  const deps = [];
  for (const d of item.registryDependencies ?? []) {
    const n = nameOf(d);
    if (n) deps.push(n);
    else problems.push(`${name}: ${d} is on another host and was not followed`);
  }
  items.set(name, { name, files: item.files, deps, npm: [...(item.dependencies ?? []), ...(EXTRA[name] ?? [])].map((d) => d.replace(/(?<=.)@[^/]*$/, "")) });
  for (const n of deps) await load(n, name);
}
for (const n of start) await load(n);

// An item whose npm package is missing would break the build, so it stays out – and so does whatever builds on it
const blocked = new Map();
for (const it of items.values()) {
  const missing = it?.npm.filter((d) => !installed[d]) ?? [];
  if (missing.length) blocked.set(it.name, missing);
}
for (let again = true; again; ) {
  again = false;
  for (const it of items.values()) {
    if (!it || blocked.has(it.name)) continue;
    const via = it.deps.find((d) => blocked.has(d) || !items.get(d));
    if (via) {
      blocked.set(it.name, blocked.get(via) ?? []);
      again = true;
    }
  }
}

let written = 0;
let same = 0;
const kept = [];
for (const it of items.values()) {
  if (!it || blocked.has(it.name)) continue;
  for (const f of it.files) {
    const path = String(f.target || f.path || "").replace(/^~\//, "");
    if (!/^(app|components|hooks|lib)\/[\w./-]+\.(tsx?|css)$/.test(path) || path.split("/").includes("..") || typeof f.content !== "string") {
      problems.push(`${it.name}: refused the file "${path}"`);
      continue;
    }
    const text = f.content.replace(/(["'])@\/(components|hooks|lib)\//g, "$1@/beautiful/official/$2/");
    const file = join(OUT, path);
    const now = existsSync(file) ? hash(readFileSync(file, "utf8")) : null;
    if (now === hash(text)) same++;
    else if (now && log.files[path] !== now && !force) {
      kept.push(file);
      continue;
    } else {
      written++;
      if (!dry) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
    }
    log.files[path] = hash(text);
  }
}

if (!dry && written + same) {
  log.registry = REGISTRY;
  log.at = new Date().toISOString().slice(0, 10);
  writeFileSync(LOG, `${JSON.stringify(log, null, 1)}\n`);
  const css = Object.keys(log.files).filter((p) => p.endsWith(".css") && existsSync(join(OUT, p))).sort((a, b) => b.includes("foundation") - a.includes("foundation") || a.localeCompare(b));
  // The snapshot's stylesheet stays as long as one of its components is still the one in use
  const snapshot = catalog.some((c) => c.snapshot && !existsSync(c.official));
  const lines = [
    ...(snapshot ? ['@import "../../vendor/beautiful-ui/globals.css";', '@import "./restored.css";'] : []),
    ...css.map((p) => `@import "./official/${p}";`),
    '@import "../../tokens/bridge-beautiful-ui.css";', '@import "./contrast.css";', '@source "./";',
  ];
  writeFileSync("src/beautiful/beautiful.css", `/* Everything the Beautiful UI components need. \`npm run sync:beautiful\` rewrites this list; order matters. */\n${lines.join("\n")}\n`);
}

console.log(`${dry ? "Would write" : "Wrote"} ${written} files to ${OUT}/, ${same} already up to date.`);
if (kept.length) console.log(`\nKept, because you changed them (--force overwrites):\n${kept.map((f) => `  ${f}`).join("\n")}`);
if (blocked.size) {
  const need = [...new Set([...blocked.values()].flat())];
  console.log(`\nLeft out until their npm packages are installed: ${[...blocked.keys()].join(", ")}`);
  for (const d of need) console.log(`  npm install ${d}${NOT_MIT[d] ? `   ← ${NOT_MIT[d]}` : ""}`);
  if (need.length) console.log("Then run this again.");
}
if (problems.length) console.log(`\nProblems:\n${problems.map((p) => `  ${p}`).join("\n")}`);
const got = catalog.filter((c) => existsSync(c.official)).length;
console.log(`\n${got} of ${known.length} components are now the official version. License: licenses/beautiful-ui-MIT.txt.`);
process.exit(problems.length ? 1 : 0);
