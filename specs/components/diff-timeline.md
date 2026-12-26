# Diff Timeline

What an agent changed in a pull request, edit by edit – lines added and removed as two lines laid over each other, a diff bar per file, and every edit's diff on hover

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 104 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/diff-timeline.tsx` |
| Demo at | `src/gallery/demos/diff-timeline.tsx` |
| Kernel | `linePath`, `areaPath`, `linear`, `timeTicks`, `formatClock` |
| Compose from | `code-block`, `popover`, `badge`, `scroll-area` |
| Reference | `reference/affectui/references/items/diff-timeline-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/diff-timeline-clean` with a license |

## How to build it

Lines added and removed over the run, with a bar per file under it. Take both scales from all edits, including those still hidden, so nothing rescales while it grows. Pointing at an edit opens its diff in a card and marks the file. Deleted lines grow from the same zero line in another tone, not downwards.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The axis never changes during the run
- [ ] Edits can be stepped through with the arrow keys
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Focus the chart
- ← / →: Step to the previous or next edit
- Home / End: First or last edit
- Esc: Close the edit

## Open

- When a live run has no known length, the axis grows in round steps. It is only fixed from the start when the length is passed in.
- No sentence about the file being edited right now. The kernel has no event for an edit that has started and not finished.
- Below 560px the tooltip doesn't preview the patch. The whole diff opens on click or Enter at every width.
- Very dense runs (hundreds of edits) draw the edit marks half transparent. Single ones are then only told apart with the arrow keys.
