"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Announce, cx, formatNumber, formatCount, Hidden, keepColors, plural, Rolling, Style, useControllable, BarPlot, ChartError, type PlotBar } from "@/kernel";
import { Card } from "./card-clean";
import { Select } from "./select-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Breakdown Chart – flat records, cut two ways: what to measure, what along the axis, what each bar is stacked by.
 * Built for this kit from specs/components/breakdown-chart.md.
 *
 * Bars and table are one result, added up once from the raw values, so they can't disagree. The hard part is what
 * stays when a picker changes. With the same dimension a bar is the same thing and moves to its new place; with
 * another one nothing is the same, and the bars turn into the new ones where they stand.
 */

export type BreakdownRecord = Record<string, unknown>;

export type BreakdownDimension = {
  /** The field in the records */
  key: string;
  label: string;
  /** The order along the axis, for things that have one: "To do", "Doing", "Done". Without it the largest comes first */
  values?: string[];
  /** By value. A value without one keeps the color it gets */
  colors?: Record<string, string>;
};

export type BreakdownMeasure = {
  key: string;
  label: string;
  /** The field to add up. Without it the records are counted. An amount can't be negative */
  field?: string;
  /** After the total: "tasks" */
  unit?: string;
  format?: (n: number) => string;
};

/** `segment: null` doesn't stack */
export type BreakdownView = { measure: string; slice: string; segment: string | null };

export type BreakdownChartProps = {
  title: string;
  /** One per task, ticket or order, with a field per dimension */
  records: BreakdownRecord[];
  dimensions: BreakdownDimension[];
  measures: BreakdownMeasure[];
  /** What the three pickers say. By default the first measure, by the first dimension, stacked by the second */
  view?: BreakdownView;
  defaultView?: Partial<BreakdownView>;
  onViewChange?: (view: BreakdownView) => void;
  /** A bar was chosen, by click, Enter, or its name in the table. null is the bar that holds what didn't fit */
  onPick?: (slice: string | null) => void;
  height?: number;
  /** At the end of the title line */
  action?: ReactNode;
  /** The highlighted bar */
  defaultIndex?: number | null;
  /** Placeholders of the same height; with records it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

type Group = { id: string; label: string; value: string | null };
export type Breakdown = {
  /** Largest first: that is the order from the bottom up, in every bar */
  segments: Group[];
  rows: (Group & { cells: number[]; total: number })[];
  /** Per segment */
  totals: number[];
  total: number;
  /** Records without a usable number for this measure. They are in no cell */
  unknown: number;
};

const REST = "\u0000rest";
const NONE = "\u0000none";

/** Adds up once, from raw values. Everything on the card is read from this */
export function breakDown(records: BreakdownRecord[], measure: BreakdownMeasure, slice: BreakdownDimension, segment: BreakdownDimension | null, { bars = 12, segments: most = 6 } = {}): Breakdown {
  const nameOf = (r: BreakdownRecord, d: BreakdownDimension) => { const v = r[d.key]; return v === null || v === undefined || v === "" ? NONE : String(v); };
  const amount = new Map<string, Map<string, number>>();
  const [bySlice, bySegment] = [new Map<string, number>(), new Map<string, number>()];
  let unknown = 0;
  for (const r of records) {
    const n = measure.field === undefined ? 1 : r[measure.field];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
      unknown++;
      continue;
    }
    const [a, b] = [nameOf(r, slice), segment ? nameOf(r, segment) : measure.key];
    if (!amount.has(a)) amount.set(a, new Map());
    amount.get(a)!.set(b, (amount.get(a)!.get(b) ?? 0) + n);
    bySlice.set(a, (bySlice.get(a) ?? 0) + n);
    bySegment.set(b, (bySegment.get(b) ?? 0) + n);
  }

  const place = (d: BreakdownDimension, v: string) => { const i = d.values?.indexOf(v) ?? -1; return i < 0 ? Infinity : i; };
  const down = (m: Map<string, number>) => (a: string, b: string) => m.get(b)! - m.get(a)! || (a < b ? -1 : 1);
  /** The largest ones, and the ids that share the last place */
  const fold = (ids: string[], sizes: Map<string, number>, max: number) => {
    if (ids.length <= max) return { ids, rest: [] as string[] };
    const small = new Set([...ids].sort(down(sizes)).slice(max - 1));
    return { ids: ids.filter((i) => !small.has(i)), rest: [...small] };
  };
  const slices = fold([...bySlice.keys()].sort((a, b) => place(slice, a) - place(slice, b) || down(bySlice)(a, b)), bySlice, bars);
  const parts = fold([...bySegment.keys()].sort(down(bySegment)), bySegment, most);
  const group = (id: string, d: BreakdownDimension | null, left: number): Group => ({ id, label: id === REST ? (d === segment && d ? "Other" : `${left} more`) : id === NONE ? `No ${d?.label.toLowerCase() ?? "value"}` : d ? id : measure.label, value: id === REST || id === NONE ? null : id });

  const segments = [...parts.ids, ...(parts.rest.length ? [REST] : [])].map((id) => group(id, segment, parts.rest.length));
  const rows = [...slices.ids, ...(slices.rest.length ? [REST] : [])].map((id) => {
    const cells = segments.map((s) => {
      let sum = 0;
      for (const a of id === REST ? slices.rest : [id]) for (const b of s.id === REST ? parts.rest : [s.id]) sum += amount.get(a)?.get(b) ?? 0;
      return sum;
    });
    return { ...group(id, slice, slices.rest.length), cells, total: cells.reduce((a, b) => a + b, 0) };
  });
  const totals = segments.map((_, i) => rows.reduce((a, r) => a + r.cells[i], 0));
  return { segments, rows, totals, total: totals.reduce((a, b) => a + b, 0), unknown };
}

