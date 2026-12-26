# Chat Composer

Prompt composer with model picker, voice input, app connections and approval request

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 33 of 174, wave 1 |
| Size | XL |
| Build at | `src/components/ui/chat-composer.tsx` |
| Demo at | `src/gallery/demos/chat-composer.tsx` |
| Kernel | `useControllable`, `useRoving` |
| Compose from | `text-area`, `button`, `icon-button`, `dropdown-menu`, `select`, `badge`, `popover`, `kbd` |
| Reference | `reference/affectui/references/items/chat-composer-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/chat-composer-clean` with a license |

## How to build it

The field an AI product lives in. Grows to about eight lines, then scrolls. Enter sends, Shift-Enter breaks the line, and Enter during IME composition does neither. Attachments, mode and model sit in one row; what doesn't fit moves into the plus menu in a fixed order. Drafts survive a reload. Keep the send button in one place in every state.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Composing Japanese or Bangla never sends early
- [ ] Pasting an image attaches it, pasting text keeps line breaks
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter: Send the message
- Shift + Enter: New line
- Enter / Space / ↓: Open the menu of the focused button – plus, approval, model, folder or apps
- ↑ / ↓: Move through an open menu
- Home / End: Jump to the first or last entry of a menu
- Enter / Space: Pick the highlighted entry (in a menu); in the apps menu it connects or disconnects the app
- Esc: Close a menu and return to its button, or discard a recording
- Tab: Close a menu and move on from its button

## Open

This is a first version. Left out:

- **Voice input.** It needs a microphone, a level meter and its own states. `voice-session` covers part of it; a button for it fits into `tools`.
- **Connected apps, folders and approval requests** from the reference. Tools and modes are the hooks for them, and `approval-card` goes above the composer.
- **A queue.** While an answer runs, the next message waits in the field and is not sent by itself. `agent-queue` is the place for more than one.
- **References as chips in the text.** They are plain words, and `references` in the message says which ones are still there. Chips inside text need a rich text editor.
- **Undo after picking a reference** goes back to before the pick only in part, since the text is set from outside.
- **Long pasted text** stays text. The reference's idea to turn it into a file is up to `onAttach`.
- **Dropped and pasted files aren't checked against `accept`.** Only the file dialog does that.
- **Enter on phones** sends, as the spec says. There is no Shift there, so a line break needs a paste.
- **Real input methods.** Tested with Chrome's own composition events and with key code 229 for Safari, not by hand with a Japanese or Bangla keyboard, and not in Safari itself.
- **`useRoving`** isn't used: the focus stays in the text, and the highlighted row follows `aria-activedescendant`.
