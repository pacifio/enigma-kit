# Agent Steering

Steer an agent while it works – queue a note for the next step and watch it glide into the plan when the agent picks it up, or interrupt right away

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 17 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/agent-steering.tsx` |
| Demo at | `src/gallery/demos/agent-steering.tsx` |
| Kernel | `useGlide`, `useNow`, `formatClock`, `StatusGlyph` |
| Compose from | `text-area`, `button`, `kbd`, `badge` |
| Reference | `reference/affectui/references/items/agent-steering-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-steering-clean` with a license |

## How to build it

A plan that runs with a field under it. Enter queues a note for the next step, Cmd-Enter interrupts now. A queued note is a row between the plan and the field; when the agent takes it, the same element (same data-glide id) moves into the step it changed. Say when a note will be read. Removing a queued note is one key.

## States to design

- `status`: running, paused, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A note is never lost between queue and step
- [ ] The two ways to send are labelled, not only key hints
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↵: Queues the note for the next step
- ⌘ / ↵: Applies the note to the active step right away (Ctrl ↵ on Windows)
- Shift / ↵: New line in the note
- Esc: Clears the field
- Tab: Moves to Pause, the queued notes' Now and ✕ buttons and the send button

## Open

- **An interrupting note** written in the field appears in its step without gliding there: it has no id before the caller gives it one.
- **A note taken out of the queue by the app itself**, without `onRemove`, stays as "On its way", because the card can't tell that from a lost one. Notes are only dropped through `onRemove`.
- **The step `failed`** is drawn, but there is no retry here; that belongs to agent-plan.
