# Response Stream

One agent answer through every state – words streaming in, stopped and continued from the exact word, failed and retried from there, done – with steer and queued messages

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 6 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/response-stream.tsx` |
| Demo at | `src/gallery/demos/response-stream.tsx` |
| Kernel | `useWordStream`, `StatusGlyph`, `AgentMark`, `formatDuration`, `formatCount`, `RichText` |
| Compose from | `button`, `badge`, `code-block`, `kbd` |
| Reference | `reference/affectui/references/items/response-stream-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/response-stream-clean` with a license |

## How to build it

One answer through all of its states: streaming, stopped, failed, done. Text is an append-only string; words appear at a steady pace. Stop keeps every word shown, Continue goes on from there. An open code fence renders as a code block from its first line, not when it closes. Footer and message keep one height across states. The live region says "Answer ready" once, never the words.

## States to design

- `status`: streaming, stopped, failed, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Stop and Continue neither repeat nor drop a word
- [ ] Selecting text works while it streams
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Steering chips and the divider where a note changed the answer. They belong to run-controls and agent-steering.

## Keyboard in the reference

- Esc: Stop the answer while it streams
- Tab: Move through the footer actions and the chips' remove buttons
- Enter / Space: Press Continue, Retry, Dismiss, Copy or Regenerate
