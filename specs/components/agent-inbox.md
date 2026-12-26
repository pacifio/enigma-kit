# Agent Inbox

All your background agent tasks in one calm list – live status tags, filter tabs, and rows that unfold to the last steps with Approve, Reject, Retry or Open

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 1 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/agent-inbox.tsx` |
| Demo at | `src/gallery/demos/agent-inbox.tsx` |
| Kernel | `useGlide`, `Fold`, `useNow`, `StatusTag`, `formatDuration`, `useRoving` |
| Compose from | `segmented-control`, `button`, `badge` |
| Reference | `reference/affectui/references/items/agent-inbox-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-inbox-clean` with a license |

## How to build it

The list a person opens every morning: what needs them first, then running, then done. Sort only between visits; while it is open, rows keep their place and changed ones get marked, because a list that reorders under the pointer causes wrong clicks. Opening a row shows the last three steps and the two or three actions that fit its state. An action resolves in place with an undo before the row leaves.

## States to design

- `view`: board, list
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Approve cannot hit the wrong row because the list moved
- [ ] Filter tabs show counts, and an empty tab says what would appear there
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- The board layout from the reference. This one is a list; agent-queue and task-board are the boards.

## Keyboard in the reference

- Tab: Through the layout switch, the cards and the buttons inside an open card
- Enter / Space: Opens or closes a card, presses Approve, Reject, Retry or Open
- Esc: Closes the open card and puts focus back on it
