"use client";

import { Fragment, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, ChartError, cx, Fill, Fold, foldText, formatCount, formatPercent, Hidden, isNarrow, linear, plural, RowGap, StatusGlyph, Style, TABLE_HEAD, TABLE_ROW_TALL, TableStyle, useControllable, useGlide, useLanding, useRowWindow, useSize, cutAtWords } from "@/kernel";
import { Loading, Skeleton } from "./skeleton-clean";
import { SegmentedControl } from "./segmented-control-clean";

/*
 * Rerank List – what a search found for a question, and what of it the reranker let into the prompt.
 * Built for this kit from specs/components/rerank-list.md.
 *
 * Two orders of the same rows, and people want to see what happened between them. So a row carries both ranks all the
 * time, and only its place changes. The line is a row of the table, not a border: it says in words why it stands
 * there, also when nothing is above it, which is what matters most about an answer.
 */

export type RerankChunk = {
  id: string;
  /** Where it stands: "Refunds › Coupons" */
  title: string;
  /** What it says. One line in the row, all of it when the row is opened */
  text?: string;
  /** What it comes from: "Help center" */
  source?: string;
  /** The search's score, 0 to 1. Makes the order they were found in */
  similarity: number;
  /** The reranker's score, 0 to 1. Left out while it is not scored yet, null if it couldn't be */
  relevance?: number | null;
  /** The words that matched. Without them the words of the question are marked */
  matches?: string[];
  tokens?: number;
};
export type RerankView = "found" | "reranked";
export type RankedChunk = RerankChunk & { /** 1 is the first */ found: number; /** null until all are scored */ rank: number | null; /** In the prompt */ kept: boolean };

export type RerankListProps = {
  /** What was searched for */
  query: string;
  chunks: RerankChunk[];
  /** How many go into the prompt at most */
  topK?: number;
  /** How relevant one has to be for the prompt, 0 to 1 */
  minRelevance?: number;
  /** The order they stand in. Without it they move by themselves once all are scored */
  view?: RerankView;
  onViewChange?: (view: RerankView) => void;
  /** The search is still on */
  loading?: boolean;
  /** What failed, as a sentence. What is known stays */
  error?: string;
  onRetry?: () => void;
  /** Rows before it scrolls */
  visibleRows?: number;
  title?: string;
  className?: string;
};

/** Both ranks and what is above the line. Ties keep the order they came in, what couldn't be scored goes last and never into the prompt */
export function rankChunks(chunks: readonly RerankChunk[], topK = 3, minRelevance = 0): RankedChunk[] {
  const found = [...chunks].sort((a, b) => b.similarity - a.similarity);
  const scored = found.length > 0 && found.every((c) => c.relevance !== undefined) && found.some((c) => c.relevance !== null);
  const order = scored ? [...found].sort((a, b) => (b.relevance ?? -Infinity) - (a.relevance ?? -Infinity)) : found;
  const at = new Map(found.map((c, i) => [c.id, i + 1]));
  return order.map((c, i) => ({ ...c, found: at.get(c.id)!, rank: scored ? i + 1 : null, kept: scored && i < topK && typeof c.relevance === "number" && c.relevance >= minRelevance }));
}

const SMALL = new Set("a an and are as at be by can do does for from how i in is it my of on or that the this to use used was what when where which who why will with you your".split(" "));
/** The words of a question worth marking */
export const wordsOf = (query: string) => [...new Set((foldText(query).match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !SMALL.has(w)))];
const Words = ({ text, words }: { text: string; words: readonly string[] }) => <>{cutAtWords(text, words).map((p, i): ReactNode => (p.hit ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))}</>;

const share = linear([0, 1], [0, 100], true);

