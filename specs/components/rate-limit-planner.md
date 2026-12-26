# Rate Limit Planner

Plan when your agents run so they stay under the API's rate limit – the day's load as a line chart, one row per run to drag; Spread out lowers the peak, overflow hatched red

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 124 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/rate-limit-planner.tsx` |
| Demo at | `src/gallery/demos/rate-limit-planner.tsx` |
| Kernel | `linear`, `areaPath`, `useDrag`, `niceTicks`, `formatCount` |
| Compose from | `button`, `badge`, `popover`, `number-input`, `select` |
| Reference | `reference/affectui/references/items/rate-limit-planner-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/rate-limit-planner-clean` with a license |

## How to build it

A day of planned runs against an API limit. The load curve is a sum of simple shapes (rise, plateau, decay) sampled every few minutes; keep that function pure so Spread out can minimize the peak by trying start times. Rows drag along the day and the curve answers live. What is over the limit is hatched.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Spread out never makes the peak worse
- [ ] Runs that already started don't move
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through Spread out, each run's bar, its remove and edit buttons, Add run and the footer's Move to
- ← / →: On a bar: moves the run 15 minutes earlier or later
- Shift / ← / →: On a bar: moves it an hour (Page Up / Page Down too)
- Home / End: On a bar: the earliest start (now) or the latest that still fits the day
- Enter: On a bar or ⋯: opens the run's settings
- Delete: On a bar: removes the run – focus moves on to the next one
- Esc: Closes the settings and returns to ⋯; tabbing out closes them too

## Open

- No measured load (`actual` in the reference). The curve is the plan, also for the hours that have passed.
- No checkpoint such as a nightly batch, and no runs that only happen on weekdays or at the weekend. Pass the runs of the day that is shown.
- One day only: what a run still uses after the last hour doesn't come in again on the next morning. Spread out keeps the run itself inside the day (until it is down to a quarter).
- The day always has 24 hours, also on the two days a year when the clocks change. The times are what the clock on the wall says.
- `rise` and `halfLife` come from the data and can't be changed in the settings of a run. The peak and how long it holds can.
- Spread out looks at one run at a time. It never makes the peak worse, but there can be a lower one that needs two runs to swap places.
