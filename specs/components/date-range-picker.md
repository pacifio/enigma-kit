# Date Range Picker

Presets and two calendars with a hover preview, comparison with the previous period or year, full keyboard control

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 64 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/date-range-picker.tsx` |
| Demo at | `src/gallery/demos/date-range-picker.tsx` |
| Kernel | `useControllable`, `useRoving` |
| Compose from | `date-picker`, `popover`, `segmented-control`, `button` |
| Reference | `reference/affectui/references/items/date-range-picker-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/date-range-picker-clean` with a license |

## How to build it

Presets on the left, two months on the right. A range is two calendar dates, not two timestamps. Pointing previews the range from the first click. Clicking a date before the start begins again from there. Comparison with the previous period uses the same number of days and names them.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Typing a date works as well as clicking
- [ ] "Last 30 days" stays relative when saved
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ← / → / ↑ / ↓: Move day by day and week by week
- PageUp / PageDown: Previous / next month
- Home / End: Start / end of the week
- ↵: Pick the start, then the end
- Esc: Close without applying

## Open

- No jump to a year or a month from the head of a calendar: typing the date covers it.
- Dates are written the English way (Dec 26, 2026) and weeks begin on Monday unless told otherwise. A locale needs the date helpers in the kernel first.
- Not tried by hand: right-to-left, touch, high contrast, a screen reader.
