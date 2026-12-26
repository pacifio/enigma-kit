# Agent Issue Stack

Issues your agents found or are working on, one card at a time – kind, pull request, priority, users touched and the agent on it, as a stack or a cycling strip

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 95 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/agent-issue-stack.tsx` |
| Demo at | `src/gallery/demos/agent-issue-stack.tsx` |
| Kernel | `useGlide`, `useReducedMotion`, `AgentMark` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-issue-stack-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-issue-stack-clean` with a license |

## How to build it

One issue in front, the next ones peeking out behind. Auto-advance stops on hover, on focus and in a hidden tab, and never runs with reduced motion. Cards are one list with a position each; moving to the next changes positions, so nothing mounts or unmounts mid-animation. Give the stack a height that fits the tallest card, or the page below jumps.

## States to design

- `variant`: stack, cycle
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Everything is reachable without waiting for the rotation
- [ ] The page under the stack never moves
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No swipe to the next issue on touch. The two buttons and the strips do the same; a horizontal swipe on a card would need its own rule for pages that scroll sideways.
- A text longer than two lines is cut. The whole of it is in the tooltip and for screen readers; to read it in place, open the issue with `onOpen`.
