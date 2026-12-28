import { createLibrary } from "../../../../scripts/library.mjs";

/* The kit as a shadcn registry: /r/registry.json lists it, /r/<name>.json is one item */

export const dynamic = "force-static";
export const generateStaticParams = () => ["registry", ...createLibrary().names()].map((name) => ({ file: `${name}.json` }));

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = (await params).file.replace(/\.json$/, "");
  const library = createLibrary();
  const found = name === "registry" ? library.index() : library.entry(name);
  return Response.json(found ?? { error: `Nothing here is called ${name}` }, { status: found ? 200 : 404 });
}
