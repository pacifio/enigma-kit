# Agent Swimlane Card

A task several agents pass between them as a two-line card that unfolds into live swimlanes, with every handoff drawn from lane to lane and back to the orchestrator

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 77 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-swimlane-card.tsx` |
| Demo at | `src/gallery/demos/agent-swimlane-card.tsx` |
| Kernel | `linear`, `axisSpan`, `packRows`, `elbow`, `Fold`, `useNow` |
| Compose from | `badge`, `dropdown-menu` |
| Reference | `reference/affectui/references/items/agent-swimlane-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-swimlane-card-clean` with a license |

## How to build it

A two-line task card that opens into small lanes. The window has a fixed number of seconds per pixel and scrolls with the run, so bars never shrink. Folded, one strip shows the same work flattened. Reuse the lanes of agent-lanes at a smaller scale instead of a second implementation.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Folded and open show the same progress
- [ ] The card's height is known before it opens
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- The scale is a prop and can't be changed in the card. A scale far too fine for a long run is doubled until it fits.
- Lines between lanes that lie outside of the visible part aren't hinted at.
