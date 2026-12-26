import { ArrowLeft01Icon, ArrowRight01Icon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { CodeTabs, type CodeTab } from "@/components/ui/code-tabs";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Fold, Chevron } from "@/kernel";
import { entries, groupOf, readDocs, readSpec, type Docs, type Entry } from "./entries";
import { toHtml } from "./html";
import { Markdown } from "./markdown";
import { Stage } from "./stage";

/* The page of one item: it runs on top, and below is everything needed to take it: the command, React, HTML, props */

export const REGISTRY = "@enigma-kit";
/** Where this library answers from. The registry lies next to the page, wherever that is hosted */
export const home = () => new URL(".", location.href).href.replace(/\/$/, "");
export const registryJson = () => `{
  "registries": {
    "${REGISTRY}": "${home()}/r/{name}.json"
  }
}`;

export function installTabs(what: string): CodeTab[] {
  const note = what.startsWith("http") ? <>From the maker's own registry. It needs Tailwind v4.</> : <>Everything it is built on comes along: tokens, the kernel, other components and packages. The first time, tell the project about this registry, see “components.json”.</>;
  return [
    ["npm", "npx shadcn@latest add"], ["pnpm", "pnpm dlx shadcn@latest add"], ["yarn", "yarn dlx shadcn@latest add"], ["bun", "bunx --bun shadcn@latest add"],
  ].map(([id, run]) => ({ id, label: id, language: "bash", code: `${run} ${what}`, note }));
}

const by: Record<string, { label: string; href: string }> = { free: { label: "affectUI, MIT", href: "https://www.affectui.com/" }, mit: { label: "Beautiful UI, MIT", href: "https://www.beautifului.dev/" } };

