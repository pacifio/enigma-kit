# Tables and grids

Rows and columns that people read, sort and edit.

Copy from: Beautiful UI's `src/beautiful/records-table.tsx` for the sticky first column, selection and the calculation row at the foot.

## Skeleton

```tsx
"use client";

import { useMemo, useState } from "react";
import { Style, useRoving } from "@/kernel";

type Column<T> = { id: string; title: string; value: (row: T) => string | number; numeric?: boolean };

export function Table<T extends { id: string }>({ rows, columns, caption, onOpen }: { rows: T[]; columns: Column<T>[]; caption: string; onOpen?: (id: string) => void }) {
  const [sort, setSort] = useState<{ id: string; down: boolean } | null>(null);
  const sorted = useMemo(() => {
    const c = columns.find((k) => k.id === sort?.id);
    if (!sort || !c) return rows;
    const by = (a: T, b: T) => {
      const [x, y] = [c.value(a), c.value(b)];
      return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    };
    return [...rows].sort((a, b) => (sort.down ? by(b, a) : by(a, b)));
  }, [rows, columns, sort]);
  const keys = useRoving(sorted.length, { onActivate: (i) => onOpen?.(sorted[i].id) });
  return (
    <div className="ds-table">
      <Style name="table">{css}</Style>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.id} scope="col" data-numeric={c.numeric} aria-sort={sort?.id !== c.id ? "none" : sort.down ? "descending" : "ascending"}>
                <button type="button" onClick={() => setSort({ id: c.id, down: sort?.id === c.id ? !sort.down : !!c.numeric })}>{c.title}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={r.id} {...keys.item(i)} onDoubleClick={() => onOpen?.(r.id)}>
              {columns.map((c) => <td key={c.id} data-numeric={c.numeric}>{c.value(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const css = `
.ds-table { overflow: auto; max-height: 420px; }
.ds-table table { width: 100%; border-collapse: separate; border-spacing: 0; font: 400 13px/20px var(--ds-font); }
.ds-table :is(th, td) { padding: 6px 12px; border-bottom: 0.5px solid var(--ds-border); }
.ds-table th button { all: unset; cursor: pointer; }
.ds-table caption { position: absolute; clip-path: inset(50%); }
/* Opaque, because rows scroll under it */
.ds-table th { position: sticky; top: 0; z-index: 1; background: var(--ds-subtle-solid); text-align: start; font-weight: 500; }
.ds-table [data-numeric="true"] { text-align: end; font-variant-numeric: tabular-nums; }
.ds-table :is(tr, button):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-table tbody tr { content-visibility: auto; contain-intrinsic-block-size: 32px; }
`;
```

## Rules

- **A real `<table>`** unless cells have to be selected or edited. Then it is a `grid` with one tab stop and arrow keys in both directions (`useRoving` with `columns`).
- **Numbers are right-aligned with equal digits**, names left. The first sort of a number column is largest first.
- **Headers stick and are opaque.** Use the `-solid` tokens.
- **It scrolls inside its own box**, never the page. The first column stays when it scrolls sideways.
- **Live rows keep the order they had.** Sorting applies when someone asks for it, not on every update.
- **Selection survives sorting and filtering**, and says how many are selected but hidden.
- Editing: Enter or typing starts, Enter saves and goes down, Tab saves and goes right, Escape restores. Every edit has undo.
- Below 560px, each row becomes two lines: name and state, then the two values that matter.

## Traps

- `role="button"` on a `<tr>`: it removes the row from the table. Put a link or button in the first cell.
- Filtering on every keystroke over thousands of rows. Wrap the query in `useDeferredValue`.

## The 7 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 62 | [Tool Calls Network](../../specs/components/tool-calls-network.md) | 2 | L | `linear`, `axisSpan`, `timeTicks`, `useNow`, `useRoving`, `formatDuration`, `formatCount` |
| 63 | [Data Table](../../specs/components/data-table.md) | 2 | XL | `useRoving`, `useDrag`, `useControllable`, `Announce` |
| 108 | [Decision Table](../../specs/components/decision-table.md) | 3 | M | `useRoving`, `useReducedMotion`, `StatusGlyph` |
| 109 | [Rerank List](../../specs/components/rerank-list.md) | 3 | M | `useGlide`, `formatPercent`, `linear` |
| 110 | [Conflict Radar](../../specs/components/conflict-radar.md) | 3 | L | `useRoving`, `useControllable`, `StatusGlyph` |
| 111 | [Calendar](../../specs/components/calendar.md) | 3 | XL | `useNow`, `packRows`, `useRoving`, `useSize` |
| 149 | [Model Fit](../../specs/components/model-fit.md) | 4 | M | `formatPercent`, `linear`, `useControllable` |
