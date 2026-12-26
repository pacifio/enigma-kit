# Taint Flow

How a prompt injection spreads through an agent run – a sequence diagram where everything touched by untrusted content turns red until a guardrail stops it

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 122 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/taint-flow.tsx` |
| Demo at | `src/gallery/demos/taint-flow.tsx` |
| Kernel | `Wire`, `elbow`, `useRoving` |
| Compose from | `popover`, `badge` |
| Reference | `reference/affectui/references/items/taint-flow-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/taint-flow-clean` with a license |

## How to build it

A sequence diagram where everything touched by untrusted content turns red until a guardrail stops it. Taint is computed: from the poisoned source, follow messages in order and mark receivers. Build it as an overlay on agent-sequence, not as a second diagram. The blocked message shows which rule stopped it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The spread is a tested pure function
- [ ] Red parts carry a label or pattern as well
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the messages in order
- Enter / Space: Opens a message's card – again closes it
- Escape: Closes the card and puts the focus back on its message

## Open

- agent-sequence has no way to give a message a look of its own. The red is a style sheet per diagram that relies on its row height and class names. A test compares both, but a look per message in agent-sequence would be the clean way.
- A blocked message is "failed" to a screen reader. That a rule stopped it, and which one, is in its card and, for the last one, in the live region.
- The rule under a blocked line is cut off if it is wider than the line. The card has all of it.
- Everything an agent sends after it read something untrusted counts as tainted, whether or not it used it. `tainted: false` takes a message out.
- In a long run nothing leads to the place where the taint came in. One has to scroll there.
- Nothing spreads step by step: the red is there as soon as its message is.
