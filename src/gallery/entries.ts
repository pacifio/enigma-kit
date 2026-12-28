import type { ComponentType } from "react";
import catalog from "../../catalog.json";

export type Entry = {
  id: string; slug: string; name: string; kind: "component" | "block" | "beautiful"; section: string; tier: string; file: string; official?: string; spec: string; about: string; url: string;
  wave?: number; order?: number; engine?: string; effort?: string; near?: string | null; verdict?: string; needs?: string[]; reference?: string;
  /** Loads the demo; missing while the component isn't built */
  load?: () => Promise<{ default: ComponentType<{ still?: boolean }> }>;
  built: boolean;
};

type Mod = { default: ComponentType<{ still?: boolean }> };

/** The families of the largest section, by what a person looks for. Everything else is grouped by its section */
const FAMILY: Record<string, string> = { graph: "Graphs", timeline: "Timelines", rows: "Row lists", cells: "Cells and strips", rail: "Trails", stream: "Text that streams", stage: "Scenes", chart: "Agent charts", board: "Boards", deck: "Card decks", ask: "Asking a person", flow: "Flows", table: "Agent tables", treemap: "Treemaps" };
export const groupOf = (e: Pick<Entry, "kind" | "section" | "engine">) => (e.kind === "beautiful" ? "Extra" : e.kind === "block" ? (e.section === "Sidebars" ? "Sidebars" : "Blocks") : e.section === "Agents" ? (FAMILY[e.engine ?? ""] ?? "Row lists") : e.section);

// New files are found by themselves: add a component and a demo, and the gallery shows them
const demos = import.meta.glob<Mod>("./demos/*.tsx");
const beautiful = import.meta.glob<Mod>(["../beautiful/*.tsx", "../beautiful/official/components/primitives/*.tsx"]);
const specs = import.meta.glob<string>("../../specs/**/*.md", { query: "?raw", import: "default" });

export const entries: Entry[] = (catalog as unknown as Omit<Entry, "id" | "built">[]).map((c) => {
  const at = (path: string) => path.replace(/^src\//, "../");
  if (c.kind === "beautiful") {
    // The version from the library's own registry wins over the bundled snapshot
    const mod = beautiful[at(c.official!)] ?? beautiful[at(c.file)];
    return { ...c, id: `beautiful/${c.slug}`, built: !!mod, load: mod };
  }
  // Only what has a demo counts. Asking for the component files as well would list each of them in the first download
  const load = demos[`./demos/${c.slug}.tsx`];
  return { ...c, id: `${c.kind}/${c.slug}`, built: !!load, load };
});

/** Beautiful UI's stylesheet as text: it styles whole pages, so it is only on the page together with one of its components */
let css: Promise<string> | undefined;
export const beautifulCss = () => (css ??= fetch("./library/beautiful.css").then((res) => {
  if (!res.ok) throw new Error("The styles of Beautiful UI could not be read.");
  return res.text();
}));
const beautifulSource = import.meta.glob<string>(["../beautiful/*.tsx", "../beautiful/official/components/primitives/*.tsx"], { query: "?raw", import: "default" });

/** What `scripts/library.mjs` reads out of an item's source */
export type Docs = {
  name: string; file: string; usage: string | null; demo: string | null; source: string; dependencies: string[]; items: string[];
  props: { name: string; rows: { name: string; type: string; optional: boolean; default: string | null; about: string }[]; also: string[] } | null;
  types: { name: string; code: string }[];
};
export async function readDocs(e: Entry): Promise<Docs> {
  if (e.kind !== "beautiful") {
    const res = await fetch(`./library/${e.slug}.json`);
    if (!res.ok) throw new Error("The usage and props could not be read. Restart npm run dev.");
    return res.json();
  }
  const at = (path: string) => path.replace(/^src\//, "../");
  const file = beautifulSource[at(e.official!)] ? e.official! : e.file;
  const source = await beautifulSource[at(file)]();
  const whole = /export default (?:function )?(\w+)/.exec(source)?.[1];
  const name = whole ?? /export function (\w+)/.exec(source)?.[1] ?? "Component";
  return { name: e.slug, file, source, usage: `import ${whole ? name : `{ ${name} }`} from "@/${file.slice(4).replace(/\.tsx$/, "")}";\n\nexport function Example() {\n  return <${name} />;\n}\n`, demo: null, dependencies: [], items: [], props: null, types: [] };
}

export const readSpec = (e: Entry) => specs[`../../${e.spec}`]?.() ?? Promise.resolve("");
