# Agent Time Split

Where an agent's time went – working, tool calls, waiting on you and idle – as a strip of thin ticks under the total, with every part's time and share below

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 47 of 174, wave 2 |
| Size | S |
| Build at | `src/components/ui/agent-time-split.tsx` |
| Demo at | `src/gallery/demos/agent-time-split.tsx` |
| Kernel | `unionLength`, `formatDuration`, `formatPercent`, `allot` |
| Compose from | `card` |
| Reference | `reference/affectui/references/items/agent-time-split-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-time-split-clean` with a license |

## How to build it

Where the time went, as a strip of ticks under one big number. Turn intervals into shares with unionLength so parallel tool calls are not counted twice. Hand out ticks with allot: every part with any time gets at least one and the total always matches. Each part repeats below with its time and share.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Shares add up to 100% as printed
- [ ] Parallel calls don't inflate the total
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the parts – each one keeps its ticks while the rest steps back – and on to Open
