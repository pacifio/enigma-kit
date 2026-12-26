# Prompt Library

Saved prompt templates with variables – type straight into the sentence, watch the finished prompt assemble below, and use it once every variable is filled

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 113 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/prompt-library.tsx` |
| Demo at | `src/gallery/demos/prompt-library.tsx` |
| Kernel | `useControllable`, `useRoving` |
| Compose from | `text-field`, `button`, `badge`, `kbd`, `scroll-area` |
| Reference | `reference/affectui/references/items/prompt-library-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/prompt-library-clean` with a license |

## How to build it

Prompts with variables you fill in the sentence itself. Parse {name} into inline inputs that grow with their text and share a value when a name appears twice. The finished prompt assembles below. Use stays disabled while something is empty and Tab leads to it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The preview equals what is sent, character by character
- [ ] A literal brace can be written
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↓: From the search field into the list
- ↑ / ↓ / Home / End: Move through the list – the template opens as you go
- Esc: Clears the search
- Tab: Through the variable fields, then Copy and Use
- Enter: In a variable field: jumps to the next empty one, or uses the prompt once all are filled

## Open

- **`scroll-area` and `kbd` aren't used.** The list and the preview scroll natively, like the other listboxes here.
- **No token estimate.** Four characters per token is a guess that is off by a factor of two outside English.
- **Prompts can't be written or changed here.** The card only fills them in.
