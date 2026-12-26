"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { addDays, Announce, ChartError, countDays, cx, formatCount, Hidden, plural, shortDay, Style, useControllable, useSize, useLastKnown, comparedDays, daysBefore, type Day, type DayRange } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { KpiChart } from "@/components/ui/kpi-chart";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Select } from "@/components/ui/select-clean";
import { Skeleton } from "@/components/ui/skeleton-clean";
import { StatCard } from "@/components/ui/stat-card";
import { TrendChart, type TrendSeries } from "@/components/ui/trend-chart";

/*
 * KPI Board – the top of a dashboard: a few headline numbers, one chart against the days before, one thing in focus.
 * Built for this kit from specs/blocks/kpi-board.md.
 *
 * What every card is called is given once, the numbers once per range, so another range can't move anything. All cards
 * read one table of series: a card and the chart with the same id can't disagree. The days compared with are worked
 * out here and never passed in, so they are always as many as the days shown, and days without a number count on
 * neither side.
 */

export type KpiSeries = {
  /** One per point of the period, oldest first. null is a day without a number, not a zero */
  values: (number | null)[];
  /** The same for the period before. Without it nothing is compared */
  previous?: (number | null)[];
  /** The headline. By default the sum. Give it for rates and averages, which can't be added up */
  total?: number | null;
  /** The headline of the period before, together with `total` */
  previousTotal?: number | null;
};

export type KpiBoardData = {
  /** The first and the last day. End with the last whole day: half a day looks like a drop */
  period: DayRange;
  /** Days per point: 1, or 7 for weeks */
  step?: number;
  /** By the ids of `metrics`, `overview` and `focus` */
  series: Record<string, KpiSeries>;
};

export type KpiMetric = {
  /** Its numbers in `series` */
  id: string;
  label: string;
  format?: (n: number) => string;
  /** On the axis: "$4K" */
  axisFormat?: (n: number) => string;
  /** A rise is bad news, as with refunds */
  lowerIsBetter?: boolean;
};

export type KpiBoardProps = {
  title?: string;
  /** The small cards. Three fit in a row best */
  metrics: KpiMetric[];
  /** The large chart. Each segment has its own id in `series`; the filter only switches this card */
  overview: KpiMetric & { segments?: { id: string; label: string }[] };
  /** One product or plan */
  focus?: KpiMetric & { action?: { label: string; onClick: () => void } };
  ranges: { id: string; label: string }[];
  /** One set per range. While the chosen one is missing, the last one stays, dimmed */
  data: Record<string, KpiBoardData | undefined>;
  range?: string;
  defaultRange?: string;
  /** Load the range here if it isn't in `data` yet */
  onRangeChange?: (id: string) => void;
  segment?: string;
  defaultSegment?: string;
  onSegmentChange?: (id: string) => void;
  /** Names of the two lines */
  currentLabel?: string;
  previousLabel?: string;
  /** After every change */
  compareLabel?: string;
  /** The highlighted point of the large chart */
  defaultIndex?: number | null;
  /** Why the chosen range isn't there, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  /** More buttons beside the range */
  action?: ReactNode;
  className?: string;
};


const sum = (v: (number | null)[]) => v.reduce<number>((a, b) => a + (b ?? 0), 0);
const known = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const fit = (v: (number | null)[], n: number) => Array.from({ length: n }, (_, i) => known(v[i]));

/** Headline and change. Only days that have a number on both sides are compared, or a missing day would look like a loss */
export function summarize(s: KpiSeries | undefined, points: number): { values: (number | null)[]; previous?: (number | null)[]; total: number | null; change: number | null; missing: number } {
  const values = fit(s?.values ?? [], points);
  const previous = s?.previous && fit(s.previous, points);
  const missing = values.filter((v) => v === null).length;
  const total = s?.total !== undefined ? known(s.total) : missing === points ? null : sum(values);
  let [a, b] = [total, known(s?.previousTotal)];
  if (s?.total === undefined && previous) {
    const both = values.map((v, i) => v !== null && previous[i] !== null);
    [a, b] = [sum(values.filter((_, i) => both[i])), sum(previous.filter((_, i) => both[i]))];
  }
  return { values, previous, total, change: a !== null && b ? a / b - 1 : null, missing };
}

