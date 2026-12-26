# Agent Observability Stack

What your agents are doing, one card at a time – handoffs, errors, subagents, context, health and spend, each strip opening into its own small live view

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 97 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-observability-stack.tsx` |
| Demo at | `src/gallery/demos/agent-observability-stack.tsx` |
| Kernel | `useGlide`, `useReducedMotion`, `useRoving` |
| Compose from | `badge` |
| Reference | `reference/affectui/references/items/agent-observability-stack-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-observability-stack-clean` with a license |

## How to build it

A column of strips where one is open. Give every signal the same outer frame and let a small registry of views (lanes, trend, crew, limits, health, bars) fill it; the views reuse the kernel, not each other. Auto-advance only while nobody interacts. The strips are a tablist: arrows move, the open one is the panel.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Total height is constant while strips open and close
- [ ] A custom view plugs in without touching the stack
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- The lanes view shows three agents and says how many more there are. Their names stand above the bars below 520px (the kernel's lanes do that), and a fourth would not fit into the frame.
- A trend shows its change by lighting that point. There is no line across the chart with its own label, because Trend Chart has no place for one.
- With more strips than fit, the tabs scroll inside the card. A search or a filter is a job for Agent Monitor.
