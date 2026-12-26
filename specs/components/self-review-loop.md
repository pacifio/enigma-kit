# Self-Review Loop

An agent that critiques and rewrites its own work until it passes – every round a turn of a spiral winding in, the score rising in the middle

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 153 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/self-review-loop.tsx` |
| Demo at | `src/gallery/demos/self-review-loop.tsx` |
| Kernel | `smoothPath`, `useRoving`, `StatusGlyph` |
| Compose from | `badge`, `tooltip` |
| Reference | `reference/affectui/references/items/self-review-loop-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/self-review-loop-clean` with a license |

## How to build it

An agent that writes, criticizes and rewrites until it passes. Rounds are turns of a spiral towards the middle, where the score sits. The spiral is decoration; the list of rounds with critique and score is the content and works without it. Mark the pass mark on the scale. Stop at the maximum and say so.

## States to design

- `phase`: writing, reviewing, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Failing after the last round reads differently from passing
- [ ] The list alone tells the whole story
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Nothing to focus – the loop is read, not operated; put actions like Approve next to it

## Open

- **Nothing to walk through.** `useRoving` is not used: the loop is read, not operated, as in the reference. Only "Show all" and "earlier rounds" can be focused.
- **`smoothPath`** only draws curves that go from left to right. The spiral is made of half circles instead.
- **More than 12 rounds:** the spiral shows the newest 12, the list has all of them.
- **The two versions of a text side by side.** A round says what changed; the text itself is not shown.
