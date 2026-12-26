# Agent Tree

Who started whom – an orchestrator and its sub-agents as a live tree, with status, cost and time on every card, costs rolling up each branch, and branches that fold to one line

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 34 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-tree.tsx` |
| Demo at | `src/gallery/demos/agent-tree.tsx` |
| Kernel | `nestSpans`, `layoutTree`, `useNodeBoxes`, `elbow`, `rollup`, `useControllable`, `formatCost` |
| Compose from | `card`, `badge`, `popover`, `button` |
| Reference | `reference/affectui/references/items/agent-tree-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-tree-clean` with a license |

## How to build it

Who started whom. Cards have one width; heights may differ. A card with children shows the branch's cost, a leaf its own. Folding a branch turns it into one line with counts. Children that appear later slide in next to their siblings and everything glides. Treat it as a tree for assistive tech: treeitem, level, expanded, arrows. This kit ships it as a worked example – read it before building other graphs.

## States to design

- `status`: queued, running, waiting, done, failed, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Folding returns focus to the card that folded
- [ ] Costs add up from own costs only
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves between the fold buttons – and the cards, when onSelect is set
- Enter: On a card: selects it (onSelect)
- Enter / Space: Folds or opens the focused branch
