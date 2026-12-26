// The rules of this design system that a script can check. Looks at components written for this kit – bundled
// third-party files (*-clean.tsx, src/beautiful) are left alone.
//   npm run check                    everything
//   npm run check -- agent-ledger    one or more slugs
//   npm run check -- --all           don't stop after 40 problems
// A rule can be waived where it is broken, with a reason:  // check-ok: clock – the copied tick resets itself
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { spawnSync } from "node:child_process";

const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const catalog = JSON.parse(readFileSync("catalog.json", "utf8")).filter((c) => c.kind !== "beautiful");
const tokens = new Set([...readFileSync("tokens/tokens.css", "utf8").matchAll(/--(ds-[\w-]+):/g)].map((m) => m[1]));
const problems = [];
const own = ["src/components/ui", "src/blocks"].flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx") && !/(-clean|\.test)\.tsx$/.test(f)).map((f) => join(d, f)));
const files = own.filter((f) => !wanted.length || wanted.includes(basename(f, ".tsx")));
for (const s of wanted) if (!own.some((f) => basename(f, ".tsx") === s)) problems.push({ file: s, line: 0, rule: "exists", text: `no component at ${catalog.find((c) => c.slug === s)?.file ?? `src/components/ui/${s}.tsx`}` });

const SIZES = new Set([10, 11, 12, 13, 14, 15, 16, 20, 24, 28, 32, 40]);
const IMPORTS = /^(react|react-dom|react\/jsx-runtime|@\/kernel|@\/(components\/ui|blocks|illustrations|motion)\/[\w-]+|\.\/[\w-]+|\.\.\/(components\/ui|blocks|illustrations|motion)\/[\w-]+|@hugeicons\/(react|core-free-icons))$/;

/** A JSX tag from "<" to its own ">", skipping the ones inside {…} and strings */
function tagAt(code, from) {
  let depth = 0;
  let quote = "";
  for (let i = from; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      if (c === quote && code[i - 1] !== "\\") quote = "";
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return code.slice(from, i + 1);
  }
  return code.slice(from);
}

/** Every top-level selector of a stylesheet with its position. Rules nested inside another rule are scoped by it already */
function selectors(css) {
  const out = [];
  const stack = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      const raw = css.slice(start, i);
      const at = raw.trim().startsWith("@");
      if (!at && !stack.some((s) => s !== "at")) out.push([raw.trim(), start + raw.search(/\S/)]);
      // What's inside @keyframes and @font-face are not selectors
      stack.push(at && !/^@(keyframes|font-face|property)/.test(raw.trim()) ? "at" : "rule");
      start = i + 1;
    } else if (css[i] === "}") {
      stack.pop();
      start = i + 1;
    } else if (css[i] === ";") start = i + 1;
  }
  return out;
}

