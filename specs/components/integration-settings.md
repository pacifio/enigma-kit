# Integration Settings

Settings card for a connected service – on/off switch, API key, validated site address, time zone and a save bar

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 112 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/integration-settings.tsx` |
| Demo at | `src/gallery/demos/integration-settings.tsx` |
| Kernel | `useControllable`, `Fold` |
| Compose from | `switch`, `text-field`, `select`, `button`, `card`, `badge` |
| Reference | `reference/affectui/references/items/integration-settings-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/integration-settings-clean` with a license |

## How to build it

The settings of one connected service: on or off, key, address, time zone. A saved key shows its last four characters and can be replaced, never read back. The save bar appears when something changed and names what. Test connection answers in words. Turning it off says what stops working.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Leaving with unsaved changes asks
- [ ] The key never reaches the DOM after saving
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Space: Toggle the switch
- Tab: Move through the key actions, the address and the time zone
- Escape: Close the time zone picker

## Open

- **The time zone uses the combobox, not the select.** There are more than 400 zones; nobody scrolls through those.
- **"Leaving asks" needs one line from the app.** Closing the tab asks by itself. Inside the app the router has to call `ref.leave()` first, the card can't know about routes.
- **No key is made here.** The reference creates one; here a person pastes it. A key that is shown once belongs into its own dialog.
