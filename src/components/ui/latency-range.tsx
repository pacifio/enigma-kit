"use client";

import { useId, useMemo, type ReactNode } from "react";
import { Announce, cx, formatNumber, formatDuration, plural, Rolling, Style, BarPlot, ChartError, type PlotBar } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Latency Range – how fast an agent answers, hour by hour: each bar reaches from the median to the slow end.
 * Built for this kit from specs/components/latency-range.md.
 *
 * One average per hour would hide the people who waited, and two lines would hide that they belong together. A slow
 * end made of a handful of requests is luck, not speed, so those hours are paler and the card says why. The bars are
 * Token Budget's; what is decided here is what each of them claims.
 */

export type LatencyPoint = {
  /** "14:00" */
  label: string;
  /** Tells two hours with the same label apart, such as 14:00 today and yesterday. The label by default */
  id?: string;
  /** Ms. Computed from the requests of this hour, never an average of other percentiles. null is an hour without requests */
  p50: number | null;
  p95: number | null;
  /** How many requests there were */
  requests?: number;
};

export type LatencyRangeProps = {
  title?: string;
  /** Oldest first, the last one is now. Only the latest `max` are drawn, and counted */
  points: LatencyPoint[];
  /** Ms. What the slow end should stay under */
  target?: number;
  /** Below this many requests an hour is drawn paler */
  few?: number;
  max?: number;
  format?: (ms: number) => string;
  height?: number;
  /** The highlighted hour, counted among the ones drawn. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with points it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  /** What one point stands for, when it isn't an hour: "day" */
  unit?: string;
  emptyText?: string;
  className?: string;
};

type Known = { p50: number; p95: number };
const ok = (v: number | null) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** The two ends of an hour, the right way round. null if one is missing: half a range is none */
export const rangeOf = (p: LatencyPoint): Known | null => (ok(p.p50) && ok(p.p95) ? { p50: Math.min(p.p50!, p.p95!), p95: Math.max(p.p50!, p.p95!) } : null);

export function LatencyRange({
  title = "Response time", points, target, few = 20, max = 48, format = formatDuration, height = 160, index, defaultIndex, onIndexChange, action, loading, error, onRetry,
  unit = "hour", emptyText = `No requests yet. Each ${unit} with requests shows up here.`, className,
}: LatencyRangeProps) {
  const uid = useId();
  const shown = useMemo(() => points.slice(-Math.max(1, max)), [points, max]);
  const known = shown.filter(rangeOf);
  const newest = known[known.length - 1];
  const over = target === undefined ? 0 : known.filter((p) => rangeOf(p)!.p95 > target).length;
  const isFew = (p: LatencyPoint) => p.requests !== undefined && p.requests < few;
  const first = loading && !shown.length;

  const bars = useMemo(() => shown.map((p): PlotBar => {
    const r = rangeOf(p);
    return {
      id: p.id ?? p.label, label: p.label, pale: isFew(p),
      parts: r ? [{ id: "range", from: r.p50, to: r.p95, color: p === newest ? "var(--ds-blue)" : "var(--ds-slate)" }] : [],
      rows: !r ? [{ label: "No requests", value: "" }] : [
        { label: "p50", value: format(r.p50) },
        { label: "p95", value: format(r.p95) },
        ...(target !== undefined && r.p95 > target ? [{ label: "Over target", value: format(r.p95 - target), color: "var(--ds-red)" }] : []),
        ...(p.requests !== undefined ? [{ label: "Requests", value: formatNumber(p.requests) }] : []),
      ],
    };
    // isFew follows from few, newest from shown
  }), [shown, target, few, format]); // eslint-disable-line react-hooks/exhaustive-deps

  const verdict = target === undefined || !known.length ? "" : `${over} of ${plural(known.length, unit)} over the target`;
  const now = newest && rangeOf(newest)!;
  return (
    <Card as="section" className={cx("ds-lat", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="latency-range">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {action}
      </header>
      <div className="ds-lat__sum">
        <p>
          {first ? <strong><Skeleton line width={128} height={18} /></strong> : !now ? <strong>–</strong> : (
            <>
              <span><strong><Rolling value={now.p50} format={format} /></strong> p50</span>
              <span><strong><Rolling value={now.p95} format={format} /></strong> p95</span>
              <span>at {newest.label}</span>
            </>
          )}
        </p>
        {verdict && <Badge tone={over ? "danger" : "neutral"}>{verdict}</Badge>}
      </div>
      <ChartError text={error} onRetry={onRetry} />
      {error && !shown.length ? null : (
        <div className="ds-lat__body">
          {first ? <Skeleton height={height} /> : (
            <BarPlot
              label={title} bars={bars} limit={target === undefined ? undefined : { value: target, label: "Target" }} format={(ms) => (ms === 0 ? "0" : format === formatDuration && ms % 1000 === 0 ? formatDuration(ms, true) : format(ms))}
              height={height} cut index={index} defaultIndex={defaultIndex} onIndexChange={onIndexChange} emptyText={emptyText}
            />
          )}
          {known.some(isFew) && <p className="ds-lat__few">Pale: fewer than {few} requests, so p95 says little.</p>}
        </div>
      )}
      {/* Without the times: they change every hour, the verdict only when something is wrong */}
      <Announce>{loading ? "" : verdict}</Announce>
    </Card>
  );
}

const css = `
.ds-lat.ds-lat { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-lat header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-lat h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-lat p { margin: 0; }
.ds-lat__sum { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 28px; margin: 6px 0 16px; color: var(--ds-muted); }
.ds-lat__sum p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; font-variant-numeric: tabular-nums; }
.ds-lat__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-lat__body, .ds-lat__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-lat[aria-busy] :is(.ds-lat__body, .ds-lat__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-lat__few { padding-top: 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
`;
