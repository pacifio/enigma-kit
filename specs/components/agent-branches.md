# Agent Branches

One agent run that forks into sub-agents and joins back, drawn like a git graph – lanes curve out in their own colour, work runs in parallel, the lead waits at the join

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 75 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-branches.tsx` |
| Demo at | `src/gallery/demos/agent-branches.tsx` |
| Kernel | `linear`, `axisSpan`, `packRows`, `elbow`, `useNow` |
| Compose from | `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/agent-branches-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-branches-clean` with a license |

## How to build it

A time axis whose rows are agents, with fork and join drawn as curves between rows. The lead's row shows a hollow stretch while it waits for its children, which is the point of the picture. Keep playback separate from drawing: the component takes `now`, and a small wrapper owns the replay clock. Token fill per agent belongs in a footer list, not on the bars.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Paused at any `now`, the picture is a pure function of the data
- [ ] A child that outlives its parent still joins visibly
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Lines are gray, and blue while a branch is at work or chosen, not in a color per agent: in this kit color means a state, and the lead's blue would read as "running". The agent's mark carries its color.
- No window that slides with the clock and no run that repeats by itself. The whole run is on the axis, and `AgentBranchesReplay` plays it once, on a click.
- No answers in the card of a step that needs a person. `onOpen` leads to wherever they are given.
