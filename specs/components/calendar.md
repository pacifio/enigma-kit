# Calendar

Your meetings by day, week, month or year like a desktop calendar – soft tinted cards with the people and a join link, a line for now and a side panel for the day

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 111 of 174, wave 3 |
| Size | XL |
| Build at | `src/components/ui/calendar.tsx` |
| Demo at | `src/gallery/demos/calendar.tsx` |
| Kernel | `useNow`, `packRows`, `useRoving`, `useSize` |
| Compose from | `segmented-control`, `button`, `popover`, `avatar` |
| Reference | `reference/affectui/references/items/calendar-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/calendar-clean` with a license |

## How to build it

Day, week, month and year from one event list. Overlapping events share the width: pack them into columns per cluster. Work with local date parts and never add 24 hours to get to tomorrow. The now line belongs to today's column only. In the month view a day shows as many as fit and "+3".

## States to design

- `view / onViewChange`: day, week, month, year
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Weeks with a clock change draw correctly
- [ ] Arrow keys move between days, Enter opens
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the views, ‹ Today ›, then the meetings, days and join links
- Enter / Space: Pick a view, open a day or month, or show a meeting in the side panel

## Open

- Times are shown in the time zone of the browser. There is no prop for another one, and no second scale beside the hours.
- Events can be read, not made, moved or stretched. Repeating events come from the caller, one entry per date.
- On the day the clocks go back, the hour that comes twice has one row: an event from the second 1:30 stands where one from the first would. Its time says which one it is (EDT, EST). A calendar in a place that changes by half an hour (Lord Howe) or at midnight is not tested.
- In a week, two events at the same time are about 30px wide each. The name then runs down the card and is cut early. More than two at a time become "+3".
- In the month and in the all-day strip the bars are for the pointer. With the keyboard, choose the day and use the list beside it.
- The join link and the people are in the list for the day; a popover on the card itself is not built.
