# Rails and trails

Steps on a line: trails, plans, checkpoints, logs. A thin rail on the left connects them, and side lines show attempts or sub-agents.

Copy from: `src/components/ui/agent-checkpoints.tsx`. It has the rail with lanes, the path that counts, arrow keys through the rows, and a question that opens between two rows without breaking the line.

## Skeleton

The core of it. The rail is one SVG behind the list, drawn from the measured rows, so it can't come apart when text wraps.

```tsx
"use client";

import { useMemo, useRef } from "react";
import { assignLanes, curve, StatusGlyph, Style, useNodeBoxes, useSize, Wire, WireLayer, type Checkpoint } from "@/kernel";

const LANE = 16;

/** The ids from the root to `head` – the path that counts */
function pathTo(points: Checkpoint[], head: string) {
  const byId = new Map(points.map((p) => [p.id, p]));
  const out = new Set<string>();
  for (let p = byId.get(head); p && !out.has(p.id); p = p.parentId ? byId.get(p.parentId) : undefined) out.add(p.id);
  return out;
}

export function Rail({ points, head }: { points: Checkpoint[]; head: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const [rows] = useNodeBoxes(box, points.map((p) => p.id).join());
  const { lane, lanes } = useMemo(() => assignLanes(points), [points]);
  const active = useMemo(() => pathTo(points, head), [points, head]);
  const center = (id: string) => {
    const r = rows.get(id);
    return r && { x: 12 + lane.get(id)! * LANE, y: r.y + 14 };
  };
  return (
    <div className="ds-rail" ref={box}>
      <Style name="rail">{css}</Style>
      <WireLayer width={width} height={height}>
        {points.map((p) => {
          const to = center(p.id);
          const from = p.parentId ? center(p.parentId) : undefined;
          if (!to || !from) return null;
          // Straight down in its own lane; out to the side right after a fork, then down
          const turn = Math.min(to.y, from.y + 28);
          const d = from.x === to.x ? `M${from.x} ${from.y}V${to.y}` : `${curve(from, { x: to.x, y: turn }, "down")}V${to.y}`;
          return <Wire key={p.id} d={d} active={active.has(p.id)} muted={!active.has(p.id)} />;
        })}
      </WireLayer>
      <ol>
        {points.map((p) => (
          <li key={p.id} data-node={p.id} data-off={!active.has(p.id) || undefined} aria-current={p.id === head ? "step" : undefined} style={{ paddingInlineStart: 28 + (lanes - 1) * LANE }}>
            <span className="ds-rail__dot" style={{ insetInlineStart: 4 + lane.get(p.id)! * LANE }}><StatusGlyph status={p.status ?? "done"} /></span>
            {p.title}
          </li>
        ))}
      </ol>
    </div>
  );
}
const css = `
.ds-rail { position: relative; }
.ds-rail ol { list-style: none; margin: 0; padding: 0; }
.ds-rail li { position: relative; padding-block: 4px; line-height: 20px; }
.ds-rail li[data-off] { color: var(--ds-muted); }
.ds-rail__dot { position: absolute; top: 6px; background: var(--ds-surface); }
`;
```

## Rules

- **The path that counts is in the accent color**, from the root to the current point. Everything off it steps back but stays readable. Nothing is ever deleted: going back opens a lane.
- **Indent by lane, never by depth.** Text starts at the same x for every row, so the eye can run down it.
- **A dashed ring announces** a step that will wait for someone before it is reached.
- **The running step opens by itself, a finished one folds back** – unless a person opened it. Remember what they opened and leave it alone.
- **One line per step**: glyph, verb, object, time at the right edge.
- Retries are a small count beside the row, not more rows.

## Traps

- Drawing the line as a border on each row. It breaks where rows differ in height and can't cross lanes.
- Progress that goes backwards. Count finished steps plus the share of the running one, and keep the total from the plan.
- Reordering by drag without a keyboard way: Alt and the arrow keys move the focused step, and the move is announced.

## The 9 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 2 | [Agent Checkpoints](../../specs/components/agent-checkpoints.md) | 1 | M | `assignLanes`, `StatusGlyph`, `formatCost`, `formatAgo` |
| 13 | [Agent Task Card](../../specs/components/agent-task-card.md) | 1 | M | `Fold`, `useNow`, `StatusGlyph`, `AgentMark`, `formatDuration` |
| 14 | [Agent Trail](../../specs/components/agent-trail.md) | 1 | M | `Fold`, `useNow`, `StatusGlyph`, `formatDuration`, `Announce` |
| 15 | [Thinking State](../../specs/components/thinking-state.md) | 1 | M | `useNow`, `formatDuration`, `Fold`, `useReducedMotion`, `Announce` |
| 16 | [Agent Plan](../../specs/components/agent-plan.md) | 1 | L | `useGlide`, `useDrag`, `useRoving`, `Fold`, `useNow`, `formatDuration` |
| 17 | [Agent Steering](../../specs/components/agent-steering.md) | 1 | L | `useGlide`, `useNow`, `formatClock`, `StatusGlyph` |
| 39 | [Prompt History](../../specs/components/prompt-history.md) | 2 | M | `assignLanes`, `StatusGlyph`, `formatCost`, `AgentMark` |
| 40 | [Agent Activity Log](../../specs/components/agent-activity-log.md) | 2 | L | `assignLanes`, `useNow`, `formatAgo`, `AgentMark`, `Announce`, `useFollow` |
| 72 | [Commit Trail](../../specs/components/commit-trail.md) | 3 | L | `assignLanes`, `Fold`, `formatAgo`, `useRoving` |
