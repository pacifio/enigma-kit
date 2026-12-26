"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../components/ui/button-clean";
import { useSize } from "./measure";
import { linear, niceTicks } from "./scale";
import { useControllable } from "./state";
import { Style } from "./ui";

/* What the chart cards share: a plot of bars, the tooltip beside a point, and the row that says loading failed */

export type TipRow = { label: string; value: string; color?: string };

/** The tooltip of every chart: beside the point, on the side with more room, and never wider than that side */
export function ChartTip({ x, width, title, rows }: { x: number; width: number; title: string; rows: TipRow[] }) {
  return (
    <div className="ds-tip" aria-hidden="true" style={x > width / 2 ? { right: width - x + 10, maxWidth: x - 10 } : { left: x + 10, maxWidth: width - x - 10 }}>
      <Style name="chart-tip">{tipCss}</Style>
      <span>{title}</span>
      {rows.map((r, i) => <div key={i}>{r.color && <i style={{ background: r.color }} />}<span>{r.label}</span><b>{r.value}</b></div>)}
    </div>
  );
}
const tipCss = `
.ds-tip { position: absolute; z-index: 1; top: 0; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; min-width: 96px; padding: 8px 10px; border-radius: var(--ds-radius); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); font: 400 12px/16px var(--ds-font); color: var(--ds-ink); white-space: nowrap; pointer-events: none; }
.ds-tip span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-tip > span { color: var(--ds-muted); }
.ds-tip > div { display: flex; align-items: center; gap: 6px; }
.ds-tip i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-tip b { margin-inline-start: auto; padding-inline-start: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
`;

