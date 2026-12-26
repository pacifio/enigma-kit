# Review Center

A focused workspace for what your agents want to do – the queue sorted by risk, one item at a time with the shaky spans marked, and Approve, Edit, Reject and Skip on single keys

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 53 of 174, wave 2 |
| Size | XL |
| Build at | `src/components/ui/review-center.tsx` |
| Demo at | `src/gallery/demos/review-center.tsx` |
| Kernel | `useRoving`, `useNow`, `formatAgo`, `useControllable`, `Announce` |
| Compose from | `button`, `badge`, `kbd`, `text-area`, `segmented-control`, `code-block`, `scroll-area` |
| Reference | `reference/affectui/references/items/review-center-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/review-center-clean` with a license |

## How to build it

A full workspace for a queue of agent actions: list left, one item right, single keys for approve, edit, reject, skip and undo. Sort by risk, then age. Preload the next item so a decision takes no time. Rejecting asks for a reason with 1 to 4. Keys are off while a text field has focus, and the key list is always one press away.

## States to design

- `risk`: high, medium, low
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Ten decisions without touching the mouse
- [ ] Undo after three more decisions still hits the right item
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- A: Approves the current item
- E: Edits the proposal in place – Cmd/Ctrl+Enter approves with the edits, Esc cancels
- R: Rejects – then 1–4 picks the reason, Esc cancels
- S: Skips to the next item without deciding
- J / K: Next and previous item (ArrowDown and ArrowUp work too)
- F: Shows the agent's note on the next flagged span
- Z: Undoes the last decision (Cmd/Ctrl+Z too)
- Esc: Closes the reason picker, the editor or a note

## Open

The first version leaves out:

- **Plans as numbered steps** (`steps` in the reference). A plan goes into `body` for now.
- **Flags inside a diff.** Flags work in `fields` and `body`. In code, say it in `reason`.
- **Line numbers in diffs.** `inline-diff` shows the change word by word and has none. The caller passes the part around the change.
- **A ref with commands** (`approve()`, `skip()` …), and other orders than by risk, then age.
- **Several items at once.** Every item is decided on its own, on purpose: a bulk "approve all" is the thing this component is meant to prevent.
- **A list that only draws the rows in sight.** 240 rows are fine, thousands are not.
