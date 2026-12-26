"use client";

import { Flag02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Announce, areaPath, ChartError, ChartTip, cx, formatCount, Hidden, linear, linePath, niceTicks, Rolling, Style, useControllable, useSize, type Point, type TipRow } from "@/kernel";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Token Forecast – what the agents used week by week, and where it is heading.
 * Built for this kit from specs/components/token-forecast.md.
 *
 * What was measured is a solid line, what is guessed is dashed and lies in a fan, so nobody takes one for the other.
 * The fan opens from the last measured point and not a week later: a step there would look like a jump that never
 * happened. The forecast itself is the caller's. This card says how it was made and what its two ranges mean, in
 * words, because "likely" without a definition is a feeling.
 */

export type ForecastPoint = {
  /** "Week of Oct 19" */
  label: string;
  /** What was used. The last point with one is now; null in between is a gap */
  value?: number | null;
  /** For the weeks after that */
  forecast?: number;
  /** Lowest and highest, for the inner and the outer part of the fan */
  likely?: [number, number];
  possible?: [number, number];
  /** On the axis, where something new starts: "Nov". Without any, the labels are used */
  tick?: string;
};
export type ForecastEvent = {
  /** The point it happened at, counted from 0 */
  at: number;
  /** "New model" */
  label: string;
  /** 12px, in the mark on top. A flag by default */
  icon?: ReactNode;
};
/** How the forecast was made. All three are shown as they are */
export type ForecastMethod = {
  /** "Trend of the last 12 weeks" */
  name: string;
  /** "5 in 10 weeks land here" */
  likely: string;
  /** "9 in 10 weeks land here" */
  possible: string;
};

