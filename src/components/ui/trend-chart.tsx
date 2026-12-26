"use client";

import { useId, useMemo, useRef, type KeyboardEvent } from "react";
import { areaPath, cx, formatCount, linear, linePath, niceTicks, smoothPath, Style, useControllable, useSize, type Point } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Trend Chart – one or more lines, areas or bars over time. Other charts are made of it.
 * Built for this kit from specs/components/trend-chart.md; the worked example for the "Charts" family.
 *
 * It draws at its real width, so text and lines keep their size. The highlighted point is one number that can come
 * from outside: give two charts the same one and they move together. To a screen reader it is a slider that reads
 * out the values, which turns a picture into something to walk through.
 */

export type TrendSeries = {
  label: string;
  /** One per label. null is a gap, not a zero */
  values: (number | null)[];
  color?: string;
  /** The period before: dashed as a line, pale as a bar */
  previous?: boolean;
};

export type TrendChartProps = {
  /** What is measured, for people who can't see it: "Runs per day" */
  label: string;
  labels: string[];
  series: TrendSeries[];
  variant?: "line" | "area" | "bar" | "sparkline";
  /** Numbers in the tooltip, and on the axis unless axisFormat is given */
  format?: (n: number) => string;
  axisFormat?: (n: number) => string;
  /** false lets the axis start near the lowest value, and says so. Bars always start at zero */
  zero?: boolean;
  height?: number;
  /** The highlighted point. Share it between charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  loading?: boolean;
  emptyText?: string;
  className?: string;
};

const COLORS = ["var(--ds-blue)", "var(--ds-purple)", "var(--ds-teal)", "var(--ds-pink)", "var(--ds-cyan)", "var(--ds-indigo)"];
// Inter at 11px: about this wide per character. Good enough to leave room without measuring
const CHAR = 6.6;

/** The points worth drawing: first, last, where a gap opens, and the lowest and highest of every stretch. A spike never gets lost */
export function thin(values: (number | null)[], max: number): number[] {
  const n = values.length;
  if (n <= max) return values.map((_, i) => i);
  const stretches = Math.max(1, Math.floor(max / 2) - 1);
  const keep = new Set([0, n - 1]);
  for (let s = 0; s < stretches; s++) {
    let low = -1;
    let high = -1;
    for (let i = Math.floor((s * n) / stretches); i < Math.floor(((s + 1) * n) / stretches); i++) {
      const v = values[i];
      if (v === null) {
        if (values[i - 1] !== null) keep.add(i);
        continue;
      }
      if (low < 0 || v < values[low]!) low = i;
      if (high < 0 || v > values[high]!) high = i;
    }
    if (low >= 0) keep.add(low).add(high);
  }
  return [...keep].sort((a, b) => a - b);
}

/**
 * Moves labels apart until none overlap, each as little as possible: labels that touch share the shift around their
 * middle, so none ends up far from its line. They keep their order and stay between min and max
 */
export function spread(ys: number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a] - ys[b] || a - b);
  // Without its gaps, "in order and apart" is just "in order": neighbors that are not get their mean
  const groups: { sum: number; n: number }[] = [];
  order.forEach((i, k) => {
    groups.push({ sum: ys[i] - k * gap, n: 1 });
    while (groups.length > 1 && groups[groups.length - 2].sum / groups[groups.length - 2].n > groups[groups.length - 1].sum / groups[groups.length - 1].n) {
      const g = groups.pop()!;
      groups[groups.length - 1].sum += g.sum;
      groups[groups.length - 1].n += g.n;
    }
  });
  const out = [...ys];
  const top = Math.max(min, max - (ys.length - 1) * gap);
  let k = 0;
  for (const g of groups) for (let m = 0; m < g.n; m++, k++) out[order[k]] = Math.min(top, Math.max(min, g.sum / g.n)) + k * gap;
  return out;
}