/** The red row under the headline of a chart card, the same as in KPI Chart */
export function ChartError({ text, onRetry }: { text?: string; onRetry?: () => void }) {
  return !text ? null : (
    <div className="ds-cherr" role="alert">
      <Style name="chart-error">{errorCss}</Style>
      <p>{text}</p>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
const errorCss = `
.ds-cherr { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); font: 400 13px/20px var(--ds-font); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-cherr + div { margin-top: 12px; }
.ds-cherr p { flex: 1 1 140px; min-width: 0; margin: 0; overflow-wrap: anywhere; }
`;

export type PlotBar = {
  /** The bar with the same id glides from its old place and height to the new one */
  id: string;
  /** On the axis, on top of the tooltip, and read out first */
  label: string;
  /** From the bottom up, in the unit of the axis. None is a gap */
  parts: { id: string; from: number; to: number; color: string }[];
  /** Fades it back: there is little behind this one */
  pale?: boolean;
  /** What the tooltip lists, and what is read out */
  rows: TipRow[];
};

/** Where the axis has to reach. With `cut`, one value far above the rest and the limit doesn't count */
export function plotTop(tops: number[], limit = 0, cut = false): number {
  const sorted = [...tops].sort((a, b) => a - b);
  const top = Math.max(limit, sorted[sorted.length - 1] ?? 0);
  const usual = Math.max(limit, sorted[Math.floor((sorted.length - 1) * 0.9)] ?? 0);
  return cut && usual > 0 && top > usual * 1.8 ? usual * 1.2 : top || 1;
}

// Inter at 11px, as in Trend Chart
const CHAR = 6.6;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…` : s);

/** Bars with parts, a limit that cuts them, and new ones coming in from the right. Trend Chart's bars can do none of the three */
export function BarPlot({
  label, bars, limit, format, height = 160, cut, names, index: indexProp, defaultIndex = null, onIndexChange, onPick, emptyText = "No data for this period",
}: {
  label: string;
  bars: PlotBar[];
  /** A line across. What lies above it is red */
  limit?: { value: number; label: string };
  /** The numbers on the axis and at the limit */
  format: (n: number) => string;
  height?: number;
  cut?: boolean;
  /** The labels are names, not a sequence: each one is written, shortened if it has to be */
  names?: boolean;
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** A bar was clicked, or Enter pressed on it */
  onPick?: (index: number) => void;
  emptyText?: string;
}) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [index, setIndex] = useControllable<number | null>(indexProp, defaultIndex, onIndexChange);
  const n = bars.length;
  const at = index === null || !n ? null : Math.min(n - 1, Math.max(0, index));

  // The same id twice is a second one
  const times = new Map<string, number>();
  const all = bars.map((b) => {
    const k = times.get(b.id) ?? 0;
    times.set(b.id, k + 1);
    return { ...b, key: k ? `${b.id} ${k}` : b.id };
  });
  // Bars that just went stay in the drawing, unseen, so that they can glide out. The next change drops them
  const ids = all.map((b) => b.key).join("\n");
  const [past, setPast] = useState<{ ids: string; all: typeof all; gone: ((typeof all)[number] & { place: number })[]; came: string[] }>({ ids, all, gone: [], came: [] });
  if (past.ids !== ids) {
    const now = new Set(all.map((b) => b.key));
    const before = new Set(past.all.map((b) => b.key));
    const shift = Math.max(0, past.all.findIndex((b) => now.has(b.key)));
    setPast({ ids, all, gone: past.all.flatMap((b, i) => (now.has(b.key) ? [] : [{ ...b, place: i - shift }])), came: past.all.length ? all.filter((b) => !before.has(b.key)).map((b) => b.key).concat(past.came) : [] });
  }

  const tops = bars.flatMap((b) => (b.parts.length ? [Math.max(...b.parts.map((p) => p.to))] : []));
  const ticks = niceTicks(0, plotTop(tops, limit?.value, cut), 4);
  const top = ticks[ticks.length - 1];
  const over = cut && tops.some((t) => t > top);
  // "$40", not "$40.00", when no number on the axis needs its cents
  const written = ticks.map(format);
  const marks = written.every((t) => t.endsWith(".00") || !t.includes(".")) ? written.map((t) => t.replace(/\.00$/, "")) : written;
  const pad = {
    left: Math.max(...marks.map((t) => t.length)) * CHAR + 10,
    right: limit ? Math.max(limit.label.length, format(limit.value).length) * CHAR + 8 : 0,
    top: over ? 20 : 8,
    bottom: 24,
  };
  const plot = Math.max(0, width - pad.left - pad.right);
  const step = n ? plot / n : 0;
  const w = Math.max(2, Math.min(names ? 40 : 28, step * 0.72));
  const x = (i: number) => pad.left + step * (i + 0.5);
  const y = linear([0, top], [height - pad.bottom, pad.top], true);
  const fits = Math.floor((step - 6) / CHAR);
  const chars = names && fits >= 3 ? fits : 14;
  const wide = (i: number) => Math.min(chars, bars[i].label.length) * CHAR;
  // A label wider than its bar would stick out at the ends. It moves in, and the others keep their distance from it
  const place = (i: number) => Math.max(wide(i) / 2, Math.min(x(i), width - wide(i) / 2));
  const shift = n ? x(n - 1) - place(n - 1) : 0;
  const every = names && fits >= 3 ? 1 : Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plot / (Math.max(CHAR, ...bars.map((_, i) => wide(i))) + 8 + Math.max(6, shift))))));
  const said = (i: number) => `${bars[i].label}: ${bars[i].rows.map((r) => `${r.label} ${r.value}`.trim()).join(", ")}`;
  const nearest = (clientX: number) => Math.min(n - 1, Math.max(0, Math.floor((clientX - box.current!.getBoundingClientRect().left - pad.left) / Math.max(1, step))));

  function onKeyDown(e: KeyboardEvent) {
    const now = at ?? n - 1;
    const go = { ArrowRight: at === null ? now : now + 1, ArrowLeft: at === null ? now : now - 1, Home: 0, End: n - 1, PageUp: now + 10, PageDown: now - 10 }[e.key];
    if (e.key === "Escape" && at !== null) setIndex(null);
    else if ((e.key === "Enter" || e.key === " ") && onPick && at !== null) onPick(at);
    else if (go !== undefined) setIndex(Math.min(n - 1, Math.max(0, go)));
    else return;
    e.preventDefault();
  }

  const drawn = [...past.gone.map((b) => ({ ...b, gone: true })), ...all.map((b, i) => ({ ...b, place: i, gone: false }))];
  const rects = (b: (typeof drawn)[number], red?: boolean) => (
    <g key={b.key} data-bar={red ? undefined : b.key} data-gone={b.gone || undefined} data-came={past.came.includes(b.key) || undefined} opacity={b.pale ? 0.4 : undefined}>
      {b.parts.map((p, i) => {
        // The gap between two parts is taken from the upper one's foot
        const [y0, y1] = [y(p.from) - (i ? 1 : 0), y(p.to)];
        const h = p.to > 0 && p.from < top ? Math.max(1.5, y0 - y1) : 0;
        return <rect key={p.id} x={x(b.place) - w / 2} width={w} y={Math.min(y1, y0 - h)} height={h} rx={b.parts.length > 1 ? 1.5 : Math.min(3, w / 4)} fill={red ? "var(--ds-red)" : p.color} />;
      })}
    </g>
  );
  let free = -Infinity;

  return (
    <div className="ds-bars" ref={box} style={{ height }} data-pick={onPick ? "" : undefined}>
      <Style name="bar-plot">{plotCss}</Style>
      {!tops.length ? <p>{emptyText}</p> : width > 0 && (
        <>
          <svg width={width} height={height} aria-hidden="true">
            <clipPath id={`${uid}-in`}><rect x={pad.left} width={plot} y={0} height={height} /></clipPath>
            {limit && <clipPath id={`${uid}-over`}><rect className="ds-bars__moves" x={0} width={width} y={y(limit.value) - height} height={height} /></clipPath>}
            {limit && <clipPath id={`${uid}-under`}><rect className="ds-bars__moves" x={0} width={width} y={y(limit.value)} height={height} /></clipPath>}
            {ticks.map((t, i) => (
              <g key={t} className="ds-bars__moves" style={{ transform: `translateY(${y(t)}px)` }}>
                <line x1={pad.left} x2={pad.left + plot} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />
                <text x={pad.left - 8} y={4} textAnchor="end">{marks[i]}</text>
              </g>
            ))}
            {at !== null && <rect x={x(at) - step / 2} width={step} y={pad.top} height={height - pad.top - pad.bottom} fill="var(--ds-subtle-strong)" />}
            <g clipPath={`url(#${uid}-in)`}>
              {/* Each bar twice, once per side of the line. With a clip, the edge is the line itself, also while either of them moves */}
              <g clipPath={limit && `url(#${uid}-under)`}>{drawn.map((b) => rects(b))}</g>
              {limit && <g clipPath={`url(#${uid}-over)`}>{drawn.map((b) => rects(b, true))}</g>}
            </g>
            {limit && (
              <g className="ds-bars__moves" style={{ transform: `translateY(${y(limit.value)}px)` }}>
                <line x1={pad.left} x2={pad.left + plot} stroke="var(--ds-muted)" />
                <text className="ds-bars__limit" x={pad.left + plot + 6} y={-2}>{limit.label}</text>
                <text x={pad.left + plot + 6} y={11}>{format(limit.value)}</text>
              </g>
            )}
            {over && all.map((b, i) => {
              const value = Math.max(0, ...b.parts.map((p) => p.to));
              if (value <= top) return null;
              const text = format(value);
              const room = x(i) - (text.length * CHAR) / 2 > free;
              if (room) free = x(i) + (text.length * CHAR) / 2 + 4;
              return (
                <g key={b.key}>
                  <path d={`M${x(i) - w / 2 - 2} ${pad.top + 9}l${w + 4} -4`} stroke="var(--ds-surface)" strokeWidth={2.5} />
                  {room && <text x={x(i)} y={pad.top - 6} textAnchor="middle">{text}</text>}
                </g>
              );
            })}
            {/* Counted back from the last one: that is the one people look for */}
            {all.map((b, i) => (n - 1 - i) % every === 0 && <text key={b.key} x={place(i)} y={height - 4} textAnchor="middle">{short(b.label, chars)}</text>)}
          </svg>
          {at !== null && <ChartTip x={x(at)} width={width} title={bars[at].label} rows={bars[at].rows} />}
          <div
            className="ds-bars__touch" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at ?? n - 1} aria-valuetext={said(at ?? n - 1)}
            onKeyDown={onKeyDown} onPointerMove={(e) => setIndex(nearest(e.clientX))} onPointerLeave={() => setIndex(defaultIndex)} onBlur={() => setIndex(defaultIndex)}
            onClick={onPick && ((e) => onPick(nearest(e.clientX)))}
          />
        </>
      )}
    </div>
  );
}
const plotCss = `
.ds-bars { position: relative; min-width: 0; font: 400 12px/16px var(--ds-font); color: var(--ds-ink); }
.ds-bars svg { display: block; overflow: visible; }
.ds-bars text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-bars text.ds-bars__limit { fill: var(--ds-ink); }
.ds-bars p { display: grid; place-items: center; height: 100%; margin: 0; padding: 0 16px; font-size: 13px; line-height: 20px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-bars [data-gone] { opacity: 0; }
.ds-bars g:has(> rect) { transition: opacity var(--ds-dur-4) ease; }
.ds-bars g > rect[rx], .ds-bars__moves { transition: x var(--ds-dur-4) var(--ds-ease), y var(--ds-dur-4) var(--ds-ease), width var(--ds-dur-4) var(--ds-ease), height var(--ds-dur-4) var(--ds-ease), fill var(--ds-dur-4) ease, transform var(--ds-dur-4) var(--ds-ease); }
.ds-bars [data-came] { animation: ds-bars-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-bars-in { from { opacity: 0; transform: translateX(12px); } }
.ds-bars__touch { position: absolute; inset: 0; border-radius: var(--ds-radius); outline: none; touch-action: pan-y; }
.ds-bars[data-pick] .ds-bars__touch { cursor: pointer; }
.ds-bars__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .ds-bars :is(rect, g) { transition: none; animation: none; } }
`;
