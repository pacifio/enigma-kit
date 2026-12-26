# Live Session

Work with a team of agents while they work – their conversation in the middle, the team's plan ticking off beside it and the shared context under it

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 170 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/live-session.tsx` |
| Demo at | `src/gallery/demos/live-session.tsx` |
| Kernel | `useSize`, `useControllable`, `useFollow` |
| Compose from | `collaboration-stream`, `agent-steering`, `context-window`, `segmented-control`, `resizable` |
| Reference | `reference/affectui/references/items/live-session-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/live-session-clean` with a license |

## How to build it

Watching and joining a team of agents: conversation in the middle, plan beside it, shared context below. All three read one Run. Selecting an agent filters the conversation and the plan together, so hold that selection here and pass it down. On a phone the three become tabs.

## States to design

- `status`: running, paused, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A selected agent is selected everywhere
- [ ] Sending a message works while everything streams
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the agent tabs, the messages, the composer and the context – each shows an accent focus ring; clicking into the composer shows none
- ← / →: In the agent tabs, moves between agents – Home and End jump to the ends
- ↑ / ↓: Moves between messages; Enter opens a message's details
- Esc: Lets go of the picked message or agent – the plan shows every step again
- @: In the composer, opens the agents to name – ↑ ↓ and Enter pick one
- Enter: Sends; Shift + Enter makes a new line

## Needs these first

- [Collaboration Stream](../components/collaboration-stream.md)
- [Agent Steering](../components/agent-steering.md)
- [Context Window](../components/context-window.md)

## Open

- **Who a step belongs to.** AgentSteering has no field for it, so the name stands in front of the step ("Coder: Round once"). A mark per step would be quieter.
- **The conversation dims, the plan filters.** CollaborationStream keeps the other messages, faded, so that an answer keeps its question. A message to everyone fades too, although the chosen agent read it. That is decided in the stream.
- **The plan's own field.** AgentSteering always draws it. Without `onQueue` this block hides it with CSS, because two fields to write in are one too many.
- **Interrupting a step** (`onInterrupt`) and controlled drafts are not passed through.
- **Sizes of the panes** aren't remembered. ResizablePanelGroup reports them (`onLayout`), the block doesn't hand them on yet.
