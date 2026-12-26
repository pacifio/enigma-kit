# Conflict Radar

Agents on their own branches at once, and where they collide – a row per file, a column per agent, each one's way in a sentence to pick from, and Merge once all are settled

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 110 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/conflict-radar.tsx` |
| Demo at | `src/gallery/demos/conflict-radar.tsx` |
| Kernel | `useRoving`, `useControllable`, `StatusGlyph` |
| Compose from | `button`, `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/conflict-radar-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/conflict-radar-clean` with a license |

## How to build it

Files as rows, agents as columns, their edits in the cells. Only rows with two or more edits are conflicts; list them first and count the calm rest. Picking a side per file marks the winner and dims the other. Merge stays disabled with a reason: "2 conflicts left" or "Coder is still working". Make it a real table with headers.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The disabled button explains itself
- [ ] With six agents the file column stays in view while scrolling
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through Merge, the conflicting files and the ways to settle the one in focus
- Enter / Space: On a conflicting file: shows its ways below; on a way: keeps it

## Open

- A way is picked in the panel under the table, not in the cell itself. The cells are too small for the sentences somebody has to read first.
- It compares files, not lines: two agents in the same file are a conflict also when their lines don't touch. Nobody can tell from line numbers alone whether they get in each other's way.
- There is no "keep both". That needs a merged text, which this component can't make.
