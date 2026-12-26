# Approval Card

An agent asks before it acts – risk badge, preview, Approve and Deny with shortcuts, a pausing countdown, and a smooth morph into a resolved row

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Asking a person](../../docs/engines/ask.md) |
| Order | 5 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/approval-card.tsx` |
| Demo at | `src/gallery/demos/approval-card.tsx` |
| Kernel | `useControllable`, `useNow`, `formatClock`, `Announce` |
| Compose from | `card`, `badge`, `button`, `checkbox`, `kbd` |
| Reference | `reference/affectui/references/items/approval-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/approval-card-clean` with a license |

## How to build it

The component everything else leans on. Title says what will happen, the preview says exactly to what, the badge says how bad it could be. Approve is never focused by default for high risk. The handler may return a promise: lock the card, spin, and go back to pending with the reason if it fails. A countdown pauses while the pointer or focus is on the card, and running out counts as no. After the decision the card becomes one line that stays in the thread. Shipped as a worked example.

## States to design

- `risk`: low, medium, high
- `status`: pending, approved, denied
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Double-clicking Approve sends one decision
- [ ] Expired, denied and failed are three different texts
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ⌘ / Enter: Approve while focus is anywhere in the card (Ctrl+Enter on Windows and Linux)
- Escape: Deny while focus is in the card
- Tab: Moves through the checkbox, Edit, Deny and Approve