export function RerankList({ query, chunks, topK = 3, minRelevance = 0, view: viewProp, onViewChange, loading, error, onRetry, visibleRows = 8, title = "What the search found", className }: RerankListProps) {
  const uid = useId();
  const [chosen, setChosen] = useControllable<RerankView | null>(viewProp, null, (v) => v && onViewChange?.(v));
  const [openId, setOpenId] = useState<string | null>(null);
  const [atId, setAtId] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const narrow = isNarrow(width);

  const ranked = useMemo(() => rankChunks(chunks, topK, minRelevance), [chunks, topK, minRelevance]);
  const done = ranked.length > 0 && ranked[0].rank !== null;
  const scored = chunks.filter((c) => c.relevance !== undefined).length;
  const scoring = scored > 0 && scored < chunks.length;
  const view: RerankView = done ? (chosen ?? "reranked") : "found";
  const shown = useMemo(() => (view === "found" ? [...ranked].sort((a, b) => a.found - b.found) : ranked), [ranked, view]);
  const kept = ranked.filter((c) => c.kept).length;
  const own = useMemo(() => wordsOf(query), [query]);

  const at = Math.max(0, shown.findIndex((c) => c.id === (atId ?? openId)));
  // The line is drawn with the row above it, so that one is always there
  const list = useRowWindow(box, shown.length, TABLE_ROW_TALL, [at, kept - 1]);
  const land = useLanding(() => box.current?.querySelector<HTMLElement>(`[data-index="${at}"] button`));
  useGlide(inner);
  const open = shown.find((c) => c.id === openId);
  // While it folds shut there is still something to read in it
  const [last, setLast] = useState(open);
  if (open && last !== open) setLast(open);

  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1, PageDown: at + list.page, PageUp: at - list.page };
    if (to[e.key] === undefined) return;
    e.preventDefault();
    const next = Math.min(shown.length - 1, Math.max(0, to[e.key]));
    setAtId(shown[next].id);
    list.show(next);
    // The line pushes the rows under it down by its own height, which show() doesn't know
    if (view === "reranked" && next >= kept && box.current && next > at) box.current.scrollTop += 28;
    land();
    if (open) setOpenId(shown[next].id);
  }

  const tokens = ranked.reduce((n, c) => n + (c.kept ? (c.tokens ?? 0) : 0), 0);
  const line = view === "reranked" && kept < shown.length;
  // The one thing nobody should miss may take two lines
  const lineHeight = narrow && done && kept === 0 ? 44 : 28;
  // Its place is kept free while they are scored and in the other order, so nothing below moves
  const room = done ? kept < shown.length : (scoring || loading) && shown.length > topK;
  const nothing = "The answer has no sources";
  const why = kept === 0 ? `${nothing}. ${topK < 1 ? "Nothing goes into the prompt" : `Nothing is ${formatPercent(minRelevance)} relevant or more`}.` : kept < topK && !minRelevance ? "Not in the prompt: could not be scored" : kept < topK ? `Not in the prompt: less than ${formatPercent(minRelevance)} relevant` : `Not in the prompt: only the best ${kept === 1 ? "one goes" : `${kept} go`} in`;
  const sentence = !chunks.length ? (loading || error ? "" : `Nothing found. ${nothing}.`) : done ? (kept ? `${kept} of ${chunks.length} go into the prompt` : `None of ${plural(chunks.length, "chunk")} goes into the prompt. ${nothing}.`) : "";
  const lineRow = (
    <tr role="row" className="ds-rerank__line" style={{ height: lineHeight }} data-none={kept === 0 || undefined} data-glide="line">
      <td role="cell" aria-colspan={narrow ? 4 : 5}>{kept === 0 && <StatusGlyph status="waiting" />}<span>{why}</span></td>
    </tr>
  );
  return (
    <section
      ref={root} className={cx("ds-rerank", className)} aria-labelledby={uid} aria-busy={loading || scoring || undefined}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open || e.defaultPrevented) return; e.preventDefault(); setOpenId(null); setAtId(open.id); land(); }}
    >
      <Style name="rerank-list">{css}</Style>
      <TableStyle />
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {done && ranked.length > 1 && <SegmentedControl<RerankView> size="sm" aria-label="Order" value={view} onChange={setChosen} options={[{ value: "found", label: "Found" }, { value: "reranked", label: "Reranked" }]} />}
        {scoring && <span>Reranked {scored} of {chunks.length}</span>}
      </header>
      <p className="ds-rerank__query" title={query}><Hidden>Searched for: </Hidden>{query}</p>
      <ChartError text={error} onRetry={onRetry} />
      {chunks.length > 0 ? (
        <div className="ds-rerank__body" style={{ height: TABLE_HEAD + Math.min(visibleRows, shown.length) * TABLE_ROW_TALL + (room ? lineHeight : 0) }}>
          <div className="ds-table" ref={box} data-narrow={narrow || undefined} onScroll={list.onScroll}>
            <div className="ds-table__in" ref={inner}>
              <table role="table" aria-labelledby={uid} aria-rowcount={shown.length + 1 + (line ? 1 : 0)}>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col" data-col="rank">Rank</th>
                    <th role="columnheader" scope="col">Chunk</th>
                    <th role="columnheader" scope="col">{narrow ? <Hidden>{view === "found" ? "Reranked" : "Found"}</Hidden> : view === "found" ? "Reranked" : "Found"}</th>
                    {!narrow && <th role="columnheader" scope="col">Similarity</th>}
                    <th role="columnheader" scope="col">Relevance</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" onKeyDown={onKeyDown}>
                  {line && kept === 0 && lineRow}
                  {list.slots.map((slot) => {
                    if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * TABLE_ROW_TALL} />;
                    const c = shown[slot];
                    const words = c.matches ?? own;
                    return (
                      <Fragment key={c.id}>
                        <tr role="row" data-index={slot} data-glide={c.id} data-out={(done && !c.kept) || undefined} data-on={c.id === openId || undefined}>
                          <td role="cell" data-col="rank">{view === "found" ? c.found : c.rank}</td>
                          <th role="rowheader" scope="row" data-col="chunk">
                            <button type="button" className="ds-table__open" tabIndex={slot === at ? 0 : -1} aria-expanded={c.id === openId} aria-controls={c.id === openId ? `${uid}-text` : undefined} title={[c.title, c.source].filter(Boolean).join("\n")} onFocus={() => setAtId(c.id)} onClick={() => setOpenId(c.id === openId ? null : c.id)}>
                              <span>{c.title}</span>{c.source && !narrow && <em>{c.source}</em>}{c.kept && <Hidden>, in the prompt</Hidden>}
                            </button>
                            {c.text && <span className="ds-rerank__text"><Words text={c.text} words={words} /></span>}
                          </th>
                          <td role="cell" data-col="moved"><Moved chunk={c} view={view} narrow={narrow} /></td>
                          {!narrow && <td role="cell" data-col="similarity"><Score value={c.similarity} /></td>}
                          <td role="cell" data-col="relevance"><Score value={c.relevance} waits={loading || scoring} /></td>
                        </tr>
                        {line && slot === kept - 1 && lineRow}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : loading ? <Outline /> : !error && <p className="ds-table__empty">Nothing found. {nothing}.</p>}
      <Fold open={!!open} id={`${uid}-text`}>
        {last && (
          <div className="ds-rerank__open" role="group" aria-label={last.title}>
            <p><b>{last.title}</b>{last.source}</p>
            {last.text && <p tabIndex={0}><Words text={last.text} words={last.matches ?? own} /></p>}
            <p>{`Found as number ${last.found}, ${formatPercent(last.similarity)} similar. `}{last.rank !== null && (typeof last.relevance === "number" ? `Reranked to number ${last.rank}, ${formatPercent(last.relevance)} relevant.` : "It could not be reranked.")}</p>
          </div>
        )}
      </Fold>
      {chunks.length > 0 && <footer className="ds-table__foot"><p>{done ? `${kept} of ${chunks.length} go into the prompt` : `${plural(chunks.length, "chunk")} found`}</p>{tokens > 0 && <span>{formatCount(tokens)} tokens</span>}</footer>}
      <Announce>{sentence}</Announce>
    </section>
  );
}

/** The other rank, and how far it is from there. In "Found" it shows where a chunk will go, afterwards where it came from */
function Moved({ chunk: { found, rank }, view, narrow }: { chunk: RankedChunk; view: RerankView; narrow: boolean }) {
  if (rank === null) return <span className="ds-table__quiet">{narrow ? "" : "–"}</span>;
  const by = found - rank;
  return (
    <>
      <span>{narrow && (view === "found" ? "to " : "was ")}{view === "found" ? rank : found}</span>
      {by !== 0 && <span className="ds-rerank__by" data-up={by > 0 || undefined}><Hidden>, {by > 0 ? "up" : "down"} </Hidden><svg width={8} height={8} viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={by > 0 ? "M4 7V1M1.5 3.5 4 1l2.5 2.5" : "M4 1v6M1.5 4.5 4 7l2.5-2.5"} /></svg>{Math.abs(by)}</span>}
    </>
  );
}

function Score({ value, waits }: { value?: number | null; waits?: boolean }) {
  return (
    <>
      <i data-waits={(value === undefined && waits) || undefined}><Fill share={typeof value === "number" ? share(value) / 100 : 0} /></i>
      <span>{typeof value === "number" ? formatPercent(value) : value === null ? <>–<Hidden> not scored</Hidden></> : "–"}</span>
    </>
  );
}

const Outline = () => <Loading label="Searching" style={{ display: "block" }}><div className="ds-table__wait">{[62, 48, 70].map((w) => <div key={w} style={{ height: TABLE_ROW_TALL }}><Skeleton line={24} width={`${w * 0.6}%`} height={10} /><Skeleton line={16} width={`${w}%`} height={8} /></div>)}</div></Loading>;

const css = `
.ds-rerank { --cols: 52px minmax(0, 1fr) 84px 108px 116px; container-type: inline-size; overflow: clip; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-rerank p { margin: 0; }
.ds-rerank > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 40px; padding: 0 8px 0 16px; }
.ds-rerank > header > span { flex: none; padding-inline-end: 8px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-rerank h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-rerank__query { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; margin: 0 16px !important; padding-bottom: 10px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-rerank__body { border-top: 0.5px solid var(--ds-border); }
.ds-rerank .ds-table tbody tr[data-index] { height: 48px; background: var(--ds-surface); }
.ds-rerank .ds-table tbody tr[data-index]:hover { background: var(--ds-subtle-solid); }
.ds-rerank .ds-table tbody tr[data-on] { background: var(--ds-subtle-strong-solid); }
.ds-rerank [data-col="rank"] { font-variant-numeric: tabular-nums; }
.ds-rerank tbody [data-col="rank"] { font-weight: 500; }
.ds-rerank [data-col="chunk"] { flex-direction: column; align-items: stretch; justify-content: center; }
.ds-rerank .ds-table__open { flex: none; }
.ds-rerank .ds-table__open > span { flex: 0 1 auto; }
.ds-rerank .ds-table__open > em { flex: 0 4 auto; }
.ds-rerank__text { overflow: hidden; text-overflow: ellipsis; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-rerank mark { font-weight: 500; color: var(--ds-ink); background: none; text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
/* What stays out steps back, but all of it can still be read */
.ds-rerank tr[data-out] :is(td, th, mark) { color: var(--ds-muted); }
.ds-rerank [data-col="moved"] { gap: 8px; font-variant-numeric: tabular-nums; }
.ds-rerank__by { display: inline-flex; align-items: center; gap: 3px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-rerank tr:not([data-out]) .ds-rerank__by[data-up] { color: var(--ds-ink); }
.ds-rerank :is([data-col="similarity"], [data-col="relevance"]) { gap: 8px; font-variant-numeric: tabular-nums; }
.ds-rerank td > i { flex: none; width: 48px; height: 6px; overflow: hidden; border-radius: 3px; background: var(--ds-subtle-strong); }
.ds-rerank td > i + span { min-width: 32px; text-align: end; }
.ds-rerank td > i > .ds-fill { background: var(--ds-slate); }
.ds-rerank [data-col="relevance"] > i > .ds-fill { background: var(--ds-accent); }
.ds-rerank tr[data-out] td > i > .ds-fill { opacity: 0.45; }
.ds-rerank td > i[data-waits] { animation: ds-rerank-waits 1.6s ease-in-out infinite; }
@keyframes ds-rerank-waits { 50% { opacity: 0.4; } }

.ds-rerank .ds-table tbody tr.ds-rerank__line { display: block; border-top: 1px solid var(--ds-accent); margin-top: -1px; border-bottom: 0.5px solid var(--ds-border); background: var(--ds-subtle-solid); }
.ds-rerank .ds-rerank__line > td { gap: 8px; padding-inline: 16px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-rerank .ds-table tbody .ds-rerank__line[data-none] { margin-top: 0; border-top: 0; background: var(--ds-warning-soft); }
.ds-rerank .ds-rerank__line[data-none] > td > span { white-space: normal; }
.ds-rerank .ds-rerank__line[data-none] > td { color: var(--ds-warning); }
.ds-rerank .ds-rerank__line > td > span { overflow: hidden; text-overflow: ellipsis; }

.ds-rerank__open { display: grid; gap: 6px; padding: 12px 16px; border-top: 0.5px solid var(--ds-border); overflow-wrap: anywhere; }
.ds-rerank__open > p:not(:nth-child(2)) { color: var(--ds-muted); }
.ds-rerank__open > p:last-child { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-rerank__open b { margin-inline-end: 8px; font-weight: 500; color: var(--ds-ink); }
.ds-rerank__open > p[tabindex] { max-height: 200px; overflow: auto; border-radius: var(--ds-radius-sm); white-space: pre-line; }
.ds-rerank__open > p[tabindex]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-rerank .ds-table__open:focus-visible { outline: none; }

.ds-rerank [data-narrow] tbody tr[data-index] { grid-template: "rank chunk relevance" 20px "rank text moved" 16px / 28px minmax(0, 1fr) auto; }
.ds-rerank [data-narrow] tbody [data-col="rank"] { grid-area: rank; align-self: start; line-height: 20px; }
.ds-rerank [data-narrow] tbody [data-col="chunk"] { grid-area: chunk / chunk / text / text; }
.ds-rerank [data-narrow] tbody [data-col="moved"] { grid-area: moved; justify-content: flex-end; gap: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-rerank [data-narrow] tbody [data-col="relevance"] { grid-area: relevance; justify-content: flex-end; }
.ds-rerank [data-narrow] td > i { width: 32px; }
.ds-rerank [data-narrow] thead tr { gap: 8px; }
.ds-rerank [data-narrow] thead [data-col="rank"] { width: 28px; }
.ds-rerank [data-narrow] thead th:last-child { margin-inline-start: auto; }
@media (prefers-reduced-motion: reduce) { .ds-rerank td > i { animation: none; } }
`;
