"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Analytics01Icon, ArrowDown01Icon, ChartUpIcon } from "@hugeicons/core-free-icons";
import { Announce, ChartError, cx, Fold, formatCost, formatCount, formatPercent, plural, RichText, shortDay, StatusGlyph, Style, useAction, useCalmText, useDrag, useFollow, formatDollars } from "@/kernel";
import { tidyAnswer } from "@/components/ui/ai-answer";
import { BreakdownChart, type BreakdownView } from "@/components/ui/breakdown-chart";
import { Button } from "@/components/ui/button-clean";
import { Card, CardHeader } from "@/components/ui/card-clean";
import { ChatComposer, type ComposerAttachment } from "@/components/ui/chat-composer";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { StatCard } from "@/components/ui/stat-card";
import { TrendChart, type TrendSeries } from "@/components/ui/trend-chart";

/*
 * Revenue Chat – a chat that answers with charts, and lets you point at a part of one to ask on.
 * Built for this kit from specs/blocks/revenue-chat.md.
 *
 * What was hard is trust. A model picks the chart, so what it sends is only a wish: it may name a column that isn't
 * there. It is checked against the rows of the query before anything is drawn, and what doesn't fit becomes a table
 * with the reason above it. Cards, charts and the stretch you marked are all added up here, from the same rows, and
 * the rows are one click away.
 */

/** From your query, never from the model. A cell that isn't what its column says counts as not known */
export type QueryColumn = { key: string; label: string; type: "day" | "text" | "number"; /** How a number is written. "percent" is a share from 0 to 1, and is never added up */ unit?: "money" | "count" | "percent" };
export type QueryResult = { columns: QueryColumn[]; rows: Record<string, string | number | null | undefined>[]; /** Where they are from: "Orders, Jan 5 to Mar 23" */ source?: string };

/** What a model may ask for. Every value but the kind and the title is the key of a column */
export type ChartSpec =
  | { kind: "trend"; title?: string; x: string; value: string; previous?: string }
  | { kind: "forecast"; title?: string; x: string; value: string; forecast: string; target?: string }
  | { kind: "split"; title?: string; by: string; parts?: string; value: string };
/** A card above the chart. The number is worked out here: added up, or the last one that is known */
export type KpiSpec = { label: string; value: string; how?: "sum" | "last"; against?: string };

export type ChartFocus = {
  /** Id of the answer with the chart */
  turn: string;
  /** The column that was pointed at, and its first and last value in the stretch. The same twice for a bar */
  column: string;
  from: string;
  to: string;
  /** "Feb 2 – Feb 16" */
  label: string;
  /** "$284K, up 18% on last year" */
  detail: string;
};

export type RevenueTurn =
  | { id: string; role: "user"; text: string; focus?: ChartFocus }
  | {
      id: string;
      role: "assistant";
      /** Markdown. It grows while the status is running */
      text: string;
      status: "running" | "done" | "stopped" | "failed";
      /** What it is doing before the first word: "Reading the orders" */
      doing?: string;
      /** What went wrong, as a sentence */
      error?: string;
      query?: QueryResult;
      /** As the model sent them. Both are checked before they are used */
      kpis?: unknown;
      chart?: unknown;
      /** Questions that lead on. Shown under the last answer */
      next?: string[];
    };
type Answer = Extract<RevenueTurn, { role: "assistant" }>;

export type RevenueChatProps = {
  /** Oldest first. Add the question and a running answer in onAsk, then let the answer grow */
  turns: RevenueTurn[];
  /** Resolve once the question is safe. Reject, and it stays in the field */
  onAsk: (question: string, focus?: ChartFocus) => unknown;
  onStop?: () => unknown;
  /** Offers "Try again" under an answer that failed or was stopped */
  onRetry?: (turnId: string) => unknown;
  /** The part of a chart the next question is about */
  defaultFocus?: ChartFocus | null;
  /** To start with, in an empty chat */
  suggestions?: string[];
  emptyTitle?: string;
  emptyText?: string;
  placeholder?: string;
  /** The conversation itself is loading */
  loading?: boolean;
  /** Why the conversation isn't here, as a sentence */
  error?: string;
  onReload?: () => void;
  className?: string;
};

/* ---------- From the model's wish to a chart ---------- */

