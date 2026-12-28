import type { ComponentType } from "react";
import { beautifulDocs, items, shelve, type Docs, type Item } from "./site";

export { groupOf, type Docs } from "./site";
export type Entry = Item & {
  /** Loads the demo; missing while the component isn't built */
  load?: () => Promise<{ default: ComponentType<{ still?: boolean }> }>;
  built: boolean;
};

type Mod = { default: ComponentType<{ still?: boolean }> };

// New files are found by themselves: add a component and a demo, and the gallery shows them
const demos = import.meta.glob<Mod>("./demos/*.tsx");
const beautiful = import.meta.glob<Mod>(["../beautiful/*.tsx", "../beautiful/official/components/primitives/*.tsx"]);

export const entries: Entry[] = items.map((c) => {
  const at = (path: string) => path.replace(/^src\//, "../");
  if (c.kind === "beautiful") {
    // The version from the library's own registry wins over the bundled snapshot
    const mod = beautiful[at(c.official!)] ?? beautiful[at(c.file)];
    return { ...c, built: !!mod, load: mod };
  }
  // Only what has a demo counts. Asking for the component files as well would list each of them in the first download
  const load = demos[`./demos/${c.slug}.tsx`];
  return { ...c, built: !!load, load };
});

/** By the groups of the menu, and one after the other */
export const shelves = shelve(entries);
export const inOrder = shelves.flatMap(([, list]) => list);
export const entryOf = (id: string) => entries.find((e) => e.id === id);

/** Beautiful UI's stylesheet as text: it styles whole pages, so it is only on the page together with one of its components */
let css: Promise<string> | undefined;
export const beautifulCss = () => (css ??= fetch("/library/beautiful.css").then((res) => {
  if (!res.ok) throw new Error("The styles of Beautiful UI could not be read.");
  return res.text();
}));
const beautifulSource = import.meta.glob<string>(["../beautiful/*.tsx", "../beautiful/official/components/primitives/*.tsx"], { query: "?raw", import: "default" });

/** With the source and the whole demo, which the HTML of a page leaves out */
export async function readDocs(e: Entry): Promise<Docs> {
  if (e.kind !== "beautiful") {
    const res = await fetch(`/library/${e.slug}.json`);
    if (!res.ok) throw new Error("The usage and props could not be read. Restart npm run dev.");
    return res.json();
  }
  const at = (path: string) => path.replace(/^src\//, "../");
  const file = beautifulSource[at(e.official!)] ? e.official! : e.file;
  return beautifulDocs(e.slug, file, await beautifulSource[at(file)]());
}