export function TrendChart({
  label, labels, series, variant = "line", format = formatCount, axisFormat = format, zero = true, height = variant === "sparkline" ? 40 : 180,
  index: indexProp, defaultIndex = null, onIndexChange, loading, emptyText = "No data for this period", className,
}: TrendChartProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [index, setIndex] = useControllable<number | null>(indexProp, defaultIndex, onIndexChange);
  const spark = variant === "sparkline";
  const bars = variant === "bar";
  const n = labels.length;
  const at = index === null || !n ? null : Math.min(n - 1, Math.max(0, index));

  const lines = useMemo(() => {
    let next = 0;
    return series.map((s) => ({ ...s, color: s.color ?? (s.previous ? "var(--ds-slate)" : COLORS[next++ % COLORS.length]) }));
  }, [series]);
  const [low, high] = useMemo(() => {
    const known = series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
    return known.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  }, [series]);
  const empty = !Number.isFinite(low) || !n;

  // A flat line still needs a range, or everything lands on NaN
  const from = zero || bars ? Math.min(0, low) : low;
  const to = Math.max(zero || bars ? 0 : high, high === from ? from + (Math.abs(from) || 1) : high);
  const ticks = empty ? [0] : spark ? [from, to] : niceTicks(from, to, 4);
  const [bottom, top] = [ticks[0], ticks[ticks.length - 1]];

  // Up to four lines carry their name at the end; with more, or with little room, a legend does it
  const atEnd = !bars && !spark && lines.length > 1 && lines.length <= 4 && width >= 420;
  const pad = {
    left: spark ? 2 : Math.max(...ticks.map((t) => axisFormat(t).length)) * CHAR + 10,
    right: atEnd ? Math.min(120, Math.max(...lines.map((l) => l.label.length)) * CHAR + 14) : spark ? 4 : 8,
    top: spark ? 4 : 8,
    bottom: spark ? 4 : 24,
  };
  const plot = Math.max(0, width - pad.left - pad.right);
  const step = n ? plot / n : 0;
  const line = linear([0, Math.max(1, n - 1)], [pad.left, pad.left + plot]);
  const x = (i: number) => (bars ? pad.left + step * (i + 0.5) : n === 1 ? pad.left + plot / 2 : line(i));
  const y = linear([bottom, top], [height - pad.bottom, pad.top]);
  const nearest = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left;
    return Math.min(n - 1, Math.max(0, bars ? Math.floor((px - pad.left) / Math.max(1, step)) : Math.round(line.invert(px))));
  };

  const drawn = useMemo(() => {
    if (bars || empty || width <= 0) return [];
    return lines.map((s) => {
      // Runs of known values; each is a path of its own, so a gap stays a gap
      const runs: Point[][] = [];
      let open = false;
      for (const i of thin(s.values, Math.max(60, Math.round(plot)))) {
        const v = s.values[i];
        if (v === null) open = false;
        else {
          if (!open) runs.push([]);
          runs[runs.length - 1].push({ x: x(i), y: y(v) });
          open = true;
        }
      }
      return runs.map((points) => ({ points, d: points.length > 80 ? linePath(points) : smoothPath(points) }));
    });
    // x and y follow from these
  }, [lines, width, height, bottom, top, n, bars, empty]); // eslint-disable-line react-hooks/exhaustive-deps

  const ends = atEnd ? lines.map((s) => { for (let i = n - 1; i >= 0; i--) if (s.values[i] != null) return y(s.values[i]!); return y(bottom); }) : [];
  const names = spread(ends, 15, pad.top + 4, height - pad.bottom);
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plot / (Math.max(1, ...labels.map((l) => l.length)) * CHAR + 16)))));
  const values = at === null ? [] : lines.map((s) => ({ ...s, value: s.values[at] ?? null })).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const spoken = (i: number) => `${labels[i]}: ${lines.map((s) => `${lines.length > 1 ? `${s.label} ` : ""}${s.values[i] == null ? "no data" : format(s.values[i]!)}`).join(", ")}`;

  function onKeyDown(e: KeyboardEvent) {
    const now = at ?? n - 1;
    const go = { ArrowRight: at === null ? now : now + 1, ArrowLeft: now - 1, Home: 0, End: n - 1, PageUp: now + 10, PageDown: now - 10 }[e.key];
    if (e.key === "Escape" && at !== null) setIndex(null);
    else if (go !== undefined) setIndex(Math.min(n - 1, Math.max(0, go)));
    else return;
    e.preventDefault();
  }

  return (
    <figure className={cx("ds-trend", className)}>
      <Style name="trend-chart">{css}</Style>
      {!spark && !atEnd && lines.length > 1 && (
        <ul className="ds-trend__legend">{lines.map((s) => <li key={s.label}><i data-previous={s.previous || undefined} style={{ color: s.color }} />{s.label}</li>)}</ul>
      )}
      <div className="ds-trend__plot" ref={box} style={{ height }}>
        {loading ? <Skeleton width="100%" height={height} /> : empty ? <p>{emptyText}</p> : width > 0 && (
          <>
            <svg width={width} height={height} aria-hidden="true">
              {!spark && ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.left} x2={pad.left + plot} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />
                  <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{axisFormat(t)}</text>
                </g>
              ))}
              {!spark && labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 4} textAnchor={bars ? "middle" : i === 0 && pad.left < (l.length * CHAR) / 2 ? "start" : i === n - 1 && pad.right < (l.length * CHAR) / 2 ? "end" : "middle"}>{l}</text>)}
              {at !== null && (bars ? <rect x={x(at) - step / 2} width={step} y={pad.top} height={height - pad.top - pad.bottom} fill="var(--ds-subtle)" /> : <line x1={x(at)} x2={x(at)} y1={pad.top} y2={height - pad.bottom} stroke="var(--ds-border-strong)" />)}
              {bars && lines.map((s, k) => {
                const w = Math.min(28, step * 0.72) / lines.length;
                return s.values.map((v, i) => v !== null && <rect key={`${k}-${i}`} x={x(i) + (k - lines.length / 2) * w + 0.5} width={Math.max(1, w - 1)} y={Math.min(y(v), y(0))} height={Math.max(v === 0 ? 0 : 1, Math.abs(y(v) - y(0)))} rx={Math.min(3, w / 4)} fill={s.color} opacity={s.previous ? 0.35 : 1} />);
              })}
              {drawn.map((runs, k) => {
                const s = lines[k];
                return (
                  <g key={k} style={{ color: s.color }}>
                    {variant === "area" && !s.previous && (
                      <linearGradient id={`${uid}-${k}`} x1="0" x2="0" y1="0" y2="1"><stop stopColor="currentColor" stopOpacity={0.22} /><stop offset="1" stopColor="currentColor" stopOpacity={0} /></linearGradient>
                    )}
                    {runs.map(({ points, d }, i) => (
                      <g key={i}>
                        {variant === "area" && !s.previous && points.length > 1 && <path d={areaPath(d, points[0], points[points.length - 1], y(Math.max(bottom, 0)))} fill={`url(#${uid}-${k})`} />}
                        {/* A single known value between two gaps has no line, so it gets a dot */}
                        {points.length > 1 ? <path d={d} fill="none" stroke="currentColor" strokeWidth={spark ? 1.5 : 1.75} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.previous ? "4 4" : undefined} /> : <circle cx={points[0].x} cy={points[0].y} r={2} fill="currentColor" />}
                      </g>
                    ))}
                    {at !== null && s.values[at] != null && <circle cx={x(at)} cy={y(s.values[at]!)} r={3.5} fill="currentColor" stroke="var(--ds-surface)" strokeWidth={1.5} />}
                  </g>
                );
              })}
              {atEnd && lines.map((s, k) => <text key={k} className="ds-trend__end" x={pad.left + plot + 8} y={names[k] + 4}>{s.label}</text>)}
            </svg>
            {atEnd && lines.map((s, k) => <i key={k} className="ds-trend__tick" style={{ top: names[k] - 1, left: pad.left + plot + 1, color: s.color }} />)}
            {at !== null && (
              <div className="ds-trend__tip" aria-hidden="true" style={x(at) > width / 2 ? { right: width - x(at) + 10 } : { left: x(at) + 10 }}>
                <span>{labels[at]}</span>
                {values.map((s) => <div key={s.label}><i data-previous={s.previous || undefined} style={{ color: s.color }} /><span>{lines.length > 1 ? s.label : ""}</span><b>{s.value === null ? "–" : format(s.value)}</b></div>)}
              </div>
            )}
            <div
              className="ds-trend__touch" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at ?? n - 1} aria-valuetext={spoken(at ?? n - 1)}
              onKeyDown={onKeyDown} onPointerMove={(e) => setIndex(nearest(e.clientX))} onPointerLeave={() => setIndex(defaultIndex)} onBlur={() => setIndex(defaultIndex)}
            />
          </>
        )}
      </div>
      {!empty && !loading && !spark && bottom > 0 && <figcaption>The axis starts at {axisFormat(bottom)}.</figcaption>}
    </figure>
  );
}

