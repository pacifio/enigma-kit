# Agent Group

A lead agent and its subagents as a small pill of logos that unfolds into the group – what each one was handed, who is at work and the last message between them

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 67 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/agent-group.tsx` |
| Demo at | `src/gallery/demos/agent-group.tsx` |
| Kernel | `useControllable`, `Fold`, `AgentMark`, `StatusGlyph` |
| Compose from | `avatar`, `badge` |
| Reference | `reference/affectui/references/items/agent-group-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-group-clean` with a license |

## How to build it

A pill of overlapping logos that opens into a small roster. Build it as one element whose size changes, with the logos as shared elements gliding to their rows via useGlide; two crossfading panels never look like one thing. Folded, it still says how many are at work.

## States to design

- `state`: queued, working, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Opening moves the logos, it does not redraw them
- [ ] Focus lands on the pill again when it folds
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- When it folds, the texts go at once while the shape still shrinks. Only the logos travel.
- `Fold` isn't used: it changes a height, and here the width changes as well (`useMorph`).
- Opened, it needs its 340px in the page. Floating over the page is up to whoever places it.
- Not tried by hand: touch, high contrast, a screen reader.