const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const nameOf = (v: unknown, c: QueryColumn) => (c.type === "day" && isDay(text(v)) ? shortDay(text(v)) : text(v) || "–");
export const writeWith = (c: QueryColumn) => (c.unit === "money" ? formatCost : c.unit === "percent" ? (n: number) => formatPercent(n, 1) : formatCount);
const axisWith = (c: QueryColumn) => (c.unit === "money" ? formatDollars : c.unit === "percent" ? (n: number) => formatPercent(n) : formatCount);
/** Only what is known. null when nothing is */
const sum = (values: (number | null)[]) => (values.some((v) => v !== null) ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null);

export type CheckedChart =
  | { kind: "trend" | "forecast"; title: string; x: QueryColumn; value: QueryColumn; previous?: QueryColumn; forecast?: QueryColumn; target?: QueryColumn }
  | { kind: "split"; title: string; by: QueryColumn; parts?: QueryColumn; value: QueryColumn };

/** The chart, if it can be drawn from these rows, or why not */
export function readChart(spec: unknown, query: QueryResult | undefined): { chart: CheckedChart } | { problem: string } {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) return { problem: "The chart couldn't be read" };
  const s = spec as Record<string, unknown>;
  if (!query?.rows.length) return { problem: "There are no rows to draw a chart from" };
  let problem = "";
  const column = (part: string, numeric: boolean, needed = true): QueryColumn | undefined => {
    const key = s[part];
    if (key === undefined && !needed) return;
    const c = query.columns.find((x) => x.key === key);
    if (!c) problem ||= typeof key === "string" ? `The chart asks for “${key}”, which isn't in the rows` : `The chart doesn't say what its ${part} is`;
    else if (numeric && (c.type !== "number" || !query.rows.some((r) => number(r[c.key]) !== null))) problem ||= `${c.label} has no numbers to draw`;
    else return c;
  };
  const title = typeof s.title === "string" ? s.title.trim() : "";
  const value = column("value", true);
  if (s.kind === "trend" || s.kind === "forecast") {
    const x = column("x", false);
    const rest = s.kind === "trend" ? { previous: column("previous", true, false) } : { forecast: column("forecast", true), target: column("target", true, false) };
    if (!problem && query.rows.length < 2) problem = "One row is too little for a line";
    return problem || !x || !value ? { problem } : { chart: { kind: s.kind, title: title || value.label, x, value, ...rest } };
  }
  if (s.kind === "split") {
    const by = column("by", false);
    const parts = column("parts", false, false);
    if (!problem && query.rows.some((r) => (number(r[value!.key]) ?? 0) < 0)) problem = "Bars can't add up amounts below zero";
    else if (!problem && value!.unit === "percent") problem = "Shares can't be added up to a bar";
    return problem || !by || !value ? { problem } : { chart: { kind: "split", title: title || `${value.label} by ${by.label.toLowerCase()}`, by, parts, value } };
  }
  return { problem: "This kind of chart isn't known here" };
}

/** The cards that can be worked out. One that can't is left out: a card without a number says nothing */
export function readKpis(specs: unknown, query: QueryResult | undefined): { label: string; value: number; change?: number | null; column: QueryColumn }[] {
  if (!Array.isArray(specs) || !query) return [];
  return specs.flatMap((s: Partial<KpiSpec> | null) => {
    const column = query.columns.find((c) => c.key === s?.value && c.type === "number");
    if (!s || !column || typeof s.label !== "string") return [];
    const last = s.how === "last" || column.unit === "percent";
    const against = query.columns.find((c) => c.key === s.against && c.type === "number");
    // Only rows that have both numbers are compared, or one that isn't known yet would look like a loss
    const both = against ? query.rows.filter((r) => number(r[column.key]) !== null && number(r[against.key]) !== null) : [];
    const of = (rows: QueryResult["rows"], c: QueryColumn) => { const all = rows.map((r) => number(r[c.key])); return last ? all.filter((v) => v !== null).at(-1) ?? null : sum(all); };
    const value = of(query.rows, column);
    const [a, b] = against ? [of(both, column), of(both, against)] : [null, null];
    return value === null ? [] : [{ label: s.label, value, column, change: against ? (a !== null && b ? a / b - 1 : null) : undefined }];
  });
}