const css = `
.ds-trend { margin: 0; min-width: 0; font: 400 12px/16px var(--ds-font); color: var(--ds-ink); }
.ds-trend__plot { position: relative; }
.ds-trend svg { display: block; overflow: visible; }
.ds-trend text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-trend text.ds-trend__end { fill: var(--ds-ink); }
.ds-trend__tick { position: absolute; width: 4px; height: 2px; border-radius: 1px; background: currentColor; }
.ds-trend__touch { position: absolute; inset: 0; border-radius: var(--ds-radius); outline: none; touch-action: pan-y; }
.ds-trend__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-trend__legend { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 0 0 10px; padding: 0; color: var(--ds-muted); }
.ds-trend__legend li { display: flex; align-items: center; gap: 6px; }
.ds-trend :is(.ds-trend__legend, .ds-trend__tip) i { flex: none; width: 10px; border-top: 2px solid currentColor; }
.ds-trend :is(.ds-trend__legend, .ds-trend__tip) i[data-previous] { width: 12px; height: 2px; border: 0; background: linear-gradient(90deg, currentColor 5px, transparent 5px 7px, currentColor 7px); }
.ds-trend__tip { position: absolute; z-index: 1; top: 0; display: grid; gap: 4px; min-width: 96px; padding: 8px 10px; border-radius: var(--ds-radius); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); white-space: nowrap; pointer-events: none; }
.ds-trend__tip > span { color: var(--ds-muted); }
.ds-trend__tip > div { display: flex; align-items: center; gap: 6px; }
.ds-trend__tip b { margin-inline-start: auto; padding-inline-start: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-trend p { display: grid; place-items: center; height: 100%; margin: 0; color: var(--ds-muted); }
.ds-trend figcaption { margin-top: 6px; color: var(--ds-muted); }
`;
