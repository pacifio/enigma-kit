# Computer Use

An agent working in a browser while you watch – its cursor glides from field to field, the step it is on shimmers below, and Take over hands you the screen

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 69 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/computer-use.tsx` |
| Demo at | `src/gallery/demos/computer-use.tsx` |
| Kernel | `StatusGlyph`, `AgentMark`, `prefersReducedMotion` |
| Compose from | `button`, `badge` |
| Reference | `reference/affectui/references/items/computer-use-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/computer-use-clean` with a license |

## How to build it

A live view of a browser with the agent's pointer on it. The page is a slot (video, canvas, iframe or image); the pointer sits on top in percent of the page, moved by transform. Under it, one line for the current step. Take over is always visible and works at once, before the backend confirms. While a person drives, the frame says so in words and the agent's pointer fades.

## States to design

- `status`: running, done, failed
- `control`: agent, you
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Take over responds within a frame
- [ ] The step line is text, so it works without the picture
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No model name in the head, only the agent and the address.
- After Hand back the agent has to look at the page again. The component can only say who has it.
- The pointer goes in a straight line and always takes the same time, near or far.
- Tried with a page in HTML only, not with a video, a canvas or an iframe.
- Not tried by hand: touch, high contrast, a screen reader.
