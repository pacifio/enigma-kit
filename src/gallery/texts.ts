import { releases } from "./changelog";
import { addName, groupOf, items, REGISTRY, registryJson, REPO, shelve, SITE, TAGLINE, textOf, type Docs, type Item } from "./site";

/* Every page once more as Markdown, for agents: no menu, no markup, and nothing folded away. Served by src/app */

const code = (language: string, text: string) => `\`\`\`${language}\n${text.trim()}\n\`\`\``;
/** On one line, and without what would end a cell */
const cell = (text: string) => text.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();
/** Inside a table a type can have a backtick of its own */
const mono = (text: string) => (text.includes("`") ? `\`\` ${cell(text)} \`\`` : `\`${cell(text)}\``);
const link = (e: Item) => `[${e.name}](${SITE}${textOf(e.id)})`;

export function indexText(): string {
  return `# Enigma Kit

> ${TAGLINE} ${items.length} React components, light and dark, without Tailwind. MIT.

React 19 and TypeScript. Components never fetch or store: data goes in through props, changes come out through callbacks. Agent components share one data model, a \`run\` with \`agents\` and \`spans\`.

- Package: \`npm install enigma-kit\`, then \`enigma-kit/tokens.css\` once and \`enigma-kit/<name>\` for each component. The ones under "Extra" are not in it.
- As your own code: ${SITE}/r/{name}.json is a shadcn registry, ${SITE}/r/registry.json lists it.
- Each link below is a page in Markdown with the install command, an example, all props and the states. Without "/md" and ".md" it is the page for people, where the component runs.

## Start here

- [Install](${SITE}/md/install.md): as a package or as your own code, with the setup of page and dark mode
- [Data model](${SITE}/md/data-model.md): the types \`Run\`, \`Agent\` and \`Span\`, their units, and how to fill them from OpenTelemetry or AG-UI
- [Changelog](${SITE}/md/changelog.md): what is new in which version, now ${releases[0].version}
- [Source](${REPO}): the repository, with specs and design rules

${shelve(items).map(([name, list]) => `## ${name}\n\n${list.map((e) => `- ${link(e)}: ${cell(e.about)}`).join("\n")}`).join("\n\n")}
`;
}

/** What a spec says to somebody who uses the thing. Most of it is for whoever builds it: files, waves, the checklist */
const PARTS: Record<string, string> = { "How to build it": "How it works", "The idea": "How it works", "The idea worth taking": "How it works", "States to design": "States", "Keyboard in the reference": "Keyboard", Keyboard: "Keyboard", "Changed here": "Changed in this kit", Open: "Known limits" };
function partsOf(spec: string): string[] {
  return spec.split(/^## /m).slice(1).flatMap((part) => {
    const end = part.indexOf("\n");
    const name = PARTS[part.slice(0, end).trim()];
    // Links between specs are links between pages here, and the rest are files of the repository
    const text = part.slice(end).trim().replace(/\]\((?!https?:)([^)]+)\)/g, (_, to: string) => {
      const [, kind, slug] = /(?:^|\/)(component|block)s\/([\w-]+)\.md$/.exec(to) ?? /^()([\w-]+)\.md$/.exec(to) ?? [];
      const e = slug && items.find((x) => x.slug === slug && (kind ? x.kind === kind : x.kind !== "beautiful"));
      return `](${e ? `${SITE}${textOf(e.id)}` : `${REPO}/blob/main/${to.replace(/^(\.\.\/)+/, "")}`})`;
    });
    return name && text ? [`## ${name}`, text] : [];
  });
}

