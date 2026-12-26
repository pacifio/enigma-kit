# Handoff Request

A conversation your agents handed to a person – who is waiting and for how long, the agents that tried, and one button to take it over and hand it back

| | |
| --- | --- |
| Family | [Asking a person](../../docs/engines/ask.md) |
| Order | 19 of 174, wave 1 |
| Size | S |
| Build at | `src/components/ui/handoff-request.tsx` |
| Demo at | `src/gallery/demos/handoff-request.tsx` |
| Kernel | `useNow`, `formatDuration`, `useControllable`, `AgentMark` |
| Compose from | `card`, `button`, `badge` |
| Reference | `reference/affectui/references/items/handoff-request-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/handoff-request-clean` with a license |

## How to build it

A customer is waiting and the agents gave up: who, for how long, which agents tried, one button. The clock turns amber when the wait passes your target. Taking over may take a second (a promise), and then the same card becomes the way to hand it back with a note.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Two people taking over at once: the second sees who has it
- [ ] The wait is in words for screen readers, not a ticking number
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No logos for model makers. Agents show their pixel mark, the kit's one identity for agents.
- The waiting clock can't be paused, for example outside of opening hours. Give a later `waitingSince` instead.
