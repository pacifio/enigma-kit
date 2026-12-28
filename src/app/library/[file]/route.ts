import { createLibrary } from "../../../../scripts/library.mjs";

/* What the page about an item shows: usage, props, files. See `Docs` in src/gallery/entries.ts */

export const dynamic = "force-static";
export const generateStaticParams = () => createLibrary().components().map((name) => ({ file: `${name}.json` }));

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = (await params).file.replace(/\.json$/, "");
  const found = createLibrary().docs(name);
  return Response.json(found ?? { error: `Nothing here is called ${name}` }, { status: found ? 200 : 404 });
}
