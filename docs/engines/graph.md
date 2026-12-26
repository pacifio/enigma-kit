# Cards and wires

Cards joined by lines: trees, routers, networks, state machines. The largest family.

Copy from: `src/components/ui/agent-tree.tsx`. Read it before you start; it shows how layout, measuring, wires, gliding and the narrow list fit together.

## Which layout

| Shape | Use | Members |
| --- | --- | --- |
| One parent each | `layoutTree` | agent-tree, agent-crew, agent-fleet, decision-tree, root-cause-tree, org chart, flow-builder |
| Steps that branch and join | `layoutLayers` – returns loops as `back` | agent-state-machine (and handoff-swimlanes among the time axes) |
| Columns or rows | CSS grid, measure with `useNodeBoxes` | router, workbench, board, consensus, feedback-memory |
| One in the middle | `ring` | agent-graph, memory-graph, tool-access-map |
| Placed by hand | grid cells from the caller | metro map, threat-model, petri-net |

Never a force simulation: it doesn't hold still, and two loads look different.

## Skeleton: two columns joined

```tsx
"use client";

import { useRef } from "react";
import { curve, Style, useNodeBoxes, useSize, Wire, WireLayer } from "@/kernel";

type Card = { id: string; label: string };

export function Joined({ left, right, links, lit }: { left: Card[]; right: Card[]; links: { id: string; from: string; to: string }[]; /** The link in use right now */ lit?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const [at, read] = useNodeBoxes(box, [...left, ...right].map((c) => c.id).join(), { scrolled: true });
  return (
    <div className="ds-joined" ref={box}>
      <Style name="joined">{css}</Style>
      <WireLayer width={width} height={height}>
        {/* The lit one last, so no resting wire crosses over it */}
        {[...links].sort((a, b) => Number(a.id === lit) - Number(b.id === lit)).map((l) => {
          const a = at.get(l.from);
          const b = at.get(l.to);
          if (!a || !b) return null;
          return <Wire key={l.id} d={curve({ x: a.x + a.width, y: a.y + a.height / 2 }, { x: b.x, y: b.y + b.height / 2 })} active={l.id === lit} light={l.id === lit} lightKey={lit} />;
        })}
      </WireLayer>
      {[left, right].map((column, i) => (
        <ul key={i} onScroll={read}>
          {column.map((c) => <li key={c.id} data-node={c.id}>{c.label}</li>)}
        </ul>
      ))}
    </div>
  );
}
const css = `
.ds-joined { position: relative; display: grid; grid-template-columns: 1fr 1fr; gap: 72px; }
.ds-joined ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
`;
```

## Rules

- **Cards are HTML, lines are one SVG behind them.** Text wraps, buttons work, and screen readers get a list.
- **Heights come from the real cards** (`useNodeBoxes`), widths are fixed. A long task pushes its children down instead of being cut.
- **Color a line only for what is active, waiting or broken.** Everything else is a quiet gray. If all lines are colored, none is.
- **A light is an event.** Give it a new `lightKey` for each one, at most one per wire at a time, and leave it out with reduced motion; the kernel does that.
- **Below 560px there is no diagram.** The same data becomes an indented list with the same keyboard.
- Pointing at a card brings up its own wires and the cards at their other ends. Compute that set once per hover.
- `elbow` for structure (who reports to whom), `curve` for relations (what belongs to what).

## For assistive technology

A tree is a `tree` with `treeitem`, `aria-level` and arrow keys. Any other graph is a list of its cards, where each card's name says what it connects to ("Router, sends to Billing and Support"). The SVG is hidden.

## Traps

- Measuring with `getBoundingClientRect`. It returns scaled values inside a zoomed or animating parent. `useNodeBoxes` doesn't.
- Columns that scroll by themselves: `useNodeBoxes(ref, key, { scrolled: true })`, and call its `read` in their `onScroll`.
- Lines through cards. Loops go under the row with `loopBack`, never straight back.

