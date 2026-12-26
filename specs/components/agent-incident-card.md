# Agent Incident Card

An agent that started failing as a two-line card whose small error line grows into a chart – with what changed right before, the failed runs and a button to roll it back

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 58 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/agent-incident-card.tsx` |
| Demo at | `src/gallery/demos/agent-incident-card.tsx` |
| Kernel | `linePath`, `linear`, `timeTicks`, `Fold`, `formatPercent` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-incident-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-incident-card-clean` with a license |

## How to build it

A two-line card whose sparkline is the same line as in the open chart, scaled up, so opening is a zoom and not a swap. Mark the last change before the rise; people look for "what did we change". One main action, whose promise drives its label: Roll back, Rolling back, Rolled back. Say how many runs were hit, in numbers.

## States to design

- `status`: ongoing, recovering, resolved
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The usual level is a dashed line with a label
- [ ] A failed rollback says why and offers another try
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A new point changes the line at once. It doesn't run in from the edge.
- Rolling back is the only action. Other ways out, such as pausing the agent, need the `action` of the page around it.
