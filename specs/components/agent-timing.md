# Agent Timing

An agent run as a timing diagram – a signal line per agent that steps up when it thinks or calls a tool, with hand-offs drawn straight between rows

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 120 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/agent-timing.tsx` |
| Demo at | `src/gallery/demos/agent-timing.tsx` |
| Kernel | `linear`, `timeTicks`, `useNow`, `elbow`, `AgentMark` |
| Compose from | `popover` |
| Reference | `reference/affectui/references/items/agent-timing-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-timing-clean` with a license |

## How to build it

A signal line per agent: low when idle, a step up for thinking, higher for a tool. Draw each row as one path with vertical edges. Handoffs are straight arrows at their moment. It only works with few rows, so cap it at eight and send bigger runs to agent-lanes.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Levels are named at the left of each row
- [ ] The live edge moves without redrawing finished parts
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: One stop for the diagram
- ← / →: The step before or after in the same row – each shows its card
- ↑ / ↓: The nearest step in the row above or below
- Home / End: The row's first or last step
- Esc: Hides the card

## Open

- Steps of one agent that overlap on the same level cover each other. Only the later one can be reached with the pointer; the keyboard gets to all of them.
- The card opens on Enter or a click, not when the arrow keys land on a step: the popover takes the focus when it opens.
- Handoffs are told in the card of the step that received them and in hidden text. They can't be focused themselves.
- New steps appear at once and don't glide in.
