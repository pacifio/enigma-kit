# Run Inspector

One agent run on one screen – who started whom as a live tree, every agent's calls as small bars on its card, and a click opens a call with its error right under it

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 174 of 174, wave 5 |
| Size | XL |
| Build at | `src/blocks/run-inspector.tsx` |
| Demo at | `src/gallery/demos/run-inspector.tsx` |
| Kernel | `nestSpans`, `layoutTree`, `rollup`, `linear`, `useControllable` |
| Compose from | `agent-tree`, `trace-waterfall`, `badge`, `code-block`, `card` |
| Reference | `reference/affectui/references/items/run-inspector-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/run-inspector-clean` with a license |

## How to build it

One run on one screen. Cards of the tree carry a small strip of their calls; a click opens a call right under its row with input, output and error. The totals on top follow the selection. A supervising agent sits beside the tree on a dashed line, since it is not part of it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Opening an error takes at most two clicks from the page's top
- [ ] Totals say whether they are for the run or the selection
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the agent cards and, on each card, its call rows – every stop shows a focus ring
- Enter / Space: On a card, picks the agent (again lets it go); on a call row, opens or closes the call under it
- Esc: On an open call's row, closes it

## Needs these first

- [Agent Tree](../components/agent-tree.md)
- [Trace Waterfall](../components/trace-waterfall.md)

## Open

A first version. Left out, and why:

- **Calls on a card are bars, not rows.** A card is 212px wide, too narrow for input and output. A bar or the red line on the card opens the call in the list below, right under its row. On a phone that is a jump down the page, with no way back up but scrolling.
- **The bars can't be reached with Tab.** AgentTree has one tab stop with arrow keys between cards. The same calls are rows in the list, and "Show the error" is at the top.
- **Hundreds of steps** start with the agents folded. The list itself is not windowed, so an agent with a thousand calls draws a thousand rows. TraceWaterfall needs a limit.
- **An agent that was started twice** shows its first job on its card, because `buildAgentTree` takes the first agent span. The list below has both.
- **Answering a question** (Approve, Reject) is not on this page. A waiting agent is marked, no more.
- **On a phone the parts lie under each other** and are not tabs. They answer one question together, and a tab would hide the totals from the calls.
- **Comparing two runs, playing a run again, exporting it** are not part of it.
