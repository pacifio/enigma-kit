# Decision Loop

How an AI decision becomes an action – the event, the model's typed choice and score, plain-code rules that tick or cross, then the action or a person, and back to learn

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 130 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/decision-loop.tsx` |
| Demo at | `src/gallery/demos/decision-loop.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `loopBack`, `Wire`, `formatPercent` |
| Compose from | `card`, `badge`, `number-input` |
| Reference | `reference/affectui/references/items/decision-loop-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/decision-loop-clean` with a license |

## How to build it

Event, model, rules, action or person, and the loop back into learning. The rules are plain code: show the expression next to its tick or cross. Play one event at a time with a small reducer (arrive, decide, check, route, done) and let a person step it. The first failing rule decides; later ones stay unchecked, not crossed.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Stepping by hand reaches the same end as autoplay
- [ ] The rule that stopped it is named at the exit
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No step back, only forward. An event starts over when its turn comes again.
- Each action lists its score in the model card, but not how often it was taken (`count` in the reference).
