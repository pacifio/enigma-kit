# Agent Consensus

Several agents answer the same question and you see where they agree – their lines swing over as they change their minds, and whoever still disagrees says why

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 125 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/agent-consensus.tsx` |
| Demo at | `src/gallery/demos/agent-consensus.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `useGlide` |
| Compose from | `badge`, `avatar` |
| Reference | `reference/affectui/references/items/agent-consensus-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-consensus-clean` with a license |

## How to build it

Two columns: agents left, answers right, one wire per vote. A changed vote moves the wire's end, so animate the path from old to new target instead of fading one out and another in. Sort nothing while the debate runs; people track positions. Dissent is content: whoever disagrees gets a line with the reason under their name, and that is the only text that appears late.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Quorum reached is stated in words, with the count
- [ ] No row moves while votes change
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Nothing to focus – the board is read, not operated; put actions like Accept next to it

## Open

- A long reason is cut after two lines, or a changed mind would move the rows. The whole text is only in the `title`, which touch and keyboard don't reach.
