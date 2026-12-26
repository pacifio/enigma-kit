# Rewind Branches

An agent run with checkpoints, drawn like a git graph – rewind to one and the run forks into a new attempt while the old future stays as a gray dashed line

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 121 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/rewind-branches.tsx` |
| Demo at | `src/gallery/demos/rewind-branches.tsx` |
| Kernel | `linear`, `elbow`, `useNow`, `assignLanes` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/rewind-branches-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/rewind-branches-clean` with a license |

## How to build it

Attempts over time: each retry starts at its checkpoint and gets its own row, the abandoned future stays as a dashed line. It is agent-checkpoints turned sideways with real time on the axis; share its lane logic. Each attempt ends with a small verdict. Playback is optional and off with reduced motion.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A retry starts exactly under its checkpoint
- [ ] Every attempt's result is visible at the end
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Pause or Play, then each attempt's name that's on the card

## Open

- The tab stops are the steps, with arrows between them, not the names of the attempts. Pointing at a step or focusing it lights the way to its attempt.
- No context bar that shows what a rewind dropped. The line on top says how much time and how many tokens were thrown away.
- A step that a checkpoint lies in the middle of counts as kept. Only steps that began after the checkpoint are thrown away.
- On a narrow card the bars have no names. They are in the card of each step.
- Rewinding in the replay is a jump, without a sweep back to the checkpoint.
