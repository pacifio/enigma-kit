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

### Version 2

- **Each agent has its color**, in its steps, its line, its fork and join and its context bar. Three things keep theirs whoever it is: a failed step is red, one that needs a person is orange and hatched, now is blue.
- **A step is a block with its name in it.** At work it is stronger and ends in an edge at now. While an agent waits there is no block, only its dashed line with "Waited for Scout" on it.
- **Names stand where a branch begins**, not in a column. A line that has become free is used again by a later branch (`branchSlots`), so the card is as tall as the most agents at once. The lines are given out over the whole run, so nobody moves while it plays.
- **Branches that leave together** grow downward out of one ring, one shortly after the other, with a glowing light at the tip. Their steps come in when the line has arrived.
- **Branches the parent waits for come back together.** One that is done early goes on dashed until everyone is there (`back` on `BranchLife`), then all lines run up. The count above them (3/3) is gray, and takes the parent's color when they have arrived. If the parent wasn't waiting, a branch joins at its own end.
- **`window`** shows the last so many ms. Now stands at the right edge with the end of every step at work, a sheen runs over those steps, and the axis says how long ago: −45s, −30s, −15s. The title bar holds who is at work and the time, and there are no words on a wait.
- **Without a window** the card looks and moves the same: one title bar with the state and what the lead waited for, the rounded edge at now, and a now line that glides from one `now` to the next.
- **Branches that start within 24px of each other** leave at one place, the lowest one outside, so no line runs through the name or the steps of another.
- **`again`** makes it an endless tape: while a round begins, the end of the one before still slides out on the left. It can be pointed at, but not reached with the keyboard.
- **`loop`** on `AgentBranchesReplay` rests at the end for 1.5 seconds, while the window goes on sliding, and starts over.
- **The context list** has everyone from the beginning. Who hasn't started is pale, with a dash. In a replay the numbers and bars fill steadily during a call (`contextAt`).

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Paused at any `now`, the picture is a pure function of the data
- [ ] A child that outlives its parent still joins visibly
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- With a window there is no slider, only play and pause. `at` steers it from outside.
- More than one thing moves in a window: the tape, the marks, the sheen and the spinner. That is against "one working animation per card" in `docs/motion.md`, and was asked for. With reduced motion all of it stands still.
- On a narrow card many steps are too short for a word. Their names are in the card that opens, and are read out.
- There are eight agent colors. From the ninth agent on they repeat; the mark and the name still tell them apart. The fourth is close to the orange of a step that needs a person, which is hatched and says so.
- No answers in the card of a step that needs a person. `onOpen` leads to wherever they are given.
