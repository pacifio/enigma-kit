// How much of the system exists. Two different questions, kept apart:
//   1. Does the kit know every component on the two sites?  Has to be 100%, otherwise this fails.
//   2. How many of them are working code already?           Grows as you build.
//   npm run coverage                   prints both, writes COVERAGE.md
//   npm run coverage -- --next [n]     the next n items to build, one slug per line
//   npm run coverage -- --strict       also fails while anything is not built
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const everything = JSON.parse(readFileSync("catalog.json", "utf8"));
// Items this kit added itself are on neither site, so they don't count towards what is known from there
const extra = everything.filter((c) => c.tier === "kit");
const catalog = everything.filter((c) => c.tier !== "kit");
const live = JSON.parse(readFileSync("scripts/live-lists.json", "utf8"));

/** Where an item's code is and where it came from. null = not built */
export function stateOf(c) {
  if (c.kind === "beautiful") return existsSync(c.official) ? "official" : existsSync(c.file) ? "snapshot" : null;
  if (c.tier === "free") return existsSync(c.file) ? "source" : null;
  if (existsSync(c.file)) return "built";
  // affectUI's own file, installed with a Pro license
  return existsSync(c.file.replace(/\.tsx$/, "-clean.tsx")) ? "official" : null;
}

const affect = catalog.filter((c) => c.kind !== "beautiful");
const beautiful = catalog.filter((c) => c.kind === "beautiful");
const open = affect.filter((c) => !stateOf(c)).sort((a, b) => a.order - b.order);
// Buildable now: everything it is made of exists
const isBuilt = new Set(affect.filter(stateOf).map((c) => c.slug));
const ready = open.filter((c) => (c.needs ?? []).every((s) => isBuilt.has(s)));

if (args.includes("--next")) {
  console.log(ready.slice(0, Number(args[args.indexOf("--next") + 1]) || 1).map((c) => c.slug).join("\n"));
  process.exit(0);
}

const errors = [];
for (const kind of ["component", "block", "beautiful"]) {
  const have = new Set(catalog.filter((c) => c.kind === kind).map((c) => c.slug));
  const want = new Set(live[kind].slugs);
  for (const s of want) if (!have.has(s)) errors.push(`${kind} "${s}" is on ${live[kind].source} but not in catalog.json`);
  for (const s of have) if (!want.has(s)) errors.push(`${kind} "${s}" is in catalog.json but was not on ${live[kind].source}`);
}
for (const c of extra) for (const f of [c.file, c.demo]) if (!existsSync(f)) errors.push(`${c.slug}: ${f} is missing`);
for (const c of everything) {
  if (!existsSync(c.spec)) errors.push(`${c.slug}: spec ${c.spec} is missing`);
  if (c.reference && !existsSync(c.reference)) errors.push(`${c.slug}: reference ${c.reference} is missing`);
  if (c.tier === "free" && !existsSync(c.file)) errors.push(`${c.slug}: bundled source ${c.file} is missing`);
}
const noDemo = affect.filter((c) => stateOf(c) && !existsSync(c.demo));

const bar = (n, of) => `${"█".repeat(Math.round((n / of) * 24)).padEnd(24, "░")} ${String(n).padStart(3)} of ${of}`;
const built = (list) => list.filter(stateOf).length;
console.log(`Known (read from the sites on ${live.read})`);
for (const [kind, label] of [["component", "affectUI components"], ["block", "affectUI blocks    "], ["beautiful", "Beautiful UI       "]]) console.log(`  ${label}  ${bar(catalog.filter((c) => c.kind === kind).length, live[kind].slugs.length)}`);
console.log("Working code");
console.log(`  affectUI components  ${bar(built(affect.filter((c) => c.kind === "component")), 205)}`);
console.log(`  affectUI blocks      ${bar(built(affect.filter((c) => c.kind === "block")), 22)}`);
console.log(`  Beautiful UI         ${bar(built(beautiful), 27)}`);
if (extra.length) console.log(`  Added by this kit    ${extra.map((c) => c.slug).join(", ")}`);
const wave = open[0]?.wave;
if (open.length) console.log(`\nNext: ${ready.slice(0, 5).map((c) => c.slug).join(", ")} (wave ${wave}, ${open.filter((c) => c.wave === wave).length} left in it)`);
if (noDemo.length) console.log(`\nBuilt but without a demo: ${noDemo.map((c) => c.slug).join(", ")}`);

/* ---------- COVERAGE.md ---------- */
const WORD = { source: "MIT source", built: "Built here", official: "Official file", snapshot: "MIT snapshot" };
const row = (c) => {
  const s = stateOf(c);
  return `| [${c.name}](${c.spec}) | ${s ? `✓ ${WORD[s]}` : "To build"} | ${c.engine ?? "–"} | ${c.wave || "–"} | ${c.effort ?? "–"} |`;
};
const table = (list) => ["| Name | State | Family | Wave | Size |", "| --- | --- | --- | --- | --- |", ...list.map(row)].join("\n");
const sections = [...new Set(affect.filter((c) => c.kind === "component").map((c) => c.section))];
const md = `# Coverage

Written by \`npm run coverage\`. Don't edit it by hand.

| | On the site (${live.read}) | In this kit | Working code |
| --- | --- | --- | --- |
${[["component", "affectUI components"], ["block", "affectUI blocks"], ["beautiful", "Beautiful UI components"]].map(([k, label]) => `| ${label} | ${live[k].slugs.length} | ${catalog.filter((c) => c.kind === k).length} | ${built(catalog.filter((c) => c.kind === k))} |`).join("\n")}

"In this kit" means there is a spec, a place in the build order and, for affectUI, the vendor's reference. "Working code" means the file exists.

## affectUI components

${sections.map((s) => { const l = affect.filter((c) => c.kind === "component" && c.section === s); return `### ${s} (${built(l)} of ${l.length})\n\n${table(l)}`; }).join("\n\n")}

## affectUI blocks

${table(affect.filter((c) => c.kind === "block"))}

${extra.length ? `## Added by this kit\n\nOn neither site: the shell the gallery is made of, and what was added since.\n\n${table(extra)}\n\n` : ""}## Beautiful UI

${["| Name | State | Closest in affectUI | Decision |", "| --- | --- | --- | --- |", ...beautiful.map((c) => `| [${c.name}](${c.spec}) | ${stateOf(c) ? `✓ ${WORD[stateOf(c)]}` : "Run `npm run sync:beautiful`"} | ${c.near ?? "–"} | ${c.verdict} |`)].join("\n")}
`;
writeFileSync("COVERAGE.md", md);

if (errors.length) console.error(`\n✗ ${errors.length} gaps:\n${errors.map((e) => `  ${e}`).join("\n")}`);
const missing = open.length + noDemo.length;
if (args.includes("--strict") && missing) console.error(`\n✗ Not finished: ${open.length} to build, ${noDemo.length} without a demo`);
process.exit(errors.length || (args.includes("--strict") && missing) ? 1 : 0);
