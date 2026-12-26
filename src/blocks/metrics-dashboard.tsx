"use client";

import { useId, useMemo, useRef } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Download04Icon } from "@hugeicons/core-free-icons";
import { addDays, Announce, ChartError, countDays, cx, formatNumber, formatCost, formatPercent, shortDay, Style, useAction, useControllable, useRoving, comparedDays, csvCell, formatDollars, daysBefore, type Day, type DayRange } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { Card, CardHeader } from "@/components/ui/card-clean";
import { CompactBreakdown } from "@/components/ui/compact-breakdown";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Select } from "@/components/ui/select-clean";
import { Skeleton } from "@/components/ui/skeleton-clean";
import { StatCard } from "@/components/ui/stat-card";
import { Switch } from "@/components/ui/switch-clean";
import { TrendChart } from "@/components/ui/trend-chart";

/*
 * Metrics Dashboard – a sales overview: four numbers, a chart of the one that is chosen, and what sold where.
 * Built for this kit from specs/blocks/metrics-dashboard.md.
 *
 * Everything on the page is one call of salesFor(): any range, the days before it, one channel or all. Rates are
 * worked out at the very end from sums, because the mean of thirty daily rates is not the rate of the month. Export
 * hands over that same result, so a file can't say anything the screen doesn't.
 */

/** What one channel sold of one product on one day. Days and products without a sale can be left out */
export type SalesRow = {
  day: Day;
  channel: string;
  product: string;
  /** Before refunds */
  revenue: number;
  /** Each order in one row only, or it is counted twice */
  orders: number;
  /** Money given back, on the day of the sale */
  refunded: number;
};

export type SalesRange = {
  id: string;
  label: string;
  days: number;
  /** Days per point: 1, or 7 for weeks. `days` has to be a multiple of it */
  step?: number;
};
export type SalesMetric = "revenue" | "orders" | "average" | "refunds";
export type SalesSum = { revenue: number; orders: number; refunded: number };
export type SalesPoint = {
  from: Day;
  to: Day;
  /** null before the first day anything is known about */
  now: SalesSum | null;
  before: SalesSum | null;
};
export type SalesView = {
  period: DayRange;
  /** As many days, right before. null if the rows don't reach back that far: half a period is no comparison */
  before: DayRange | null;
  points: SalesPoint[];
  total: SalesSum;
  totalBefore: SalesSum | null;
  /** Revenue, largest first */
  products: { name: string; revenue: number }[];
  channels: { name: string; revenue: number }[];
};

/** What is on the screen when Export is pressed */
export type SalesExport = SalesView & {
  range: SalesRange;
  channel: string | null;
  metric: SalesMetric;
  /** The period before is on the screen too */
  compare: boolean;
  fileName: string;
  /** The points of the chart, with a header line */
  csv: string;
};