## The 28 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 34 | [Agent Tree](../../specs/components/agent-tree.md) | 2 | L | `nestSpans`, `layoutTree`, `useNodeBoxes`, `elbow`, `rollup`, `useControllable`, `formatCost` |
| 43 | [Fallback Chain](../../specs/components/fallback-chain.md) | 2 | M | `useNodeBoxes`, `elbow`, `Wire`, `useNow`, `formatDuration`, `formatCost` |
| 44 | [Agent Crew](../../specs/components/agent-crew.md) | 2 | L | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `formatCount`, `AgentMark` |
| 45 | [Agent Fleet](../../specs/components/agent-fleet.md) | 2 | L | `layoutTree`, `useGlide`, `elbow`, `useControllable`, `formatCost` |
| 46 | [Deep Research Progress](../../specs/components/deep-research-progress.md) | 2 | L | `useNodeBoxes`, `curve`, `Wire`, `useNow`, `formatClock`, `StatusGlyph` |
| 81 | [Agent Workbench](../../specs/components/agent-workbench.md) | 3 | M | `useNodeBoxes`, `curve`, `Wire`, `AgentMark` |
| 82 | [Feedback Memory](../../specs/components/feedback-memory.md) | 3 | M | `useNodeBoxes`, `curve`, `Wire`, `formatAgo` |
| 83 | [Agent Board](../../specs/components/agent-board.md) | 3 | L | `useNodeBoxes`, `curve`, `WireLayer`, `Wire`, `useRoving` |
| 84 | [Agent Graph](../../specs/components/agent-graph.md) | 3 | L | `ring`, `curve`, `Wire`, `useSize`, `useNow` |
| 85 | [Agent Loop](../../specs/components/agent-loop.md) | 3 | L | `loopBack`, `useNodeBoxes`, `Wire`, `formatCount`, `formatDuration` |
| 86 | [Agent Router](../../specs/components/agent-router.md) | 3 | L | `useNodeBoxes`, `elbow`, `Wire`, `formatPercent` |
| 87 | [Agent State Machine](../../specs/components/agent-state-machine.md) | 3 | L | `layoutLayers`, `loopBack`, `elbow`, `Wire`, `formatDuration` |
| 88 | [Decision Tree](../../specs/components/decision-tree.md) | 3 | L | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| 89 | [Root Cause Tree](../../specs/components/root-cause-tree.md) | 3 | L | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `StatusGlyph` |
| 90 | [Tool Access Map](../../specs/components/tool-access-map.md) | 3 | L | `ring`, `useNodeBoxes`, `curve`, `Wire`, `StatusGlyph` |
| 125 | [Agent Consensus](../../specs/components/agent-consensus.md) | 4 | M | `useNodeBoxes`, `curve`, `Wire`, `useGlide` |
| 126 | [Decision Pipeline](../../specs/components/decision-pipeline.md) | 4 | M | `useNodeBoxes`, `elbow`, `Wire`, `formatCost`, `formatDuration` |
| 127 | [Agent Mailroom](../../specs/components/agent-mailroom.md) | 4 | L | `useNodeBoxes`, `elbow`, `Wire`, `useGlide` |
| 128 | [Agent Org Chart](../../specs/components/agent-org-chart.md) | 4 | L | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire` |
| 129 | [Agent Overlap Map](../../specs/components/agent-overlap-map.md) | 4 | L | `useNodeBoxes`, `curve`, `Wire`, `useRoving` |
| 130 | [Decision Loop](../../specs/components/decision-loop.md) | 4 | L | `useNodeBoxes`, `elbow`, `loopBack`, `Wire`, `formatPercent` |
| 131 | [Judge Bracket](../../specs/components/judge-bracket.md) | 4 | L | `elbow`, `Wire`, `useNodeBoxes`, `useRoving`, `formatPercent` |
| 132 | [Memory Graph](../../specs/components/memory-graph.md) | 4 | L | `ring`, `curve`, `Wire`, `useSize`, `useGlide` |
| 133 | [Threat Model](../../specs/components/threat-model.md) | 4 | L | `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| 134 | [Agent Metro Map](../../specs/components/agent-metro-map.md) | 4 | XL | `Wire`, `useRoving`, `useSize` |
| 135 | [Case Model](../../specs/components/case-model.md) | 4 | XL | `useNodeBoxes`, `elbow`, `Wire`, `StatusGlyph` |
| 136 | [Flow Builder](../../specs/components/flow-builder.md) | 4 | XL | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| 137 | [Petri Net](../../specs/components/petri-net.md) | 4 | XL | `Wire`, `elbow`, `useNodeBoxes`, `useReducedMotion` |
