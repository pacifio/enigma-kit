"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Announce, Chevron, cx, Fold, formatCount, formatPercent, plural, RichText, Rolling, Style, toggled, useAction, useControllable, useRoving, type ContextPart } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Context Compaction – an agent's memory filling up, and older parts of it turning into one short summary.
 * Built for this kit from specs/components/context-compaction.md.
 *
 * The bar and the list are the same entries in the same order. A summary carries what it replaced, so before and
 * after can't disagree. When one arrives, its slice starts as wide as the slices it swallowed and shrinks to its own
 * size; the slices next to it move along because the row does, and nothing has to be measured.
 */

export type ContextEntry = Omit<ContextPart, "kind"> & {
  kind: ContextPart["kind"] | "summary";
  /** summary: the entries it took the place of. What it saved is worked out from their tokens */
  replaces?: ContextPart[];
  /** summary: the text itself, so people can read what was kept. Markdown */
  kept?: string;
};

export type ContextCompactionProps = {
  /** What is in the window, in order. A summary stands where the first entry it replaces was. Ids stay the same */
  entries: ContextEntry[];
  /** Tokens */
  limit: number;
  /** Share of the limit from which it compacts by itself. null: only by hand */
  threshold?: number | null;
  /** Ids that are being summarized right now. Their slices and rows shimmer */
  compacting?: string[];
  /** Shows Compact now. A promise keeps the button busy; a rejection shows its reason */
  onCompact?: () => void | Promise<unknown>;
  /** Ids of the open summaries */
  open?: string[];
  defaultOpen?: string[];
  onOpenChange?: (ids: string[]) => void;
  title?: string;
  model?: string;
  /** Rows before the list scrolls */
  rows?: number;
  loading?: boolean;
  className?: string;
};

type Kind = ContextEntry["kind"];
// kernel? – the colors of context-window, which keeps them to itself. The words are short, because here they stand on every row
const KINDS: Record<Kind, { label: string; color: string }> = {
  system: { label: "System", color: "var(--ds-slate)" },
  tools: { label: "Tools", color: "var(--ds-teal)" },
  memory: { label: "Memory", color: "var(--ds-purple)" },
  files: { label: "File", color: "var(--ds-blue)" },
  results: { label: "Result", color: "var(--ds-cyan)" },
  chat: { label: "Chat", color: "var(--ds-pink)" },
  summary: { label: "Summary", color: "var(--ds-indigo)" },
};
const ROW = 28;
/** Entries of a summary that are listed before "9 more" */
const FEW = 6;

const size = (e: { tokens: number }) => (Number.isFinite(e.tokens) ? Math.max(0, e.tokens) : 0);
const total = (list: { tokens: number }[]) => list.reduce((s, e) => s + size(e), 0);

export type Slice = { id: string; ids: string[]; kind: Kind; tokens: number };
/** One slice per entry. Neighbors too thin to see share one, in the color of the largest, and no token gets lost */
export function slices(entries: ContextEntry[], room: number, thinnest = 0.01): Slice[] {
  const out: (Slice & { top: number })[] = [];
  for (const e of entries) {
    const tokens = size(e);
    if (!tokens) continue;
    const last = out[out.length - 1];
    // A summary always stands alone: it is what people look for
    if (last && room > 0 && e.kind !== "summary" && last.kind !== "summary" && tokens / room < thinnest && last.tokens / room < thinnest) {
      last.ids.push(e.id);
      last.tokens += tokens;
      if (tokens > last.top) Object.assign(last, { top: tokens, kind: e.kind });
    } else out.push({ id: e.id, ids: [e.id], kind: e.kind, tokens, top: tokens });
  }
  return out.map(({ top: _, ...s }) => s);
}

