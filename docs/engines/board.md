# Boards and moving cards

Cards that move between places: queues, delegation, handoffs, kanban.

## Skeleton: one list, several regions

A card that goes from Waiting to Running has to be the same element, or it can't travel. Render every region inside one glide container and give each card the same key and `data-glide` everywhere.

```tsx
"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Announce, Style, useDrag, useGlide } from "@/kernel";

type Card = { id: string; title: string; column: string };

export function Board({ cards, columns, onMove }: { cards: Card[]; columns: { id: string; title: string }[]; onMove: (id: string, column: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ id: string; column: string } | null>(null);
  const [said, setSaid] = useState("");
  useGlide(box);

  // The keyboard twin of dragging: Space picks up, arrows choose, Space drops, Escape puts back
  function onKeyDown(e: KeyboardEvent, c: Card) {
    const title = (id: string) => columns.find((k) => k.id === id)!.title;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === " " && !held) {
      setHeld({ id: c.id, column: c.column });
      setSaid(`${c.title} picked up. Arrows move it, Space drops it, Escape puts it back.`);
    } else if (held?.id === c.id && step) {
      const i = columns.findIndex((k) => k.id === held.column) + step;
      const to = columns[Math.min(columns.length - 1, Math.max(0, i))];
      setHeld({ id: c.id, column: to.id });
      setSaid(to.title);
    } else if (held?.id === c.id && e.key === " ") {
      if (held.column !== c.column) onMove(c.id, held.column);
      setSaid(`${c.title} moved to ${title(held.column)}`);
      setHeld(null);
    } else if (held && e.key === "Escape") {
      setHeld(null);
      setSaid(`${c.title} is back in ${title(c.column)}`);
    } else return;
    e.preventDefault();
  }

  return (
    <div className="ds-board" ref={box}>
      <Style name="board">{css}</Style>
      {columns.map((k) => (
        <section key={k.id} data-column={k.id} data-target={held?.column === k.id || undefined} aria-label={k.title}>
          {cards.filter((c) => c.column === k.id).map((c) => <Item key={c.id} card={c} held={held?.id === c.id} onKeyDown={(e) => onKeyDown(e, c)} onDrop={(to) => to !== c.column && onMove(c.id, to)} />)}
        </section>
      ))}
      <Announce wait={0}>{said}</Announce>
    </div>
  );
}

function Item({ card, held, onKeyDown, onDrop }: { card: Card; held: boolean; onKeyDown: (e: KeyboardEvent) => void; onDrop: (column: string) => void }) {
  const [by, setBy] = useState<{ x: number; y: number } | null>(null);
  const { handle } = useDrag({
    onMove: (s) => setBy({ x: s.dx, y: s.dy }),
    onEnd: (s, cancelled) => {
      setBy(null);
      const over = document.elementFromPoint(s.x, s.y)?.closest<HTMLElement>("[data-column]");
      if (!cancelled && over) onDrop(over.dataset.column!);
    },
  });
  return (
    <div className="ds-board__card" role="button" tabIndex={0} aria-pressed={held} data-glide={by ? undefined : card.id} onKeyDown={onKeyDown} onPointerDown={handle.onPointerDown} style={{ ...handle.style, ...(by && { transform: `translate(${by.x}px, ${by.y}px)`, pointerEvents: "none", zIndex: 2 }) }}>
      {card.title}
    </div>
  );
}
const css = `
.ds-board { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(180px, 1fr); gap: 12px; }
.ds-board__card { position: relative; padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); cursor: grab; }
.ds-board__card:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-board [data-target] { background: var(--ds-subtle); }
`;
```

## Rules

- **Every drag has a keyboard twin**, and the menu on the card offers the same move. A person on a phone or a switch device gets the menu.
- **Preview the consequence while hovering**: "busy until 14:20", "over the limit by 3". That is what makes dragging worth it.
- **Placing is a pure function** with tests: which slot, what order, what gets split. The component only draws the result.
- **The card moves at once, the backend follows.** If it says no, the card glides back and says why.
- Order inside a column needs a stable rank. Fractional keys change one item per move, not all of them.
- Draw the next few and a count. A queue of 400 doesn't need 400 cards.

## Traps

- A card that disappears between two regions, because each region renders its own list with other keys.
- Dragging from the whole card on a phone. The drag handle blocks scrolling, so give the card a small grip there and keep the menu.
- `elementFromPoint` returning the dragged card itself. It needs `pointer-events: none` while it is dragged.

## The 6 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 98 | [Agent Handoff](../../specs/components/agent-handoff.md) | 3 | L | `useNodeBoxes`, `elbow`, `Wire`, `useDrag` |
| 99 | [Agent Queue](../../specs/components/agent-queue.md) | 3 | L | `useGlide`, `useNow`, `areaPath`, `linear`, `formatDuration` |
| 100 | [Delegate Board](../../specs/components/delegate-board.md) | 3 | L | `useDrag`, `useGlide`, `formatDuration`, `useControllable`, `Announce` |
| 143 | [Context Relay](../../specs/components/context-relay.md) | 4 | L | `useGlide`, `useNodeBoxes`, `elbow`, `Wire`, `formatPercent` |
| 144 | [Scheduled Runs](../../specs/components/scheduled-runs.md) | 4 | XL | `useDrag`, `useGlide`, `formatPercent`, `Announce` |
| 155 | [Task Board](../../specs/blocks/task-board.md) | 5 | XL | `useDrag`, `useGlide`, `useRoving`, `useControllable`, `Announce` |
