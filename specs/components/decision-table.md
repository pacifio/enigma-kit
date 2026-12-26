# Decision Table

An agent deciding by a DMN decision table – the request on top, rules below checked row by row until the matching rule lights up with its outputs

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 108 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/decision-table.tsx` |
| Demo at | `src/gallery/demos/decision-table.tsx` |
| Kernel | `useRoving`, `useReducedMotion`, `StatusGlyph` |
| Compose from | `badge`, `avatar` |
| Reference | `reference/affectui/references/items/decision-table-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/decision-table-clean` with a license |

## How to build it

Rules as rows, conditions as columns, outputs after a divider. Write the matcher first (equals, ranges, lists, any) with tests, then animate its result: row by row, stopping at the first match when the policy says so. Cells that decided a miss are marked, so people see why a rule did not apply.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The matcher handles "-", ranges and lists in tests
- [ ] Reduced motion shows the finished check
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: One stop for the rules, then the faces in the foot
- ↑ / ↓: The rule before or after
- Home / End: The first or the last rule
- Enter / Space: Opens the rule's card – every condition against the request; Esc closes it

## Open

- Conditions are read, not edited. The matcher knows the unary tests of DMN tables (-, values, lists, comparisons, ranges, not), but no FEEL expressions such as `amount * 2` or date functions.
- Tables of more than 200 rules show their result at once instead of row by row.
- Below 560px a rule is two lines, and its conditions are cut at the end of the second one, the failing ones first. Opening the rule shows all of them.