export function ContextCompaction({ entries, limit, threshold = 0.8, compacting = [], onCompact, open: openProp, defaultOpen = [], onOpenChange, title = "Context", model, rows = 7, loading, className }: ContextCompactionProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [at, setAt] = useState<string | null>(null);
  const [whole, setWhole] = useState<string[]>([]);
  const { busy, error, run } = useAction(root, heading);

  // Not useFollow: it also follows what grows inside a row, and would push a summary out of sight just as it is opened
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    if (atEnd.current && view.current) view.current.scrollTop = view.current.scrollHeight;
  }, [entries]);

  // What came in since the last render: new entries grow in, and a summary folds what stood there before it
  const [seen, setSeen] = useState({ entries, fresh: [] as string[], folding: [] as string[], last: null as ContextEntry | null });
  if (seen.entries !== entries) {
    const before = new Set(seen.entries.map((e) => e.id));
    const fresh = entries.filter((e) => !before.has(e.id));
    const folding = fresh.filter((e) => e.replaces?.some((r) => before.has(r.id)));
    setSeen({
      entries,
      fresh: seen.entries.length ? [...seen.fresh.filter((id) => entries.some((e) => e.id === id)), ...fresh.filter((e) => !folding.includes(e)).map((e) => e.id)] : [],
      folding: [...seen.folding, ...folding.map((e) => e.id)],
      last: folding[folding.length - 1] ?? seen.last,
    });
  }

  const used = total(entries);
  const scale = Math.max(limit, used, 1);
  const share = limit > 0 ? used / limit : 0;
  const auto = threshold !== null && threshold > 0 && threshold <= 1 ? threshold : null;
  const parts = useMemo(() => slices(entries, scale), [entries, scale]);
  const lit = at === null ? null : parts.find((s) => s.ids.includes(at));
  const moved = useRef(false);
  const keys = useRoving(entries.length);
  const first = loading && !entries.length;
  const width = (tokens: number) => `${(tokens / scale) * 100}%`;
  const last = seen.last?.replaces;

  return (
    <section ref={root} className={cx("ds-cpx", className)} aria-labelledby={uid} aria-busy={first || undefined} onPointerLeave={() => setAt(null)}>
      <Style name="context-compaction">{css}</Style>
      <header>
        <h3 id={uid} ref={heading} tabIndex={-1} title={title}>{title}</h3>
        {model && <span className="ds-cpx__model">{model}</span>}
      </header>
      <p className="ds-cpx__sum">
        {first ? <Skeleton line={24} height={18} width={150} /> : <><strong><Rolling value={used} duration={420} format={formatCount} /></strong> of {formatCount(limit)} tokens</>}
        {compacting.length ? <Badge tone="info" live>Compacting</Badge> : !first && (
          <Badge tone={share >= 0.95 ? "danger" : auto !== null && share >= auto ? "warning" : "neutral"}>{share > 1 ? `${formatCount(used - limit)} over` : `${formatPercent(share)} full`}</Badge>
        )}
      </p>
      <div className="ds-cpx__track" role="meter" aria-label={title} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} aria-valuetext={`${formatCount(used)} of ${formatCount(limit)} tokens`}>
        <div className="ds-cpx__bar">
          {parts.map((s) => {
            const summary = seen.folding.includes(s.id) ? entries.find((e) => e.id === s.id)?.replaces : undefined;
            return (
              <i
                key={s.id} data-dim={(lit && lit.id !== s.id) || undefined} data-busy={s.ids.some((id) => compacting.includes(id)) || undefined}
                data-new={seen.fresh.includes(s.id) || undefined} data-folding={summary ? "" : undefined}
                style={{ width: width(s.tokens), "--slice": KINDS[s.kind].color, ...(summary && { "--was": width(total(summary)) }) } as CSSProperties}
                onPointerEnter={() => setAt(s.ids[0])}
              >
                {summary?.map((r) => <b key={r.id} style={{ flexGrow: size(r), background: KINDS[r.kind].color }} />)}
              </i>
            );
          })}
        </div>
        {auto !== null && limit > 0 && <span className="ds-cpx__mark" style={{ insetInlineStart: width(auto * limit) }} />}
      </div>
      {first ? <div className="ds-cpx__wait">{[46, 38, 60, 52].map((w) => <Skeleton key={w} line={ROW} width={`${w}%`} />)}</div> : !entries.length ? (
        <p className="ds-cpx__empty">Nothing in here yet. Every message, file and result becomes a slice.</p>
      ) : (
        <ScrollArea className="ds-cpx__scroll" viewportRef={view} maxHeight={rows * ROW + ROW / 2} fade onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < ROW; }}>
          <ul className="ds-cpx__list" aria-label={`${title}, entries`}>
            {entries.map((e, i) => {
              const { ref, tabIndex, ...rove } = keys.item(i);
              const row = {
                ...rove, ref, className: "ds-cpx__row", "data-busy": compacting.includes(e.id) || undefined,
                // The newest is in sight, so that is where Tab lands until somebody has moved
                tabIndex: moved.current ? tabIndex : i === entries.length - 1 ? 0 : -1,
                onFocus: () => { moved.current = true; rove.onFocus(); setAt(e.id); }, onBlur: () => setAt(null),
              };
              const gone = e.replaces ?? [];
              const opens = !!e.kept || gone.length > 0;
              const shown = open.includes(e.id);
              const saved = total(gone) - size(e);
              const { label, color } = KINDS[e.kind];
              const inside = (
                <>
                  <i style={{ background: color }} />
                  <span className="ds-cpx__name" title={e.label}>{e.label}</span>
                  {opens && <Chevron open={shown} />}
                  {e.kind !== "summary" && <span className="ds-cpx__kind">{label}</span>}
                  <span className="ds-cpx__count">{gone.length > 0 && <span>{formatCount(total(gone))} → </span>}{formatCount(size(e))}</span>
                </>
              );
              const name = `${label}: ${e.label}, ${gone.length ? `${formatCount(total(gone))} before, ${formatCount(size(e))} now` : formatCount(size(e))}${compacting.includes(e.id) ? ", being summarized" : ""}`;
              const list = whole.includes(e.id) || gone.length <= FEW + 1 ? gone : gone.slice(0, FEW);
              return (
                <li key={e.id} data-at={lit?.ids.includes(e.id) || undefined} data-new={seen.fresh.includes(e.id) || undefined} onPointerEnter={() => setAt(e.id)}>
                  {opens ? <button type="button" {...row} aria-label={name} aria-expanded={shown} onClick={() => { atEnd.current = false; setOpen(toggled(open, e.id)); }}>{inside}</button> : <div role="group" {...row} aria-label={name}>{inside}</div>}
                  {opens && (
                    <Fold open={shown}>
                      <div className="ds-cpx__inside">
                        {e.kept && <RichText className="ds-cpx__kept" text={e.kept} />}
                        {gone.length > 0 && (
                          <>
                            <p className="ds-cpx__saved">{saved > 0 ? `Saved ${formatCount(saved)} tokens. ` : ""}Took the place of:</p>
                            <ul className="ds-cpx__gone">{list.map((r) => <li key={r.id}><i style={{ background: KINDS[r.kind].color }} /><span className="ds-cpx__name" title={r.label}>{r.label}</span><span className="ds-cpx__count">{formatCount(size(r))}</span></li>)}</ul>
                            {list.length < gone.length && <button type="button" className="ds-cpx__more" onClick={() => setWhole([...whole, e.id])}>{gone.length - list.length} more</button>}
                          </>
                        )}
                      </div>
                    </Fold>
                  )}
                  {/* The rows it replaced, for as long as they fold up into it */}
                  {seen.folding.includes(e.id) && (
                    <div className="ds-cpx__ghosts" aria-hidden="true" inert onAnimationEnd={() => setSeen((s) => ({ ...s, folding: s.folding.filter((id) => id !== e.id) }))}>
                      <div>{gone.slice(0, rows).map((r) => <div key={r.id} className="ds-cpx__row"><i style={{ background: KINDS[r.kind].color }} /><span className="ds-cpx__name">{r.label}</span><span className="ds-cpx__count">{formatCount(size(r))}</span></div>)}</div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      )}
      {error && <p className="ds-cpx__error" role="alert">{error.text}</p>}
      {(onCompact || auto !== null) && entries.length > 0 && limit > 0 && (
        <footer>
          <span>{auto !== null ? `Compacts by itself at ${formatCount(auto * limit)}` : "Compacts only by hand"}</span>
          {onCompact && <Button size="sm" variant="secondary" loading={busy === "compact"} disabled={!busy && compacting.length > 0} onClick={() => run("compact", onCompact)}>Compact now</Button>}
        </footer>
      )}
      <Announce>{compacting.length ? `Summarizing ${plural(compacting.length, "entry", "entries")}` : last ? `${plural(last.length, "entry", "entries")} became one summary, from ${formatCount(total(last))} to ${formatCount(size(seen.last!))} tokens` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-cpx { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-cpx header { display: flex; align-items: baseline; gap: 8px; }
.ds-cpx h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); }
.ds-cpx__model { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-cpx p { margin: 0; }
.ds-cpx .ds-cpx__sum { display: flex; align-items: baseline; gap: 6px; margin-block: 4px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cpx__sum strong { font-size: 20px; line-height: 24px; font-weight: 500; color: var(--ds-ink); }
.ds-cpx__sum > .ui-bdgc { margin-inline-start: auto; align-self: center; }
.ds-cpx__track { position: relative; }
.ds-cpx__bar { display: flex; height: 16px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
/* The 2px between slices are part of the slice, so its place in the bar is its real place in the window */
.ds-cpx__bar > i { position: relative; flex: none; display: flex; min-width: 3px; overflow: hidden; border-radius: 2px; background: var(--slice); box-shadow: inset -2px 0 0 var(--ds-surface); transition: opacity var(--ds-dur-2) ease, width var(--ds-dur-4) var(--ds-ease); }
.ds-cpx__bar:dir(rtl) > i { box-shadow: inset 2px 0 0 var(--ds-surface); }
.ds-cpx__bar > i[data-dim] { opacity: 0.25; }
.ds-cpx [data-busy] { animation: ds-cpx-busy 1.2s ease-in-out infinite; }
.ds-cpx__bar > i[data-new] { animation: ds-cpx-grow var(--ds-dur-4) var(--ds-ease); }
.ds-cpx__bar > i[data-folding] { animation: ds-cpx-squeeze 640ms var(--ds-ease); }
.ds-cpx__bar b { min-width: 0; box-shadow: inset -2px 0 0 var(--ds-surface); opacity: 0; animation: ds-cpx-leave 640ms ease; }
/* With an edge in the card's color, so it stands out on a slice too */
.ds-cpx__mark { position: absolute; inset-block: -4px; width: 1px; margin-inline-start: -2px; border-inline: 2px solid var(--ds-surface); background: var(--ds-ink); }
.ds-cpx__list, .ds-cpx__gone { list-style: none; margin: 0; padding: 0; }
/* 4px wider than the rows, so the scrollbar stands beside the numbers */
.ds-cpx__scroll { margin: 8px -12px 0; }
.ds-cpx__list { padding-inline: 4px; }
.ds-cpx li[data-new] > .ds-cpx__row { animation: ds-cpx-in var(--ds-dur-4) var(--ds-ease); }
.ds-cpx li[data-new] > .ds-cpx__row[data-busy] { animation: ds-cpx-busy 1.2s ease-in-out infinite; }
.ds-cpx__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: ${ROW}px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-cpx__row { cursor: pointer; }
.ds-cpx__row > i, .ds-cpx__gone i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-cpx__row > svg { color: var(--ds-muted); }
.ds-cpx li[data-at] > .ds-cpx__row { background: var(--ds-subtle); }
.ds-cpx__row:focus-visible, .ds-cpx__more:focus-visible, .ds-cpx h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cpx__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cpx__kind { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; }
.ds-cpx__count { flex: none; min-width: 44px; margin-inline-start: auto; text-align: end; font-variant-numeric: tabular-nums; }
.ds-cpx__kind + .ds-cpx__count { margin-inline-start: 0; }
.ds-cpx__count > span { color: var(--ds-muted); }
.ds-cpx__inside { padding: 2px 8px 8px 24px; }
.ds-cpx__inside .ds-cpx__kept { overflow-wrap: anywhere; }
.ds-cpx__inside .ds-cpx__saved { margin-top: 6px; color: var(--ds-muted); }
.ds-cpx__gone li { display: flex; align-items: center; gap: 8px; height: 24px; color: var(--ds-muted); }
.ds-cpx__more { all: unset; padding: 2px 4px; margin-inline-start: 12px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-cpx__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-cpx__ghosts { display: grid; grid-template-rows: 0fr; opacity: 0; color: var(--ds-muted); animation: ds-cpx-fold 640ms var(--ds-ease); }
.ds-cpx__ghosts > div { min-height: 0; overflow: hidden; }
.ds-cpx .ds-cpx__empty { padding: 20px 0 8px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-cpx__wait { margin-top: 8px; }
.ds-cpx .ds-cpx__error { margin-top: 8px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-cpx footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-cpx footer button { margin-inline-start: auto; }
@keyframes ds-cpx-busy { 50% { opacity: 0.35; } }
@keyframes ds-cpx-grow { from { width: 0; } }
@keyframes ds-cpx-in { from { opacity: 0; transform: translateY(4px); } }
@keyframes ds-cpx-squeeze { from { width: var(--was); } }
@keyframes ds-cpx-leave { 0%, 25% { opacity: 1; } }
@keyframes ds-cpx-fold { from { grid-template-rows: 1fr; opacity: 1; } }
@container (max-width: 280px) { .ds-cpx__kind { display: none; } .ds-cpx footer button { width: 100%; } }
@media (pointer: coarse) { .ds-cpx__row { height: 36px; } }
@media (prefers-reduced-motion: reduce) {
  .ds-cpx__bar > i { transition: none; }
  .ds-cpx__bar > i[data-new], .ds-cpx__bar > i[data-folding], .ds-cpx__bar b, .ds-cpx li[data-new] > .ds-cpx__row { animation: none; }
  .ds-cpx [data-busy], .ds-cpx li[data-new] > .ds-cpx__row[data-busy] { animation: none; opacity: 0.5; }
  .ds-cpx__ghosts { display: none; }
}
`;
