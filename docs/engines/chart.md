# Charts

Numbers over time or across things. Copy from, or better, use: `src/components/ui/trend-chart.tsx`. It draws lines, areas, bars and sparklines, thins long data without losing spikes, keeps labels apart and can share its highlighted point with other charts. `thin` and `spread` are exported. Write a chart of your own only when it can't say what you need.

## Skeleton

```tsx
"use client";

import { useRef, useState } from "react";
import { formatCount, linear, linePath, niceTicks, Style, useRoving, useSize } from "@/kernel";

export function Line({ values, labels, name, height = 160 }: { values: (number | null)[]; labels: string[]; name: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [at, setAt] = useState<number | null>(null);
  const known = values.filter((v): v is number => v !== null);
  const ticks = niceTicks(0, Math.max(...known, 1));
  const x = linear([0, Math.max(1, values.length - 1)], [36, Math.max(36, width - 8)]);
  const y = linear([0, ticks[ticks.length - 1]], [height - 20, 8]);
  const keys = useRoving(values.length, { orientation: "horizontal" });
  // Snap to the nearest point instead of asking people to hit it
  const nearest = (clientX: number) => Math.min(values.length - 1, Math.max(0, Math.round(x.invert(clientX - box.current!.getBoundingClientRect().left))));
  return (
    <div className="ds-line" ref={box} style={{ height }} onPointerMove={(e) => setAt(nearest(e.clientX))} onPointerLeave={() => setAt(null)}>
      <Style name="line">{css}</Style>
      {known.length === 0 ? <p>No data for this period.</p> : width > 0 && (
        <svg width={width} height={height} role="group" aria-label={name}>
          {ticks.map((t) => (
            <g key={t} aria-hidden="true">
              <line x1={36} x2={width - 8} y1={y(t)} y2={y(t)} stroke="var(--ds-grid-line)" />
              <text x={30} y={y(t) + 4} textAnchor="end">{formatCount(t)}</text>
            </g>
          ))}
          {/* null is a gap in the line, never a zero */}
          <path d={linePath(values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })))} fill="none" stroke="var(--ds-blue)" strokeWidth={1.75} strokeLinejoin="round" aria-hidden="true" />
          {values.map((v, i) => v !== null && (
            <circle key={i} {...keys.item(i)} onFocus={() => setAt(i)} cx={x(i)} cy={y(v)} r={at === i ? 3.5 : 6} fill={at === i ? "var(--ds-blue)" : "transparent"} role="img" aria-label={`${labels[i]}: ${formatCount(v)}`} />
          ))}
        </svg>
      )}
      {at !== null && values[at] !== null && <output className="ds-line__tip" style={{ left: x(at) }}>{labels[at]} <b>{formatCount(values[at]!)}</b></output>}
    </div>
  );
}
const css = `
.ds-line { position: relative; }
.ds-line text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-line circle:focus-visible { outline: 2px solid var(--ds-focus); }
.ds-line__tip { position: absolute; top: 0; transform: translateX(-50%); padding: 2px 8px; border-radius: var(--ds-radius); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); white-space: nowrap; pointer-events: none; }
`;
```

## Rules

- **Draw at the real width** (`useSize`). Scaling a `viewBox` scales the text and the line widths too.
- **Bars start at zero, always.** A line may zoom in, and then the axis says so.
- **A gap in the data is a gap in the line.** Zero and "no data" are different news.
- **Smoothing never overshoots.** `smoothPath` is monotone; a curve that dips below zero between two points tells a lie.
- **Color belongs to the thing, not to its rank.** When the order changes, colors stay.
- **Label lines at their end** while there are four or fewer; a legend makes people look back and forth.
- **Measured is solid, the past period is dashed, a forecast is dashed and shaded.**
- **Good and bad are separate from up and down.** Fewer errors is green with an arrow down.
- **Compare like with like**: the same number of days, the same hour of the day.
- The tooltip is one element that moves. It lists the lines in the order of their values at that point, and stays inside the card.
- Every chart has its numbers in text somewhere: labels on focusable points, or a table under it.

## Traps

- Averages of percentiles. Compute p95 from the calls in the window, not from hourly p95s.
- Totals from rounded parts. Add up first, round once.
- More than six series. The rest is "Other".

## The 17 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 7 | [Trend Chart](../../specs/components/trend-chart.md) | 1 | L | `linePath`, `areaPath`, `smoothPath`, `linear`, `niceTicks`, `useSize`, `useRoving` |
| 26 | [Stat Card](../../specs/components/stat-card.md) | 1 | S | `useRolling`, `formatPercent` |
| 27 | [Compact Breakdown](../../specs/components/compact-breakdown.md) | 1 | M | `useRolling`, `useGlide`, `formatPercent`, `formatCount` |
| 28 | [KPI Chart](../../specs/components/kpi-chart.md) | 1 | M | `linePath`, `linear`, `niceTicks`, `useSize`, `useRoving` |
| 29 | [Usage Meter](../../specs/components/usage-meter.md) | 1 | M | `useRolling`, `formatCount`, `formatPercent`, `formatAgo` |
| 57 | [Token Budget](../../specs/components/token-budget.md) | 2 | S | `linear`, `niceTicks`, `formatCount`, `useRoving` |
| 58 | [Agent Incident Card](../../specs/components/agent-incident-card.md) | 2 | M | `linePath`, `linear`, `timeTicks`, `Fold`, `formatPercent` |
| 59 | [Latency Range](../../specs/components/latency-range.md) | 2 | M | `linear`, `niceTicks`, `useRoving`, `formatDuration` |
| 60 | [Breakdown Chart](../../specs/components/breakdown-chart.md) | 2 | L | `linear`, `niceTicks`, `useSize`, `useRoving`, `formatCount` |
| 61 | [Cost Waterfall](../../specs/components/cost-waterfall.md) | 2 | L | `nestSpans`, `rollup`, `linear`, `niceTicks`, `formatCost`, `formatCount`, `Fold` |
| 104 | [Diff Timeline](../../specs/components/diff-timeline.md) | 3 | M | `linePath`, `areaPath`, `linear`, `timeTicks`, `formatClock` |
| 105 | [Experiment Card](../../specs/components/experiment-card.md) | 3 | M | `Fold`, `linePath`, `linear`, `formatPercent`, `useControllable` |
| 106 | [Metering Chart](../../specs/components/metering-chart.md) | 3 | M | `linear`, `niceTicks`, `useRolling`, `useSize`, `useRoving`, `formatCount` |
| 107 | [Token Forecast](../../specs/components/token-forecast.md) | 3 | L | `linePath`, `areaPath`, `linear`, `niceTicks`, `useRoving`, `formatCount` |
| 146 | [Belief Trail](../../specs/components/belief-trail.md) | 4 | M | `linear`, `smoothPath`, `useGlide`, `formatPercent` |
| 147 | [Model Usage](../../specs/components/model-usage.md) | 4 | M | `linear`, `niceTicks`, `useGlide`, `formatCount`, `formatCost` |
| 148 | [Tool Call Lens](../../specs/components/tool-call-lens.md) | 4 | L | `linear`, `timeTicks`, `useDrag`, `formatDuration`, `formatPercent` |
