# Threat Model

Where an agent's data goes, as a data-flow diagram with trust boundaries – every flow says what it carries, and personal data leaving unredacted turns red with its fix

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 133 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/threat-model.tsx` |
| Demo at | `src/gallery/demos/threat-model.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| Compose from | `card`, `popover`, `badge`, `button` |
| Reference | `reference/affectui/references/items/threat-model-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/threat-model-clean` with a license |

## How to build it

Where data goes, with trust boundaries as quiet areas around the nodes. The caller places nodes on a grid. A flow that crosses a boundary with personal data and no redaction is a finding: compute it, turn it red and give the fix in its card. List the findings next to the picture too.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Findings follow from the data, not from a flag
- [ ] Marking one as fixed asks what was done
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the cards, then the flows' squares – each square shows its label as a tooltip
- Enter / Space: On a card: opens its card below it – boundary, personal data, facts and every flow in and out, each opening that flow. On a square: opens the flow's card – route, boundary, encryption, personal data, the risk with its fix and Mark fixed. Opened by keyboard, the focus moves into the card, so Tab reaches its rows and buttons next
- Esc: Closes the open card and puts the focus back on the card or square that opened it

## Open

- **`tags` and `facts` of a node.** A node has one line, `detail`. Its flows say the rest.
- **Labels without words.** With four or more columns in a normal width the labels on the lines are icons only. What the flow carries is in the title, the details and for screen readers.
- **Boundaries that overlap without one lying inside the other,** or whose nodes lie apart on the grid, get one rectangle around all of theirs. It can then hold a card that isn't inside.
- **Very crowded grids.** A label that finds no free place on its line stays in the middle of it, over whatever is there.
