# Invoice & Credit Note

An invoice and its credit note stacked like paper – switch between them, pick lines to credit, adjust amounts and issue

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 169 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/invoice-credit.tsx` |
| Demo at | `src/gallery/demos/invoice-credit.tsx` |
| Kernel | `formatCost`, `useControllable`, `useGlide` |
| Compose from | `card`, `checkbox`, `number-input`, `button`, `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/invoice-credit-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/invoice-credit-clean` with a license |

## How to build it

An invoice with its credit note behind it. Choose lines, change amounts, see the total. Money in integer cents, tax per rate, and a credit can never exceed the line. Issuing asks once with the final amount, then the document is read-only. Print styles are part of the job.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Partial credits round to the right cent per tax rate
- [ ] It prints on one page without the interface around it
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the switch (one stop), the actions, every line and amount
- ← / →: On the switch: moves between Invoice and Credit note
- Home / End: On the switch: jumps to Invoice or Credit note
- Space: Picks or drops a line to credit
- Enter: Confirms an amount
- Esc: In an amount: throws the typed amount away

## Open

- Amounts are typed in a `text-field` with `moneyIn` and not in a `number-input`: that one counts in floats, and money here never does. `formatCost` isn't used either, because it shortens to one or two digits.
- An amount is credited, not a quantity ("2 of 9 seats"). Who credits by quantity counts the amount outside and passes `credits`.
- Prints of about 20 lines and more run over several pages, with the head of the table repeated, but without page numbers.
- One currency per document. Prices that include the tax aren't built: `amount` is always without it.
- A draft can be printed only with the browser's own command. It has "Draft" next to its title then.
