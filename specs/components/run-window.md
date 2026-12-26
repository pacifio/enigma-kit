# Run Window

When an agent may run, as a block on a time ruler with its pixel mark and a thin line for now – drag the window or its grips to move it

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 74 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/run-window.tsx` |
| Demo at | `src/gallery/demos/run-window.tsx` |
| Kernel | `linear`, `timeTicks`, `useDrag`, `AgentMark` |
| Compose from | `card`, `tooltip` |
| Reference | `reference/affectui/references/items/run-window-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/run-window-clean` with a license |

## How to build it

When an agent may run: a block on a ruler with two grips. Work in minutes from midnight and convert for display only. Drag moves it, grips resize it, arrows do both with Shift. A window over midnight is two pieces with one label. Now is a thin line, and a sentence says when it starts or how much is left.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Windows across midnight work
- [ ] Both grips are sliders with spoken times
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the window, its start grip, its end grip and Open
- ArrowLeft / ArrowRight: On the window: moves it by a step; on a grip: moves that end. With Shift: 30 minutes
