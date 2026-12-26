# Treemaps

Tiles as large as what they stand for: files in a context window, files in a repository.

## Skeleton

```tsx
"use client";

import { useMemo, useRef } from "react";
import { formatCount, Style, treemap, useSize } from "@/kernel";

type Tile = { id: string; label: string; value: number; color: string };

export function Tiles({ tiles, height = 280, onOpen }: { tiles: Tile[]; height?: number; onOpen?: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  // keepOrder: a tile that grows pushes its neighbors a little instead of trading places with them
  const places = useMemo(() => treemap(tiles, { x: 0, y: 0, width, height }, (t) => t.value, { gap: 2, keepOrder: true }), [tiles, width, height]);
  return (
    <div className="ds-tiles" ref={box} style={{ height }}>
      <Style name="tiles">{css}</Style>
      {tiles.map((t) => {
        const r = places.get(t);
        if (!r) return null;
        const small = r.width < 72 || r.height < 32;
        return (
          <button key={t.id} type="button" onClick={() => onOpen?.(t.id)} aria-label={`${t.label}, ${formatCount(t.value)} tokens`} title={small ? t.label : undefined} style={{ left: r.x, top: r.y, width: r.width, height: r.height, ["--tile" as string]: t.color }}>
            {!small && <span>{t.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
const css = `
.ds-tiles { position: relative; }
.ds-tiles button { all: unset; box-sizing: border-box; position: absolute; display: flex; align-items: flex-start; overflow: hidden; border-radius: 4px; background: color-mix(in srgb, var(--tile) 22%, var(--ds-surface)); transition: left var(--ds-dur-5) var(--ds-ease), top var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease); }
.ds-tiles button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-tiles span { padding: 4px 6px; font-size: 11px; line-height: 16px; }
@media (prefers-reduced-motion: reduce) { .ds-tiles button { transition: none; } }
`;
```

## Rules

- **Set `keepOrder` for anything live.** Sorting by size gives squarer tiles, and they jump when two values cross.
- **Labels appear only where they fit** and never shrink. A small tile has its name in the tooltip and its accessible name.
- **Glide place and size together**, over 400ms or so. Scaling a tile would stretch its text.
- Color is the group (system prompt, tools, files), not the size. The area already says size.
- Groups get two levels at most: lay out the groups first, then the items inside each group's rectangle.
- Under 480px, show the sorted list with a bar per row instead.

## Traps

- Values of zero have no tile. Say so in the list next to it.
- Hundreds of tiles under 4px. Fold the tail into one "214 small files".

## The 2 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 94 | [Context Map](../../specs/components/context-map.md) | 3 | L | `treemap`, `useSize`, `useGlide`, `formatCount`, `formatPercent` |
| 142 | [Repo Map](../../specs/components/repo-map.md) | 4 | L | `treemap`, `useSize`, `AgentMark`, `useGlide`, `formatCount` |
