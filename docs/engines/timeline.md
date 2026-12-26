# Time axes

Anything with time from left to right: traces, lanes, schedules, sequences.

Copy from: `src/components/ui/trace-waterfall.tsx`. It has the axis, rows, folding, keyboard, details and narrow layout that most of this family needs.

## Skeleton: lanes per agent

```tsx
"use client";

import { useRef } from "react";
import { axisSpan, formatClock, kindColor, packRows, runLength, spanEnd, Style, timeTicks, useSize, type Run } from "@/kernel";

const ROW = 20;

export function Lanes({ run, now }: { run: Run; now: number }) {
  const track = useRef<HTMLDivElement>(null);
  const { width } = useSize(track);
  const span = axisSpan(runLength(run.spans, now));
  const pct = (ms: number) => `${(ms / span) * 100}%`;
  return (
    <div className="ds-lanes">
      <Style name="lanes">{css}</Style>
      <div className="ds-lanes__axis" ref={track}>
        {timeTicks(span, width || 600).map((t) => <span key={t} style={{ insetInlineStart: pct(t) }}>{formatClock(t)}</span>)}
      </div>
      {run.agents.map((a) => {
        const mine = run.spans.filter((s) => s.agentId === a.id && s.kind !== "agent").map((s) => ({ ...s, end: spanEnd(s, now) }));
        // Parallel calls get their own row inside the lane instead of covering each other
        const { row, rows } = packRows(mine);
        return (
          <div key={a.id} className="ds-lanes__lane" style={{ height: Math.max(1, rows) * ROW }}>
            {mine.map((s) => <i key={s.id} title={s.name} style={{ insetInlineStart: pct(s.start), width: `max(3px, ${pct(s.end - s.start)})`, top: row.get(s)! * ROW + 4, background: kindColor[s.kind] }} />)}
          </div>
        );
      })}
    </div>
  );
}
const css = `
.ds-lanes__axis, .ds-lanes__lane { position: relative; }
.ds-lanes__axis { height: 20px; }
.ds-lanes__axis span { position: absolute; }
.ds-lanes__lane i { position: absolute; height: 12px; border-radius: 3px; }
`;
```

## Rules

- **Position in percent of the axis.** The browser resizes it for free, and nothing renders when the window changes.
- **The axis grows in round steps** (`axisSpan`). Bars stand still while a run gets longer and now and then the whole picture moves to a new scale. An axis that follows every second makes every bar shrink every second.
- **For a window that slides**, move one `transform` on the whole track. Never re-position the bars to scroll.
- **Drawing and playing are separate.** The component takes `now`. A live page passes the clock, a replay passes its own, a test passes a number.
- **A minimum of 3px per bar**, with the real duration in the label. Short calls are often the interesting ones.
- **Labels go after the bar**, or before it when there is no room. They carry the row's background so gridlines stop behind them.
- One layer of gridlines behind everything, not one per row.
- Two lengths in one picture (a curve on top, lanes below) share one domain and one left edge.
- Below about 520px, names move above their bars.

## Which time

| What | Unit | Why |
| --- | --- | --- |
| Inside a run | ms from its start | No time zones, replay is trivial |
| A day's window | minutes from midnight, local | Crossing midnight is two pieces with one label |
| Weeks and months | whole calendar days | With milliseconds, bars move when the clocks change |

## Traps

- Summing parallel work. Use `unionLength` for "how long", and add up only for "how much".
- Order as time. In a sequence or swimlane, the column is the rank of a step, not its moment; say so by leaving the clock out of the header.
- Dragging a bar without a keyboard way: arrows move it one step, Shift and arrows resize it, and the new time is announced.

## The 18 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 3 | [Trace Waterfall](../../specs/components/trace-waterfall.md) | 1 | L | `nestSpans`, `flatten`, `linear`, `timeTicks`, `axisSpan`, `useNow`, `rollup`, `formatDuration`, `formatCost`, `useRoving` |
| 41 | [Blocked on You](../../specs/components/blocked-on-you.md) | 2 | M | `linear`, `timeTicks`, `useNow`, `formatDuration`, `unionLength` |
| 42 | [Agent Lanes](../../specs/components/agent-lanes.md) | 2 | L | `linear`, `timeTicks`, `axisSpan`, `packRows`, `useNow`, `elbow` |
| 73 | [Plan vs Actual](../../specs/components/plan-vs-actual.md) | 3 | M | `linear`, `timeTicks`, `elbow`, `useNow`, `formatDuration` |
| 74 | [Run Window](../../specs/components/run-window.md) | 3 | M | `linear`, `timeTicks`, `useDrag`, `AgentMark` |
| 75 | [Agent Branches](../../specs/components/agent-branches.md) | 3 | L | `linear`, `axisSpan`, `packRows`, `elbow`, `useNow` |
| 76 | [Agent Flame Graph](../../specs/components/agent-flame-graph.md) | 3 | L | `linear`, `timeTicks`, `flatten`, `rollup`, `useRoving`, `formatDuration` |
| 77 | [Agent Swimlane Card](../../specs/components/agent-swimlane-card.md) | 3 | L | `linear`, `axisSpan`, `packRows`, `elbow`, `Fold`, `useNow` |
| 78 | [Handoff Swimlanes](../../specs/components/handoff-swimlanes.md) | 3 | L | `layoutLayers`, `useNodeBoxes`, `elbow`, `Wire`, `useSize` |
| 79 | [Workflow Run Timeline](../../specs/components/workflow-run-timeline.md) | 3 | L | `linear`, `timeTicks`, `packRows`, `useNow`, `useRoving`, `formatDuration` |
| 80 | [Agent Sequence](../../specs/components/agent-sequence.md) | 3 | XL | `Wire`, `AgentMark`, `useRoving`, `formatClock` |
| 118 | [Inference Trace](../../specs/components/inference-trace.md) | 4 | M | `linear`, `timeTicks`, `useNow`, `formatDuration`, `formatCount` |
| 119 | [Agent Roadmap](../../specs/components/agent-roadmap.md) | 4 | L | `linear`, `elbow`, `useDrag`, `formatPercent` |
| 120 | [Agent Timing](../../specs/components/agent-timing.md) | 4 | L | `linear`, `timeTicks`, `useNow`, `elbow`, `AgentMark` |
| 121 | [Rewind Branches](../../specs/components/rewind-branches.md) | 4 | L | `linear`, `elbow`, `useNow`, `assignLanes` |
| 122 | [Taint Flow](../../specs/components/taint-flow.md) | 4 | L | `Wire`, `elbow`, `useRoving` |
| 123 | [Critical Path](../../specs/components/critical-path.md) | 4 | XL | `criticalPath`, `linear`, `timeTicks`, `useDrag`, `packRows`, `formatDuration` |
| 124 | [Rate Limit Planner](../../specs/components/rate-limit-planner.md) | 4 | XL | `linear`, `areaPath`, `useDrag`, `niceTicks`, `formatCount` |
