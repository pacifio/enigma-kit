# Command Menu

Search and run anything from one field – tool actions with logos and ⌘1–⌘5, everyday commands with icons

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 31 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/command-menu.tsx` |
| Demo at | `src/gallery/demos/command-menu.tsx` |
| Kernel | `useRoving`, `useControllable`, `Announce` |
| Compose from | `dialog`, `kbd`, `text-field`, `badge` |
| Reference | `reference/affectui/references/items/command-menu-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/command-menu-clean` with a license |

## How to build it

Everything from one field. Rank by match quality, then by how often and how recently a command was used. Group only when nothing is typed. Commands can open a second page (pick a project); Backspace in an empty field goes back. Loading results never move the selected row.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Opens within a frame, with 1,000 commands
- [ ] Closing gives the focus back to where it was
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Move row by row through all sections
- ↵: Run the highlighted command
- Tab: Jump to the next section (Shift Tab goes back)
- ⌘ / 1–5: Run a suggestion straight away (Ctrl on Windows)
- Esc: Clear the field, then close
- ⌘ / K: Focus the field from anywhere

## Open

- "Within a frame" was measured on one fast machine: 7 to 9 ms from the key to the finished layout with 1,008 commands in a production build. In development mode it is about 35 ms. No test guards the time, only the number of rows that are drawn.
- Recent and frequent commands come from `usage`, which the app has to store.
- The dialog's title bar is hidden through the class names of `dialog-clean.tsx`. A `hideTitle` prop there would be cleaner.
- Tab jumps between sections in the dialog only. In the inline version it leaves the menu, as everywhere on a page.
- No "just ran" line after a command, as the reference has it. A toast from the app does that.
