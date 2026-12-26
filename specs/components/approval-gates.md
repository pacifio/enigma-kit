# Approval Gates

The approval requests of an agent run as a stack of cards – the one to decide now on top with the diff or arguments, approve, reject or change it, then the next rises

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 52 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/approval-gates.tsx` |
| Demo at | `src/gallery/demos/approval-gates.tsx` |
| Kernel | `useGlide`, `useRoving`, `Fold` |
| Compose from | `card`, `button`, `badge`, `code-block`, `inline-diff` |
| Reference | `reference/affectui/references/items/approval-gates-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/approval-gates-clean` with a license |

## How to build it

Every point in a run that waits for a person, one at a time. The front card shows the diff or the arguments; deciding slides it to a list of decisions below and the next one rises. "Change it" edits the input in place and approves the edit. New requests join behind, never on top of what someone is reading.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A new request cannot replace the one being read
- [ ] Decisions can be looked up afterwards with who and when
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ← / →: In the stack: the previous and next open request – the focus moves to its Approve
- Tab: Through the card on top – its data scrolls with the arrow keys – to Edit, Reject and Approve
- ⌘ / Enter: While editing: approve with your changes
- Esc: While editing: back without changes – the focus returns to Edit
- Enter / Space: On a decided row: open or close it

## Needs these first

- [Inline Diff](../components/inline-diff.md)

## Open

- **Cards take their own height**, not that of the tallest one as in the guide's skeleton, so Approve is not always in the same place. A second press within 400ms is ignored instead.
- **Time limits only as data.** `expired` is shown, but there is no countdown. Use `approval-card` where the time matters.
- **A diff shows the text around the change**, without line numbers. The caller cuts a file down to the part that matters.
