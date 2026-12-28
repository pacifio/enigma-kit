import type { Metadata } from "next";
import { existsSync, readFileSync } from "node:fs";
import { createLibrary } from "../../scripts/library.mjs";
import { beautifulDocs, hrefOf, items, SITE, TAGLINE, textOf, type Docs, type Item } from "../gallery/site";

/* What the pages and the texts for agents read from the kit's files while the site is built */

export function docsOf(e: Item): Docs {
  if (e.kind !== "beautiful") return createLibrary().docs(e.slug) as Docs;
  const file = existsSync(e.official!) ? e.official! : e.file;
  return beautifulDocs(e.slug, file, readFileSync(file, "utf8"));
}
export const specOf = (e: Item) => readFileSync(e.spec, "utf8");
export const itemOf = (id: string) => items.find((e) => e.id === id);

/** Title, address, the twin in Markdown and the picture for links, the same way on every page */
export function meta(id: string, name: string, description: string = TAGLINE, picture = "/media/enigma-kit.jpg"): Metadata {
  const title = id ? `${name} – Enigma Kit` : name;
  return {
    title, description,
    alternates: { canonical: hrefOf(id), types: { "text/markdown": textOf(id) } },
    openGraph: { type: "website", siteName: "Enigma Kit", title, description, url: hrefOf(id), images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture] },
  };
}

/** Facts for search engines, as schema.org has them */
export const facts = (data: object) => ({ __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replaceAll("<", "\\u003c") });
export const address = (id: string) => `${SITE}${hrefOf(id)}`;