for (const file of files) {
  const src = readFileSync(file, "utf8");
  const slug = basename(file, ".tsx");
  const lines = src.split("\n");
  const item = catalog.find((c) => c.slug === slug);
  const bad = (rule, text, at = 0) => {
    const line = typeof at === "number" ? src.slice(0, at).split("\n").length : at.line;
    const near = [lines[line - 1], lines[line - 2]].join("\n");
    if (rule !== "html" && new RegExp(`check-ok:[\\w ,]*\\b${rule}\\b[\\w ,]*[–-]\\s*\\S`).test(near)) return;
    problems.push({ file, line, rule, text });
  };
  // Code without comments, same length, so positions still point at the right line
  const code = src.replace(/\/\*[\s\S]*?\*\/|(?<=^|[\s;{(,])\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, " "));
  const each = (re, fn) => { for (const m of code.matchAll(re)) fn(m); };
  const cssParts = [...code.matchAll(/(?:const \w*[cC]ss\w* = |<Style name="[^"]*">\{)`([\s\S]*?)`/g)];
  const css = cssParts.map((m) => m[1]).join("\n");
  const startOf = (p) => p.index + p[0].length - 1 - p[1].length;
  const inCss = (re, fn) => { for (const p of cssParts) for (const m of p[1].matchAll(re)) fn(m, startOf(p) + m.index); };
  const call = (s) => s.replace(/\($/, "()");

  /* ---- Where it belongs ---- */
  if (!item) bad("catalog", `"${slug}" is not in catalog.json. Use the slug from its spec, or add an entry for a component of your own`);
  else {
    if (file !== item.file.split("/").join("/") && relative(".", file).split("\\").join("/") !== item.file) bad("catalog", `belongs at ${item.file}`);
    if (!existsSync(item.demo)) bad("demo", `has no demo at ${item.demo}`);
  }
  if (!existsSync(file.replace(/\.tsx$/, ".test.tsx"))) bad("test", `has no ${slug}.test.tsx for the points under "Done when"`);
  const compact = slug.replaceAll("-", "");
  const names = [...code.matchAll(/^export (?:function|const|type) (\w+)/gm)].map((m) => m[1].toLowerCase());
  if (!names.includes(compact)) bad("name", `exports no component named after its slug (${slug.split("-").map((p) => p[0].toUpperCase() + p.slice(1)).join("")})`);
  if (!names.includes(`${compact}props`)) bad("name", "exports no props type (…Props)");
  if (/\buse[A-Z]\w*\(/.test(code) && !/^"use client";/.test(src)) bad("client", 'uses hooks, so its first line has to be "use client";');

  /* ---- What it is made of ---- */
  each(/\b(?:from|import)\s*\(?["']([@.\w][^"'\s]*)["']/g, (m) => IMPORTS.test(m[1]) || bad("imports", `"${m[1]}": only react, @/kernel and this kit's own components, illustrations, motion pieces and Hugeicons`, m.index));
  each(/\bsetInterval\(|\bDate\.now\(|\bnew Date\(\)|\bperformance\.now\(|\brequestAnimationFrame\(|\bMath\.random\(/g, (m) => bad("clock", `${call(m[0])}: use useNow, useElapsed, useWordStream or useRolling from the kernel`, m.index));
  each(/\bsetTimeout\(/g, (m) => bad("clock", "setTimeout(): state that changes by itself belongs in a transition or the kernel", m.index));
  each(/\bfetch\(|\blocalStorage\b|\bsessionStorage\b|\bnew (WebSocket|EventSource)\(/g, (m) => bad("data", `${call(m[0])}: data comes in through props, changes go out through callbacks`, m.index));
  each(/dangerouslySetInnerHTML|\.innerHTML\b|\beval\(|\bnew Function\(/g, (m) => bad("html", `${call(m[0])} can run whatever a model writes`, m.index));

  /* ---- How fast it is, see docs/performance.md ---- */
  each(/\.toLocale(?:Date|Time)?String\("en-US"/g, (m) => bad("speed", `${call(m[0])} makes a formatter on every call: use formatNumber or formatDate from the kernel`, m.index));
  inCss(/backdrop-filter\s*:/g, (m, at) => bad("speed", "backdrop-filter is worked out again in every frame: use LinearFade or a solid color", at));

  /* ---- How it looks ---- */
  if (css && !new RegExp(`<Style name="${slug}">`).test(code)) bad("styles", `styles go through <Style name="${slug}"> so they load once`);
  each(/<style[\s>]/g, (m) => bad("styles", "use <Style> from the kernel instead of <style>", m.index));
  inCss(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g, (m, at) => bad("colors", `${call(m[0])}: use a --ds-* token, or color-mix() of two tokens`, at));
  inCss(/(?<![-\w])(?:color|background|background-color|border-color|fill|stroke):\s*(red|orange|yellow|green|blue|purple|pink|white|black|gr[ae]y)\b/g, (m, at) => bad("colors", `${m[1]}: use a --ds-* token`, at));
  each(/(?:color|background|fill|stroke|borderColor)\s*[:=]\s*\{?\s*["'](#[0-9a-fA-F]{3,8}|rgba?\([^"']*|hsla?\([^"']*)["']/g, (m) => bad("colors", `${m[1]}: use a --ds-* token`, m.index));
  const declared = new Set([...code.matchAll(/["'](--[\w-]+)["']|[\s;{](--[\w-]+)\s*:/g)].map((m) => (m[1] ?? m[2]).slice(2)));
  each(/var\(--([\w-]+)\s*(,)?/g, (m) => {
    if (m[2] || declared.has(m[1])) return;
    if (m[1].startsWith("ds-")) tokens.has(m[1]) || bad("tokens", `--${m[1]} doesn't exist. See tokens/tokens.json`, m.index);
    else bad("tokens", `--${m[1]} belongs to another library, or is never set here`, m.index);
  });
  inCss(/font(?:-size)?:\s*(?:(\d{3})\s+)?(\d+(?:\.\d+)?)px/g, (m, at) => SIZES.has(Number(m[2])) || bad("type", `${m[2]}px is not on the type scale (${[...SIZES].join(", ")})`, at));
  inCss(/font(?:-weight)?:\s*(\d{3}|bold)\b/g, (m, at) => ["400", "500"].includes(m[1]) || bad("type", `weight ${m[1]}: only 400 and 500`, at));
  inCss(/(?<![-\w])color:\s*var\(--ds-placeholder\)/g, (m, at) => bad("contrast", "--ds-placeholder is too light for text a person needs. Use --ds-muted", at));
  inCss(/z-index:\s*(\d+)/g, (m, at) => Number(m[1]) > 6 && bad("layers", `z-index ${m[1]}: menus and dialogs go to the top layer (popover, <dialog>); inside a component 1 to 6 is enough`, at));
  for (const p of cssParts) {
    for (const [sel, at] of selectors(p[1])) {
      for (const part of sel.split(/,(?![^(]*\))/)) if (!/\.ds-[a-z]/.test(part)) bad("prefix", `"${part.trim()}" could hit other components. Every selector needs a .ds-… class`, startOf(p) + at);
    }
  }

  /* ---- How it moves and works by hand ---- */
  const moves = /@keyframes|animation:|transition:[^;]*\b(transform|translate|scale|rotate|width|height|top|left|right|bottom|inset|grid-template|flex|margin|padding|all|d)\b/;
  if (moves.test(css) && !/prefers-reduced-motion/.test(css)) bad("motion", "moves something but has no @media (prefers-reduced-motion: reduce)");
  // The kernel draws the ring of these itself, in src/kernel/table.tsx and diagram.tsx
  let own = code.replace(/<button type="button" className="ds-table__(open|sort)"[^\n]*/g, "");
  for (const [tag] of own.matchAll(/<Node(Card|More)\b/g)) own = own.replace(tagAt(own, own.indexOf(tag)), "");
  if (/<(button|a|summary|input|textarea|select)[\s>]|tabIndex=/.test(own) && !/:focus-visible/.test(css)) bad("focus", "has its own focusable elements but no :focus-visible style");
  each(/<button\b/g, (m) => /\btype=/.test(tagAt(code, m.index)) || bad("button", 'a <button> without type="button" submits the form it is in', m.index));
  each(/<(div|span|li|p|tr|td|article|section)\b/g, (m) => {
    const tag = tagAt(code, m.index);
    if (/\bonClick=/.test(tag) && !(/\brole=/.test(tag) && /\btabIndex=/.test(tag))) bad("keyboard", `<${m[1]} onClick> can't be reached with the keyboard. Use a <button>, or give it a role, a tabIndex and keys`, m.index);
  });
}

/* ---------- The kit itself ---------- */
if (!wanted.length) {
  const t = spawnSync(process.execPath, ["scripts/build-tokens.mjs", "--check"], { encoding: "utf8" });
  if (t.status) problems.push({ file: "tokens/tokens.json", line: 0, rule: "tokens", text: t.stderr.trim() });
  // Links between the documents: a spec that points nowhere sends the next reader (or agent) guessing
  const docs = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith(".md")) docs.push(p); } };
  for (const d of ["docs", "specs", ".claude"]) if (existsSync(d)) walk(d);
  for (const f of [...docs, "CLAUDE.md", "README.md", "COVERAGE.md", "NOTICE.md"].filter(existsSync)) {
    const text = readFileSync(f, "utf8").replace(/```[\s\S]*?```/g, "");
    for (const m of text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)/g)) if (!existsSync(join(dirname(f), m[1]))) problems.push({ file: f, line: text.slice(0, m.index).split("\n").length, rule: "links", text: `${m[1]} doesn't exist` });
    for (const m of text.matchAll(/`((?:docs|specs|src|scripts|tokens|reference|licenses|vendor)\/[\w./-]+\.(?:md|mjs|tsx?|css|json|txt))`/g)) {
      const planned = catalog.some((c) => c.file === m[1] || c.demo === m[1] || c.file.replace(/\.tsx$/, "-clean.tsx") === m[1]) || m[1].startsWith("src/beautiful/official/") || m[1] === "src/blocks/sidebar-frame.tsx";
      if (!planned && !existsSync(m[1])) problems.push({ file: f, line: text.slice(0, m.index).split("\n").length, rule: "links", text: `${m[1]} doesn't exist` });
    }
  }
}

const shown = process.argv.includes("--all") ? problems : problems.slice(0, 40);
for (const p of shown) console.log(`✗ ${p.file}${p.line ? `:${p.line}` : ""}  ${p.rule} – ${p.text}`);
if (shown.length < problems.length) console.log(`… and ${problems.length - shown.length} more (--all shows them)`);
console.log(problems.length ? `\n${problems.length} problems in ${new Set(problems.map((p) => p.file)).size} files` : `✓ ${files.length} components of this kit follow the rules${wanted.length ? "" : ", tokens are current, every link resolves"}`);
process.exit(problems.length ? 1 : 0);
