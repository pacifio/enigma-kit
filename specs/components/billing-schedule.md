# Billing Schedule

Build a billing phase – start date, duration, products with repeats and timing, discount, minimum and live totals

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 151 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/billing-schedule.tsx` |
| Demo at | `src/gallery/demos/billing-schedule.tsx` |
| Kernel | `useControllable`, `formatCost` |
| Compose from | `text-field`, `date-picker`, `select`, `number-input`, `button`, `card`, `switch` |
| Reference | `reference/affectui/references/items/billing-schedule-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/billing-schedule-clean` with a license |

## How to build it

Build a billing phase with products, repeats and discounts, with totals that follow. Do money in integer cents and round once at the end, with tests for discounts and partial periods. The summary reads like a sentence a customer could check. Validation appears on leaving a field, not while typing.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] 3 × $33.33 and a 10% discount give the right cent
- [ ] The first and the following invoices are both shown
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the phase name, the fields, every line and the buttons
- Enter: Confirms a price, opens a menu or the calendar, picks the focused option or day
- ↑ / ↓: In a menu: the option before or after – Home and End jump to the ends
- ← / → / ↑ / ↓: In the calendar: a day back or on, a week up or down – Home and End the week's ends
- Page Up / Page Down: In the calendar: a month back or on – with Shift a year
- Esc: Closes the open menu or calendar and returns to its button

## Open

- **One phase.** A contract with several phases needs a list around this component.
- **Discounts** are a percentage on every invoice. No fixed amounts, none that end after some months.
- **The minimum** is for the whole phase; there is none per invoice.
- **Products** come from the app's catalog. One can't be typed in freely.
- **Tax** is neither added nor mentioned.
- **In the narrow layout** the labels "Repeats" and "Billed" are only heard, not seen.