/** What a stretch of a line comes to */
export function focusOn(turn: string, chart: CheckedChart, query: QueryResult, a: number, b: number): ChartFocus | null {
  if (chart.kind === "split") return null;
  const rows = query.rows.slice(Math.min(a, b), Math.max(a, b) + 1);
  if (!rows.length) return null;
  const [first, last] = [rows[0], rows[rows.length - 1]];
  const { value, previous, forecast, x } = chart;
  const write = writeWith(value);
  const known = rows.map((r) => number(r[value.key]));
  let detail: string;
  if (value.unit === "percent") {
    const all = known.filter((v) => v !== null);
    detail = !all.length ? "Not known" : all.length > 1 ? `${write(all[0])} to ${write(all[all.length - 1])}` : write(all[0]);
  } else {
    const total = sum(known);
    const ahead = forecast ? sum(rows.filter((r) => number(r[value.key]) === null).map((r) => number(r[forecast.key]))) : null;
    const both = previous ? rows.filter((r) => number(r[value.key]) !== null && number(r[previous.key]) !== null) : [];
    const [now, before] = previous ? [sum(both.map((r) => number(r[value.key]))), sum(both.map((r) => number(r[previous.key])))] : [null, null];
    const change = now !== null && before ? now / before - 1 : null;
    detail = [total !== null && write(total), ahead !== null && `${write(ahead)} expected`, change !== null && (Math.abs(change) < 0.0005 ? "no change" : `${change > 0 ? "up" : "down"} ${formatPercent(Math.abs(change), 1)}`)].filter(Boolean).join(", ") || "Not known";
  }
  const [from, to] = [nameOf(first[x.key], x), nameOf(last[x.key], x)];
  return { turn, column: x.key, from: text(first[x.key]), to: text(last[x.key]), label: from === to ? from : `${from} – ${to}`, detail };
}

/* ---------- A line one can mark ---------- */

type Plot = { left: number; width: number; top: number; height: number };
/** Where the lines are inside `box`. kernel? TrendChart knows it, and should say so or draw the band itself */
function plotOf(box: HTMLElement | null): Plot | null {
  const at = box?.querySelector("[role='slider']")?.getBoundingClientRect();
  const lines = [...(box?.querySelectorAll("svg g > line") ?? [])].map((l) => ["x1", "x2", "y1"].map((k) => Number(l.getAttribute(k))));
  if (!box || !at || !lines.length) return null;
  const own = box.getBoundingClientRect();
  const ys = lines.map((l) => l[2]);
  return { left: at.left - own.left + lines[0][0], width: lines[0][1] - lines[0][0], top: at.top - own.top + Math.min(...ys), height: Math.max(...ys) - Math.min(...ys) };
}

