# Fan-out Grid

One agent hands a big job to many workers – every task a cell on a live grid that fills in as they get through it, with retries, failures, cost and the time left

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 51 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/fan-out-grid.tsx` |
| Demo at | `src/gallery/demos/fan-out-grid.tsx` |
| Kernel | `useSize`, `useRoving`, `formatDuration`, `formatCost`, `plural` |
| Compose from | `badge`, `button`, `popover` |
| Reference | `reference/affectui/references/items/fan-out-grid-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/fan-out-grid-clean` with a license |

## How to build it

One cell per task. Draw cells on a canvas above roughly 600 and as elements below; put one focusable grid over it either way. Color by state, with a shape for failed. The time left comes from finished durations and the number of workers. Retry failed takes all of them at once.

## States to design

- `status`: queued, running, retrying, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] 5,000 tasks update at 10 per second without dropped frames
- [ ] The estimate appears only after enough tasks finished
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the grid (one stop) and on to the counts under it and Retry
- ArrowLeft / ArrowRight / ArrowUp / ArrowDown: Walks the cells and shows each one's details; Home and End jump to the first and the last
- Enter / Space: Keeps the details open, or lets them go
- Esc: Lets go of the details

## Open

- On a slow machine frames are lost: at 4x CPU throttling about a third of them came late with 5,000 tasks at 10 updates a second, measured in the dev build with the whole demo page running.
- Above 600 tasks cells change color at once. Only the elements below that fade.
- Cells are 6 to 8 px, too small to hit surely by touch. There is no zoom.
