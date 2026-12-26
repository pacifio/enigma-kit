# Latency Range

How fast an agent answers, hour by hour, like a blood-pressure chart – every hour as a bar from p50 to p95, pink above the target, the latest large and in blue

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 59 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/latency-range.tsx` |
| Demo at | `src/gallery/demos/latency-range.tsx` |
| Kernel | `linear`, `niceTicks`, `useRoving`, `formatDuration` |
| Compose from | `card`, `tooltip` |
| Reference | `reference/affectui/references/items/latency-range-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/latency-range-clean` with a license |

## How to build it

One bar per hour from the median to the slow end, with the target as a line. The part above the target takes another color, cut exactly at the line. Read the newest hour in large type. An hour with few requests is drawn paler, since its slow end means little.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The target is labelled on the chart
- [ ] Empty hours leave a gap
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the chart (one stop) and on to Open
- ArrowLeft / ArrowRight: Walks the hours and shows each one's numbers; Home and End jump to the oldest and now
- Esc: Lets go of the hour

## Open

- The highlight belongs to a place, not to an hour: when a new hour arrives while someone is pointing, it moves on.
- p50 and p95 are drawn as they are given. They can't be added up over several hours, so the card has no value for the whole day.
