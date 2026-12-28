import catalog from "../../catalog.json";

/*
 * What the pages, the texts for agents and the sitemap all need to know: where the site is, what is on it, and which
 * address each thing has. No components in here, so a route without React can read it too.
 */

export const SITE = "https://enigma.pacifio.dev";
export const REPO = "https://github.com/pacifio/enigma-kit";
export const REGISTRY = "@enigma-kit";
export const TAGLINE = "Components for interfaces to AI agents: what they do, what it costs and when they need you.";

export type Item = {
  /** Also its address: "component/agent-tree" */
  id: string; slug: string; name: string; kind: "component" | "block" | "beautiful"; section: string; tier: string; file: string; official?: string; spec: string; about: string; url: string;
  wave?: number; order?: number; engine?: string; effort?: string; near?: string | null; verdict?: string; needs?: string[]; reference?: string;
};
export const items: Item[] = (catalog as unknown as Omit<Item, "id">[]).map((c) => ({ ...c, id: `${c.kind}/${c.slug}` }));

/** The groups of the menu, in its order */
export const GROUPS = [
  "Asking a person", "Row lists", "Trails", "Timelines", "Graphs", "Flows", "Agent charts", "Cells and strips", "Agent tables", "Boards", "Card decks", "Treemaps", "Text that streams", "Scenes",
  "App shell", "Chat", "Data display", "Inputs", "Navigation", "Buttons", "Cards", "Text", "Feedback", "Sidebars", "Blocks", "Extra",
] as const;
/** The families of the largest section, by what a person looks for. Everything else is grouped by its section */
const FAMILY: Record<string, string> = { graph: "Graphs", timeline: "Timelines", rows: "Row lists", cells: "Cells and strips", rail: "Trails", stream: "Text that streams", stage: "Scenes", chart: "Agent charts", board: "Boards", deck: "Card decks", ask: "Asking a person", flow: "Flows", table: "Agent tables", treemap: "Treemaps" };
export const groupOf = (e: Pick<Item, "kind" | "section" | "engine">) => (e.kind === "beautiful" ? "Extra" : e.kind === "block" ? (e.section === "Sidebars" ? "Sidebars" : "Blocks") : e.section === "Agents" ? (FAMILY[e.engine ?? ""] ?? "Row lists") : e.section);
/** Everything in the order of the menu, by group. A group nobody has put in order yet comes last */
export function shelve<T extends Pick<Item, "kind" | "section" | "engine">>(list: T[]): [string, T[]][] {
  const out = new Map<string, T[]>(GROUPS.map((n) => [n, []]));
  for (const e of list) out.set(groupOf(e), [...(out.get(groupOf(e)) ?? []), e]);
  return [...out].filter(([, l]) => l.length);
}

export const hrefOf = (id: string) => `/${id}`;
/** The same page as Markdown. The front page's is the list of everything */
export const textOf = (id: string) => (id ? `/md/${id}.md` : "/llms.txt");

/** The entry for a project's components.json */
export const registryJson = (site: string) => `{
  "registries": {
    "${REGISTRY}": "${site}/r/{name}.json"
  }
}`;
/** What `shadcn add` is told to add */
export const addName = (e: Item) => (e.kind === "beautiful" ? `https://www.beautifului.dev/r/${e.slug}.json` : `${REGISTRY}/${e.slug}`);

/** What `scripts/library.mjs` reads out of an item's source */
export type Docs = {
  name: string; file: string; usage: string | null; demo: string | null; source: string; dependencies: string[]; items: string[];
  props: { name: string; rows: { name: string; type: string; optional: boolean; default: string | null; about: string }[]; also: string[] } | null;
  types: { name: string; code: string }[];
};
/** The same for a component of Beautiful UI, which the library doesn't hand on */
export function beautifulDocs(slug: string, file: string, source: string): Docs {
  const whole = /export default (?:function )?(\w+)/.exec(source)?.[1];
  const name = whole ?? /export function (\w+)/.exec(source)?.[1] ?? "Component";
  return { name: slug, file, source, usage: `import ${whole ? name : `{ ${name} }`} from "@/${file.slice(4).replace(/\.tsx$/, "")}";\n\nexport function Example() {\n  return <${name} />;\n}\n`, demo: null, dependencies: [], items: [], props: null, types: [] };
}
