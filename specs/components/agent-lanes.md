# Agent Lanes

Where every agent is right now – a live timeline with a lane per agent, tasks growing into “now”, hand-offs drawn between agents and approvals right on the block

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 42 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-lanes.tsx` |
| Demo at | `src/gallery/demos/agent-lanes.tsx` |
| Kernel | `linear`, `timeTicks`, `axisSpan`, `packRows`, `useNow`, `elbow` |
| Compose from | `popover`, `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-lanes-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-lanes-clean` with a license |

## How to build it

One row per agent, with "now" at a fixed place near the right edge and time sliding left under it. Move one transform on the whole track per frame or second; do not re-render bars to move them. Running bars grow to the now line. Handoffs are thin elbows between rows. A waiting task carries Approve and Reject right on the bar when it is wide enough, otherwise in its card.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] An hour of history with 12 lanes costs under 2ms per tick
- [ ] Free agents say they are free
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves from block to block, lane by lane
- Enter: Opens a block's tooltip (what got done), or the decision on a waiting one
- Esc: Closes the decision and returns to its block

## Open

- **Once per step the bars are drawn again.** A step is a thirtieth of the window. All ticks between two steps only move the layers and stay well under 2ms; the step itself took about 10ms with 12 lanes in a development build.
- **Blocks are one tab stop with arrow keys**, not one stop each as in the reference. An hour with 12 lanes would be more than 100 stops.
- **A failed block without room for its label** is only red. Its name for screen readers and its card say "Failed".
- **No scrolling back.** What has left the window can't be reached here; trace-waterfall shows a whole run.