const NONE: string[] = [];

export function KpiBoard({
  title, metrics, overview, focus, ranges, data, range: rangeProp, defaultRange, onRangeChange, segment: segmentProp, defaultSegment, onSegmentChange,
  currentLabel = "This period", previousLabel = "Period before", compareLabel = "vs the period before", defaultIndex = null, error, onRetry, action, className,
}: KpiBoardProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const { width } = useSize(root);
  const [range, setRange] = useControllable(rangeProp, defaultRange ?? ranges[0]?.id ?? "", onRangeChange);
  const segments = overview.segments ?? [];
  const [segment, setSegment] = useControllable(segmentProp, defaultSegment ?? segments[0]?.id ?? "", onSegmentChange);
  const [at, setAt] = useState<number | null>(defaultIndex);

  const { shown, old } = useLastKnown(data[range]);
  const waiting = !data[range] && !error;
  const step = Math.max(1, shown?.step ?? 1);
  const points = shown ? Math.max(1, Math.ceil(countDays(shown.period) / step)) : 0;
  const before = shown && daysBefore(shown.period);
  const labels = shown ? Array.from({ length: points }, (_, i) => shortDay(addDays(shown.period.start, i * step))) : NONE;
  const compares = !!shown && Object.values(shown.series).some((s) => s.previous || known(s.previousTotal) !== null);
  // Without a single number there are no days to put on an axis either
  const read = (id: string) => {
    const s = summarize(shown?.series[id], points);
    return { ...s, id, labels: s.missing === points ? NONE : labels };
  };

  const main = read(segments.find((s) => s.id === segment)?.id ?? segments[0]?.id ?? overview.id);
  const inFocus = focus && read(focus.id);
  // Where one range can be compared, the second line keeps its name in the others too: the legend must not come and go
  const compared = Object.values(data).some((d) => d?.series[main.id]?.previous);
  const lines: TrendSeries[] = main.labels.length ? [{ label: currentLabel, values: main.values }, ...(compared ? [{ label: previousLabel, values: main.previous ?? main.values.map(() => null), previous: true }] : [])] : [];
  // The tooltip has room for one day only, so the line under the chart names both
  const day = (d: Day) => (step > 1 ? `the week from ${shortDay(d)}` : shortDay(d));
  const point = at !== null && shown && before && at < points ? { now: day(addDays(shown.period.start, at * step)), before: day(addDays(before.start, at * step)) } : null;
  const reading = point && main.previous && main.labels.length ? `${point.now.charAt(0).toUpperCase()}${point.now.slice(1)}, compared with ${point.before}` : "";
  const rest = !shown ? "" : main.labels.length && main.missing ? `No numbers for ${plural(main.missing, step > 1 ? "week" : "day")}` : main.previous && main.labels.length ? `Each ${step > 1 ? "week" : "day"} compared with the one ${plural(countDays(shown.period), "day")} earlier` : "Nothing to compare with yet";

  // Beside its line a small card has no room for "compared to what". The line on top says it for all of them
  const slim = width > 0 && width < 640;
  const noNumbers = error && !shown ? "Not loaded" : undefined;
  const pick = (id: string) => {
    setAt(null);
    setRange(id);
  };
  return (
    <section ref={root} className={cx("ds-kpib", className)} aria-labelledby={title ? uid : undefined} aria-label={title ? undefined : "Key numbers"} aria-busy={waiting || undefined} data-old={(old && waiting) || undefined}>
      <Style name="kpi-board">{css}</Style>
      <header>
        <div className="ds-kpib__names">
          {title && <h2 id={uid} title={title}>{title}</h2>}
          <p>{shown ? comparedDays(shown.period, compares ? before : undefined) : waiting ? <Skeleton line width={240} height={10} /> : "No days to show"}</p>
        </div>
        {action}
        {ranges.length > 1 && <Select size="sm" className="ds-kpib__range" aria-label="Period" options={ranges.map((r) => ({ value: r.id, label: r.label }))} value={range} onChange={pick} />}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      <div className="ds-kpib__cards" data-slim={slim || undefined}>
        {metrics.map((m) => {
          const s = read(m.id);
          return (
            <StatCard
              key={m.id} label={m.label} value={s.total} format={m.format} change={s.change} changeLabel={slim ? undefined : compareLabel} lowerIsBetter={m.lowerIsBetter} loading={waiting && !shown} error={noNumbers}
              layout={slim || metrics.length === 1 ? "inline" : "stacked"}
              chart={<TrendChart label={`${m.label} per ${step > 1 ? "week" : "day"}`} variant="sparkline" format={m.format} labels={s.labels} series={[{ label: m.label, values: s.labels.length ? s.values : [], color: "var(--ds-slate)" }]} emptyText="" />}
            />
          );
        })}
      </div>
      <div className="ds-kpib__charts" data-one={!focus || undefined}>
        <KpiChart
          title={overview.label} value={main.total} format={overview.format} axisFormat={overview.axisFormat} change={main.change} changeLabel={compareLabel} lowerIsBetter={overview.lowerIsBetter}
          labels={main.labels} series={lines} variant="area" height={208} index={at} onIndexChange={(i) => setAt(i ?? defaultIndex)} loading={waiting} emptyText={noNumbers ?? "No numbers for this period"}
          action={segments.length < 2 ? undefined : segments.length <= 4
            ? <SegmentedControl size="sm" aria-label={`${overview.label}, shown for`} options={segments.map((s) => ({ value: s.id, label: s.label }))} value={segment} onChange={setSegment} />
            : <Select size="sm" className="ds-kpib__segment" aria-label={`${overview.label}, shown for`} options={segments.map((s) => ({ value: s.id, label: s.label }))} value={segment} onChange={setSegment} />}
          footer={<p className="ds-kpib__line" title={reading || rest}>{reading || rest || <Skeleton line width={200} height={10} />}</p>}
        />
        {focus && inFocus && (
          <KpiChart
            title={focus.label} value={inFocus.total} format={focus.format ?? formatCount} axisFormat={focus.axisFormat} change={inFocus.change} lowerIsBetter={focus.lowerIsBetter}
            labels={inFocus.labels} series={inFocus.labels.length ? [{ label: focus.label, values: inFocus.values }] : []} variant="area" height={208} loading={waiting} emptyText={noNumbers ?? "No numbers for this period"}
            footer={focus.action && <Button size="sm" variant="secondary" onClick={focus.action.onClick}>{focus.action.label}</Button>}
          />
        )}
      </div>
      {/* The chart reads out its values; which day they are compared with is only said here */}
      <Announce>{reading}</Announce>
      {old && waiting && <Hidden>Loading {ranges.find((r) => r.id === range)?.label}</Hidden>}
    </section>
  );
}