/** Names for the drawn things: the same one while `kind` is the same, handed on by place when it changes */
function useSlots(kind: string, ids: string[]): string[] {
  const mem = useRef({ kind, order: [] as string[], names: new Map<string, string>(), next: 0 });
  const m = mem.current;
  if (m.kind !== kind) {
    m.names = new Map(ids.slice(0, m.order.length).map((id, i) => [id, m.order[i]]));
    m.kind = kind;
  }
  for (const id of ids) if (!m.names.has(id)) m.names.set(id, `s${m.next++}`);
  m.order = ids.map((id) => m.names.get(id)!);
  return m.order;
}

export function BreakdownChart({
  title, records, dimensions, measures, view: viewProp, defaultView, onViewChange, onPick, height = 180, action, defaultIndex = null, loading, error, onRetry, emptyText = "Nothing to break down yet.", className,
}: BreakdownChartProps) {
  const uid = useId();
  const [view, setView] = useControllable<BreakdownView>(viewProp, { measure: measures[0]?.key ?? "", slice: dimensions[0]?.key ?? "", segment: dimensions.find((d) => d.key !== (defaultView?.slice ?? dimensions[0]?.key))?.key ?? null, ...defaultView }, onViewChange);
  const [at, setAt] = useState<number | null>(defaultIndex);

  // A view from outside can name something that isn't there
  const measure = measures.find((m) => m.key === view.measure) ?? measures[0];
  const slice = dimensions.find((d) => d.key === view.slice) ?? dimensions[0];
  const segment = dimensions.find((d) => d.key === view.segment && d !== slice) ?? null;
  const data = useMemo(() => (measure && slice ? breakDown(records, measure, slice, segment) : { segments: [], rows: [], totals: [], total: 0, unknown: 0 }), [records, measure, slice, segment]);

  const write = measure?.format ?? ((n: number) => formatNumber(n, 2));
  const colors = useRef(new Map<string, string>());
  const colorKey = (g: Group) => `${segment?.key ?? ""}\n${g.id}`;
  keepColors(colors.current, segment ? data.segments.filter((s) => s.id !== REST && !segment.colors?.[s.id]).map(colorKey) : []);
  const colorOf = (g: Group) => (g.id === REST ? "var(--ds-slate)" : !segment ? "var(--ds-blue)" : segment.colors?.[g.id] ?? colors.current.get(colorKey(g))!);
  const places = useSlots(slice?.key ?? "", data.rows.map((r) => r.id));
  const layers = useSlots(segment?.key ?? "", data.segments.map((s) => s.id));

  const bars = data.rows.map((r, i): PlotBar => {
    let from = 0;
    const parts = r.cells.map((n, k) => ({ id: layers[k], from, to: (from += n), color: colorOf(data.segments[k]) })).filter((_, k) => r.cells[k] > 0);
    const rows = data.segments.map((s, k) => ({ label: s.label, value: write(r.cells[k]), color: colorOf(s) })).filter((_, k) => r.cells[k] > 0).reverse();
    return { id: places[i], label: r.label, parts: parts.length ? parts : [{ id: "zero", from: 0, to: 0, color: "none" }], rows: rows.length > 1 ? [...rows, { label: "Total", value: write(r.total) }] : rows.length ? rows : [{ label: "Total", value: write(0) }] };
  });

  const first = loading && !records.length;
  const lit = at === null || at >= data.rows.length ? null : at;
  const pick = onPick && ((i: number) => data.rows[i] && onPick(data.rows[i].value));
  const known = data.rows.length > 0;
  const said = known ? `${measure.label} by ${slice.label}${segment ? `, stacked by ${segment.label}` : ""}: ${write(data.total)}${measure.unit ? ` ${measure.unit}` : ""}` : "";

  return (
    <Card as="section" className={cx("ds-bdc", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="breakdown-chart">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {action}
      </header>
      <div className="ds-bdc__sum">
        <p><strong>{first ? <Skeleton line width={88} height={18} /> : known ? <Rolling value={data.total} duration={320} format={(n) => write(Number.isInteger(data.total) ? Math.round(n) : n)} /> : "–"}</strong>{known && measure.unit && ` ${measure.unit}`}</p>
        {!!measure && !!slice && (
          <div className="ds-bdc__pick">
            {measures.length > 1 && <div><span aria-hidden="true">Measure</span><Select size="sm" aria-label="Measure" options={measures.map((m) => ({ value: m.key, label: m.label }))} value={measure.key} onChange={(v) => setView({ measure: v, slice: slice.key, segment: segment?.key ?? null })} /></div>}
            {/* The one that is stacked by can't also be the axis, so picking it there swaps the two */}
            {dimensions.length > 1 && <div><span aria-hidden="true">Bars</span><Select size="sm" aria-label="Bars" options={dimensions.map((d) => ({ value: d.key, label: d.label }))} value={slice.key} onChange={(v) => setView({ measure: measure.key, slice: v, segment: v === segment?.key ? slice.key : segment?.key ?? null })} /></div>}
            {dimensions.length > 1 && <div><span aria-hidden="true">Stacked by</span><Select size="sm" aria-label="Stacked by" options={[...dimensions.filter((d) => d !== slice).map((d) => ({ value: d.key, label: d.label })), { value: NONE, label: "Nothing" }]} value={segment?.key ?? NONE} onChange={(v) => setView({ measure: measure.key, slice: slice.key, segment: v === NONE ? null : v })} /></div>}
          </div>
        )}
      </div>
      <ChartError text={error} onRetry={onRetry} />
      {error && !records.length ? null : (
        <div className="ds-bdc__body">
          {/* The bar for "12 more" is many things in one. It may be cut, or it would flatten all the others */}
          {first ? <Skeleton height={height} /> : <BarPlot label={`${measure?.label ?? title} by ${slice?.label ?? ""}`} bars={known ? bars : []} names cut={data.rows[data.rows.length - 1]?.id === REST} format={measure?.format ?? formatCount} height={height} index={lit} onIndexChange={(i) => setAt(i ?? defaultIndex)} onPick={pick} emptyText={emptyText} />}
          {known && segment && <ul aria-hidden="true">{data.segments.map((s) => <li key={s.id}><i style={{ background: colorOf(s) }} /><span title={s.label}>{s.label}</span></li>)}</ul>}
          {known && (
            <div className="ds-bdc__scroll" tabIndex={0} role="group" aria-label={`${title}, table`}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{slice.label}</th>
                    {segment && data.segments.map((s) => <th key={s.id} scope="col" title={s.label}><i style={{ background: colorOf(s) }} />{s.label}</th>)}
                    <th scope="col">{segment ? "Total" : measure.label}</th>
                  </tr>
                </thead>
                <tbody onPointerLeave={() => setAt(defaultIndex)}>
                  {data.rows.map((r, i) => (
                    <tr key={r.id} data-at={i === lit || undefined} onPointerEnter={() => setAt(i)}>
                      <th scope="row" title={r.label}>{pick ? <button type="button" onClick={() => pick(i)} onFocus={() => setAt(i)} onBlur={() => setAt(defaultIndex)}>{r.label}</button> : r.label}</th>
                      {segment && r.cells.map((n, k) => <td key={k} data-zero={n === 0 || undefined}>{write(n)}</td>)}
                      <td>{write(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                {data.rows.length > 1 && <tfoot><tr><th scope="row">Total</th>{segment && data.totals.map((n, k) => <td key={k}>{write(n)}</td>)}<td>{write(data.total)}</td></tr></tfoot>}
              </table>
            </div>
          )}
          {data.unknown > 0 && <p className="ds-bdc__note">{measure.label} unknown for {plural(data.unknown, "record")}. {data.unknown === 1 ? "It is" : "They are"} not in these numbers.</p>}
        </div>
      )}
      {loading && !first && <Hidden>Loading</Hidden>}
      <Announce>{loading ? "" : said}</Announce>
    </Card>
  );
}

const css = `
.ds-bdc.ds-bdc { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-bdc header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-bdc h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-bdc__sum { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 16px; min-height: 28px; margin: 6px 0 16px; }
.ds-bdc__sum > p { margin: 0; color: var(--ds-muted); }
.ds-bdc__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-bdc__pick { display: flex; gap: 8px; min-width: 0; }
.ds-bdc__pick > div { flex: 1 1 0; min-width: 0; width: 132px; }
.ds-bdc__pick > div > span[aria-hidden] { display: block; margin-bottom: 2px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-bdc__body, .ds-bdc__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-bdc[aria-busy] :is(.ds-bdc__body, .ds-bdc__sum > p):not(:has(.ui-sklc)) { opacity: 0.5; }
/* The table's head is the legend. Only where the table is too wide for the card, the colors are named above it as well */
.ds-bdc ul { display: none; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 10px 0 0; padding: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-bdc li { display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
.ds-bdc li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-bdc :is(li, th) i { display: inline-block; flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-bdc th i { margin-inline-end: 6px; }
.ds-bdc__scroll { margin: 12px -8px 0; overflow-x: auto; border-radius: var(--ds-radius); outline: none; }
.ds-bdc__scroll:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-bdc table { width: 100%; border-collapse: separate; border-spacing: 0; font-variant-numeric: tabular-nums; }
.ds-bdc :is(th, td) { height: 28px; padding: 0 8px; text-align: end; white-space: nowrap; font-weight: 400; }
.ds-bdc th { max-width: 150px; overflow: hidden; text-overflow: ellipsis; }
.ds-bdc tr > :first-child { position: sticky; z-index: 1; inset-inline-start: 0; text-align: start; background: var(--ds-surface); border-start-start-radius: var(--ds-radius); border-end-start-radius: var(--ds-radius); }
/* Name and total stay in sight while the parts between them scroll */
.ds-bdc tr > :last-child { position: sticky; z-index: 1; inset-inline-end: 0; background: var(--ds-surface); border-start-end-radius: var(--ds-radius); border-end-end-radius: var(--ds-radius); }
.ds-bdc thead th { height: 24px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-bdc tbody tr[data-at] > * { background: var(--ds-subtle-solid); }
.ds-bdc td[data-zero] { color: var(--ds-muted); }
.ds-bdc tfoot :is(th, td) { border-top: 0.5px solid var(--ds-border); font-weight: 500; }
.ds-bdc tfoot tr > :is(:first-child, :last-child) { border-radius: 0; }
.ds-bdc th button { all: unset; display: block; width: fit-content; max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; cursor: pointer; border-radius: var(--ds-radius-sm); }
.ds-bdc th button:hover { text-decoration: underline; text-underline-offset: 3px; }
.ds-bdc th button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-bdc__note { margin: 8px 0 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
@container (max-width: 560px) { .ds-bdc__pick { flex-basis: 100%; } .ds-bdc ul { display: flex; } }
@media (pointer: coarse) { .ds-bdc tbody :is(th, td) { height: 36px; } }
`;
