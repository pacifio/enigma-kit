# Comments Panel

Comment feed with filters, runnable /edit commands, resolve and a composer

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 71 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/comments-panel.tsx` |
| Demo at | `src/gallery/demos/comments-panel.tsx` |
| Kernel | `formatAgo`, `useGlide`, `useControllable` |
| Compose from | `avatar`, `segmented-control`, `text-area`, `button`, `badge`, `comment-thread` |
| Reference | `reference/affectui/references/items/comments-panel-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/comments-panel-clean` with a license |

## How to build it

A feed of comments with filters and resolve. A comment that starts with a command (/edit …) gets a Run button and shows running, done or failed in the same line. Resolved ones leave the default filter but not the data. The composer stays at the bottom and mentions open a short list.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Resolving shows undo before it disappears
- [ ] A failed command can be run again from its comment
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move through tabs, sort, comments and the composer
- Enter: Send the comment in the composer

## Open

- **`comment-thread` and `text-area` aren't used.** The thread brings its own frame and composer; writing is done by `chat-composer`, which already has the lists for @ and /.
- **No sorting and no replies.** The order is the one things were said in, with the composer under the newest. The reference has a menu for the order.
- **A resolved comment stays about six seconds after the last click, and longer while the pointer or the focus is in the list.** After that it is found under Resolved, with Reopen.
- **A command that was done has no Run any more.** Only a failed one can be run again.
