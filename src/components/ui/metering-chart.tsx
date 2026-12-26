"use client";

import { useId, useMemo, type ReactNode } from "react";
import { Announce, BarPlot, ChartError, cx, formatCount, formatPercent, formatRange, Hidden, plural, Rolling, shortDay, Style, everyDay, type Day, type PlotBar } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Metering Chart – usage per day, and a bar for today that is still growing.
 * Built for this kit from specs/components/metering-chart.md.
 *
 * Next to twenty whole days, half a day always looks like a drop. So today is only ever compared with what the other
 * days had by the same time: that part of their bars is strong, the rest of the day is pale. The colors drift from
 * blue to lilac and mean nothing, which is why they stay soft; the one flat accent is the bar that is still counting.
 */

export type MeteringDay = {
  day: Day;
  /** null or left out is not known: a slot without a bar, not a zero */
  value?: number | null;
  /** How much of it had come in by the time it is now, today. With it, today can be compared */
  byNow?: number;
};
export type MeteringTotal = { label: string; value: number; format?: (n: number) => string };

export type MeteringChartProps = {
  title: string;
  /** In any order. Days that are missing between the first and the last leave a slot. Only the latest `max` are drawn, and counted */
  days: MeteringDay[];
  /** The last day is today and still counting */
  live?: boolean;
  /** What time `byNow` stands for: "14:00" */
  time?: string;
  /** Other figures for the same days, such as the cost. The sum of the days is always there */
  totals?: MeteringTotal[];
  max?: number;
  format?: (n: number) => string;
  /** Shorter numbers for the axis */
  axisFormat?: (n: number) => string;
  height?: number;
  /** The highlighted day, counted among the ones drawn. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with days it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** What the days before the last one had by this time, on average. null with fewer than three: that is luck, not a habit */
export function usualByNow(days: (MeteringDay | null)[]): number | null {
  const before = days.slice(0, -1).map((d) => d?.byNow).filter(known);
  return before.length < 3 ? null : before.reduce((a, b) => a + b, 0) / before.length;
}

export function MeteringChart({
  title, days, live, time, totals = [], max = 60, format = formatCount, axisFormat = formatCount, height = 168, index, defaultIndex, onIndexChange, action, loading, error, onRetry,
  emptyText = "No usage yet. Each day with usage shows up here.", className,
}: MeteringChartProps) {
  const uid = useId();
  const shown = useMemo(() => everyDay(days, Math.max(1, max)), [days, max]);
  const first = loading && !shown.length;
  const n = shown.length;
  const today = live ? shown[n - 1]?.entry : null;
  const sum = shown.reduce((s, d) => s + (known(d.entry?.value) ? d.entry.value : 0), 0);
  const usual = live ? usualByNow(shown.map((d) => d.entry)) : null;
  const by = time ? `by ${time}` : "by this time";
  const split = !!today && shown.slice(0, -1).some((d) => known(d.entry?.byNow));

  const bars = useMemo(() => shown.map(({ day, entry }, i): PlotBar => {
    const isToday = !!live && i === n - 1;
    const label = isToday ? "Today" : shortDay(day);
    if (!known(entry?.value)) return { id: day, label, parts: [], rows: [{ label: "No data", value: "" }] };
    if (isToday) return {
      id: day, label, parts: [{ id: "now", from: 0, to: entry.value, color: "var(--ds-accent)" }],
      rows: [{ label: "Still counting", value: format(entry.value), color: "var(--ds-accent)" }, ...(usual !== null ? [{ label: `Usual ${by}`, value: format(usual) }] : [])],
    };
    const hue = `color-mix(in oklab, var(--ds-blue) ${Math.round(100 - (i / Math.max(1, n - 1)) * 100)}%, var(--ds-purple))`;
    const [strong, pale] = [`color-mix(in srgb, ${hue} 55%, var(--ds-surface))`, `color-mix(in srgb, ${hue} 24%, var(--ds-surface))`];
    const part = split && known(entry.byNow) ? Math.min(entry.byNow, entry.value) : null;
    return {
      id: day, label,
      parts: part === null ? [{ id: "now", from: 0, to: entry.value, color: strong }] : [{ id: "now", from: 0, to: part, color: strong }, ...(entry.value > part ? [{ id: "rest", from: part, to: entry.value, color: pale }] : [])],
      rows: [...(part === null ? [] : [{ label: by[0].toUpperCase() + by.slice(1), value: format(part), color: strong }]), { label: "Whole day", value: format(entry.value) }],
    };
  }), [shown, n, live, usual, by, split, format]);

  const change = usual && known(today?.value) ? today.value / usual - 1 : null;
  const verdict = change === null ? "" : Math.abs(change) < 0.02 ? `About as much as usual ${by}` : `${formatPercent(Math.abs(change))} ${change > 0 ? "more" : "less"} than usual ${by}`;
  const period = n ? formatRange({ start: shown[0].day, end: shown[n - 1].day }) : "";
  const middle = `color-mix(in oklab, var(--ds-blue) 50%, var(--ds-purple))`;
  return (
    <Card as="section" className={cx("ds-mtr", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="metering-chart">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && !first && n > 0 && <Badge tone="info" live>Live</Badge>}
        <span />
        {action}
      </header>
      <div className="ds-mtr__sum">
        {first ? <strong><Skeleton line width={128} height={18} /></strong> : !n ? <strong>–</strong> : (
          <>
            {live && <Figure value={known(today?.value) ? today.value : null} label="so far today" format={format} />}
            {!(live && n === 1) && <Figure value={sum} label={`in ${plural(n, "day")}`} format={format} />}
            {totals.map((t) => <Figure key={t.label} value={t.value} label={t.label} format={t.format ?? format} />)}
          </>
        )}
        {verdict && <Badge>{verdict}</Badge>}
      </div>
      <ChartError text={error} onRetry={onRetry} />
      {error && !n ? null : (
        <div className="ds-mtr__body">
          {/* The last label is wider than its bar and stands over the edge of the plot */}
          <div className="ds-mtr__plot">{first ? <Skeleton height={height} /> : <BarPlot label={title} bars={bars} format={axisFormat} height={height} index={index} defaultIndex={defaultIndex} onIndexChange={onIndexChange} emptyText={emptyText} />}</div>
          {n > 0 && (
            <ul aria-label="Colors">
              {live && <li><i style={{ background: "var(--ds-accent)" }} />Today, still counting</li>}
              {split && <li><i style={{ background: `color-mix(in srgb, ${middle} 55%, var(--ds-surface))` }} />Other days {by}</li>}
              {split && <li><i style={{ background: `color-mix(in srgb, ${middle} 24%, var(--ds-surface))` }} />Rest of the day</li>}
              <li>{period}</li>
            </ul>
          )}
        </div>
      )}
      {/* Which side of usual it is on, not how far: that changes with every call */}
      <Announce>{loading || change === null ? "" : `${title}: ${Math.abs(change) < 0.02 ? "about as much as" : change > 0 ? "more than" : "less than"} usual ${by}`}</Announce>
    </Card>
  );
}

/** Rolls for the eye, and is read out as what it is */
const Figure = ({ value, label, format }: { value: number | null; label: string; format: (n: number) => string }) => (
  <span>
    {value === null ? <strong>–</strong> : <><strong aria-hidden="true"><Rolling value={value} format={format} /></strong><Hidden>{format(value)}</Hidden></>} {label}
  </span>
);

const css = `
.ds-mtr.ds-mtr { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-mtr header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 24px; }
.ds-mtr header > span:empty { flex: 1; }
.ds-mtr h3 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-mtr__sum { display: flex; flex-wrap: wrap; align-items: center; gap: 0 20px; min-height: 28px; margin: 6px 0 16px; color: var(--ds-muted); }
.ds-mtr__sum > span:not(.ui-bdgc) { position: relative; }
.ds-mtr__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-mtr__sum > .ui-bdgc { margin-inline-start: auto; }
.ds-mtr__body, .ds-mtr__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-mtr[aria-busy] :is(.ds-mtr__body, .ds-mtr__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-mtr__plot:not(:has(.ui-sklc)) { padding-inline-end: 14px; }
.ds-mtr ul { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 10px 0 0; padding: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-mtr li { display: flex; align-items: center; gap: 6px; }
.ds-mtr li:last-child:not(:first-child) { margin-inline-start: auto; }
.ds-mtr li i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
@container (max-width: 480px) { .ds-mtr__sum { gap: 0 14px; } .ds-mtr__sum > .ui-bdgc, .ds-mtr li:last-child:not(:first-child) { margin-inline-start: 0; } .ds-mtr__sum > .ui-bdgc { margin-block: 2px; } }
`;
