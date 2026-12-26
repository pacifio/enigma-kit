# Blocked on You

Where your agents waited on you today – lanes of their work with every wait for your approval as a pink stretch that grows until you answer

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 41 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/blocked-on-you.tsx` |
| Demo at | `src/gallery/demos/blocked-on-you.tsx` |
| Kernel | `linear`, `timeTicks`, `useNow`, `formatDuration`, `unionLength` |
| Compose from | `popover`, `button`, `badge` |
| Reference | `reference/affectui/references/items/blocked-on-you-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/blocked-on-you-clean` with a license |

## How to build it

Lanes of the agents' work where every wait for a person is a hatched stretch that keeps growing until answered. The headline is the sum: "You cost them 1h 12m today". Waits that overlap count once in the sum. Answer from the stretch's card and it stops at that moment.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Open waits are first in tab order
- [ ] The total uses overlapping time once
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the waits – the work bars are read, not operated
- Enter / Space: Opens a wait's card – Approve has the focus when it is still open
- Escape: Closes the card and puts the focus back on its wait

## Open

- **The end of the axis can't be set.** It follows from the data and grows in round steps, as in trace-waterfall. `from` sets where it starts.
- **Bars show no names.** At 12px they have no room for text. A wait says its name in its card, work in the browser's tooltip.
- **More than one day.** The sum and the axis work, but weekends and nights are not cut out.
