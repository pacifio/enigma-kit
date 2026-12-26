# Agent Island

What an agent is doing right now as a small pill that changes shape with every step and opens into a panel with the last steps, Pause and Stop

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 68 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/agent-island.tsx` |
| Demo at | `src/gallery/demos/agent-island.tsx` |
| Kernel | `useControllable`, `formatClock`, `AgentMark`, `StatusGlyph` |
| Compose from | `button` |
| Reference | `reference/affectui/references/items/agent-island-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-island-clean` with a license |

## How to build it

A pill that is always one line: mark, what it does now, time. Its width follows the text; measure the new label off-screen and animate width once per change, at most every 400ms, because steps can come fast. Open, it lists the last steps with Pause and Stop. Keep it out of the page's flow and let the caller decide where it floats.

## States to design

- `status`: idle, working, paused, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Ten steps a second still read calmly
- [ ] Stop asks nothing but offers Resume for a few seconds
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Steps have no kind, so there is one glyph per state instead of one per tool.
- The panel shows the last three steps and doesn't scroll. The whole run belongs in a log.
- Resume after Stop is offered in the panel, not in the shut pill.
- Not tried by hand: touch, high contrast, a screen reader.
