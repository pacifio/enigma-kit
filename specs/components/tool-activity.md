# Tool Activity

Which tools an agent used, day by day, as a field of dots – each lights up in its tool's color, the stronger the busier, with today's calls and the total on top

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 92 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/tool-activity.tsx` |
| Demo at | `src/gallery/demos/tool-activity.tsx` |
| Kernel | `useRoving`, `formatCount` |
| Compose from | `card`, `tooltip` |
| Reference | `reference/affectui/references/items/tool-activity-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/tool-activity-clean` with a license |

## How to build it

Tools as rows, days as columns, a dot whose strength is the number of calls. Use a square-root scale with four steps, otherwise one busy day flattens the rest, and keep zero visibly different from one. Today's column is marked and its count goes on top.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Zero and one look different
- [ ] The table behind the dots is available to screen readers
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the dots (one stop) and on to Open
- ArrowLeft / ArrowRight / ArrowUp / ArrowDown: Walks the days and tools and shows each one's calls; Home and End jump to the first and the last day
- Esc: Lets go of the dot

## Open

- Weekends aren't marked.
- On a 380px screen a week fits. Older days are in the totals and not in the table, so a screen reader doesn't get them there either.
- A tool that is used little next to a very busy one stays in the lowest step, because all dots share one scale. Its numbers are in the table and the reading line.
