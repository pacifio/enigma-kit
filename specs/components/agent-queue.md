# Agent Queue

The work waiting for your agents, and how fast it moves – jobs glide into worker slots and land in Done or Failed, while a depth chart shows the backlog build up and drain

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 99 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-queue.tsx` |
| Demo at | `src/gallery/demos/agent-queue.tsx` |
| Kernel | `useGlide`, `useNow`, `areaPath`, `linear`, `formatDuration` |
| Compose from | `badge`, `button`, `popover` |
| Reference | `reference/affectui/references/items/agent-queue-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-queue-clean` with a license |

## How to build it

Waiting, slots, done, with a depth chart under it. Jobs are one keyed list rendered into three regions; put them all in one glide container so a job travels from the queue into its slot. Limit what is drawn: the next few jobs, then a count. A rate limit pauses the slots in amber with a countdown. Overload is a dashed line on the chart, not a red page.

## States to design

- `status`: queued, running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Changing concurrency adds or drains slots without killing a job
- [ ] Depth and list always show the same number
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the jobs (one job is in the tab order), then to the card's buttons
- ArrowUp / ArrowDown / ArrowLeft / ArrowRight: Walks through the running jobs, slot by slot, then the queue from the front; Home and End jump to the ends
- Enter / Space: Pins or closes the focused job's card
- Esc: Closes the card

## Open

- The chart is a picture with a sentence behind it. It can't be pointed at for the number at one moment: TrendChart and BarPlot have no steps, and a second chart with keys of its own was too much for this one.
- The details stay where they were opened when the job moves on to a slot. They follow at the next scroll or resize, because the bundled popover only places itself then.
- A retry starts a new wait, so the chart forgets the first one.
