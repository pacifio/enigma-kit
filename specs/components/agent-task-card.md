# Agent Task Card

A task your agents work on as a two-line card that unfolds into live subtasks on a branching line, showing what each agent is doing and every retry

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 13 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/agent-task-card.tsx` |
| Demo at | `src/gallery/demos/agent-task-card.tsx` |
| Kernel | `Fold`, `useNow`, `StatusGlyph`, `AgentMark`, `formatDuration` |
| Compose from | `badge`, `dropdown-menu`, `avatar` |
| Reference | `reference/affectui/references/items/agent-task-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-task-card-clean` with a license |

## How to build it

A task in two lines that opens into its subtasks on a short rail. While a subtask runs, one line under it rotates through what the agent does; keep its height fixed. A retry is a small count next to the row, not another row. Progress is finished subtasks plus the share of the running one, so the bar never goes backwards.

## States to design

- `status`: todo, in-progress, in-review, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The bar never moves back, even after a retry
- [ ] Closed, it still shows who works and how long
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- **Priority and the maker's logo** from the reference are left out. The spec's idea doesn't name them, and the pixel mark is this kit's one face for an agent.
- **The shared morph** (clock and marks flying to their place in the open card) is left out: the first two lines stay where they are, so nothing has to fly.
- **The rail** (`Rail`, `RailDot`, `around`) lives at the end of this component's file and is imported by the other four of the family. It belongs in the kernel.
