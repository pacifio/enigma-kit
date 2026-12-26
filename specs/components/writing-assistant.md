# Writing Assistant

AI chat card with a soft gradient glow, suggestions, streaming replies and live voice dictation

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 103 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/writing-assistant.tsx` |
| Demo at | `src/gallery/demos/writing-assistant.tsx` |
| Kernel | `useWordStream`, `useControllable`, `RichText`, `useFollow` |
| Compose from | `text-area`, `button`, `badge`, `spinner` |
| Reference | `reference/affectui/references/items/writing-assistant-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/writing-assistant-clean` with a license |

## How to build it

A small chat card for drafting with suggestions and dictation. Dictation uses the browser's speech API where it exists and hides the button where it doesn't; interim words are gray, final ones ink. The glow behind the card is one blurred gradient, painted once and moved with transforms.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Without speech support nothing looks broken
- [ ] Dictated text can be edited before sending
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter: Sends what's in the prompt field
- Shift / Enter: Starts a new line – the field grows up to four lines, then scrolls
- Tab: Moves through the suggestions, the field, the mic, Send and New chat

## Open

- **Gray words stand above the field, not in it.** A text field can't show two colours. An overlay that imitates one breaks with every wrap, and a guess inside the field would be edited while it still changes. Certain words go into the field in ink.
- **Only tried with a stand-in for the browser's recognizer.** The adapter for the Web Speech API is tested against a fake one; a real microphone needs a person.
- **No versions of an answer, and no thumbs.** ai-answer and response-stream have those. This one stays small.