export function itemText(e: Item, docs: Docs, spec: string): string {
  const out = [`# ${e.name}`, `> ${cell(e.about)}`];
  const origin = e.tier === "free" ? "from affectUI by Florian Höller, MIT" : e.kind === "beautiful" ? "from Beautiful UI by Shane Levine, MIT" : "built in this kit, MIT";
  out.push(`- Page: ${SITE}/${e.id}\n- Group: ${groupOf(e)}\n- Origin: ${origin}\n- All components: ${SITE}/llms.txt`);
  if (e.kind === "beautiful") {
    out.push("## Install", `From the maker's own registry. It needs Tailwind CSS v4 and is not in the npm package.`, code("bash", `npx shadcn@latest add ${addName(e)}`));
  } else {
    out.push("## Install", "As a package:", code("bash", "npm install enigma-kit"), `Import \`enigma-kit/tokens.css\` once, then the component from \`enigma-kit/${e.slug}\`.`, `Or as your own code, with the registry in \`components.json\` (${SITE}/md/install.md):`, code("bash", `npx shadcn@latest add ${addName(e)}`));
  }
  if (docs.usage) {
    out.push("## Example", code("tsx", docs.usage));
    if (e.kind !== "beautiful") out.push(`The imports are the ones of the registry. With the package, \`@/components/ui/<name>\` and \`@/blocks/<name>\` are \`enigma-kit/<name>\` without \`-clean\`, and \`@/kernel\` is \`enigma-kit/kernel\`.${docs.usage.includes("@/demos/") ? ` The sample data comes with \`npx shadcn@latest add ${REGISTRY}/${e.slug}-demo\`.` : ""}`);
  }
  if (docs.props) {
    const { rows, also, name } = docs.props;
    out.push("## Props");
    if (rows.length) out.push(`| Prop | Type | Default | What it does |\n| --- | --- | --- | --- |\n${rows.map((p) => `| \`${p.name}\`${p.optional ? "" : " (required)"} | ${mono(p.type)} | ${p.default === null ? "" : mono(p.default)} | ${cell(p.about)} |`).join("\n")}`);
    if (also.length) out.push(`${rows.length ? "Also takes" : `${name} is`} ${also.map(mono).join(", ")}.`);
  }
  if (docs.types.length) out.push("## Types", code("ts", docs.types.map((t) => t.code).join("\n\n")));
  if (docs.items.length) out.push("## Built with", docs.items.map((i) => { const to = items.find((x) => x.slug === i.split("/")[1] && x.kind !== "beautiful"); return `- ${to ? link(to) : i.endsWith("/kernel") ? `The kernel, \`enigma-kit/kernel\`. Types such as \`Run\`, \`Agent\` and \`Span\`: ${SITE}/md/data-model.md` : i.split("/")[1]}`; }).join("\n"));
  out.push(...partsOf(spec));
  return `${out.join("\n\n")}\n`;
}

export const usage = `import "enigma-kit/tokens.css"; // once, in your layout
import { AgentTree } from "enigma-kit/agent-tree";

export default function Page() {
  return (
    <AgentTree
      run={{
        startedAt: Date.now() - 14_000,
        agents: [
          { id: "lead", name: "Lead" },
          { id: "coder", name: "Coder", parentId: "lead" },
        ],
        spans: [
          { id: "1", agentId: "lead", kind: "agent", name: "Fix the checkout bug", status: "running", start: 0, cost: 0.04 },
          { id: "2", agentId: "coder", kind: "agent", name: "Patch total.ts", status: "running", start: 9_000, cost: 0.11 },
        ],
      }}
    />
  );
}`;

export const installText = () => `# Install Enigma Kit

> As a package, or as single components copied into your project. It needs React 19 and no Tailwind.

- Page: ${SITE}/install
- All components: ${SITE}/llms.txt

## As a package

Everything except the components under "Extra", which come from Beautiful UI's own registry.

${code("bash", "npm install enigma-kit")}

Import the tokens once, then each component under its own name. It is the last part of its address: \`/component/agent-tree\` is \`enigma-kit/agent-tree\`. \`enigma-kit/kernel\` has the types and layouts.

${code("tsx", usage)}

## As your own code

This site is a shadcn registry. Add it to the project's \`components.json\` once. If there is no such file, \`npx shadcn@latest init\` makes one.

${code("json", registryJson(SITE))}

Then add what you need. The tokens, the kernel and everything else it is built on come along.

${code("bash", `npx shadcn@latest add ${REGISTRY}/agent-tree`)}

## Page and dark mode

The tokens don't touch the page itself. This gives it the ground and type of the components:

${code("css", "body {\n  background: var(--ds-page);\n  color: var(--ds-ink);\n  font: 400 13px/20px var(--ds-font);\n}")}

Dark is \`class="dark"\` or \`data-theme="dark"\` on \`<html>\` or on any part of the page. To follow the system, run this in the head, before the page is drawn:

${code("html", `<script>\n  document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);\n</script>`)}

## Browsers

Chrome and Edge 114, Safari 17, Firefox 125, and everything newer.
`;

/** The guide from docs/, with the types themselves. `model` is the file they are in */
export const modelText = (guide: string, model: string) => `${guide.trim().replace("`Run` in `src/kernel/model.ts`", "`Run`")}

## Types

All of these, and the functions above, come from \`enigma-kit/kernel\`, or from \`@/kernel\` with the registry.

${code("ts", model.slice(model.indexOf("export type"), model.indexOf("export type SpanNode")))}
`;

export const changelogText = () => `# Changelog of Enigma Kit

> What is new since the first version, 1.0.0.

- Page: ${SITE}/changelog
- All components: ${SITE}/llms.txt

${releases.map((r) => `## ${r.version} (${r.date})\n\n${[...r.changes.map((c) => { const e = items.find((x) => x.id === c.id); return `- ${c.kind === "new" ? "New" : "Changed"}: ${e ? link(e) : c.id}. ${c.text}`; }), ...(r.notes ?? []).map((n) => `- ${n}`)].join("\n")}`).join("\n\n")}
`;
