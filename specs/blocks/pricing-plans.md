# Pricing Plans

Pricing section with a monthly / yearly switch, three plan cards and collapsible details

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 162 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/pricing-plans.tsx` |
| Demo at | `src/gallery/demos/pricing-plans.tsx` |
| Kernel | `useControllable`, `useRolling`, `Fold` |
| Compose from | `segmented-control`, `button`, `card`, `badge`, `checkbox` |
| Reference | `reference/affectui/references/items/pricing-plans-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/pricing-plans-clean` with a license |

## How to build it

A pricing section with monthly and yearly. Print what is billed today and what it is per month; "from" prices without that annoy people. Limits and features compare line by line across cards by sharing row heights with subgrid. One plan is marked, for a reason you can state.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Yearly shows the total that will be charged
- [ ] The three buttons line up at every width
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move between the switch, the buttons and the detail toggles
- ← / →: Switch the billing period – the switch is one tab stop
- Enter / Space: Start a plan or show / hide details

## Open

- Up to four plans stand side by side. More of them wrap into rows of three, each lined up in itself; from five on a table compares better.
- Beside each other all details open together, because they are read across. Below 640px each card opens its own.
- `checkbox` isn't used: nothing in here can be ticked, so what is in a plan has a check mark and what isn't a dash.
