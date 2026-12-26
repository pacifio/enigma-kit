# Agent Overview

One agent's dashboard from the six agent chart cards – what it did, what it costs, how fast it is, what it's doing now and when it runs next

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 157 of 174, wave 5 |
| Size | S |
| Build at | `src/blocks/agent-overview.tsx` |
| Demo at | `src/gallery/demos/agent-overview.tsx` |
| Kernel | `useSize` |
| Compose from | `tool-activity`, `agent-time-split`, `token-budget`, `latency-range`, `run-transit`, `run-window`, `card` |
| Reference | `reference/affectui/references/items/agent-overview-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-overview-clean` with a license |

## How to build it

One agent's page made of six cards that already exist. The work is the grid: container queries from three columns to one, equal heights per row, one time range for all. Don't write chart code here. Each card handles its own empty and loading state.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] One range switch changes every card
- [ ] A new agent without runs looks intentional
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the cards in reading order – every chart is one stop, then its Open button
- ArrowLeft / ArrowRight: On a chart: steps through its days, hours or runs; on the run window: moves it
- Esc: Lets go of the point

## Needs these first

- [Tool Activity](../components/tool-activity.md)
- [Agent Time Split](../components/agent-time-split.md)
- [Token Budget](../components/token-budget.md)
- [Latency Range](../components/latency-range.md)
- [Run Transit](../components/run-transit.md)
- [Run Window](../components/run-window.md)

## Open

- **A range that ended in the past.** Pass Tool Activity the real `today`, and Latency Range the `unit` of its points. Latency Range still highlights its last point as the current one.
- **Run Transit and Run Window** change with the range only if the app gives them other data. A window is a setting and has no past, so in the demo it is the same in all ranges.
- **Cards are as high as the highest in their row**, but charts don't grow with them. A card with little in it has empty space at the bottom.
