# Agent Sequence

One agent run as a sequence diagram – a lifeline for you, every agent and every tool, with calls solid, replies dashed and parallel or retried messages in frames

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 80 of 174, wave 3 |
| Size | XL |
| Build at | `src/components/ui/agent-sequence.tsx` |
| Demo at | `src/gallery/demos/agent-sequence.tsx` |
| Kernel | `Wire`, `AgentMark`, `useRoving`, `formatClock` |
| Compose from | `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-sequence-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-sequence-clean` with a license |

## How to build it

Participants across the top, messages down the page, order over exact time. Fixed row height per message keeps labels legible; the time goes into a gutter. Track open calls per participant as a stack to draw activation bars. Frames (parallel, retry) wrap consecutive rows, so compute their first and last row up front. The header row sticks while the messages scroll.

## States to design

- `SeqMessage.status`: failed, waiting
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A reply finds its call even with others in between
- [ ] 200 messages: only visible rows are drawn
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the participants, then into the messages – one stop for all of them
- ↑ / ↓: Walks the messages
- Home / End: The first, the last message
- Enter / Space: Opens or closes a message's card – a participant's opens with Enter or Space on its chip
- Esc: Closes the card – focus goes back to what opened it

## Open

- Frames don't nest: a retry inside of a "par" is one or the other. The messages would need a list of frames for that.
- Participants can't be folded, sorted or hidden. More of them than fit scroll sideways, and each is a tab stop of its own, as in the reference.
- A failed call opens no bar, even if an answer to it comes later.
- The text of a message covers the bars and lines it crosses, so a long bar looks cut into pieces when much passes over it.
- No fade along a line and no light on open bars. A new message gets the kernel's light once; who works is told by the mark on top and by the blue line.
