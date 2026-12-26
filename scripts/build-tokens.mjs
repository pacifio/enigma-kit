// Turns tokens/tokens.json into the CSS files the kit loads. Run after every token edit.
//   npm run tokens               writes the files
//   npm run tokens -- --check    writes nothing, fails if a generated file is out of date
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const check = process.argv.includes("--check");
const stale = [];
function write(path, text) {
  if (!check) writeFileSync(path, text);
  else if (!existsSync(path) || readFileSync(path, "utf8") !== text) stale.push(path.split(/[\\/]/).pop());
}

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "tokens");
const { groups } = JSON.parse(readFileSync(join(dir, "tokens.json"), "utf8"));
const all = groups.flatMap((g) => g.tokens.map((t) => ({ ...t, group: g.name })));
const DARK = `.dark,\n[data-theme="dark"]`;
const LIGHT = `:root,\n.light,\n[data-theme="light"]`;
const SCOPES = `:root,\n.light,\n.dark,\n[data-theme]`;
const banner = (what) => `/* ${what}\n * Generated from tokens/tokens.json by scripts/build-tokens.mjs – edit the JSON, not this file. */\n\n`;

let light = "";
let dark = "";
for (const g of groups) {
  light += `  /* ${g.name} */\n`;
  for (const t of g.tokens) light += `  --ds-${t.name}: ${t.value ?? t.light};\n`;
  const themed = g.tokens.filter((t) => t.dark);
  if (themed.length) dark += `  /* ${g.name} */\n` + themed.map((t) => `  --ds-${t.name}: ${t.dark};\n`).join("");
}
// Aliases such as --ds-kind-llm must be re-read inside a nested .dark, so they are repeated there
dark += `  /* Aliases, re-read in this theme */\n` + all.filter((t) => t.value?.includes("var(")).map((t) => `  --ds-${t.name}: ${t.value};\n`).join("");

const aui = all.filter((t) => t.aui).map((t) => `  --aui-${t.aui}: var(--ds-${t.name});`).join("\n");
write(
  join(dir, "tokens.css"),
  banner("Design tokens for every component in this kit, light and dark.") +
    `${LIGHT} {\n  color-scheme: light;\n${light}}\n\n${DARK} {\n  color-scheme: dark;\n${dark}}\n\n` +
    `/* The MIT affectUI components read --aui-*. This feeds them from the tokens above; it is repeated on every\n * theme scope so a dark panel inside a light page resolves its own values. */\n${SCOPES} {\n${aui}\n}\n`,
);

const changed = all.filter((t) => t.original);
const orig = (mode) => changed.map((t) => `  --ds-${t.name}: ${t.original[mode]};`).join("\n");
write(
  join(dir, "affectui-original.css"),
  banner("Optional. Import after tokens.css to get affectUI's own values back where this kit raised contrast.") +
    `${LIGHT} {\n${orig("light")}\n}\n\n${DARK} {\n${orig("dark")}\n}\n`,
);

const bui = all.flatMap((t) => (t.bui ?? []).map((n) => `  --${n}: var(--ds-${t.name});`)).join("\n");
write(
  join(dir, "bridge-beautiful-ui.css"),
  banner("Feeds Beautiful UI's token names from the kit's tokens, so both component sets share one look.\n * Import after Beautiful UI's own stylesheet.") +
    `${SCOPES} {\n${bui}\n  --stripe: var(--ds-grid-line);\n  --tooltip-bg: #1f1f22;\n  --tooltip-fg: rgba(255, 255, 255, 0.92);\n  --tooltip-muted: rgba(255, 255, 255, 0.62);\n  --tooltip-border: rgba(255, 255, 255, 0.14);\n  --font-inter: var(--ds-font);\n  --font-mono-face: var(--ds-font-mono);\n}\n`,
);

const color = (t) => ["Text", "Surfaces", "Borders", "Actions", "Status", "Palette", "Agent roles"].includes(t.group);
const tw = [
  ...all.filter(color).map((t) => `  --color-ds-${t.name}: var(--ds-${t.name});`),
  ...all.filter((t) => t.name.startsWith("radius")).map((t) => `  --radius-ds${t.name === "radius" ? "" : t.name.replace("radius", "")}: var(--ds-${t.name});`),
  ...all.filter((t) => t.name.startsWith("shadow-")).map((t) => `  --shadow-ds-${t.name.replace("shadow-", "")}: var(--ds-${t.name});`),
  ...all.filter((t) => t.name.startsWith("text-")).map((t) => `  --text-ds-${t.name.replace("text-", "")}: var(--ds-${t.name});`),
  `  --ease-ds: var(--ds-ease);`,
];
write(
  join(dir, "tailwind.css"),
  banner("Optional, for projects on Tailwind v4: bg-ds-surface, text-ds-muted, rounded-ds-lg, shadow-ds-card …") + `@theme inline {\n${tw.join("\n")}\n}\n`,
);

// W3C design-token format, for Figma / Style Dictionary / other tools
const typeOf = (t) => (color(t) ? "color" : t.name.startsWith("dur") ? "duration" : /^(ease|spring)$/.test(t.name) ? "cubicBezier" : /^font/.test(t.name) ? "fontFamily" : t.name.startsWith("shadow") ? "shadow" : "dimension");
const dtcg = {};
for (const t of all) dtcg[t.name] = { $type: typeOf(t), $value: t.value ?? t.light, $description: t.use, ...(t.dark ? { $extensions: { "mode.dark": t.dark } } : {}) };
write(join(dir, "tokens.dtcg.json"), JSON.stringify({ ds: dtcg }, null, 2) + "\n");
if (stale.length) {
  console.error(`Out of date: ${stale.join(", ")}. Run npm run tokens`);
  process.exit(1);
}
console.log(`${all.length} tokens ${check ? "match" : "→"} tokens.css, affectui-original.css, bridge-beautiful-ui.css, tailwind.css, tokens.dtcg.json`);