export function Page({ entry: e, order }: { entry: Entry; order: Entry[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [docs, setDocs] = useState<Docs | null>(null);
  const [failed, setFailed] = useState("");
  const [html, setHtml] = useState("");
  const [width, setWidth] = useState("wide");
  const [mounted, setMounted] = useState(false);
  useEffect(() => void readDocs(e).then(setDocs, (x: Error) => setFailed(x.message)), [e]);
  // Taken from the running demo, once it stands
  useEffect(() => {
    if (!mounted) return;
    const t = setTimeout(() => stage.current && setHtml(toHtml(stage.current, e.name)), 500);
    return () => clearTimeout(t);
  }, [mounted, e.name]);

  const beautiful = e.kind === "beautiful";
  const install = useMemo<CodeTab[]>(() => {
    if (beautiful) return installTabs(`https://www.beautifului.dev/r/${e.slug}.json`);
    const files = [`tokens/tokens.css      → import it first in your global stylesheet`, `src/kernel/            → @/kernel`, `${docs?.file ?? e.file}`, ...(docs?.items ?? []).filter((i) => !/\/(kernel|tokens)$/.test(i)).map((i) => sourceOf(i)), "licenses/              → next to the code"];
    return [
      ...installTabs(`${REGISTRY}/${e.slug}`),
      { id: "json", label: "components.json", language: "json", code: registryJson(), note: <>Add this once to the project's <code>components.json</code>. No file yet? <code>npx shadcn@latest init</code> makes one.</> },
      { id: "hand", label: "By hand", code: `${files.join("\n")}\n${docs?.dependencies.length ? `\nnpm install ${docs.dependencies.map((d) => d.replace(/@[^@/]+$/, "")).join(" ")}` : ""}`, note: <>Copy these from the kit's folder into yours. <code>docs/use-in-your-app.md</code> has the details.</> },
    ];
  }, [e, docs, beautiful]);

  const code = useMemo<CodeTab[]>(() => {
    const out: CodeTab[] = [];
    if (docs?.usage) out.push({ id: "react", label: "React", language: "tsx", code: docs.usage, note: docs.usage.includes("@/demos/") ? <>The sample data comes with <code>{`npx shadcn@latest add ${REGISTRY}/${e.slug}-demo`}</code></> : beautiful ? <>A demo with content and timers of its own. Give it props before you use it in a product.</> : undefined });
    if (html) out.push({ id: "html", label: "HTML", language: "html", code: html, note: <>One file with only the CSS it uses, in both themes. It is a still: it looks the same, but buttons do nothing until you wire them up.</> });
    if (docs?.demo && docs.demo.length > (docs.usage?.length ?? 0)) out.push({ id: "demo", label: "Full demo", language: "tsx", code: docs.demo });
    if (docs?.source) out.push({ id: "source", label: "Source", language: "tsx", code: docs.source, note: <code>{docs.file}</code> });
    return out;
  }, [docs, html, e.slug, beautiful]);

  const at = order.indexOf(e);
  const origin = by[e.tier];
  return (
    <article className="g-page">
      <header className="g-head">
        <h1>{e.name}</h1>
        <p className="g-about">{e.about}</p>
        <p className="g-tags">
          <Badge>{groupOf(e)}</Badge>
          {origin ? <a href={origin.href} target="_blank" rel="noreferrer">{origin.label}<HugeiconsIcon icon={ArrowUpRight01Icon} size={12} strokeWidth={1.5} /></a> : <span>Built in this kit</span>}
        </p>
      </header>

      {e.load ? (
        <section className="g-frame" aria-label="Preview">
          <div className="g-frame__bar">
            <SegmentedControl variant="tray" size="sm" aria-label="Width of the preview" value={width} onChange={setWidth} options={[{ value: "wide", label: "Wide" }, { value: "phone", label: "Phone" }]} />
            <Button size="sm" variant="ghost" onClick={() => window.open(`#shot/${e.id}${document.documentElement.classList.contains("dark") ? "?dark" : ""}`)}>Open alone</Button>
          </div>
          <div className="g-frame__in" data-width={width}><Stage ref={stage} entry={e} onReady={() => setMounted(true)} /></div>
        </section>
      ) : <p className="g-empty">Not in the kit yet. The specification below says how to build it.</p>}

      <Part title="Install"><CodeTabs label="Install" tabs={install} /></Part>
      <Part title="Use">
        {code.length ? <CodeTabs label="Use" tabs={code} /> : failed ? <p className="g-empty" role="alert">{failed}</p> : <div className="g-wait" />}
      </Part>
      {docs?.props && <Part title="Props"><Props docs={docs} /></Part>}
      {!!docs?.types.length && <Part title="Types"><CodeTabs label="Types" lines={12} tabs={[{ id: "types", label: "Types", language: "ts", code: docs.types.map((t) => t.code).join("\n\n") }]} /></Part>}
      {!!docs?.items.length && (
        <Part title="Built with">
          <p className="g-made">{docs.items.map((i) => { const slug = i.split("/")[1]; const to = entries.find((x) => x.slug === slug && x.kind !== "beautiful"); return to ? <a key={i} href={`#${to.id}`}>{to.name}</a> : <span key={i}>{slug}</span>; })}{docs.dependencies.map((d) => <span key={d}><code>{d.replace(/@[^@/]+$/, "")}</code></span>)}</p>
        </Part>
      )}
      <Spec entry={e} />
      <nav className="g-turn" aria-label="Neighbors">
        {order[at - 1] ? <a href={`#${order[at - 1].id}`}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} /><span><small>Before</small>{order[at - 1].name}</span></a> : <i />}
        {order[at + 1] && <a href={`#${order[at + 1].id}`} data-next=""><span><small>Next</small>{order[at + 1].name}</span><HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.5} /></a>}
      </nav>
    </article>
  );
}

const sourceOf = (item: string) => {
  const slug = item.split("/")[1];
  return entries.find((x) => x.slug === slug && x.kind !== "beautiful")?.file ?? `src/blocks/${slug}.tsx`;
};

export const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="g-part"><h2>{title}</h2>{children}</section>;

function Props({ docs }: { docs: Docs }) {
  const { rows, also, name } = docs.props!;
  return (
    <div className="g-props">
      {rows.map((p) => (
        <div key={p.name}>
          <p><code className="g-props__name">{p.name}</code>{!p.optional && <Badge tone="info">Required</Badge>}{p.default !== null && <span className="g-props__default">{p.default}</span>}</p>
          <div><code>{p.type}</code>{p.about && <p>{p.about}</p>}</div>
        </div>
      ))}
      {!!also.length && <p className="g-props__also">{rows.length ? "Also takes" : `${name} is`} {also.map((a, i) => <span key={a}>{i > 0 && ", "}<code>{a}</code></span>)}</p>}
    </div>
  );
}

function Spec({ entry: e }: { entry: Entry }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(!e.built);
  useEffect(() => void readSpec(e).then(setText), [e]);
  return (
    <section className="g-part g-spec">
      <h2><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Chevron open={open} />Specification</button></h2>
      <Fold open={open}><Markdown text={text.replace(e.about, "")} /></Fold>
    </section>
  );
}
