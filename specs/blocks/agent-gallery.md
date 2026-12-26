# Agent Gallery

Slim gradient panels with one open product screen in the middle – pick a panel and it glides open

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 156 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/agent-gallery.tsx` |
| Demo at | `src/gallery/demos/agent-gallery.tsx` |
| Kernel | `useRoving`, `useGlide`, `prefersReducedMotion` |
| Compose from | `button`, `badge` |
| Reference | `reference/affectui/references/items/agent-gallery-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-gallery-clean` with a license |

## How to build it

A marketing section: a row of slim panels, one open. Animate flex-grow or a grid template, not width in pixels, and keep the open content mounted at its final width so text doesn't rewrap during the motion. It is a tablist on a desktop and a vertical accordion on a phone.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Text never rewraps while a panel opens
- [ ] It works as a plain list without JavaScript motion
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ← / →: With focus in the panels, opens the previous or next one
- Tab: Moves through the side panels and the arrow buttons – each shows an accent focus ring

## Open

- No arrow buttons beside the row: every panel is in sight and can be picked, and ←/→ work on the panels.
- `useGlide` and `prefersReducedMotion` aren't used. The motion is CSS alone, so it also stops there.
- With more panels than fit (an open one needs 440px), it becomes the folding list on a desktop too.
- On a phone, opening a panel shuts the one above it, and the page moves up by its height. Nothing scrolls the picked one back into sight.
- On a server the width isn't known, so a phone gets the upright drawing until the script runs.
