# Agent Checkpoints

An agent's run as a line of checkpoints, like git for agents – rewind to any of them and a new attempt branches out of it, while the one it left fades back but stays

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 2 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/agent-checkpoints.tsx` |
| Demo at | `src/gallery/demos/agent-checkpoints.tsx` |
| Kernel | `assignLanes`, `StatusGlyph`, `formatCost`, `formatAgo` |
| Compose from | `button`, `popover` |
| Reference | `reference/affectui/references/items/agent-checkpoints-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-checkpoints-clean` with a license |

## How to build it

A vertical list of saved points where the path from the root to `head` is in the accent color and everything off it steps back to half strength. Rewinding never deletes: the caller adds a checkpoint with an older parent and assignLanes opens a lane. The rewind button sits on the row and names its target. Before rewinding past changed files, show which files go back.

## States to design

- `status`: running, done, failed, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Rewinding twice from the same point gives two readable lanes
- [ ] The path to `head` is announced as "current", not only colored
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Moves between the checkpoints
- Home / End: Jumps to the first or the last checkpoint
- Enter / Space: Rewinds to the focused checkpoint
