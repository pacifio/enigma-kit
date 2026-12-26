# Running Now

A live status of background agent tasks for a header or sidebar – one quiet pill that opens into the tasks with their steps, Pause and Resume, and Open on the ones waiting for you

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 9 of 174, wave 1 |
| Size | S |
| Build at | `src/components/ui/running-now.tsx` |
| Demo at | `src/gallery/demos/running-now.tsx` |
| Kernel | `StatusGlyph`, `useControllable`, `plural` |
| Compose from | `popover`, `button`, `badge` |
| Reference | `reference/affectui/references/items/running-now-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/running-now-clean` with a license |

## How to build it

A pill for the header: "3 running" or "1 needs you", opening into the short list. What needs you wins the label. Rows keep their order while open. The ring shows steps done of total. It is the smallest entry point to agent-inbox and uses the same data.

## States to design

- `state`: running, paused, needs-you, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] With nothing running it goes quiet or hides, as configured
- [ ] Pause and resume act on the row without closing the list
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter / Space: On the trigger: opens the list and moves to the first task, or closes it
- ↓ / ↑: On the trigger: opens the list and moves to the first or the last task
- ↑ / ↓ / Home / End: Moves between the tasks – from a row or from its button
- Tab: From a task to its Pause, Resume or Open button, then on to the next task
- Esc: Closes the list and puts focus back on the trigger

## Open

- The list shows no clock. The ring says how far a task is; how long it runs is in agent-inbox and agent-monitor.
- A step that changes is replaced at once, without the crossfade the reference describes.
- Tab goes from a task to its button and then on to the footer; the arrows move between tasks. The reference lets Tab walk through all of them, the kit's rule is one tab stop per list.