export type MetricsDashboardProps = {
  title?: string;
  /** In any order. The latest day is the last one of every range */
  rows: SalesRow[];
  ranges?: SalesRange[];
  range?: string;
  defaultRange?: string;
  onRangeChange?: (id: string) => void;
  /** null is all of them */
  channel?: string | null;
  defaultChannel?: string | null;
  onChannelChange?: (channel: string | null) => void;
  metric?: SalesMetric;
  defaultMetric?: SalesMetric;
  onMetricChange?: (metric: SalesMetric) => void;
  /** Shows Export. Return a promise and the button waits for it */
  onExport?: (view: SalesExport) => unknown;
  /** Money, and money on the axis */
  format?: (n: number) => string;
  axisFormat?: (n: number) => string;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

export const SALES_RANGES: SalesRange[] = [{ id: "7d", label: "7 days", days: 7 }, { id: "30d", label: "30 days", days: 30 }, { id: "13w", label: "13 weeks", days: 91, step: 7 }];

const nothing = (): SalesSum => ({ revenue: 0, orders: 0, refunded: 0 });
const num = (v: number) => (Number.isFinite(v) ? v : 0);
function add(to: SalesSum, r: SalesSum) {
  to.revenue += num(r.revenue);
  to.orders += num(r.orders);
  to.refunded += num(r.refunded);
}

/** Rates only exist once there was something to divide by */
export const METRICS: Record<SalesMetric, { label: string; of: (s: SalesSum) => number | null; lowerIsBetter?: boolean }> = {
  revenue: { label: "Revenue", of: (s) => s.revenue },
  orders: { label: "Orders", of: (s) => s.orders },
  average: { label: "Average order", of: (s) => (s.orders ? s.revenue / s.orders : null) },
  refunds: { label: "Refund rate", of: (s) => (s.revenue ? s.refunded / s.revenue : null), lowerIsBetter: true },
};
const IDS = Object.keys(METRICS) as SalesMetric[];

/** Adds the rows up for a range and for the days before it. null without rows */
export function salesFor(rows: SalesRow[], { days, step = 1 }: Pick<SalesRange, "days" | "step">, channel: string | null = null): SalesView | null {
  if (!rows.length) return null;
  // The days come from all rows: a channel that sold nothing yesterday sold nothing, and didn't end the day before
  let [first, last] = [rows[0].day, rows[0].day];
  for (const r of rows) {
    if (r.day < first) first = r.day;
    if (r.day > last) last = r.day;
  }
  const period = { start: addDays(last, 1 - days), end: last };
  const earlier = daysBefore(period);
  const before = first <= earlier.start ? earlier : null;
  const count = Math.max(1, Math.ceil(days / step));
  const slots = (start: Day) => Array.from({ length: count }, (_, i): SalesSum | null => (addDays(start, (i + 1) * step - 1) < first ? null : nothing()));
  const [now, then] = [slots(period.start), before ? slots(before.start) : []];
  const [total, totalBefore] = [nothing(), before && nothing()];
  const [products, channels] = [new Map<string, number>(), new Map<string, number>()];
  for (const r of rows) {
    if (channel !== null && r.channel !== channel) continue;
    if (r.day >= period.start) {
      add(now[Math.floor((countDays({ start: period.start, end: r.day }) - 1) / step)]!, r);
      add(total, r);
      products.set(r.product, (products.get(r.product) ?? 0) + num(r.revenue));
      channels.set(r.channel, (channels.get(r.channel) ?? 0) + num(r.revenue));
    } else if (before && r.day >= before.start) {
      add(then[Math.floor((countDays({ start: before.start, end: r.day }) - 1) / step)]!, r);
      add(totalBefore!, r);
    }
  }
  const ranked = (m: Map<string, number>) => [...m].map(([name, revenue]) => ({ name, revenue })).sort((a, b) => b.revenue - a.revenue || (a.name < b.name ? -1 : 1));
  const points = now.map((s, i) => ({ from: addDays(period.start, i * step), to: addDays(period.start, (i + 1) * step - 1), now: s, before: then[i] ?? null }));
  return { period, before, points, total, totalBefore, products: ranked(products), channels: ranked(channels) };
}

export function exportOf(view: SalesView, how: Pick<SalesExport, "range" | "channel" | "metric" | "compare">): SalesExport {
  const { label, of } = METRICS[how.metric];
  const compare = how.compare && !!view.before;
  const name = how.channel === null ? label : `${label}, ${how.channel}`;
  const lines = [["From", "To", name, ...(compare ? [`${name}, period before`] : [])], ...view.points.map((p) => [p.from, p.to, p.now && of(p.now), ...(compare ? [p.before && of(p.before)] : [])])];
  const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return { ...view, ...how, compare, csv: lines.map((l) => l.map(csvCell).join(",")).join("\n"), fileName: `${slug(name)}-${view.period.start}-to-${view.period.end}.csv` };
}

const ALL = "\u0000all";
export function MetricsDashboard({
  title = "Sales", rows, ranges = SALES_RANGES, range: rangeProp, defaultRange, onRangeChange, channel: channelProp, defaultChannel = null, onChannelChange,
  metric: metricProp, defaultMetric = "revenue", onMetricChange, onExport, format = formatCost, axisFormat = formatDollars, loading, error, onRetry, className,
}: MetricsDashboardProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const [rangeId, setRange] = useControllable(rangeProp, defaultRange ?? (ranges.find((r) => r.id === "30d") ?? ranges[0])?.id ?? "", onRangeChange);
  const [picked, setChannel] = useControllable<string | null>(channelProp, defaultChannel, onChannelChange);
  const [metric, setMetric] = useControllable<SalesMetric>(metricProp, defaultMetric, onMetricChange);
  const [type, setType] = useControllable<"area" | "bar">(undefined, "area");
  const [compare, setCompare] = useControllable(undefined, true);
  const { busy, error: failed, run } = useAction(root);
  const keys = useRoving(IDS.length, { orientation: "both", loop: true });

  const all = useMemo(() => [...new Set(rows.map((r) => r.channel))].sort(), [rows]);
  // A channel that new rows don't have any more can't be picked, and an empty page wouldn't say why
  const channel = picked !== null && all.includes(picked) ? picked : null;
  const range = ranges.find((r) => r.id === rangeId) ?? ranges[0] ?? SALES_RANGES[1];
  const view = useMemo(() => salesFor(rows, range, channel), [rows, range, channel]);
  const first = !!loading && !view;

  const write = (m: SalesMetric) => (m === "orders" ? (n: number) => formatNumber(Math.round(n)) : m === "refunds" ? (n: number) => formatPercent(n, 1) : format);
  const shown = METRICS[metric];
  const weekly = (range.step ?? 1) > 1;
  const compares = compare && !!view?.before;
  const values = (which: "now" | "before") => view!.points.map((p) => { const s = p[which]; return s && shown.of(s); });
  const parts = (list: { name: string; revenue: number }[] = []) => list.map((p) => ({ label: p.name, value: p.revenue }));

  return (
    <section ref={root} className={cx("ds-sales", className)} aria-labelledby={uid} aria-busy={loading || undefined} data-old={(loading && !!view) || undefined}>
      <Style name="metrics-dashboard">{css}</Style>
      <header>
        <div className="ds-sales__names">
          <h2 id={uid} title={title}>{title}</h2>
          <p>{view ? `${comparedDays(view.period, view.before ?? undefined)}${view.before ? "" : ". Nothing before it to compare with"}` : first && <Skeleton line width={240} height={10} />}</p>
        </div>
        {ranges.length > 1 && (view || first) && <SegmentedControl size="sm" aria-label="Period" options={ranges.map((r) => ({ value: r.id, label: r.label }))} value={range.id} onChange={setRange} />}
        {all.length > 1 && <Select size="sm" className="ds-sales__channel" aria-label="Channel" options={[{ value: ALL, label: "All channels" }, ...all.map((c) => ({ value: c, label: c }))]} value={channel ?? ALL} onChange={(c) => setChannel(c === ALL ? null : c)} />}
        {onExport && view && (
          <Button size="sm" variant="secondary" loading={busy === "export"} icon={<HugeiconsIcon icon={Download04Icon} size={14} strokeWidth={1.8} />} onClick={() => run("export", () => onExport(exportOf(view, { range, channel, metric, compare })), { fallback: "The export failed. Try again." })}>
            Export
          </Button>
        )}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {failed && <ChartError text={failed.text} />}
      {view || first ? (
        <>
          <div className="ds-sales__cards" role="radiogroup" aria-label="Shown in the chart">
            {IDS.map((id, i) => {
              const m = METRICS[id];
              const [now, before] = [view && m.of(view.total), view?.totalBefore ? m.of(view.totalBefore) : null];
              const { ref, onKeyDown, onFocus } = keys.item(i);
              return (
                <StatCard
                  key={id} label={m.label} value={now} format={write(id)} change={view && !view.before ? undefined : now !== null && before ? now / before - 1 : null} lowerIsBetter={m.lowerIsBetter} loading={first}
                  // As with any radio button: the arrows choose, and Tab goes to the chosen one
                  selected={id === metric} onClick={() => setMetric(id)} hitProps={{ ref, role: "radio", "aria-checked": id === metric, tabIndex: id === metric ? 0 : -1, onKeyDown, onFocus: () => { onFocus(); setMetric(id); } }}
                />
              );
            })}
          </div>
          <Card as="section" className="ds-sales__chart" aria-labelledby={`${uid}-c`}>
            <CardHeader
              title={<span id={`${uid}-c`}>{shown.label} per {weekly ? "week" : "day"}</span>}
              action={(
                <div className="ds-sales__how">
                  {view?.before && <Switch size="sm" label="Compare" checked={compare} onChange={(e) => setCompare(e.target.checked)} />}
                  <SegmentedControl size="sm" aria-label="Kind of chart" options={[{ value: "area", label: "Area" }, { value: "bar", label: "Bars" }]} value={type} onChange={setType} />
                </div>
              )}
            />
            <TrendChart
              label={`${shown.label} per ${weekly ? "week" : "day"}`} variant={type} height={232} loading={first}
              labels={view?.points.map((p) => shortDay(p.from)) ?? []} format={write(metric)} axisFormat={metric === "orders" ? undefined : metric === "refunds" ? (n) => formatPercent(n, n < 0.1 && n * 100 % 1 ? 1 : 0) : axisFormat}
              series={view ? [{ label: "This period", values: values("now") }, ...(compares ? [{ label: "Period before", values: values("before"), previous: true }] : [])] : []}
            />
          </Card>
          <div className="ds-sales__lists">
            <CompactBreakdown title="Products" items={parts(view?.products)} format={format} totalLabel="revenue" max={6} loading={loading} />
            <CompactBreakdown title="Channels" items={parts(view?.channels)} format={format} totalLabel="revenue" max={6} loading={loading} />
          </div>
        </>
      ) : !error && <EmptyState title="No sales yet" text="The first one shows up here, with its product and its channel." />}
      <Announce>{busy === "export" ? "Exporting" : view ? `${channel ?? "All channels"}, ${range.label}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-sales { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-sales > header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.ds-sales__names { flex: 1 1 240px; min-width: 0; }
.ds-sales h2 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-sales p { margin: 0; }
.ds-sales__names p { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-sales__channel { flex: none; width: 132px; }
.ds-sales > .ds-cherr, .ds-sales > .ds-cherr + div { margin: 0; }
.ds-sales__cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.ds-sales__chart.ds-sales__chart { gap: 12px; }
.ds-sales__how { display: flex; align-items: center; gap: 12px; }
.ds-sales__lists { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ds-sales__cards, .ds-sales__chart .ds-trend { transition: opacity var(--ds-dur-2) ease; }
.ds-sales[data-old] :is(.ds-sales__cards, .ds-sales__chart .ds-trend) { opacity: 0.5; }
@container (max-width: 639px) { .ds-sales__cards, .ds-sales__lists { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (max-width: 559px) { .ds-sales__lists { grid-template-columns: minmax(0, 1fr); } }
@container (max-width: 459px) { .ds-sales__names { flex-basis: 100%; } .ds-sales__chart .ui-crdc__head { flex-wrap: wrap; } .ds-sales__chart .ui-crdc__titles { flex-basis: 100%; } }
`;
