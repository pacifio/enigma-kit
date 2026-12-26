# Agent Fleet

Several agents side by side – each card sums up its sub-agents, and a click opens its tree to the right while the last one folds back into its card

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 45 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-fleet.tsx` |
| Demo at | `src/gallery/demos/agent-fleet.tsx` |
| Kernel | `layoutTree`, `useGlide`, `elbow`, `useControllable`, `formatCost` |
| Compose from | `card`, `badge`, `popover` |
| Reference | `reference/affectui/references/items/agent-fleet-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-fleet-clean` with a license |

## How to build it

A column of summary cards; opening one shows its sub-agents to the right while the previous one folds back. Both columns have their own scroll, and the wire starts from the open card wherever it has scrolled to. The summary must stand on its own: how many work, how many need you, the branch's cost. On narrow screens the sub-agents open under the card instead.

## States to design

- `status`: queued, running, waiting, done, failed, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Only one tree is open and Escape folds it
- [ ] A branch's cost equals the sum of its cards
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Moves between the main agents
- Home / End: Jumps to the first or the last main agent
- Enter / Space: On a main agent: opens its tree, or folds it when it's open – on a sub-agent: opens or closes its tasks window
- Tab: Moves on into the open tree's cards – those with steps, an answer to give or onSelect; in an answer window, Approve or Retry has focus and Tab reaches the other
- Esc: Closes the tasks window and puts focus back on its card

## Open

- A tree that closes disappears at once in the wide layout; only the new one comes in. In the narrow one it folds.
- Sub-agents show their own cost, so agent and cards add up to the branch. agent-tree shows the branch on every card.
- The lead's own share is in the hover title of the cost, not on the card.
- `renderExtra` is for sub-agents. A lead that waits itself says "1 needs you", but its card is one button and can't hold another.
- Answering has no window of its own; the steps of a sub-agent open next to its card.
- The deepest tree decides for all of them whether there is room for two columns: 472px with one level, 732px with two, 992px with three.
- Not mirrored for right-to-left pages: the tree's places come from `layoutTree` as left and top, as in agent-tree.
