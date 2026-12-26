# Workflow Run Timeline

The runs of an automation on a time axis – each run a track with its phases as colored segments, a now line, and the approvals still waiting on a person

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 79 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/workflow-run-timeline.tsx` |
| Demo at | `src/gallery/demos/workflow-run-timeline.tsx` |
| Kernel | `linear`, `timeTicks`, `packRows`, `useNow`, `useRoving`, `formatDuration` |
| Compose from | `badge`, `popover`, `button` |
| Reference | `reference/affectui/references/items/workflow-run-timeline-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/workflow-run-timeline-clean` with a license |

## How to build it

Many runs of one automation on a calendar-like axis, each a track with colored phases. Ticks fit the range from seconds to weeks. Scheduled runs are outlines at their planned time. Waiting approvals stick out of the track with a label. Moving the range keeps the scale.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Labels never overlap at any range
- [ ] A run that waits for days doesn't squeeze the others
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves from run to run – a focused run shades its span on the axis and opens its card
- Enter / Space: Opens the run (onOpen)

## Open

- The length of the range is a prop. There is no zoom, and the range can't be dragged.
- One row per run. Hundreds of short runs in a week should be packed or summed up instead of folded away.
- Enter opens the card, which has Open in it, like the other timelines here. In the reference Enter opens the run itself.
