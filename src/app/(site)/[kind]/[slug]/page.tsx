import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page } from "../../../../gallery/pages";
import { groupOf, items, REPO } from "../../../../gallery/site";
import { address, docsOf, facts, itemOf, meta, specOf } from "../../../content";

type Props = { params: Promise<{ kind: string; slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => items.map(({ kind, slug }) => ({ kind, slug }));

const read = async ({ params }: Props) => {
  const { kind, slug } = await params;
  return itemOf(`${kind}/${slug}`) ?? notFound();
};
export async function generateMetadata(props: Props): Promise<Metadata> {
  const e = await read(props);
  return meta(e.id, e.kind === "beautiful" ? `${e.name} (Beautiful UI)` : e.name, e.about, `/previews/${e.kind}-${e.slug}-dark.webp`);
}

export default async function ItemPage(props: Props) {
  const e = await read(props);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={facts({ "@graph": [
        { "@type": "SoftwareSourceCode", name: e.name, description: e.about, url: address(e.id), codeRepository: REPO, programmingLanguage: "TypeScript", runtimePlatform: "React 19", license: "https://opensource.org/license/mit" },
        { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Components", item: address("") }, { "@type": "ListItem", position: 2, name: `${groupOf(e)}: ${e.name}`, item: address(e.id) }] },
      ] })} />
      {/* The source is long, and comes later. Agents have it under /r/ */}
      <Page key={e.id} id={e.id} docs={{ ...docsOf(e), source: "", demo: null }} spec={specOf(e)} />
    </>
  );
}
