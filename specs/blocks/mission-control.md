# Mission Control

All agents at a glance – what happened since you looked on top, who runs under whom in the middle and what needs you on the side, with one filter for all three

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 172 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/mission-control.tsx` |
| Demo at | `src/gallery/demos/mission-control.tsx` |
| Kernel | `useControllable`, `needsYou`, `useSize` |
| Compose from | `agent-recap`, `agent-fleet`, `agent-inbox`, `segmented-control`, `card` |
| Reference | `reference/affectui/references/items/mission-control-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/mission-control-clean` with a license |

## How to build it

Every agent on one page: what happened on top, who runs under whom in the middle, what needs you on the side. One filter rules all three. Derive the three slices from the same data with selectors, so an approval in the side list disappears from the middle in the same render.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Counts agree in all three areas at all times
- [ ] What needs you is reachable first by keyboard
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the filter, then through the fleet and the inbox cards – each shows an accent focus ring
- ← / →: In the filter, picks the previous or next one; Home and End jump to the first and last
- Enter / Space: On an inbox card, opens it with its answer buttons

## Needs these first

- [Agent Recap](../components/agent-recap.md)
- [Agent Fleet](../components/agent-fleet.md)
- [Agent Inbox](../components/agent-inbox.md)

## Open

- **What an answered question looks like in the tree.** A leader that asks has no Approve on its own card, because AgentFleet takes extra content (`renderExtra`) only for sub-agents. The inbox and the lanes have it.
- **`selected` on the parts.** AgentFleet, AgentLanes and AgentInbox can't be told which agent is chosen. `useMark` in `src/blocks/mission-frame.tsx` sets an attribute on their elements from outside. It should go once they take the prop.
- **One voice.** The curve, the middle and the inbox each announce the new counts, so a screen reader hears one answer three times. A way to quiet `Announce` inside a block is missing in the kernel.
- **Pointing at a dot of the curve** names what happened but doesn't mark its agent below; a click in the inbox, the tree or the lanes does.
- **Right to left.** The curve always runs left to right, the lanes turn around, so the two don't line up there.
- **An answer that is sent and not back yet** keeps its button busy only where it was pressed. A second press elsewhere waits for the same answer instead of sending another.
