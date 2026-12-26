# Judge Bracket

How an LLM judge picks the best of several attempts, as a tournament – two answers at a time, the preferred one moves on, and every match opens both side by side with why

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 131 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/judge-bracket.tsx` |
| Demo at | `src/gallery/demos/judge-bracket.tsx` |
| Kernel | `elbow`, `Wire`, `useNodeBoxes`, `useRoving`, `formatPercent` |
| Compose from | `card`, `dialog`, `badge` |
| Reference | `reference/affectui/references/items/judge-bracket-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/judge-bracket-clean` with a license |

## How to build it

Attempts compared two at a time until one is left. Rounds are columns; row positions come from the binary tree, so two feeders sit evenly around their match. Opening a match shows both answers side by side with the judge's reason, and that view matters more than the bracket. Undecided matches say who they wait for.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] 16 attempts fit by scrolling sideways, not by shrinking
- [ ] The judge and its criteria are named
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Into the bracket, match by match, then to the answers and Use
- ← / →: To the match this one feeds, and back to the first one feeding it
- ↑ / ↓: The match above and below in the same round
- Enter / Space: Shows that match's answers; again goes back
- Esc: Back to what the judge works on

## Open

- The answers stand below the bracket, or under the match in the list, and not in a dialog: the comparison matters more than the bracket, and it follows the judge.
- Long answers scroll in a box of 220px. `renderOutput` takes a diff or code, but nothing scrolls both sides together.
