# AI Answer

Streamed answer with source cards, citation chips that preview their source, copy, regenerate, feedback and follow-ups

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 23 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/ai-answer.tsx` |
| Demo at | `src/gallery/demos/ai-answer.tsx` |
| Kernel | `useWordStream`, `useControllable`, `RichText` |
| Compose from | `button`, `badge`, `message-actions`, `hover-card`, `popover` |
| Reference | `reference/affectui/references/items/ai-answer-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/ai-answer-clean` with a license |

## How to build it

A streamed answer with its sources. RichText renders the small, safe part of Markdown it needs and can run on every token; never put model output through innerHTML. Source cards on top show at most three and a count. A citation chip belongs to the word before it and must not wrap alone. Copy gives clean text with a numbered source list.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A half-arrived **bold** never flashes its asterisks
- [ ] Citations that point at a missing source are left out
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through source cards, citation chips, follow-ups and actions
- Esc: Closes the source preview of the focused chip

## Open

- **No `framed` prop.** Like `response-stream`, the answer has no surface of its own. Put it into a `card` where it stands alone.
- **The preview uses `popover`, not `hover-card`.** A hover card puts its card next to its trigger, which would be a `div` inside the answer's `p`. One popover at the end of the answer serves every chip.
- **Source cards don't pop in one by one**, and pointing at a card doesn't light up its chips. The chip lights up its card.
