"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Analytics01Icon, File01Icon, Plug01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { Announce, ChartError, Chevron, cutAtWords, cx, findMatch, Fold, formatAgo, formatBytes, formatDay, localDay, plural, Rail, RailDot, Style, toggled, useControllable, useGlide, useNow, useRowActions } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { ChatComposer, type ComposerAttachment, type ComposerReference } from "@/components/ui/chat-composer";
import { Combobox } from "@/components/ui/combobox";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { StatCard } from "@/components/ui/stat-card";
import { TextField } from "@/components/ui/text-field-clean";
import { TrendChart } from "@/components/ui/trend-chart";

/*
 * Client Context – one client's numbers, and everything known about them on one timeline.
 * Built for this kit from specs/blocks/client-context.md.
 *
 * What was hard is that everything belongs to one client. Numbers are never handed on to the next one, not even for
 * the half second in which they would roll. A half-written note stays with the client it is about, and one that is
 * still being saved, or wasn't, does so too: it is on the timeline from the first moment and says what became of it.
 */

export type ClientOption = {
  id: string;
  name: string;
  /** Quiet text after the name in the list, searched as well: "Bakery, Lisbon" */
  hint?: string;
};
export type ClientPerson = { name: string; avatar?: string };
export type ClientFile = { id: string; name: string; bytes?: number };
export type ClientNumber = {
  id: string;
  label: string;
  value: number | string | null;
  format?: (n: number) => string;
  /** Against the period before, as a share */
  change?: number | null;
  changeLabel?: string;
  lowerIsBetter?: boolean;
  /** Draws a line under the number */
  trend?: { labels: string[]; values: (number | null)[] };
};
export type ClientEntry = {
  id: string;
  /** Epoch ms */
  at: number;
} & (
  /** "@Report title" in the text becomes a link to that report */
  | { kind: "note"; by: ClientPerson; text: string; files?: ClientFile[] }
  | { kind: "file"; by: ClientPerson; files: ClientFile[] }
  | { kind: "report"; title: string; summary?: string; rows?: { label: string; value: string }[] }
  | { kind: "app"; app: string; text: string }
);
export type ClientData = {
  numbers: ClientNumber[];
  /** In any order. The newest is on top */
  entries: ClientEntry[];
};
export type ClientNote = { text: string; files: File[]; /** Ids of the reports it names */ reports: string[] };

export type ClientContextProps = {
  clients: ClientOption[];
  /** By client. While one is missing, its page is loading: never the numbers of another */
  data: Record<string, ClientData | undefined>;
  client?: string;
  defaultClient?: string;
  /** Load the client here if it isn't in `data` yet */
  onClientChange?: (id: string) => void;
  /** Offers to create what isn't in the list. Return the new client, or a promise of it */
  onCreateClient?: (name: string) => ClientOption | Promise<ClientOption>;
  /** Who writes */
  me: ClientPerson;
  /** Shows the field. Resolve with the id the note got, so that it isn't on the page twice once `data` has it */
  onAdd?: (clientId: string, note: ClientNote) => Promise<{ id: string } | void>;
  /** Makes files buttons */
  onOpenFile?: (file: ClientFile, clientId: string) => void;
  /** Why the chosen client didn't load, as a sentence */
  error?: string;
  onRetry?: () => void;
  /** Entries before "Show more" */
  max?: number;
  /** Epoch ms, for tests and pictures */
  now?: number;
  className?: string;
};

type Kind = ClientEntry["kind"];
type Draft = { text: string; files: (ComposerAttachment & { file: File })[] };
/** Written here, and not in `data` yet as far as we know */
type Own = { key: string; client: string; at: number; note: ClientNote; savedAs?: string };
type Row = { key: string; entry: ClientEntry; own?: Own };

const KINDS: { id: Kind; label: string }[] = [{ id: "note", label: "Notes" }, { id: "file", label: "Files" }, { id: "report", label: "Reports" }, { id: "app", label: "App data" }];
const ICONS = { report: Analytics01Icon, app: Plug01Icon };
/** Characters of a note before it is folded */
const LONG = 320;
const EMPTY: Draft = { text: "", files: [] };

