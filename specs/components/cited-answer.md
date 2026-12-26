# Cited Answer

An AI answer wired to its sources – point at a citation to light up its sentence and source, click to unfold the quoted passage with the matching words marked

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 54 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/cited-answer.tsx` |
| Demo at | `src/gallery/demos/cited-answer.tsx` |
| Kernel | `useRoving`, `Fold`, `useControllable` |
| Compose from | `hover-card`, `button`, `badge` |
| Reference | `reference/affectui/references/items/cited-answer-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/cited-answer-clean` with a license |

## How to build it

An answer whose sentences are tied to sources. Pointing at a marker lights its sentence and its source; a click unfolds the quoted passage with the matching words marked. Because segments carry their source ids, no text matching is needed for the answer itself. Sentences without a source stay unmarked, which is honest.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] From a source you can jump to every sentence that uses it
- [ ] Keyboard users get the same preview
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the citation markers in reading order, the source chips and "+N", the preview's buttons and the action
- Enter / Space: Opens or closes the preview of a marker or chip
- ← / → / Home / End: Move between the source chips and "+N"
- Esc: Closes the preview and puts focus on its chip

## Open

- No `hover-card`: the passage unfolds below the sources instead of floating over the answer, so the sentence and its proof can be read together and the keyboard gets the same thing. Pointing only lights up. A card on hover is what ai-answer has.
- "+N" counts sources (`limit`), it doesn't measure the line. On a narrow card the chips wrap.
- Shared words are compared as they are written. "Rounding" doesn't mark "rounded"; pass `highlight` where it matters.
- Sentences are plain text. Bold, lists and code are ai-answer's.