function MarkedTrend({ turn, chart, query, focus, onFocus }: { turn: string; chart: Extract<CheckedChart, { kind: "trend" | "forecast" }>; query: QueryResult; focus: ChartFocus | null; onFocus: (f: ChartFocus) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  /** The marked stretch while it is being drawn, by hand or by keyboard. Rows, from where to where */
  const [drawn, setDrawn] = useState<{ from: number; to: number; keys?: boolean } | null>(null);
  const [plot, setPlot] = useState<Plot | null>(null);
  const { x, value, previous, forecast, target, kind } = chart;
  const { rows } = query;
  const labels = useMemo(() => rows.map((r) => nameOf(r[x.key], x)), [rows, x]);
  const series = useMemo<TrendSeries[]>(() => {
    const line = (c: QueryColumn, more?: Partial<TrendSeries>) => ({ label: c.label, values: rows.map((r) => number(r[c.key])), ...more });
    return [line(value), ...(previous ? [line(previous, { previous: true })] : []), ...(forecast ? [line(forecast, { color: "var(--ds-purple)", previous: true })] : []), ...(target ? [line(target, { color: "var(--ds-slate)" })] : [])];
  }, [rows, value, previous, forecast, target]);

  const mark = focusOn(turn, chart, query, drawn?.from ?? 0, drawn?.to ?? 0);
  const held = focus && focus.turn === turn && focus.column === x.key ? [rows.findIndex((r) => text(r[x.key]) === focus.from), rows.findLastIndex((r) => text(r[x.key]) === focus.to)] : null;
  const band = drawn ? [Math.min(drawn.from, drawn.to), Math.max(drawn.from, drawn.to)] : held && held[0] >= 0 && held[1] >= held[0] ? held : null;
  // The chart finds its size after us, and again with every new width. Its lines say when they moved
  const banded = !!band;
  useEffect(() => {
    if (!banded) return;
    const look = () => setPlot(plotOf(box.current));
    look();
    const watch = new MutationObserver(look);
    watch.observe(box.current!, { subtree: true, childList: true, attributes: true, attributeFilter: ["x2"] });
    return () => watch.disconnect();
  }, [banded]);

  const rowAt = (clientX: number, p = plotOf(box.current)) => (p && p.width > 0 ? Math.min(rows.length - 1, Math.max(0, Math.round(((clientX - box.current!.getBoundingClientRect().left - p.left) / p.width) * (rows.length - 1)))) : 0);
  const take = (from: number, to: number) => {
    const f = focusOn(turn, chart, query, from, to);
    if (f) onFocus(f);
  };
  const { dragging, handle } = useDrag({
    onMove: (s) => setDrawn({ from: rowAt(s.x - s.dx), to: rowAt(s.x) }),
    onEnd: (s, cancelled) => {
      setDrawn(null);
      if (!cancelled) take(rowAt(s.x - s.dx), rowAt(s.x));
    },
  });

  function onKeyDown(e: KeyboardEvent) {
    // While the hand is drawing, Escape belongs to the drag
    if (dragging) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const at = index ?? rows.length - 1;
      if (!drawn) return setDrawn({ from: at, to: at, keys: true });
      setDrawn(null);
      take(drawn.from, drawn.to);
    } else if (e.key === "Escape" && drawn) {
      // Lets go of the stretch and not of the point
      e.preventDefault();
      e.stopPropagation();
      setDrawn(null);
    }
  }

  const place = (i: number) => plot!.left + (i / Math.max(1, rows.length - 1)) * plot!.width;
  return (
    <div className="ds-revenue__marked" data-dragging={dragging || undefined}>
      <div
        ref={box} onPointerDown={(e) => { if ((e.target as HTMLElement).closest("[role='slider']")) handle.onPointerDown(e); }} onKeyDownCapture={onKeyDown}
        onBlur={() => drawn?.keys && setDrawn(null)}
      >
        <TrendChart
          label={`${chart.title}. Enter starts marking a part to ask about`} variant={kind === "trend" ? "area" : "line"} height={200} labels={labels} series={series} format={writeWith(value)} axisFormat={axisWith(value)}
          index={index} onIndexChange={(i) => { setIndex(i); if (i !== null) setDrawn((d) => (d?.keys ? { ...d, to: i } : d)); }}
        />
        {/* A stretch of one row is a line, and still has to be seen */}
        {band && plot && <span className="ds-revenue__band" style={{ left: place(band[0]) - 1, width: Math.max(2, place(band[1]) - place(band[0]) + 2), top: plot.top, height: plot.height }} />}
      </div>
      <p className="ds-revenue__hint">{drawn && mark ? <><b>{mark.label}</b> {mark.detail}</> : <><span data-for="mouse">Drag across the chart to ask about a part</span><span data-for="touch">Swipe across the chart to ask about a part</span></>}</p>
      <Announce wait={200}>{drawn?.keys && mark ? `${mark.label}, ${mark.detail}. Arrows stretch it, Enter asks about it, Escape lets go` : ""}</Announce>
    </div>
  );
}

/* ---------- An answer ---------- */

function Split({ turn, chart, query, action, onFocus }: { turn: string; chart: Extract<CheckedChart, { kind: "split" }>; query: QueryResult; action: React.ReactNode; onFocus: (f: ChartFocus) => void }) {
  const [view, setView] = useState<BreakdownView>({ measure: chart.value.key, slice: chart.by.key, segment: chart.parts?.key ?? null });
  const named = [chart.by, ...(chart.parts && chart.parts !== chart.by ? [chart.parts] : [])];
  // Days are written like everywhere else, and in their order
  const records = useMemo(() => query.rows.map((r) => ({ ...r, ...Object.fromEntries([chart.by, ...(chart.parts ? [chart.parts] : [])].map((c) => [c.key, text(r[c.key]) && nameOf(r[c.key], c)])) })), [query, chart]);
  const pick = (slice: string | null) => {
    const c = named.find((d) => d.key === view.slice);
    if (!c || slice === null) return;
    const hits = query.rows.filter((r) => text(r[c.key]) && nameOf(r[c.key], c) === slice);
    const raw = text(hits[0]?.[c.key]);
    onFocus({ turn, column: c.key, from: raw, to: raw, label: slice, detail: writeWith(chart.value)(sum(hits.map((r) => number(r[chart.value.key]))) ?? 0) });
  };
  return (
    <BreakdownChart
      title={chart.title} records={records} height={200} action={action} view={view} onViewChange={setView} onPick={pick}
      dimensions={named.map((c) => ({ key: c.key, label: c.label, values: c.type === "day" ? [...new Set(records.map((r) => (r as Record<string, string>)[c.key]))] : undefined }))}
      measures={[{ key: chart.value.key, label: chart.value.label, field: chart.value.key, format: writeWith(chart.value) }]}
    />
  );
}

