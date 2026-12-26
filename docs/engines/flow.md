# Bands

Quantities that split and join: traffic, tokens, requests. Bands as wide as their share.

## Skeleton

```tsx
"use client";

import { useMemo, useRef } from "react";
import { band, formatCount, layoutFlow, Style, useSize, type FlowLink } from "@/kernel";

const NODE = 8;

export function Flow({ columns, links, height = 240, color, focus }: { columns: string[][]; links: FlowLink[]; height?: number; color: (from: string) => string; /** Keeps this node's bands and fades the rest */ focus?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const { nodes, bands } = useMemo(() => layoutFlow(columns, links, height), [columns, links, height]);
  const x = (column: number) => (columns.length < 2 ? 0 : (column * (width - NODE)) / (columns.length - 1));
  const columnOf = new Map(nodes.map((n) => [n.id, n.column]));
  return (
    <figure className="ds-flow" ref={box}>
      <Style name="flow">{css}</Style>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {bands.map((b) => (
            <path
              key={`${b.from}-${b.to}`} fill={color(b.from)} data-dim={(focus && focus !== b.from && focus !== b.to) || undefined}
              d={band(x(columnOf.get(b.from)!) + NODE, b.y0, b.y0 + b.thickness, x(columnOf.get(b.to)!), b.y1, b.y1 + b.thickness)}
            />
          ))}
          {nodes.map((n) => <rect key={n.id} x={x(n.column)} y={n.y} width={NODE} height={n.height} rx={2} fill={color(n.id)} />)}
        </svg>
      )}
      {/* The same numbers as text: what a screen reader gets, and what people copy */}
      <figcaption>{links.map((l) => `${l.from} to ${l.to}: ${formatCount(l.value)}`).join(". ")}</figcaption>
    </figure>
  );
}
const css = `
.ds-flow { margin: 0; }
.ds-flow path { opacity: 0.28; transition: opacity var(--ds-dur-2) ease; }
.ds-flow path[data-dim] { opacity: 0.08; }
`;
```

## Rules

- **One scale for the whole diagram.** `layoutFlow` works it out from the fullest column. A band that looks twice as thick is twice as much, anywhere in the picture.
- **What goes in comes out.** Losses are bands of their own with a name ("Blocked", "Cancelled"), not a gap people have to notice.
- **At least 2px per node**, and always the number. Tiny shares are often the reason someone opened this.
- **Order stays the same when the measure changes.** Going from tokens to dollars changes widths, not places.
- Color comes from the source and stays with the band. The target side has labels.
- Moving dots are a mood, not data: a handful per band on one CSS animation, none with reduced motion.

## Traps

- Bands under 1px that vanish on one screen and not on another. Draw at least one pixel and print the value.
- Animating the `d` of forty paths at once. Fade out, lay out again, fade in, or glide only the nodes.

## The 4 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 91 | [Guardrail Funnel](../../specs/components/guardrail-funnel.md) | 3 | M | `band`, `formatCount`, `formatPercent`, `useControllable` |
| 138 | [Cache Flow](../../specs/components/cache-flow.md) | 4 | L | `layoutFlow`, `band`, `formatPercent`, `formatCount` |
| 139 | [Model Router](../../specs/components/model-router.md) | 4 | L | `band`, `layoutFlow`, `formatCost`, `formatPercent`, `useControllable` |
| 140 | [Token Flow](../../specs/components/token-flow.md) | 4 | L | `layoutFlow`, `band`, `useNodeBoxes`, `formatCount`, `formatCost` |
