# Row lists

A list of things agents did, are doing or need. The most common shape in the system, and the one people look at longest, so it has to hold still.

Copy from: `src/components/ui/agent-inbox.tsx`. It keeps its order while things change, marks a row instead of moving it, and resolves an action in place with Undo. `sortTasks`, `keepOrder` and `taskFromRun` are exported, so `running-now` and `away-summary` can use the same data.

## Skeleton

```tsx
"use client";

import { useRef } from "react";
import { Announce, Fold, formatAgo, plural, StatusTag, Style, useControllable, useGlide, type RunStatus } from "@/kernel";
import { Button } from "@/components/ui/button-clean";

type Item = { id: string; title: string; status: RunStatus; at: number };

export function Rows({ items, now, open: openProp, onOpenChange, onApprove }: { items: Item[]; now: number; open?: string | null; onOpenChange?: (id: string | null) => void; onApprove: (id: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useControllable<string | null>(openProp, null, onOpenChange);
  // Every [data-glide] glides to its new place after any change: a new row, a resolved one, a fold
  useGlide(list);
  const waiting = items.filter((i) => i.status === "waiting").length;
  return (
    <section className="ds-rows" aria-label="Tasks">
      <Style name="rows">{css}</Style>
      <ul ref={list}>
        {items.map((i) => (
          <li key={i.id} data-glide={i.id}>
            <button type="button" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
              <span>{i.title}</span>
              <StatusTag status={i.status} />
              <time>{formatAgo(i.at, now)}</time>
            </button>
            <Fold open={open === i.id}>
              <Button size="sm" onClick={() => onApprove(i.id)}>Approve</Button>
            </Fold>
          </li>
        ))}
      </ul>
      <Announce>{waiting ? `${plural(waiting, "task")} ${waiting === 1 ? "needs" : "need"} you` : "Nothing needs you"}</Announce>
    </section>
  );
}
const css = `
.ds-rows { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-rows ul { position: relative; list-style: none; margin: 0; padding: 4px; }
.ds-rows li > button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) auto 36px; align-items: center; gap: 8px; width: 100%; height: 36px; padding: 0 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-rows li > button:hover { background: var(--ds-subtle); }
.ds-rows li > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-rows span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rows time { color: var(--ds-muted); text-align: end; font-variant-numeric: tabular-nums; }
.ds-rows .ds-fold__clip { padding-inline: 12px; }
.ds-rows .ds-fold__clip > * { margin-block: 4px 10px; }
`;
```

## Rules

- **Order changes between visits, not under the pointer.** Sort when the list opens. While it is open, rows keep their place, a changed row says so, and new ones join at the end of their group. A row that moves as someone clicks causes the wrong click.
- **What needs a person comes first**, then failed, then running, then done. Take "needs you" from `needsYou(run)`, so every badge in the product shows the same number.
- **One visible action per row.** The one that fits its state: Approve, Retry, Open. The rest sits in the open row or a menu.
- **Acting resolves the row in place.** It turns into its result with Undo and leaves later, so the next row doesn't slide under the pointer.
- **Fixed row height**, one line of title. Long text ends in an ellipsis and is whole in the open row.
- **Show a handful and a count.** "4 more" beats a list nobody scrolls.

## Traps

- A clock per row. `useNow` shares one timer for the page; ask for it once in the list and pass `now` down.
- `data-glide` on elements that are remounted. The key and the glide id have to be the same id, for as long as the thing exists.
- Content that waits inside every closed `Fold`: two hundred hidden forms, and an error message that turns up in each. Render what belongs to the open row only, and keep it until the row has folded shut.
- Using the row's color for its state. Color belongs to the small tag or glyph; tinted rows shout all at once.

## The 13 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 1 | [Agent Inbox](../../specs/components/agent-inbox.md) | 1 | L | `useGlide`, `Fold`, `useNow`, `StatusTag`, `formatDuration`, `useRoving` |
| 8 | [Away Summary](../../specs/components/away-summary.md) | 1 | S | `formatDuration`, `Fold`, `useControllable` |
| 9 | [Running Now](../../specs/components/running-now.md) | 1 | S | `StatusGlyph`, `useControllable`, `plural` |
| 10 | [Agent Ledger](../../specs/components/agent-ledger.md) | 1 | M | `formatAgo`, `useControllable`, `Fold` |
| 11 | [Agent Monitor](../../specs/components/agent-monitor.md) | 1 | M | `useNow`, `formatClock`, `formatCost`, `StatusGlyph`, `Announce` |
| 12 | [Memory Panel](../../specs/components/memory-panel.md) | 1 | M | `useGlide`, `useControllable`, `Announce` |
| 35 | [Agent Findings](../../specs/components/agent-findings.md) | 2 | M | `useGlide`, `formatAgo`, `StatusGlyph`, `Announce` |
| 36 | [Multi-Agent Run](../../specs/components/multi-agent-run.md) | 2 | M | `useNow`, `Fold`, `StatusGlyph`, `AgentMark`, `formatClock`, `useFollow` |
| 37 | [Parallel Attempts](../../specs/components/parallel-attempts.md) | 2 | M | `useNow`, `formatCost`, `formatDuration`, `formatPercent`, `useGlide` |
| 38 | [Agent Recap](../../specs/components/agent-recap.md) | 2 | L | `smoothPath`, `timeTicks`, `formatAgo`, `useNow` |
| 70 | [Setup Guide](../../specs/components/setup-guide.md) | 3 | M | `Fold`, `useControllable`, `formatPercent` |
| 71 | [Comments Panel](../../specs/components/comments-panel.md) | 3 | L | `formatAgo`, `useGlide`, `useControllable` |
| 117 | [Model Pull](../../specs/components/model-pull.md) | 4 | M | `formatDuration`, `formatPercent`, `Fold`, `StatusGlyph` |