function Rows({ query, title }: { query: QueryResult; title: string }) {
  // The table names its rows with `id`, and a column of the query may be called that too
  const rows = useMemo(() => query.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(query.columns.map((c) => [`_${c.key}`, c.type === "number" ? number(r[c.key]) : text(r[c.key]) && nameOf(r[c.key], c)])) })), [query]);
  return <DataTable title={title} visibleRows={8} columns={query.columns.map((c) => ({ id: `_${c.key}`, title: c.label, kind: c.type === "number" ? "number" as const : "text" as const, format: writeWith(c) }))} rows={rows} emptyText="The query found nothing." />;
}

const AnswerView = memo(function AnswerView({ turn, last, focus, onFocus, onNext, onRetry }: { turn: Answer; last: boolean; focus: ChartFocus | null; onFocus: (f: ChartFocus) => void; onNext: (q: string) => void; onRetry?: (id: string) => void }) {
  const uid = useId();
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const { id, status, query } = turn;
  const { visible, writing } = useCalmText(body, turn.text, status === "running" ? "streaming" : status);
  const kpis = useMemo(() => readKpis(turn.kpis, turn.query), [turn.kpis, turn.query]);
  const read = useMemo(() => (turn.chart === undefined || turn.chart === null ? null : readChart(turn.chart, turn.query)), [turn.chart, turn.query]);
  // First the sentence, then what it is about: a chart that comes in between the lines would push them around
  const complete = !writing && status !== "running";
  const chart = read && "chart" in read ? read.chart : null;
  const more = query && query.rows.length > 0 && (
    <Button size="sm" variant="secondary" aria-expanded={open} aria-controls={`${uid}-rows`} onClick={() => setOpen(!open)}>{open ? "Hide rows" : `Show ${plural(query.rows.length, "row")}`}</Button>
  );
  return (
    <div className="ds-revenue__answer" aria-busy={status === "running" || writing || undefined}>
      <div ref={body}>
        {visible ? <RichText text={tidyAnswer(visible, 0, writing || status !== "done")} /> : status === "running" && <p className="ds-revenue__doing"><StatusGlyph status="running" /> {turn.doing ?? "Reading the numbers"}</p>}
      </div>
      {complete && kpis.length > 0 && (
        <div className="ds-revenue__kpis">{kpis.map((k, i) => <StatCard key={i} label={k.label} value={k.value} format={(n) => (Math.abs(n) >= 100_000 ? axisWith(k.column) : writeWith(k.column))(n)} change={k.change} />)}</div>
      )}
      {complete && read && !chart && query && (
        <>
          <p className="ds-revenue__note">{"problem" in read && read.problem}. {query.rows.length > 0 && "Here is what the query found:"}</p>
          {query.rows.length > 0 && <Rows query={query} title="Rows" />}
        </>
      )}
      {complete && read && !chart && !query && <p className="ds-revenue__note">{"problem" in read && read.problem}.</p>}
      {complete && chart && query && (
        <div>
          {chart.kind === "split" ? <Split turn={id} chart={chart} query={query} action={more} onFocus={onFocus} /> : (
            <Card as="section" aria-label={chart.title}>
              <CardHeader title={chart.title} action={more} />
              <MarkedTrend turn={id} chart={chart} query={query} focus={focus} onFocus={onFocus} />
            </Card>
          )}
          <Fold id={`${uid}-rows`} open={open}>{open && <div className="ds-revenue__rows"><Rows query={query} title="Rows behind the chart" /></div>}</Fold>
          {query.source && <p className="ds-revenue__source">From {query.source}</p>}
        </div>
      )}
      {(status === "failed" || status === "stopped") && (
        <p className="ds-revenue__end" data-failed={status === "failed" || undefined}>
          <span>{status === "failed" ? turn.error ?? "This answer didn't come through." : "Stopped here."}</span>
          {onRetry && <Button size="sm" variant="secondary" onClick={() => onRetry(id)}>Try again</Button>}
        </p>
      )}
      {complete && last && !!turn.next?.length && <div className="ds-revenue__next">{turn.next.map((q) => <Button key={q} size="sm" variant="secondary" onClick={() => onNext(q)}>{q}</Button>)}</div>}
    </div>
  );
});