export type TokenForecastProps = {
  title: string;
  /** Oldest first, one per week */
  points: ForecastPoint[];
  /** Belongs to every forecast. Without it the ranges are only explained in general */
  method?: ForecastMethod;
  events?: ForecastEvent[];
  /** Two or more make a switch. Pass the points for the one that is picked */
  periods?: { id: string; label: string }[];
  period?: string;
  defaultPeriod?: string;
  onPeriodChange?: (id: string) => void;
  /** After the numbers */
  unit?: string;
  format?: (n: number) => string;
  height?: number;
  /** The highlighted point. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** Placeholders of the same height; with points it keeps them, dimmed, until the new ones are there */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** The last point that was measured, or -1 */
export const lastMeasured = (points: ForecastPoint[]) => points.findLastIndex((p) => known(p.value));

/** One part of the fan: it opens from the last measured point, where both ends are that value */ // kernel?
export function fanOf(points: ForecastPoint[], part: "likely" | "possible"): { at: number; low: number; high: number }[] {
  const now = lastMeasured(points);
  const out = now < 0 ? [] : [{ at: now, low: points[now].value!, high: points[now].value! }];
  points.forEach((p, at) => {
    const r = p[part];
    if (at > now && r?.every(known)) out.push({ at, low: Math.min(...r), high: Math.max(...r) });
  });
  return out.length > 1 ? out : [];
}

// Inter at 11px, as in Trend Chart
const CHAR = 6.6;
const MARK = 20;
const GENERAL = { likely: "where it should land if nothing changes", possible: "how far off it may still be" };

export function TokenForecast({
  title, points, method, events = [], periods = [], period: periodProp, defaultPeriod, onPeriodChange, unit = "tokens", format = formatCount, height = 220, index: indexProp, defaultIndex = null, onIndexChange,
  loading, error, onRetry, emptyText = "No usage yet. The line starts with the first week.", className,
}: TokenForecastProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [period, setPeriod] = useControllable(periodProp, defaultPeriod ?? periods[0]?.id ?? "", onPeriodChange);
  const [index, setIndex] = useControllable<number | null>(indexProp, defaultIndex, onIndexChange);
  const n = points.length;
  const at = index === null || !n ? null : Math.min(n - 1, Math.max(0, index));
  const now = lastMeasured(points);
  const ahead = points.map((p, i) => ({ i, value: p.forecast })).filter((p): p is { i: number; value: number } => p.i > now && known(p.value));
  const fans = { possible: fanOf(points, "possible"), likely: fanOf(points, "likely") };
  const target = ahead[ahead.length - 1];
  const empty = now < 0 && !ahead.length;
  const first = loading && empty;
  const marks = [...new Map(events.filter((e) => e.at >= 0 && e.at < n).map((e) => [e.at, events.filter((o) => o.at === e.at)]))].sort((a, b) => a[0] - b[0]);

  const top = Math.max(0, ...points.map((p) => (known(p.value) ? p.value : 0)), ...ahead.map((p) => p.value), ...Object.values(fans).flat().map((f) => f.high));
  const ticks = niceTicks(0, top || 1, 4);
  const pad = { left: Math.max(...ticks.map((t) => format(t).length)) * CHAR + 10, right: 10, top: marks.length ? MARK + 12 : 8, bottom: 24 };
  const plot = Math.max(0, width - pad.left - pad.right);
  // A single week stands in the middle, not on the axis
  const x = n === 1 ? linear([0, 1], [pad.left + plot / 2, pad.left + plot]) : linear([0, n - 1], [pad.left, pad.left + plot]);
  const y = linear([0, ticks[ticks.length - 1]], [height - pad.bottom, pad.top]);
  const nearest = (clientX: number) => Math.min(n - 1, Math.max(0, Math.round(x.invert(clientX - box.current!.getBoundingClientRect().left))));

  // Each stretch without a gap is a path of its own, with an area under it
  const runs: Point[][] = [];
  points.slice(0, now + 1).forEach((p, i, all) => {
    if (!known(p.value)) return;
    if (!i || !known(all[i - 1].value)) runs.push([]);
    runs[runs.length - 1].push({ x: x(i), y: y(p.value) });
  });
  const from = now < 0 ? [] : [{ x: x(now), y: y(points[now].value!) }];
  const dashed = linePath([...from, ...ahead.map((p) => ({ x: x(p.i), y: y(p.value) }))]);
  const shape = (part: "likely" | "possible") => {
    const f = fans[part];
    return f.length ? `${linePath([...f.map((p) => ({ x: x(p.at), y: y(p.high) })), ...[...f].reverse().map((p) => ({ x: x(p.at), y: y(p.low) }))])}Z` : "";
  };

  const own = points.some((p) => p.tick);
  let free = -Infinity;
  const labels = points.flatMap((p, i) => {
    const text = own ? p.tick : p.label;
    const half = ((text?.length ?? 0) * CHAR) / 2;
    const middle = Math.min(width - half, Math.max(half, x(i)));
    if (!text || middle - half < free) return [];
    free = middle + half + 12;
    return [{ i, text, x: middle }];
  });

  const rangeText = (r: [number, number]) => `${format(Math.min(...r))} to ${format(Math.max(...r))}`;
  function rowsOf(i: number): TipRow[] {
    const p = points[i];
    const what = (marks.find(([m]) => m === i)?.[1] ?? []).map((e) => ({ label: e.label, value: "" }));
    if (i <= now) return [{ label: known(p.value) ? "Used" : "No data", value: known(p.value) ? format(p.value) : "", color: "var(--ds-blue)" }, ...what];
    return [
      { label: known(p.forecast) ? "Forecast" : "No forecast", value: known(p.forecast) ? format(p.forecast) : "" },
      ...(p.likely?.every(known) ? [{ label: "Likely", value: rangeText(p.likely) }] : []),
      ...(p.possible?.every(known) ? [{ label: "Possible", value: rangeText(p.possible) }] : []),
      ...what,
      ...(method ? [{ label: method.name.charAt(0).toUpperCase() + method.name.slice(1), value: "" }] : []),
    ];
  }
  const start = Math.max(0, now);
  const said = (i: number) => `${points[i].label}: ${rowsOf(i).map((r) => `${r.label} ${r.value}`.trim()).join(", ")}`;
  function onKeyDown(e: KeyboardEvent) {
    const i = at ?? start;
    const go = { ArrowRight: at === null ? i : i + 1, ArrowLeft: at === null ? i : i - 1, Home: 0, End: n - 1, PageUp: i + 10, PageDown: i - 10 }[e.key];
    if (e.key === "Escape" && at !== null) setIndex(null);
    else if (go !== undefined) setIndex(Math.min(n - 1, Math.max(0, go)));
    else return;
    e.preventDefault();
  }
  const lit = at === null ? undefined : at <= now ? points[at].value : points[at].forecast;
  const reach = target && points[target.i].likely?.every(known) ? points[target.i].likely : undefined;

  return (
    <Card as="section" className={cx("ds-tfc", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="token-forecast">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {periods.length > 1 && <SegmentedControl size="sm" aria-label="Period" options={periods.map((p) => ({ value: p.id, label: p.label }))} value={period} onChange={setPeriod} />}
      </header>
      <dl className="ds-tfc__sum">
        <div>
          <dt>{first ? <Skeleton line={16} width={96} /> : now < 0 ? "Used" : points[now].label}</dt>
          <dd>{first ? <Skeleton line={28} width={120} height={18} /> : <><Figure value={now < 0 ? null : points[now].value!} format={format} />{now >= 0 && <span> {unit} used</span>}</>}</dd>
        </div>
        {target && (
          <div>
            <dt>{points[target.i].label}</dt>
            <dd><Figure value={target.value} format={format} /> <span>forecast{reach && `, likely ${rangeText(reach)}`}</span></dd>
          </div>
        )}
      </dl>
      <ChartError text={error} onRetry={onRetry} />
      {error && empty ? null : (
        <div className="ds-tfc__body">
          <div className="ds-tfc__plot" ref={box} style={{ height }}>
            {first ? <Skeleton height={height} /> : empty ? <p>{emptyText}</p> : width > 0 && (
              <>
                <svg width={width} height={height} aria-hidden="true">
                  {ticks.map((t) => (
                    <g key={t}>
                      <line x1={pad.left} x2={pad.left + plot} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />
                      <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
                    </g>
                  ))}
                  {labels.map((l) => <text key={l.i} x={l.x} y={height - 4} textAnchor="middle">{l.text}</text>)}
                  {marks.map(([i]) => {
                    const v = i <= now ? points[i].value : points[i].forecast;
                    return <line key={i} x1={x(i)} x2={x(i)} y1={MARK} y2={y(known(v) ? v : 0)} stroke="var(--ds-border-strong)" />;
                  })}
                  <path data-fan="possible" d={shape("possible")} fill="var(--ds-blue)" opacity={0.1} />
                  <path data-fan="likely" d={shape("likely")} fill="var(--ds-blue)" opacity={0.18} />
                  {at !== null && <line x1={x(at)} x2={x(at)} y1={pad.top} y2={height - pad.bottom} stroke="var(--ds-border-strong)" />}
                  <linearGradient id={`${uid}g`} x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--ds-blue)" stopOpacity={0.18} /><stop offset="1" stopColor="var(--ds-blue)" stopOpacity={0} /></linearGradient>
                  {runs.map((r, i) => (
                    <g key={i}>
                      <path d={areaPath(linePath(r), r[0], r[r.length - 1], y(0))} fill={`url(#${uid}g)`} />
                      {r.length > 1 ? <path data-measured="" d={linePath(r)} fill="none" stroke="var(--ds-blue)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" /> : <circle cx={r[0].x} cy={r[0].y} r={2} fill="var(--ds-blue)" />}
                    </g>
                  ))}
                  <path data-forecast="" d={dashed} fill="none" stroke="var(--ds-blue)" strokeWidth={1.75} strokeLinejoin="round" strokeDasharray="4 4" />
                  {from.map((p) => <circle key="now" cx={p.x} cy={p.y} r={3.5} fill="var(--ds-blue)" stroke="var(--ds-surface)" strokeWidth={1.5} />)}
                  {at !== null && known(lit) && <circle cx={x(at)} cy={y(lit)} r={3.5} fill={at <= now ? "var(--ds-blue)" : "var(--ds-surface)"} stroke={at <= now ? "var(--ds-surface)" : "var(--ds-blue)"} strokeWidth={1.5} />}
                </svg>
                {marks.map(([i, list], k) => {
                  const text = list.length > 1 ? `${list.length} changes` : list[0].label;
                  const end = k + 1 < marks.length ? x(marks[k + 1][0]) - MARK / 2 : width;
                  // Written beside the mark where all of it fits, and while no tooltip would cover half of it
                  const room = at === null && x(i) + MARK / 2 + 6 + text.length * 6.6 < end;
                  return <span key={i} className="ds-tfc__mark" data-at={at === i || undefined} style={{ left: x(i) - MARK / 2 }} aria-hidden="true"><i>{(list.length === 1 && list[0].icon) || <HugeiconsIcon icon={Flag02Icon} size={12} strokeWidth={1.8} />}</i>{room && text}</span>;
                })}
                {at !== null && <ChartTip x={x(at)} width={width} title={points[at].label} rows={rowsOf(at)} />}
                <div
                  className="ds-tfc__touch" role="slider" tabIndex={0} aria-label={title} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at ?? start} aria-valuetext={said(at ?? start)}
                  onKeyDown={onKeyDown} onPointerMove={(e) => setIndex(nearest(e.clientX))} onPointerLeave={() => setIndex(defaultIndex)} onBlur={() => setIndex(defaultIndex)}
                />
              </>
            )}
          </div>
          {!empty && (
            <ul aria-label="How to read it">
              <li><i data-key="used" />Used</li>
              {!ahead.length && <li>No forecast yet</li>}
              {ahead.length > 0 && <li><i data-key="forecast" /><span>Forecast{method && `: ${method.name}`}</span></li>}
              {fans.likely.length > 0 && <li><i data-key="likely" /><span>Likely: {(method ?? GENERAL).likely}</span></li>}
              {fans.possible.length > 0 && <li><i data-key="possible" /><span>Possible: {(method ?? GENERAL).possible}</span></li>}
            </ul>
          )}
        </div>
      )}
      <Announce>{loading || !target ? "" : `${title}: ${format(target.value)} ${unit} forecast for ${points[target.i].label}`}</Announce>
    </Card>
  );
}

/** Rolls for the eye, and is read out as what it is */
const Figure = ({ value, format }: { value: number | null; format: (n: number) => string }) =>
  value === null ? <strong>–</strong> : <><strong aria-hidden="true"><Rolling value={value} format={format} /></strong><Hidden>{format(value)}</Hidden></>;

const css = `
.ds-tfc.ds-tfc { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-tfc header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-tfc h3 { flex: 1 1 160px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-tfc__sum { display: flex; flex-wrap: wrap; gap: 6px 32px; margin: 8px 0 16px; color: var(--ds-muted); }
.ds-tfc__sum > div { position: relative; min-width: 0; }
.ds-tfc__sum dt { font-size: 12px; line-height: 16px; }
.ds-tfc__sum dd { margin: 0; }
.ds-tfc__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-tfc__body, .ds-tfc__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-tfc[aria-busy] :is(.ds-tfc__body, .ds-tfc__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
/* Time runs from left to right on a chart, in every language */
.ds-tfc__plot { position: relative; min-width: 0; direction: ltr; }
.ds-tfc__plot > svg { display: block; overflow: visible; }
.ds-tfc__plot > svg text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tfc__plot > p { display: grid; place-items: center; height: 100%; margin: 0; padding: 0 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-tfc__mark { position: absolute; top: 0; display: flex; align-items: center; gap: 6px; height: ${MARK}px; font-size: 12px; line-height: 16px; white-space: nowrap; pointer-events: none; }
.ds-tfc__mark i { flex: none; display: grid; place-items: center; width: ${MARK}px; height: ${MARK}px; border-radius: 50%; color: var(--ds-muted); background: var(--ds-surface); box-shadow: 0 0 0 1px var(--ds-border-strong); }
.ds-tfc__mark[data-at] i { color: var(--ds-ink); box-shadow: 0 0 0 1px var(--ds-ink); }
.ds-tfc__touch { position: absolute; inset: 0; border-radius: var(--ds-radius); outline: none; touch-action: pan-y; }
.ds-tfc__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-tfc ul { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 10px 0 0; padding: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-tfc li { display: flex; gap: 6px; min-width: 0; }
.ds-tfc li span { min-width: 0; overflow-wrap: anywhere; }
.ds-tfc li i { flex: none; width: 14px; margin-top: 7px; border-top: 2px solid var(--ds-blue); }
.ds-tfc li i[data-key="forecast"] { border-top-style: dashed; }
.ds-tfc li i:is([data-key="likely"], [data-key="possible"]) { height: 10px; margin-top: 3px; border: 0; border-radius: 2px; background: color-mix(in srgb, var(--ds-blue) 26%, transparent); }
.ds-tfc li i[data-key="possible"] { background: color-mix(in srgb, var(--ds-blue) 10%, transparent); }
`;
