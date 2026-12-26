# Agent Ledger

Everything an agent changed in your systems, each change with an undo – pointing at Undo shows what builds on it and what can't be taken back

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 10 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/agent-ledger.tsx` |
| Demo at | `src/gallery/demos/agent-ledger.tsx` |
| Kernel | `formatAgo`, `useControllable`, `Fold` |
| Compose from | `button`, `badge`, `tooltip` |
| Reference | `reference/affectui/references/items/agent-ledger-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-ledger-clean` with a license |

## How to build it

Every change with its undo. The work is in the dependencies: pointing at Undo lights up everything that would go with it, and what can't be taken back (a sent email, a payout) is named before the click. Undone entries stay, struck through, with Redo. The caller gets the full list of ids to revert, in reverse order.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Undo never silently leaves a dependent change behind
- [ ] An irreversible entry says so instead of showing a dead button
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the Undo and Redo buttons; focusing Undo shows what goes with it
- Enter / Space: Undoes or redoes the focused change

## Open

- An undo that leaves something behind, or takes along a row that isn't on the screen, asks once more in the row instead of acting on the first press. The reference acts at once; light alone can't name what stays on a touch screen.
- Rows lead with the agent's mark. A slot for the logo of the system is left out until a product needs it.
- Undone rows change all at once, without the line that travels down the chain.
- `pointAt`, for lighting up a change in a walkthrough, is left out.
