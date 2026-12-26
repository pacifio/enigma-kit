# Cell fields and strips

Many small equal squares or ticks, where the count is the message: tokens in a context window, tasks in a fan-out, calls per day.

Copy from: `src/components/ui/context-window.tsx`. It has the field, the list that lights it up, rows that open, and a number that changes its words when it gets tight.

## Skeleton

```tsx
"use client";

import { useState } from "react";
import { allot, formatCount, formatPercent, Style, useRoving } from "@/kernel";

type Part = { id: string; label: string; value: number; color: string };

export function Cells({ parts, limit, cells = 200 }: { parts: Part[]; limit: number; cells?: number }) {
  const [at, setAt] = useState<string | null>(null);
  const used = parts.reduce((s, p) => s + p.value, 0);
  // The free space is a part too, so the field always adds up
  const counts = allot([...parts.map((p) => p.value), Math.max(0, limit - used)], cells);
  const owner = [...parts, null].flatMap((p, i) => Array.from({ length: counts[i] }, () => p));
  const keys = useRoving(parts.length);
  return (
    <div className="ds-cells" onPointerLeave={() => setAt(null)}>
      <Style name="cells">{css}</Style>
      <div className="ds-cells__field" aria-hidden="true">
        {owner.map((p, i) => <i key={i} data-dim={(at && p?.id !== at) || undefined} style={p ? { background: p.color } : undefined} onPointerEnter={() => setAt(p?.id ?? null)} />)}
      </div>
      <ul>
        {parts.map((p, i) => (
          <li key={p.id} {...keys.item(i)} onPointerEnter={() => setAt(p.id)}>
            {p.label} <b>{formatCount(p.value)}</b> {formatPercent(p.value / limit)}
          </li>
        ))}
      </ul>
    </div>
  );
}
const css = `
.ds-cells__field { display: grid; grid-template-columns: repeat(auto-fill, 8px); gap: 2px; }
.ds-cells__field i { height: 8px; border-radius: 2px; background: var(--ds-subtle-strong); transition: opacity var(--ds-dur-2) ease; }
.ds-cells__field i[data-dim] { opacity: 0.25; }
.ds-cells ul { list-style: none; margin: 12px 0 0; padding: 0; }
.ds-cells li { padding: 2px 4px; border-radius: var(--ds-radius-sm); font-variant-numeric: tabular-nums; }
.ds-cells li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
`;
```

## Rules

- **Counts always add up.** `allot` hands out cells by largest remainder and gives everything above zero at least one. Rounding each part by itself ends at 99 or 101.
- **The list is the content, the field is the picture of it.** Pointing at either lights the other. The field is hidden from assistive technology and the list has the numbers.
- **A failed cell has another shape, not only another color**: a notch, a cross, a ring.
- **One tab stop.** Arrow keys move inside, in a grid with `columns`.
- Above about 600 cells, draw them on one canvas and lay a single focusable grid over it.
- One color scale has four steps at most. Use the square root for counts, or one busy day flattens the rest, and keep zero clearly apart from one.

## Traps

- A tooltip per cell. One tooltip follows the pointer; two hundred are two hundred components.
- Animating all cells when one part changes. Only the cells whose owner changed get the transition.

## The 9 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 4 | [Context Window](../../specs/components/context-window.md) | 1 | M | `formatCount`, `formatPercent`, `useRoving`, `allot` |
| 47 | [Agent Time Split](../../specs/components/agent-time-split.md) | 2 | S | `unionLength`, `formatDuration`, `formatPercent`, `allot` |
| 48 | [Agent Health Card](../../specs/components/agent-health-card.md) | 2 | M | `formatPercent`, `formatDuration`, `useControllable`, `Fold`, `useRoving` |
| 49 | [Context Compaction](../../specs/components/context-compaction.md) | 2 | M | `formatCount`, `formatPercent`, `useGlide` |
| 50 | [Reasoning Summary](../../specs/components/reasoning-summary.md) | 2 | M | `formatDuration`, `formatCount`, `formatCost`, `Fold`, `useNow` |
| 51 | [Fan-out Grid](../../specs/components/fan-out-grid.md) | 2 | L | `useSize`, `useRoving`, `formatDuration`, `formatCost`, `plural` |
| 92 | [Tool Activity](../../specs/components/tool-activity.md) | 3 | M | `useRoving`, `formatCount` |
| 93 | [Confidence Gate](../../specs/components/confidence-gate.md) | 3 | L | `linear`, `useDrag`, `formatPercent`, `useRoving` |
| 141 | [Model Cascade](../../specs/components/model-cascade.md) | 4 | L | `formatCost`, `formatDuration`, `formatPercent`, `useGlide` |
