# Decision Tree

An agent stuck on a decision lays out its options as a tree – consequences of each branch, risky ones marked, its pick highlighted – and you choose a path or write your own

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 88 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/decision-tree.tsx` |
| Demo at | `src/gallery/demos/decision-tree.tsx` |
| Kernel | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| Compose from | `card`, `badge`, `text-field`, `button`, `popover` |
| Reference | `reference/affectui/references/items/decision-tree-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/decision-tree-clean` with a license |

## How to build it

Two to four options with what each leads to. Direction left to right, question first. Risk is a word on the branch. The agent's pick is outlined and labelled as a suggestion. An own instruction is the last branch, a text field. On a phone the tree is a list of options with their consequences under them.

## States to design

- `risk`: high, medium, low
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Choosing works with arrows and Enter
- [ ] A follow-up question opens only on its branch
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- 1 / 2 / 3 / 4: Picks a branch; the number after the last option opens "Other…"
- Enter: In "Other…": sends your instruction – Shift+Enter starts a new line
- ArrowRight / ArrowLeft: Next and previous decision (J and K too)
- F: Shows the agent's note on the next flagged consequence
- Esc: Closes "Other…" or a note

## Open

- The keys 1 to 4 from the reference. A tree has several questions with options, so a number would not say which one it means. Arrows and Enter do the same.
- Several decisions in a row. One decision per component; `decision-card` takes a queue.
- Notes on a single consequence (F in the reference). A consequence is one plain line.
- No undo after an answer. The owner can set `answer` back to null.
