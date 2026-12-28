// Writes the npm package `enigma-kit` into package/: every component, block, illustration and the kernel as plain ES
// modules with their types, plus the tokens. The kit's own package.json stays private: this folder is what gets published.
//   npm run package            build it
//   npm publish ./package      put it on npm
// Beautiful UI's components stay out, as in the registry: they come from their maker and need Tailwind.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { parseSync } from "vite";
import { createLibrary } from "./library.mjs";

const OUT = "package";
const SITE = "https://enigma-kit.vercel.app";
const REPO = "https://github.com/pacifio/enigma-kit";
const kit = JSON.parse(readFileSync("package.json", "utf8"));

// Only a folder this script has written is thrown away
if (existsSync(OUT) && JSON.parse(readFileSync(`${OUT}/package.json`, "utf8")).name !== "enigma-kit") throw new Error(`${OUT}/ is something else. Move it away first.`);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

/* ---------- Code and types ---------- */

const library = createLibrary();
// What may be handed on is what the registry offers: official Pro files are left out there already
const items = library.components().map((name) => ({ name, file: library.entry(name).files[0].path.replace(/\.tsx?$/, "") }));
const config = `${OUT}/tsconfig.json`;
writeFileSync(config, JSON.stringify({
  extends: "../tsconfig.json",
  compilerOptions: { noEmit: false, allowJs: false, incremental: false, allowImportingTsExtensions: false, declaration: true, rootDir: "../src", outDir: "dist", plugins: [], paths: { "@/*": ["../src/*"] } },
  include: [], files: ["../src/kernel/index.ts", ...items.map((i) => `../src/${i.file}.tsx`)],
}));
execFileSync("node_modules/.bin/tsc", ["-p", config], { stdio: "inherit" });
rmSync(config);

const written = readdirSync(`${OUT}/dist`, { recursive: true }).map((f) => f.split("\\").join("/")).filter((f) => /\.(js|d\.ts)$/.test(f));
const modules = new Set(written.filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)));
/** "@/kernel" and "./model" as Node and every bundler find them: relative, with the ending */
const pointed = (from, spec) => {
  if (!/^(@\/|\.\.?\/)/.test(spec)) return spec;
  const to = spec.startsWith("@/") ? spec.slice(2) : posix.join(dirname(from), spec);
  const hit = [to, `${to}/index`].find((m) => modules.has(m));
  if (!hit) throw new Error(`${from} imports ${spec}, which is not in the package`);
  const path = posix.relative(dirname(from), hit);
  return `${path.startsWith(".") ? path : `./${path}`}.js`;
};
for (const f of written) {
  const code = readFileSync(`${OUT}/dist/${f}`, "utf8");
  writeFileSync(`${OUT}/dist/${f}`, code.replace(/(\bfrom\s*|\bimport\s*\(\s*|^import\s+)(["'])([^"'\n]+)\2/gm, (whole, before, q, spec) => (/^(@\/|\.\.?\/)/.test(spec) ? `${before}${q}${pointed(f, spec)}${q}` : whole)));
}

/* ---------- One entry for everything ---------- */

const pascal = (name) => name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const exportsOf = (file) => {
  const code = readFileSync(`${OUT}/dist/${file}`, "utf8");
  return parseSync(file, code).program.body.filter((n) => n.type === "ExportNamedDeclaration").flatMap((n) => (n.declaration ? (n.declaration.declarations ?? [n.declaration]).map((d) => d.id.name) : n.specifiers.map((s) => s.exported.name)));
};
const owners = new Map();
for (const i of items) for (const n of new Set(exportsOf(`${i.file}.d.ts`))) owners.set(n, [...(owners.get(n) ?? []), i]);
/** Two files can export the same name. Then the one called like it has it here, and the others only under their own path */
const ownerOf = (n) => (owners.get(n).length === 1 ? owners.get(n)[0] : owners.get(n).find((i) => n === pascal(i.name) || n === `${pascal(i.name)}Props`));
const barrel = (ending) => `${items.flatMap((i) => {
  const names = [...new Set(exportsOf(`${i.file}${ending}`))].filter((n) => ownerOf(n) === i);
  return names.length ? [`export { ${names.join(", ")} } from "./${i.file}.js";`] : [];
}).join("\n")}\n`;
writeFileSync(`${OUT}/dist/index.js`, barrel(".js"));
writeFileSync(`${OUT}/dist/index.d.ts`, barrel(".d.ts"));

/* ---------- Everything around it ---------- */

for (const f of ["tokens.css", "tailwind.css", "affectui-original.css"]) cpSync(`tokens/${f}`, `${OUT}/${f}`);
cpSync("licenses", `${OUT}/licenses`, { recursive: true });
cpSync("LICENSE", `${OUT}/LICENSE`);
writeFileSync(`${OUT}/NOTICE.md`, readFileSync("NOTICE.md", "utf8").replace("# Notices\n", `# Notices\n\nWritten for the whole kit at ${REPO}. Paths are the ones there. This package has no Beautiful UI code in it.\n`));
// npm shows the page without the repository next to it: pictures come from the site, links go to GitHub
writeFileSync(`${OUT}/README.md`, readFileSync("README.md", "utf8")
  .replace(/(src|srcset|href)="(?!https?:|#)(?:\.\/)?([^"]+)"/g, (_, a, path) => `${a}="${path.startsWith("public/") ? `${SITE}/${path.slice(7)}` : `${REPO}/blob/main/${path}`}"`)
  .replace(/\]\((?!https?:|#)(?:\.\/)?([^)]+)\)/g, (_, path) => `](${path.startsWith("public/") ? `${SITE}/${path.slice(7)}` : `${REPO}/blob/main/${path}`})`));

const entry = (file) => ({ types: `./dist/${file}.d.ts`, default: `./dist/${file}.js` });
writeFileSync(`${OUT}/package.json`, `${JSON.stringify({
  name: "enigma-kit",
  version: kit.version,
  description: "React components for AI agent interfaces: agent trees, traces, approvals, budgets, streaming, context windows. Light and dark, no Tailwind needed.",
  keywords: ["ai", "agents", "ai-agents", "agent-ui", "llm", "react", "components", "ui", "design-system", "shadcn", "observability", "human-in-the-loop", "chat", "claude", "mcp"],
  license: "MIT",
  homepage: SITE,
  repository: { type: "git", url: `git+${REPO}.git` },
  bugs: `${REPO}/issues`,
  type: "module",
  sideEffects: ["*.css"],
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  exports: {
    ".": entry("index"),
    "./kernel": entry("kernel/index"),
    ...Object.fromEntries(items.map((i) => [`./${i.name}`, entry(i.file)])),
    "./tokens.css": "./tokens.css", "./tailwind.css": "./tailwind.css", "./affectui-original.css": "./affectui-original.css",
    "./package.json": "./package.json",
  },
  files: ["dist", "*.css", "licenses", "NOTICE.md"],
  peerDependencies: { react: ">=19", "react-dom": ">=19" },
  dependencies: Object.fromEntries(["@hugeicons/core-free-icons", "@hugeicons/react"].map((d) => [d, kit.devDependencies[d]])),
}, null, 2)}\n`);

const shared = [...owners].filter(([n]) => !ownerOf(n)).map(([n]) => n);
console.log(`${OUT}/: ${items.length} items, ${owners.size} exports. Only under their own path, because two files use the name: ${shared.join(", ")}`);
