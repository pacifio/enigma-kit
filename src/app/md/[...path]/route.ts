import { readFileSync } from "node:fs";
import { items } from "../../../gallery/site";
import { changelogText, installText, itemText, modelText } from "../../../gallery/texts";
import { docsOf, itemOf, specOf } from "../../content";

/* Every page as Markdown, for agents: /md/component/agent-tree.md, /md/install.md */

const OWN: Record<string, () => string> = {
  install: installText,
  changelog: changelogText,
  "data-model": () => modelText(readFileSync("docs/data-model.md", "utf8"), readFileSync("src/kernel/model.ts", "utf8")),
};

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => [...Object.keys(OWN), ...items.map((e) => e.id)].map((id) => ({ path: `${id}.md`.split("/") }));

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const id = (await params).path.join("/").replace(/\.md$/, "");
  const e = itemOf(id);
  const text = Object.hasOwn(OWN, id) ? OWN[id]() : e ? itemText(e, docsOf(e), specOf(e)) : null;
  return new Response(text ?? "Nothing here. /llms.txt lists every page.\n", { status: text ? 200 : 404, headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