/** Everything a person could remember of an entry */
export function searchable(e: ClientEntry): string {
  if (e.kind === "note") return [e.by.name, e.text, ...(e.files ?? []).map((f) => f.name)].join("\n");
  if (e.kind === "file") return [e.by.name, ...e.files.map((f) => f.name)].join("\n");
  if (e.kind === "report") return [e.title, e.summary, ...(e.rows ?? []).flatMap((r) => [r.label, r.value])].filter(Boolean).join("\n");
  return `${e.app}\n${e.text}`;
}

/** Every word has to be somewhere in it, in any order. A note with a file is a file too */
export function matches(e: ClientEntry, query: string, kind: Kind | "all" = "all"): boolean {
  if (kind !== "all" && e.kind !== kind && !(kind === "file" && e.kind === "note" && e.files?.length)) return false;
  const words = query.trim().split(/\s+/).filter(Boolean);
  const text = words.length ? searchable(e) : "";
  return words.every((w) => findMatch(text, w));
}

/** Cuts a note at the reports it names. The longest title wins: "@Q3 review 2" isn't "@Q3 review" */
export function cutAtReports(text: string, reports: { id: string; title: string }[]): { text: string; report?: string }[] {
  const known = [...reports].filter((r) => r.title).sort((a, b) => b.title.length - a.title.length);
  const out: { text: string; report?: string }[] = [];
  let from = 0;
  for (let i = text.indexOf("@"); i >= 0; i = text.indexOf("@", i + 1)) {
    if (i > 0 && !/[\s(]/.test(text[i - 1])) continue;
    const hit = known.find((r) => text.startsWith(r.title, i + 1) && !/^[\p{L}\p{M}\p{N}_-]/u.test(text.slice(i + 1 + r.title.length)));
    if (!hit) continue;
    if (i > from) out.push({ text: text.slice(from, i) });
    out.push({ text: `@${hit.title}`, report: hit.id });
    from = i = i + 1 + hit.title.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

export function ClientContext({ clients, data, client: clientProp, defaultClient, onClientChange, onCreateClient, me, onAdd, onOpenFile, error, onRetry, max = 12, now: nowProp, className }: ClientContextProps) {
  const uid = useId();
  const [client, setClient] = useControllable(clientProp, defaultClient ?? clients[0]?.id ?? "", onClientChange);
  const shown = data[client];
  const waiting = !!client && !shown && !error;
  const now = useNow(!!shown, 30_000, nowProp);
  const nameOf = (id: string) => clients.find((c) => c.id === id)?.name ?? "this client";

  // Both by client, or a note about one would end up with another
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [own, setOwn] = useState<Own[]>([]);
  const count = useRef(0);
  const { busy, errors, run } = useRowActions();
  const draft = drafts[client] ?? EMPTY;
  const change = (id: string, to: (d: Draft) => Draft) => setDrafts((all) => ({ ...all, [id]: to(all[id] ?? EMPTY) }));

  function save(o: Own) {
    void run(o.key, "save", () => onAdd?.(o.client, o.note), {
      done: (saved) => setOwn((all) => all.map((x) => (x.key === o.key ? { ...x, savedAs: (saved as { id: string } | undefined)?.id ?? o.key } : x))),
      fallback: "It wasn't saved.",
    });
  }
  function add(text: string, reports: string[]) {
    const o: Own = { key: `${uid}${count.current++}`, client, at: now, note: { text, files: draft.files.map((f) => f.file), reports } };
    setOwn((all) => [...all, o]);
    save(o);
  }

  const rows = useMemo<Row[]>(() => {
    const entries = shown?.entries ?? [];
    const there = new Set(entries.map((e) => e.id));
    const mine = own.filter((o) => o.client === client);
    // Once the saved one comes back with the data it takes the place of ours, under the same key
    const keyOf = new Map(mine.map((o) => [o.savedAs, o.key]));
    return [
      ...entries.map((entry) => ({ key: keyOf.get(entry.id) ?? entry.id, entry })),
      ...mine.filter((o) => !o.savedAs || !there.has(o.savedAs)).map((o) => {
        const files = o.note.files.map((f, i) => ({ id: `${o.key}-${i}`, name: f.name, bytes: f.size }));
        return { key: o.key, own: o, entry: { id: o.key, at: o.at, by: me, ...(o.note.text ? { kind: "note" as const, text: o.note.text, files } : { kind: "file" as const, files }) } };
      }),
    ].sort((a, b) => b.entry.at - a.entry.at);
  }, [shown, own, client, me]);

  const lost = own.filter((o) => o.client !== client && errors[o.key]);
  const mine = own.filter((o) => o.client === client);
  const said = mine.some((o) => errors[o.key]) ? "A note wasn't saved" : mine.length && mine.every((o) => o.savedAs) ? "Saved" : "";

  return (
    <section className={cx("ds-client", className)} aria-label={client ? `About ${nameOf(client)}` : "Clients"} aria-busy={waiting || undefined}>
      <Style name="client-context">{css}</Style>
      <header>
        <Combobox
          className="ds-client__pick" aria-label="Client" required placeholder="Find a client" emptyText="No clients yet." value={client ? [client] : []} onChange={([id]) => id && setClient(id)}
          options={clients.map((c) => ({ value: c.id, label: c.name, hint: c.hint, icon: <Avatar size={20} shape="square" name={c.name} seed={c.id} aria-hidden="true" /> }))}
          onCreate={onCreateClient && (async (name) => { const c = await onCreateClient(name); return { value: c.id, label: c.name, hint: c.hint }; })}
        />
        {lost.length > 0 && (
          <p className="ds-client__lost">
            <span>{plural(lost.length, "note")} about {nameOf(lost[0].client)} {lost.length > 1 ? "and others weren't" : "wasn't"} saved</span>
            <Button size="sm" variant="secondary" onClick={() => setClient(lost[0].client)}>Show</Button>
          </p>
        )}
      </header>
      {error && !shown && <ChartError text={error} onRetry={onRetry} />}
      {!client && <p className="ds-client__none">{clients.length ? "Pick a client to see what is known about them." : "No clients yet. What you know about each of them shows up here."}</p>}
      {waiting && (
        <Loading className="ds-client__wait" label={`Loading ${nameOf(client)}`}>
          <div className="ds-client__numbers">{[0, 1, 2].map((i) => <Skeleton key={i} height={100} radius={10} />)}</div>
          <Skeleton height={320} radius={10} />
        </Loading>
      )}
      {shown && (
        // A client of their own: numbers don't roll over from the last one, and search, filter and open notes start fresh
        <Fragment key={client}>
          {shown.numbers.length > 0 && (
            <div className="ds-client__numbers">
              {shown.numbers.map((n) => (
                <StatCard
                  key={n.id} label={n.label} value={n.value} format={n.format} change={n.change} changeLabel={n.changeLabel} lowerIsBetter={n.lowerIsBetter}
                  chart={n.trend && <TrendChart label={n.label} variant="sparkline" zero={false} height={32} labels={n.trend.labels} format={n.format} series={[{ label: n.label, values: n.trend.values, color: "var(--ds-slate)" }]} emptyText="" />}
                />
              ))}
            </div>
          )}
          <Timeline
            rows={rows} max={max} now={now} saving={busy} failed={errors} onRetry={save} onOpenFile={onOpenFile && ((f) => onOpenFile(f, client))}
            onDiscard={(o) => setOwn((all) => all.filter((x) => x !== o))}
            composer={onAdd && ((references) => (
              <ChatComposer
                placeholder={`Add what you know about ${nameOf(client)}`} aria-label={`New note about ${nameOf(client)}`} references={references}
                value={draft.text} onChange={(text) => change(client, (d) => ({ ...d, text }))} onSend={({ text, references: reports }) => add(text, reports)}
                attachments={draft.files} onAttachmentsChange={(left) => change(client, (d) => ({ ...d, files: d.files.filter((f) => left.some((l) => l.id === f.id)) }))}
                onAttach={(files) => change(client, (d) => ({ ...d, files: [...d.files, ...files.map((file) => ({ id: `${uid}f${count.current++}`, name: file.name, detail: formatBytes(file.size), file }))] }))}
              />
            ))}
          />
        </Fragment>
      )}
      <Announce>{said}</Announce>
    </section>
  );
}

function Timeline({ rows, max, now, saving, failed, onRetry, onDiscard, onOpenFile, composer }: {
  rows: Row[]; max: number; now: number; saving: Record<string, string>; failed: Record<string, { text: string }>;
  onRetry: (o: Own) => void; onDiscard: (o: Own) => void; onOpenFile?: (f: ClientFile) => void; composer?: (references: ComposerReference[]) => React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [open, setOpen] = useState<string[]>([]);
  const [room, setRoom] = useState(max);
  /** The report a mention leads to */
  const [target, setTarget] = useState<string | null>(null);

  const reports = useMemo(() => rows.flatMap(({ entry: e }) => (e.kind === "report" ? [{ id: e.id, title: e.title, at: e.at }] : [])), [rows]);
  const kinds = KINDS.filter((k) => rows.some((r) => matches(r.entry, "", k.id)));
  const hits = useMemo(() => rows.filter((r) => matches(r.entry, query, kind)), [rows, query, kind]);
  const visible = hits.slice(0, room);
  const words = query.trim().split(/\s+/).filter(Boolean);
  useGlide(box);

  function goTo(id: string) {
    setQuery("");
    setKind("all");
    setOpen((o) => (o.includes(id) ? o : [...o, id]));
    setRoom((r) => Math.max(r, rows.findIndex((x) => x.entry.id === id) + 1));
    setTarget(id);
  }
  useEffect(() => {
    if (!target) return;
    // The focus takes the page there, and the keyboard goes on from the report
    [...(box.current?.querySelectorAll<HTMLElement>("[data-report]") ?? [])].find((el) => el.dataset.report === target)?.focus();
    setTarget(null);
  }, [target]);

  const found = (text: string) => (words.length ? cutAtWords(text, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text)) : text);
  const files = (list: ClientFile[]) => (
    <ul className="ds-client__files">
      {list.map((f) => {
        const inside = <><HugeiconsIcon icon={File01Icon} size={14} strokeWidth={1.8} /><span title={f.name}>{found(f.name)}</span>{f.bytes !== undefined && <small>{formatBytes(f.bytes)}</small>}</>;
        return <li key={f.id}>{onOpenFile ? <button type="button" onClick={() => onOpenFile(f)}>{inside}</button> : <span>{inside}</span>}</li>;
      })}
    </ul>
  );
  const note = (text: string, key: string) => {
    // A hit may be further down, so nothing is folded away while somebody searches
    const long = text.length > LONG && !words.length;
    const folded = long && !open.includes(key);
    return (
      <>
        <p className="ds-client__text">{cutAtReports(folded ? `${text.slice(0, LONG).replace(/\s+\S*$/, "")} …` : text, reports).map((p, i) => (p.report ? <button key={i} type="button" className="ds-client__at" onClick={() => goTo(p.report!)}>{found(p.text)}</button> : <Fragment key={i}>{found(p.text)}</Fragment>))}</p>
        {long && <Button size="sm" variant="ghost" className="ds-client__rest" aria-expanded={!folded} onClick={() => setOpen(toggled(open, key))}>{folded ? "Show all" : "Show less"}</Button>}
      </>
    );
  };

  return (
    <Card as="section" className="ds-client__card" aria-label="Context">
      {composer?.(reports.map((r) => ({ id: r.id, label: r.title, hint: `${formatAgo(r.at, now)} ago`.replace("now ago", "just now"), icon: <HugeiconsIcon icon={Analytics01Icon} size={16} strokeWidth={1.5} /> })))}
      {rows.length > 1 && (
        <div className="ds-client__bar">
          {kinds.length > 1 && <SegmentedControl size="sm" aria-label="Show" options={[{ value: "all", label: "All" }, ...kinds.map((k) => ({ value: k.id, label: k.label }))]} value={kind} onChange={(k) => { setKind(k as Kind | "all"); setRoom(max); }} />}
          <TextField size="sm" className="ds-client__search" type="search" aria-label="Search the context" placeholder="Search" prefix={<HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.8} />} clearable value={query} onChange={(e) => { setQuery(e.target.value); setRoom(max); }} />
        </div>
      )}
      {!rows.length ? <p className="ds-client__none">Nothing known yet. {composer ? "Start with a note or a file. " : ""}Reports and app data show up here too.</p> : !hits.length ? (
        <p className="ds-client__none">Nothing found{query.trim() && <> for “{query.trim()}”</>}. <Button size="sm" variant="secondary" onClick={() => { setQuery(""); setKind("all"); }}>Show everything</Button></p>
      ) : (
        <Rail box={box} links={visible.slice(1).map((r, i) => ({ from: visible[i].key, to: r.key }))}>
          <ol aria-label="Newest first">
            {visible.map(({ key, entry: e, own: o }) => {
              const isOpen = e.kind === "report" && open.includes(e.id);
              const bad = o && failed[o.key];
              const when = formatAgo(e.at, now);
              return (
                <li key={key} className="ds-rail__item" data-glide={key} data-kind={e.kind}>
                  <RailDot id={key}>{e.kind === "note" || e.kind === "file" ? <Avatar size={20} name={e.by.name} src={e.by.avatar} aria-hidden="true" /> : <i><HugeiconsIcon icon={ICONS[e.kind]} size={14} strokeWidth={1.8} /></i>}</RailDot>
                  <div className="ds-rail__row">
                    <div className="ds-client__entry">
                      <div className="ds-client__line">
                        {e.kind === "report" ? (
                          <button type="button" className="ds-client__report" data-report={e.id} aria-expanded={isOpen} aria-controls={`${key}-more`} onClick={() => setOpen(toggled(open, e.id))}><b title={e.title}>{found(e.title)}</b><Chevron open={isOpen} /></button>
                        ) : <b>{found(e.kind === "app" ? e.app : e.by.name)}</b>}
                        {o && (saving[o.key] ? <span>Saving</span> : bad ? <Badge tone="danger">Not saved</Badge> : null)}
                        {!(o && saving[o.key]) && <time dateTime={new Date(e.at).toISOString()} title={formatDay(localDay(e.at))}>{when === "now" ? "now" : `${when} ago`}</time>}
                      </div>
                      {e.kind === "note" && note(e.text, key)}
                      {e.kind === "app" && note(e.text, key)}
                      {e.kind === "report" && e.summary && <p className="ds-client__text">{found(e.summary)}</p>}
                      {e.kind === "report" && (
                        // A hit in its rows has to be seen, so a search opens them
                        <Fold id={`${key}-more`} open={isOpen || (words.length > 0 && !!e.rows?.some((r) => words.some((w) => findMatch(`${r.label} ${r.value}`, w))))}>
                          {e.rows?.length ? <dl className="ds-client__rows">{e.rows.map((r, i) => <div key={i}><dt>{found(r.label)}</dt><dd>{found(r.value)}</dd></div>)}</dl> : <p className="ds-client__text">This report has no rows.</p>}
                        </Fold>
                      )}
                      {(e.kind === "file" || (e.kind === "note" && !!e.files?.length)) && files(e.files!)}
                      {o && bad && (
                        <div className="ds-client__bad" role="alert">
                          <span>{bad.text}</span>
                          <Button size="sm" variant="secondary" onClick={() => onRetry(o)}>Try again</Button>
                          <Button size="sm" variant="ghost" onClick={() => onDiscard(o)}>Discard</Button>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Rail>
      )}
      {hits.length > visible.length && <Button size="sm" variant="ghost" className="ds-client__more" onClick={() => setRoom(room + max * 2)}>Show {Math.min(max * 2, hits.length - visible.length)} more{hits.length - visible.length > max * 2 ? ` of ${hits.length - visible.length}` : ""}</Button>}
      <Announce>{query.trim() || kind !== "all" ? `${plural(hits.length, "entry", "entries")} found` : ""}</Announce>
    </Card>
  );
}

const css = `
.ds-client { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-client > header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.ds-client__pick { flex: 0 1 300px; min-width: 0; }
.ds-client__pick .ds-combo__icon { width: 20px; height: 20px; }
.ds-client p { margin: 0; }
.ds-client__lost { display: flex; align-items: center; gap: 8px; min-width: 0; color: var(--ds-danger); }
.ds-client > .ds-cherr { margin: 0; }
.ds-client__wait { display: grid; gap: 12px; }
.ds-client__numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 40cqw), 1fr)); gap: 12px; }
.ds-client__card.ds-client__card { gap: 12px; padding: 12px; }
.ds-client__bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.ds-client__search { flex: 0 1 220px; }
.ds-client__card > .ds-rail { margin: 0; }
.ds-client__none { padding: 28px 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-client__none .ui-btnc { margin-inline-start: 6px; }
/* Faces are 20px on a line made for 16px dots */
.ds-client .ds-rail__dot { top: 6px; margin: 0 -2px; }
.ds-client .ds-rail__dot i { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; color: var(--ds-muted); background: var(--ds-subtle-strong); }
.ds-client .ds-rail__row { padding-inline-start: 34px; padding-block: 6px 10px; }
.ds-client__entry { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 2px; }
.ds-client__line { display: flex; align-items: center; gap: 8px; max-width: 100%; min-width: 0; color: var(--ds-muted); font-size: 12px; }
.ds-client__line b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; color: var(--ds-ink); }
.ds-client__line time { flex: none; font-variant-numeric: tabular-nums; }
.ds-client__report { all: unset; display: flex; align-items: center; gap: 4px; min-width: 0; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-client__report svg { color: var(--ds-muted); }
.ds-client__text { max-width: 68ch; white-space: pre-wrap; overflow-wrap: anywhere; }
[data-kind="report"] .ds-client__text, [data-kind="app"] .ds-client__text { color: var(--ds-muted); }
.ds-client__at { all: unset; display: inline; border-radius: 4px; color: var(--ds-accent-ink); cursor: pointer; }
.ds-client__at:hover { text-decoration: underline; text-underline-offset: 3px; }
.ds-client .ds-client__rest { margin-inline-start: -8px; padding-inline: 8px; }
.ds-client mark { color: inherit; background: none; font-weight: 500; text-decoration: underline; text-decoration-color: var(--ds-placeholder); text-underline-offset: 3px; }
.ds-client .ds-fold { justify-self: stretch; }
.ds-client__rows { max-width: 420px; margin: 6px 0 2px; padding: 2px 10px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-client__rows div { display: flex; justify-content: space-between; gap: 16px; padding: 4px 0; }
.ds-client__rows div + div { border-top: 0.5px solid var(--ds-border); }
.ds-client__rows dt { min-width: 0; overflow-wrap: anywhere; color: var(--ds-muted); }
.ds-client__rows dd { flex: none; margin: 0; font-variant-numeric: tabular-nums; }
.ds-client__files { display: flex; flex-wrap: wrap; gap: 6px; max-width: 100%; margin: 4px 0 0; padding: 0; list-style: none; }
.ds-client__files li { max-width: 100%; }
.ds-client__files li > * { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 28px; padding: 0 10px; border-radius: var(--ds-radius); box-shadow: inset 0 0 0 0.5px var(--ds-border-strong); }
.ds-client__files svg { flex: none; color: var(--ds-muted); }
.ds-client__files li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-client__files small { flex: none; font-size: 12px; color: var(--ds-muted); }
.ds-client__files button { cursor: pointer; }
.ds-client__files button:hover { background: var(--ds-subtle); }
.ds-client__bad { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-top: 4px; color: var(--ds-danger); }
.ds-client__bad span { margin-inline-end: 4px; }
.ds-client__card .ds-client__more { align-self: start; }
.ds-client :is(.ds-client__report, .ds-client__at, .ds-client__files button):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
@container (max-width: 559px) {
  .ds-client__pick { flex-basis: 100%; }
  .ds-client__numbers > :last-child:nth-child(odd) { grid-column: 1 / -1; }
  .ds-client__search { flex: 1 1 100%; }
}
@media (pointer: coarse) { .ds-client__files li > * { height: 36px; } }
`;
