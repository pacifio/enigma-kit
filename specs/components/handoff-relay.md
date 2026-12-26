# Handoff Relay

One task passed from agent to agent like a baton, played back live – every agent a tile with its pixel mark that fills in as the baton travels, and a log of the run

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 152 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/handoff-relay.tsx` |
| Demo at | `src/gallery/demos/handoff-relay.tsx` |
| Kernel | `useNow`, `formatDuration`, `AgentMark`, `StatusGlyph` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/handoff-relay-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/handoff-relay-clean` with a license |

## How to build it

One task passed along a row of agents. A tile fills with color while its agent holds the task; the line to the next fills at the handover. Drive it from a time value so a live run and a replay use the same code. The log under it shows the last few steps and keeps its height.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Scrubbing backwards gives the same picture as playing forward
- [ ] The holder is named in text
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the agents (one stop), the log, Restart and Pause / Resume / Replay
- ArrowLeft / ArrowRight: Walks the agents; Home and End jump to the first and the last
- Enter / Space: On an agent: opens its card, with the focus on Close; Jump to goes to the moment it got the baton
- Esc: Closes the card and goes back to its agent

## Open

- **One task.** Work that runs at the same time in two agents needs another picture, such as `agent-tree`.
- **The card's button** says where it goes ("Go to 0:31") and goes to the first time the agent got the task, not to the later ones.
- **The log** shows the last five steps and can't be scrolled back. In a replay the slider does that; live, earlier steps are out of reach.
- **Handoffs on the picture** lie on one line. One that goes back fills it from the other end and is not drawn as an arc.
