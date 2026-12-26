"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useId, useMemo, useRef, useState } from "react";
import { Announce, ChartError, cx, formatCount, plural, StatusGlyph, Style, useControllable, usePassed, useReducedMotion, useRoving } from "@/kernel";
import { Badge } from "./badge-clean";
import { FieldSource, fieldState, findQuote, SourceLines, SourceText, useSourceLines, valueInWords, type FieldState, type SourceDoc } from "./extraction-review";
import { IconButton } from "./icon-button-clean";
import { Popover } from "./popover-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Source Map – every value an agent took from a document, with a line to the words it came from.
 * Built for this kit from specs/components/source-map.md.
 *
 * Only a line that was earned is drawn. The quote has to be in the text; one that isn't gets a tag instead, and a field
 * without an answer says so. The rest is about following lines by eye: they leave under their words, run between the
 * lines of text and never over them, and two from one sentence lie next to each other. To correct what is wrong, use
 * extraction-review; the text and the lines are the same there.
 */

export type { SourceDoc, SourceField } from "./extraction-review";

export type SourceMapProps = {
  /** A field that is still being read has `pending`. It fills once that is gone */
  docs: SourceDoc[];
  /** Id of the open document */
  doc?: string | null;
  defaultDoc?: string | null;
  onDocChange?: (id: string | null) => void;
  /** Id of the field that stays lit */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  loading?: boolean;
  /** The document couldn't be read, or not to its end. A sentence that says what to do */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/** Where the values come from, in one sentence, and what is wrong with some of them in another */
export function countSources(states: readonly FieldState[]): { good: string; doubt: string } {
  const n = (s: FieldState) => states.filter((x) => x === s).length;
  const some = (count: number, text: string) => (count ? [`${formatCount(count)} ${text}`] : []);
  const good = [...some(n("found"), "from the document"), ...some(n("looked-up"), "looked up"), ...some(n("absent"), "not in the document")].join(", ");
  const doubt = [...(n("invented") ? [`${plural(n("invented"), "quote")} not found`] : []), ...some(n("unsourced"), "without a source")].join(", ");
  return { good, doubt };
}

/**
 * Values that arrive in one go are shown one after another, so the eye can follow. When many wait, several at once.
 * What was there from the start is simply there.
 */
function useFilled(docId: string | undefined, ready: readonly string[]): ReadonlySet<string> {
  const still = useReducedMotion();
  const [state, setState] = useState(() => ({ docId, shown: new Set(ready) }));
  const waiting = ready.filter((id) => !state.shown.has(id));
  const passed = usePassed(waiting.length ? waiting[0] : null, 100);
  if (state.docId !== docId) setState({ docId, shown: new Set(ready) });
  // Read again: it waits for its turn once more
  else if ([...state.shown].some((id) => !ready.includes(id))) setState({ docId, shown: new Set(ready.filter((id) => state.shown.has(id))) });
  else if (waiting.length && (still || passed)) setState({ docId, shown: new Set([...state.shown, ...waiting.slice(0, still ? undefined : Math.ceil(waiting.length / 8))]) });
  return state.docId === docId ? state.shown : new Set(ready);
}

export function SourceMap({ docs, doc: docProp, defaultDoc = null, onDocChange, selected: selectedProp, defaultSelected = null, onSelectedChange, loading, error, onRetry, className }: SourceMapProps) {
  const uid = useId();
  const body = useRef<HTMLDivElement>(null);
  const [docId, setDoc] = useControllable<string | null>(docProp, defaultDoc, onDocChange);
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const [at, setAt] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);

  const place = Math.max(0, docs.findIndex((d) => d.id === docId));
  const doc: SourceDoc | undefined = docs[place];
  const fields = useMemo(() => doc?.fields ?? [], [doc]);
  const found = useMemo(() => fields.map((f) => (f.pending ? null : findQuote(doc!.text, f.quote, f.near))), [doc, fields]);
  const filled = useFilled(doc?.id, fields.filter((f) => !f.pending).map((f) => f.id));
  // Those that are there when the document opens get no light
  const [old, setOld] = useState({ docId: doc?.id, ids: filled });
  if (old.docId !== doc?.id) setOld({ docId: doc?.id, ids: filled });
  const quotes = useMemo(() => found.map((q, i) => (filled.has(fields[i].id) ? q : null)), [found, filled, fields]);
  const states = fields.map((f, i): FieldState => (filled.has(f.id) ? fieldState(f, found[i]) : "pending"));
  const reading = states.filter((s) => s === "pending").length;

  const picked = fields.findIndex((f) => f.id === selected);
  const lit = [...new Set([at ?? focused ?? picked])].filter((i) => i >= 0);
  const [lines, remeasure] = useSourceLines(body, `${doc?.id} ${fields.length} ${[...filled].join()} ${loading}`);
  const keys = useRoving(fields.length);

  function openDoc(by: number) {
    const next = docs[place + by];
    if (!next) return;
    setAt(null);
    setSelected(null);
    setDoc(next.id);
  }

  if (loading && !docs.length) {
    return (
      <Loading className={cx("ds-smap", className)} label="Loading the document">
        <Style name="source-map">{css}</Style>
        <header><div><Skeleton line width={200} /><Skeleton line={16} height={10} width={140} /></div></header>
        <div className="ds-smap__body">
          <div>{["94%", "100%", "88%", "97%", "60%"].map((w) => <Skeleton key={w} line={24} width={w} />)}</div>
          <div>{[72, 96, 60, 84].map((w) => <div key={w} className="ds-smap__ghost"><Skeleton line={16} height={9} width={w} /><Skeleton line height={11} width={w + 40} /></div>)}</div>
        </div>
      </Loading>
    );
  }
  if (!doc) {
    return (
      <section className={cx("ds-smap", className)} aria-label="Source map">
        <Style name="source-map">{css}</Style>
        {error ? <div className="ds-smap__error"><ChartError text={error} onRetry={onRetry} /></div> : <p className="ds-smap__empty">No document yet. What an agent reads shows up here, with the words each value came from.</p>}
      </section>
    );
  }

  const sum = countSources(states.filter((s) => s !== "pending"));
  return (
    <section className={cx("ds-smap", className)} aria-labelledby={`${uid}-t`} aria-busy={reading > 0 || undefined}>
      <Style name="source-map">{css}</Style>
      <header>
        <div>
          <h3 id={`${uid}-t`} title={doc.title}>{doc.title}</h3>
          {doc.meta && <p>{doc.meta}</p>}
        </div>
        {docs.length > 1 && (
          <span className="ds-smap__nav">
            <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous document" disabled={place === 0} onClick={() => openDoc(-1)} />
            <span>{formatCount(place + 1)} of {formatCount(docs.length)}</span>
            <IconButton size="sm" icon={ArrowRight01Icon} label="Next document" disabled={place === docs.length - 1} onClick={() => openDoc(1)} />
          </span>
        )}
      </header>
      {error && <div className="ds-smap__error"><ChartError text={error} onRetry={onRetry} /></div>}
      <div ref={body} className="ds-smap__body">
        <SourceText key={doc.id} text={doc.text} quotes={quotes} lit={lit} reveal={focused ?? (picked < 0 ? null : picked)} label={`Text of ${doc.title}`} onPoint={setAt} onPick={(i) => setSelected(fields[i].id)} onScroll={remeasure} />
        <SourceLines lines={lines} lit={lit} light={(i) => (old.ids.has(fields[i]?.id) ? undefined : fields[i]?.id)} />
        {!fields.length ? <p className="ds-smap__empty">No fields were asked for in this document.</p> : (
          <ul className="ds-smap__list" data-scroll="" aria-label="Fields" onScroll={remeasure}>
            {fields.map((f, i) => {
              const state = states[i];
              const value = valueInWords(state === "absent" ? null : f.value, f.type);
              // A line says enough. Where there is none, or it could have led elsewhere, there is something to explain
              const more = state === "looked-up" || state === "invented" || state === "unsourced" || (!!found[i] && found[i]!.count > 1 && f.near === undefined);
              const open = i === picked && more;
              const roving = keys.item(i);
              return (
                <li key={f.id}>
                  <button
                    type="button" className="ds-smap__row" data-field={i} data-at={lit.includes(i) || undefined} title={state === "pending" ? undefined : value} aria-pressed={more ? undefined : i === picked} aria-expanded={more ? open : undefined} aria-haspopup={more ? "dialog" : undefined}
                    {...roving} onFocus={(e) => { roving.onFocus(); if (e.currentTarget.matches(":focus-visible")) setFocused(i); }} onBlur={() => setFocused(null)}
                    onPointerEnter={() => setAt(i)} onPointerLeave={() => setAt(null)} onClick={() => setSelected(i === picked ? null : f.id)}
                  >
                    <span className="ds-smap__label">{f.label}</span>
                    {state === "pending" ? error ? <span className="ds-smap__value" data-state="absent">Not read yet</span> : <span><Skeleton line height={11} width={96} /></span> : <span className="ds-smap__value" data-state={state} data-new={!old.ids.has(f.id) || undefined}>{value}</span>}
                    <span className="ds-smap__end">{state === "invented" ? <Badge tone="warning">Quote not found</Badge> : state === "unsourced" ? <Badge tone="warning">No source</Badge> : state === "looked-up" ? f.from!.source : null}</span>
                  </button>
                  {more && <Popover open={open} onClose={() => setSelected(null)} focusOnOpen={false} side="bottom" align="end" width={300} title={f.label}><FieldSource field={f} state={state} count={found[i]?.count} /></Popover>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {fields.length > 0 && (
        <footer>
          {reading > 0 ? <span><StatusGlyph status={error ? "stopped" : "running"} size={12} />{error ? "Stopped after" : "Read"} {formatCount(fields.length - reading)} of {plural(fields.length, "field")}</span> : <span>{sum.good || "Nothing has a source"}</span>}
          {sum.doubt && <span>{sum.doubt}</span>}
        </footer>
      )}
      <Announce>{reading ? "" : [`${doc.title}: ${sum.good}`, sum.doubt].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

const css = `
.ds-smap { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-smap :is(h3, ul) { margin: 0; }
.ds-smap > header p { margin: 0; }
.ds-smap h3 { font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-smap > header { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-smap > header > div { flex: 1; min-width: 0; }
.ds-smap > header p { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-smap__nav { flex: none; display: flex; align-items: center; gap: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-smap .ds-smap__empty { margin: 0; padding: 24px 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-smap__error { padding: 12px 12px 8px; }
.ds-smap__body { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 288px); column-gap: 64px; align-items: start; padding: 12px 12px 12px 16px; }
/* Its box ends at the hairlines, so that a long text is cut off by them and not in the middle of the card */
.ds-smap__body > .ds-srctext { max-height: 420px; margin-block: -12px; padding-block: 12px; }
.ds-smap__list { list-style: none; max-height: 420px; padding: 0; overflow: auto; overscroll-behavior: contain; }
.ds-smap__list > li { position: relative; }
.ds-smap__row, .ds-smap__ghost { box-sizing: border-box; width: 100%; height: 48px; padding: 6px 12px; }
.ds-smap__row { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 10px; align-items: center; border: 0; border-radius: var(--ds-radius); background: none; font: inherit; color: inherit; text-align: start; cursor: pointer; }
.ds-smap__row[data-at] { background: var(--ds-subtle); }
.ds-smap__row:is([aria-pressed="true"], [aria-expanded="true"]) { background: var(--ds-subtle-strong); }
.ds-smap__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-smap__label { grid-column: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-smap__value { grid-column: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-smap__value[data-state="absent"] { font-weight: 400; color: var(--ds-muted); }
.ds-smap__value[data-new] { animation: ds-smap-in var(--ds-dur-4) var(--ds-ease); }
.ds-smap__end { grid-column: 2; grid-row: 1 / 3; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 20px; color: var(--ds-muted); }
.ds-smap > footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 16px; padding: 10px 16px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-smap > footer > span { display: flex; align-items: center; gap: 6px; }
.ds-smap > footer > span + span { color: var(--ds-warning); }
@keyframes ds-smap-in { from { opacity: 0; transform: translateY(4px); } }
@container (max-width: 640px) {
  .ds-smap__body { grid-template-columns: minmax(0, 1fr); row-gap: 12px; padding: 12px; }
  .ds-smap__body > .ds-srctext { max-height: 240px; margin: -12px -12px 0; padding-inline: 16px; border-bottom: 0.5px solid var(--ds-border); }
  /* No room for lines. What was used is underlined, and lights up together with its field */
  .ds-smap .ds-srclines { display: none; }
  .ds-smap .ds-srctext mark { text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 4px; }
  .ds-smap__list { max-height: 408px; }
}
@media (prefers-reduced-motion: reduce) { .ds-smap__value[data-new] { animation: none; } }
`;
