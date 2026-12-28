import { Badge } from "@/components/ui/badge-clean";
import { formatDay } from "@/kernel";
import { releases, type Change, type Release } from "./changelog";
import { entryOf } from "./entries";
import { Head } from "./head";
import { inline } from "./markdown";
import { changelogPrompt } from "./prompts";
import { hrefOf } from "./site";
import { Stage } from "./stage";

/* The page behind "Changelog": every version since the first, with what is new in it running right there */

export function Changelog({ list = releases }: { list?: Release[] }) {
  return (
    <article className="g-page">
      <Head title="Changelog" about="What is new since the first version." prompt={changelogPrompt} />
      {list.map((r) => (
        <section key={r.version} className="g-release" aria-labelledby={`v${r.version}`}>
          <header>
            <h2 id={`v${r.version}`}>{r.version}</h2>
            <time dateTime={r.date}>{formatDay(r.date)}</time>
          </header>
          {r.changes.map((c) => <Row key={c.id} change={c} />)}
          {!!r.notes?.length && <ul className="g-notes">{r.notes.map((n) => <li key={n}>{inline(n)}</li>)}</ul>}
        </section>
      ))}
    </article>
  );
}

function Row({ change: c }: { change: Change }) {
  const e = entryOf(c.id);
  return (
    <section className="g-change">
      <h3>{e ? <a href={hrefOf(c.id)}>{e.name}</a> : c.id}<Badge tone={c.kind === "new" ? "success" : "neutral"}>{c.kind === "new" ? "New" : "Changed"}</Badge></h3>
      <p>{inline(c.text)}</p>
      {e?.load && <div className="g-frame"><Stage entry={e} /></div>}
    </section>
  );
}
