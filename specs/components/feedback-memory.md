# Feedback Memory

See how an agent turns your corrections into rules it keeps – every piece of feedback joins the rule it became, and new rules wait for you to keep or forget them

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 82 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/feedback-memory.tsx` |
| Demo at | `src/gallery/demos/feedback-memory.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `formatAgo` |
| Compose from | `card`, `badge`, `button`, `avatar` |
| Reference | `reference/affectui/references/items/feedback-memory-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/feedback-memory-clean` with a license |

## How to build it

Corrections left, the rules they became right, joined by wires. The use is trust: from any rule a person can see which words of theirs it came from. New rules wait with Keep and Forget and are not used until kept. Pointing at a rule lights its corrections. Older corrections fold into a count but still back their rules.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A new rule is marked as not in use yet
- [ ] Forgetting a rule keeps the corrections
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to Keep and Forget on a new rule
- Enter / Space: Keeps or forgets the rule

## Open

- A kept rule can't be taken back here. The reference asks only about new ones; `memory-panel` would be the place for it.
- Pointing at a correction lights its rule, but a correction can't be focused. From the keyboard it goes the other way: every rule lights its corrections and opens them.
- Earlier corrections come back twenty at a time and don't fold again.
