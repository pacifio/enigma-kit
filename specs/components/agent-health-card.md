# Agent Health Card

How reliably your agents run, as a two-line card with one strip of bars that splits into a strip per agent – with success rate, response time and what went wrong when

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 48 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/agent-health-card.tsx` |
| Demo at | `src/gallery/demos/agent-health-card.tsx` |
| Kernel | `formatPercent`, `formatDuration`, `useControllable`, `Fold`, `useRoving` |
| Compose from | `avatar`, `badge` |
| Reference | `reference/affectui/references/items/agent-health-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-health-card-clean` with a license |

## How to build it

Two lines and one strip of bars, where each bar is a stretch of time colored by its worst outcome. Opening splits the strip into one per agent; animate each bar from its place in the shared strip. Work out "unstable" from the last few slots, not the whole range, or an old incident haunts the card. Bars are one tab stop with arrows, and the reading updates in place.

## States to design

- `agents[].status`: healthy, unstable, failing. When it is not given, the last three slots decide: failing from 10% failed runs, unstable from 3%
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A slot without runs is a gap, not a healthy bar
- [ ] The success rate and the red bars come from the same numbers
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Sliding along a strip by touch is missing: a tap picks one bar.
- A long list grows the card instead of scrolling: 6 agents, then a button that shows the rest.
- A new bar appears in place. The strip does not glide on by one.
