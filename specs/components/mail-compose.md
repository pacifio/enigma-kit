# Mail Compose

An email an agent writes for you while you watch – {variables} as softly tinted pills, links with their logo and recipients picked from your contacts, ready to edit and send

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 56 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/mail-compose.tsx` |
| Demo at | `src/gallery/demos/mail-compose.tsx` |
| Kernel | `useWordStream`, `useControllable` |
| Compose from | `text-field`, `tag-input`, `button`, `popover`, `avatar` |
| Reference | `reference/affectui/references/items/mail-compose-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/mail-compose-clean` with a license |

## How to build it

An email the agent writes while you watch. Variables are pills inside editable text: use a contenteditable with non-editable spans and serialize back to {name} on every change, with tests for typing next to, over and between pills. Typing stops the agent at once. Recipients come from contacts with a check on the address. Sending is a promise with an undo window.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Backspace next to a pill removes it as one unit
- [ ] The plain text sent equals what is on screen
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Links with a logo, attachments, the model picker, a prompt for the draft and Discard are left out. The text is plain text, and `onDraft` asks for a new draft without words. ⌘Z brings back what stood there.
- A pill shows its braces. That way what is on screen, what is copied and what is sent are the same characters.
- Holding the mail back during the undo window is the app's job (`onSend`, then `onUndo`). If the page is closed meanwhile, a mail held here would be lost.
- Editing goes through `beforeinput` and is tried in Chrome only, composing included. Safari, Firefox and real phones are not tried yet. Text can't be dragged within the field.
- Recipients are shown as addresses, not as names, because `tag-input` has one string per chip. There is no Cc or Bcc.
