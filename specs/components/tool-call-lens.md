# Tool Call Lens

Every tool call an agent made as a bar over time and latency – mark a window to see its p95, results and calls, and the agent explains what happened

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 148 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/tool-call-lens.tsx` |
| Demo at | `src/gallery/demos/tool-call-lens.tsx` |
| Kernel | `linear`, `timeTicks`, `useDrag`, `formatDuration`, `formatPercent` |
| Compose from | `segmented-control`, `card`, `badge` |
| Reference | `reference/affectui/references/items/tool-call-lens-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/tool-call-lens-clean` with a license |

## How to build it

Every call as a thin bar over time and latency. Drag a window and the panel recomputes for just that: p95, errors, which tools. Compute percentiles from a sorted copy of the window. An explanation is text the caller supplies and is labelled as the agent's reading. The window can be moved and resized with arrows.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The numbers belong to the window and say so
- [ ] Clearing the window is one key
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Two windows side by side ("this hour against the same hour yesterday") are left out: the numbers would no longer belong to one window.
- The window has no zoom. Above some thousand calls the bars overlap, and a window can only be read through its numbers.