const css = `
.ds-kpib { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-kpib > header { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ds-kpib__names { flex: 1; min-width: 0; }
.ds-kpib h2 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-kpib p { margin: 0; }
.ds-kpib__names p { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-kpib > .ds-cherr, .ds-kpib > .ds-cherr + div { margin: 0; }
.ds-kpib__range { flex: none; width: 140px; }
.ds-kpib__segment { width: 148px; }
.ds-kpib__cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.ds-kpib__cards[data-slim] { grid-template-columns: minmax(0, 1fr); }
.ds-kpib__charts { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; }
.ds-kpib__charts[data-one] { grid-template-columns: minmax(0, 1fr); }
.ds-kpib__cards { transition: opacity var(--ds-dur-2) ease; }
.ds-kpib[data-old] .ds-kpib__cards { opacity: 0.5; }
/* A headline that wraps for one range and not for the next would move everything below it */
.ds-kpib .ds-kpi__sum { flex-wrap: nowrap; }
.ds-kpib .ds-kpi__sum strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-kpib .ds-kpi > footer { display: flex; align-items: center; min-height: 24px; }
.ds-kpib__line { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
@container (max-width: 759px) { .ds-kpib__charts { grid-template-columns: minmax(0, 1fr); } }
@container (max-width: 479px) {
  .ds-kpib > header { flex-wrap: wrap; }
  .ds-kpib__names { flex-basis: 100%; }
}
`;