export function RevenueChat({ turns, onAsk, onStop, onRetry, defaultFocus = null, suggestions = [], emptyTitle = "Ask about your revenue", emptyText = "Answers come with a chart, and with the rows it was drawn from.", placeholder = "Ask about your revenue", loading, error, onReload, className }: RevenueChatProps) {
  const root = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [focus, setFocus] = useState<ChartFocus | null>(defaultFocus);
  const { unseen, following, jump } = useFollow(scroller as RefObject<HTMLElement | null>, turns.length);
  const { run, busy, error: failed } = useAction(root);
  const last = turns[turns.length - 1];
  const running = last?.role === "assistant" && last.status === "running";

  // The same functions every time, so that an answer that grows doesn't draw every chart above it again
  const now = useRef({ onAsk, onRetry, running });
  now.current = { onAsk, onRetry, running };
  const mark = useCallback((f: ChartFocus) => {
    setFocus(f);
    field.current?.focus();
  }, []);
  const ask = useCallback((q: string) => {
    if (now.current.running) return;
    jump();
    void run("ask", () => now.current.onAsk(q), { fallback: "The question wasn't sent. Try again." });
  }, [run, jump]);
  const retry = useCallback((id: string) => void run("retry", () => now.current.onRetry?.(id), { fallback: "It didn't start again. Try once more." }), [run]);

  const chips = useMemo<ComposerAttachment[]>(() => (focus ? [{ id: `${focus.turn}/${focus.column}/${focus.from}/${focus.to}`, name: focus.label, detail: focus.detail, icon: <HugeiconsIcon icon={ChartUpIcon} size={16} strokeWidth={1.5} /> }] : []), [focus]);

  return (
    <section ref={root} className={cx("ds-revenue", className)} aria-label="Revenue chat">
      <Style name="revenue-chat">{css}</Style>
      <div ref={scroller} className="ds-revenue__scroll" tabIndex={turns.length ? 0 : undefined} role="group" aria-label="Conversation">
        <div className="ds-revenue__column">
          {error && <ChartError text={error} onRetry={onReload} />}
          {loading && !turns.length ? (
            <Loading label="Loading the conversation" className="ds-revenue__wait"><Skeleton width="45%" height={40} radius={12} /><Skeleton line width="80%" /><Skeleton line width="60%" /><Skeleton height={160} radius={10} /></Loading>
          ) : !turns.length ? !error && (
            <EmptyState bare title={emptyTitle} text={emptyText} icon={Analytics01Icon} action={suggestions.length > 0 && <div className="ds-revenue__next">{suggestions.map((q) => <Button key={q} size="sm" variant="secondary" disabled={busy === "ask"} onClick={() => ask(q)}>{q}</Button>)}</div>} />
          ) : (
            <ol>
              {turns.map((t) => (
                <li key={t.id} data-role={t.role} aria-label={t.role === "user" ? "You" : "Answer"}>
                  {t.role === "user" ? (
                    <div className="ds-revenue__question">
                      {t.focus && <p className="ds-revenue__about"><HugeiconsIcon icon={ChartUpIcon} size={14} strokeWidth={1.8} /><span><b>{t.focus.label}</b> {t.focus.detail}</span></p>}
                      {t.text && <p>{t.text}</p>}
                    </div>
                  ) : <AnswerView turn={t} last={t === last} focus={focus?.turn === t.id ? focus : null} onFocus={mark} onNext={ask} onRetry={onRetry && t === last ? retry : undefined} />}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <div className="ds-revenue__foot">
        {turns.length > 0 && !following && <Button size="sm" variant="secondary" className="ds-revenue__jump" onClick={jump}><HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.8} /> {unseen ? `${unseen} new` : "To the end"}</Button>}
        <div className="ds-revenue__column">
          <ChatComposer
            ref={field} aria-label="Your question" placeholder={focus ? `Ask about ${focus.label}` : placeholder} running={running} onStop={onStop} disabled={loading && !turns.length} error={failed?.text}
            attachments={chips} onAttachmentsChange={(left) => !left.length && setFocus(null)}
            onSend={async ({ text: q }) => {
              jump();
              await onAsk(q || "What happened here?", focus ?? undefined);
            }}
          />
        </div>
      </div>
      <Announce>{running ? "Working on the answer" : last?.role === "assistant" ? { done: "The answer is ready", stopped: "Stopped", failed: "The answer failed", running: "" }[last.status] : ""}</Announce>
    </section>
  );
}

const css = `
.ds-revenue { container-type: inline-size; position: relative; box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-revenue__scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; outline: none; }
.ds-revenue__scroll:focus-visible { box-shadow: inset 0 0 0 2px var(--ds-focus); border-radius: var(--ds-radius); }
.ds-revenue__column { box-sizing: border-box; width: 100%; max-width: 760px; margin-inline: auto; padding-inline: 16px; }
.ds-revenue__scroll > .ds-revenue__column { padding-block: 16px 24px; }
.ds-revenue ol { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; margin: 0; padding: 0; list-style: none; }
.ds-revenue__column > .ds-cherr { margin: 0 0 16px; }
.ds-revenue li { min-width: 0; }
.ds-revenue__question { box-sizing: border-box; width: fit-content; max-width: 80%; margin-inline-start: auto; padding: 8px 12px; border-radius: calc(var(--ds-radius) + 4px); background: var(--ds-subtle-strong); }
.ds-revenue__question p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-revenue p.ds-revenue__about { display: flex; gap: 6px; margin-bottom: 4px; font-size: 12px; line-height: 16px; white-space: normal; color: var(--ds-muted); }
.ds-revenue__about svg { flex: none; margin-top: 1px; }
.ds-revenue b { font-weight: 500; color: var(--ds-ink); }
.ds-revenue__answer { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-revenue__answer > * { min-width: 0; }
.ds-revenue__doing, .ds-revenue__note, .ds-revenue__source, .ds-revenue__hint, .ds-revenue__end { margin: 0; color: var(--ds-muted); }
.ds-revenue__doing { display: flex; align-items: center; gap: 8px; }
.ds-revenue__source, .ds-revenue__hint { font-size: 12px; line-height: 16px; }
.ds-revenue__hint { min-height: 16px; padding-top: 8px; font-variant-numeric: tabular-nums; }
.ds-revenue__hint [data-for="touch"] { display: none; }
.ds-revenue__rows, .ds-revenue p.ds-revenue__source { margin-top: 12px; }
.ds-revenue__kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 40cqw), 1fr)); gap: 12px; }
.ds-revenue__marked > div:first-child { position: relative; user-select: none; -webkit-user-select: none; cursor: crosshair; }
.ds-revenue__marked[data-dragging] .ds-trend__tip { visibility: hidden; }
.ds-revenue__band { position: absolute; box-sizing: border-box; border-inline: 1px solid var(--ds-accent); background: color-mix(in srgb, var(--ds-accent) 12%, transparent); pointer-events: none; }
.ds-revenue__end { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ds-revenue__end[data-failed] { color: var(--ds-danger); }
.ds-revenue__next { display: flex; flex-wrap: wrap; gap: 8px; }
.ds-revenue .ui-estc .ds-revenue__next { justify-content: center; }
/* Questions are sentences: a long one breaks */
.ds-revenue__next .ui-btnc { height: auto; min-height: 24px; max-width: 100%; white-space: normal; text-align: start; }
.ds-revenue__foot { position: relative; flex: none; padding-block: 4px 16px; }
.ds-revenue .ds-revenue__jump { position: absolute; bottom: 100%; left: 50%; z-index: 2; transform: translateX(-50%); background: var(--ds-overlay); }
.ds-revenue__wait { display: grid; gap: 12px; }
.ds-revenue__wait > :first-child { margin-inline-start: auto; }
@container (max-width: 559px) {
  .ds-revenue__question { max-width: 92%; }
  .ds-revenue__kpis > :last-child:nth-child(odd) { grid-column: 1 / -1; }
}
@media (pointer: coarse) {
  .ds-revenue__hint [data-for="mouse"] { display: none; }
  .ds-revenue__hint [data-for="touch"] { display: inline; }
}
`;
