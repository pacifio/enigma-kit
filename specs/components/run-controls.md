# Run Controls

Every control a running agent needs, in one composer – stop it, resume from the word it stopped at, retry, steer it mid-answer or queue what's next, with Chat or Act

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 25 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/run-controls.tsx` |
| Demo at | `src/gallery/demos/run-controls.tsx` |
| Kernel | `useControllable`, `useWordStream`, `formatClock`, `StatusGlyph` |
| Compose from | `text-area`, `button`, `kbd`, `segmented-control`, `dropdown-menu`, `badge` |
| Reference | `reference/affectui/references/items/run-controls-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/run-controls-clean` with a license |

## How to build it

The composer of a running agent. One primary button that changes with the state: Send, Stop, Resume. While it runs, Enter steers and Alt-Enter queues, and the field's hint says so. Queued messages sit above it with a remove button. The permission level is part of the composer and Full access is unmistakable. Write the states as a table first, with what each key does in each.

## States to design

- `status`: idle, running, stopped, error, done
- `mode / defaultMode / onModeChange`: chat, act
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] No state has two buttons that both look primary
- [ ] A queued message can be edited before it is sent
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter: Send – or, while the agent works, steer it now
- ⌥ / Enter: While the agent works: queue the message for after
- Shift / Enter: New line
- Esc: Stop the run (closes the permission menu first)
- ← / →: Switch between Chat and Act
- ↑ / ↓ / Home / End: Move through the permission menu

## Open

- **`failed`, not `error`**, as in `RunStatus` and `response-stream`. `took` is in ms like every duration in the kit.
- **While it runs the main button stays Stop, also with text in the field.** Steer and Queue are two quiet buttons next to it that carry their keys, which is the hint for the keys and the way for a finger.
- **Without a prompt there is no run area** instead of a quiet start, so the composer can sit under a thread of your own.
- **Queued messages can't be reordered.** Edit and remove cover the spec; a drag needs a keyboard way of its own.
