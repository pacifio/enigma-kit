# Card decks

A stack with one card in front: toasts, reviews, queues. For things people decide one at a time.

## Skeleton

```tsx
"use client";

import { useRef, type ReactNode } from "react";
import { Announce, Style } from "@/kernel";

export function Deck({ cards, current, label }: { cards: { id: string; title: string; body: ReactNode }[]; current: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <section className="ds-deck" ref={box} aria-label={label}>
      <Style name="deck">{css}</Style>
      {cards.map((c, i) => {
        // 0 is in front, 1 and 2 peek out behind, below 0 has been dealt with
        const d = i - current;
        const depth = Math.min(Math.max(d, 0), 2);
        return (
          // inert keeps the keyboard and screen readers out of everything but the front card
          <article key={c.id} inert={d !== 0} aria-label={`${c.title}, ${i + 1} of ${cards.length}`} style={{ zIndex: 3 - depth, opacity: d < 0 || d > 2 ? 0 : 1, transform: d < 0 ? "translateX(24px)" : `translateY(${depth * -8}px) scale(${1 - depth * 0.04})` }}>
            {c.body}
          </article>
        );
      })}
      <Announce>{cards[current] ? `${cards[current].title}, ${cards.length - current} left` : "All done"}</Announce>
    </section>
  );
}
const css = `
.ds-deck { display: grid; padding-top: 16px; }
/* All cards share one grid cell, so the deck is as tall as its tallest card and never jumps */
.ds-deck > article { grid-area: 1 / 1; transform-origin: top; background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); transition: transform var(--ds-dur-4) var(--ds-ease), opacity var(--ds-dur-3) ease; }
@media (prefers-reduced-motion: reduce) { .ds-deck > article { transition: none; } }
`;
```

## Rules

- **The cards are one keyed list and each has a position.** Going on changes positions. Nothing mounts or unmounts in the middle of a movement.
- **New cards join behind.** Never on top of what someone is reading.
- **It never moves on by itself while someone is there**: pointer over it, focus in it, tab hidden, or reduced motion. A deck that asks for decisions doesn't move on by itself at all.
- **After a decision, focus goes to the next card's heading**, and the old one leaves a line behind with Undo.
- Two cards peek out, no more. The count says the rest.
- Keys work only while the deck has focus and never while someone types.

## Traps

- A timer that keeps running in a hidden tab, so ten toasts vanish unseen.
- Important information only in a toast. Errors stay until closed, and an action such as Undo also exists somewhere that lasts.

## The 6 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 18 | [Toaster](../../specs/components/toaster.md) | 1 | L | `useGlide`, `useReducedMotion`, `Announce`, `useDrag` |
| 52 | [Approval Gates](../../specs/components/approval-gates.md) | 2 | L | `useGlide`, `useRoving`, `Fold` |
| 53 | [Review Center](../../specs/components/review-center.md) | 2 | XL | `useRoving`, `useNow`, `formatAgo`, `useControllable`, `Announce` |
| 95 | [Agent Issue Stack](../../specs/components/agent-issue-stack.md) | 3 | M | `useGlide`, `useReducedMotion`, `AgentMark` |
| 96 | [Agent Task Queue](../../specs/components/agent-task-queue.md) | 3 | M | `useGlide`, `useDrag`, `formatDuration`, `useControllable` |
| 97 | [Agent Observability Stack](../../specs/components/agent-observability-stack.md) | 3 | L | `useGlide`, `useReducedMotion`, `useRoving` |
