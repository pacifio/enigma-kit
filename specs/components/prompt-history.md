# Prompt History

A chat's prompts on a rail like git – edit any of them and a new version branches out right there, while the one you left fades back but stays

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 39 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/prompt-history.tsx` |
| Demo at | `src/gallery/demos/prompt-history.tsx` |
| Kernel | `assignLanes`, `StatusGlyph`, `formatCost`, `AgentMark` |
| Compose from | `text-area`, `button`, `badge` |
| Reference | `reference/affectui/references/items/prompt-history-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/prompt-history-clean` with a license |

## How to build it

A chat's prompts on a rail. Editing one opens a new version from its parent and moves `head` there; the version you left stays, paler, with Open. Same lane rule as checkpoints. The edit box opens in the row and Escape brings the text back. Files an answer changed are chips on its row.

## States to design

- `status`: writing, done, failed, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Editing never overwrites the old branch
- [ ] Which version you are in is stated, not only colored
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Moves between the prompts
- Home / End: Jumps to the first or the last prompt
- Enter / Space: Edits the focused prompt in place – or opens a version you left
- Enter: In the edit box: sends the prompt as a new version
- Esc: Closes the edit box and returns to the prompt

## Open

- **The other versions of one prompt side by side.** Only the rail shows them, there is no comparison of texts or answers.
- **Icons per file type.** The chip shows the name and keeps its ending in sight. The reference has a logo per type.
