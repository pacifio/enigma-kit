# Agent Recap

What the agents did while you were away – the night as a small chart with a peak per event, then a board of what needs you, what failed and what's done, acted on right on the card

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 38 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-recap.tsx` |
| Demo at | `src/gallery/demos/agent-recap.tsx` |
| Kernel | `smoothPath`, `timeTicks`, `formatAgo`, `useNow` |
| Compose from | `button`, `badge`, `card` |
| Reference | `reference/affectui/references/items/agent-recap-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-recap-clean` with a license |

## How to build it

What happened while you were gone: a small curve of activity on top, three lanes below for needs you, failed and done. Every card carries its own action, and acting on it keeps the card in place with an undo. Rank by what a person can do, not by time. Keep the lanes the same height; a wall of done items must not bury the two that need you.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The first focusable thing is the first item that needs you
- [ ] Reading it takes one screen at any volume
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the actions card by card – Review, then the main action (or Undo / Redo)
- Enter / Space: Runs the focused action; focus then moves to Undo, and back to the action after Undo

## Open

- The replay of the night when the card opens (in the reference) is left out: nothing in this kit animates when the page loads.
- One event is one hill. Many small events merged into one (38 tickets) don't make a higher one yet; put the number in the title.
- With three full lanes the narrow layout is about 740px high. That is one screen on a current phone, not on a small one. Use `limit={2}` there.
- A task has Approve, but no Reject. Rejecting needs a look at the task first, which is what `onOpen` is for.
