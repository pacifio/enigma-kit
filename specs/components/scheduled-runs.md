# Scheduled Runs

Agent tasks sorted into a week of sessions – each session has a usage limit, small tasks fill the gaps and big ones are split across sessions

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 144 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/scheduled-runs.tsx` |
| Demo at | `src/gallery/demos/scheduled-runs.tsx` |
| Kernel | `useDrag`, `useGlide`, `formatPercent`, `Announce` |
| Compose from | `card`, `badge`, `switch`, `avatar` |
| Reference | `reference/affectui/references/items/scheduled-runs-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/scheduled-runs-clean` with a license |

## How to build it

A week of sessions, each with a budget. Sorting tasks in is bin packing: big ones first, split only when they don't fit, never into crumbs. Keep it a pure function with tests. Cards glide from the stack into their session. A session shows how full it is; the ones in the past are quiet and take nothing.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] No session is filled over its limit
- [ ] A split task shows which part of how many it is
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the cards – the stack first, then the sessions day by day
- Enter: Opens or closes the focused card's details
- Space: Picks the focused card up to move it – and drops it where it is aimed
- ArrowLeft / ArrowRight: While holding a card: the session a day earlier or later
- ArrowUp / ArrowDown: While holding a card: the session before or after on the same day
- Escape: Puts a held card back (with the mouse too); closes the details
- ArrowLeft / ArrowRight: On Auto / Manual: switches between them

## Open

- Days go down and sessions across, the other way round than in the reference: three columns have room for titles without scrolling sideways, and a card can be dragged from the list into any of them.
- Auto shows its plan at once. The cards don't fly in one after the other, there is no `autoRun` and no `loop`.
- Only the first part of a split task can be moved, and the others follow. The reference moves every part on its own.
- What is dropped has to fit from there to the end of the week. The reference goes on with the rest in the first free session of the week.
- What Auto has planned can't be fixed where it stands without moving it. To book the whole plan, call `planWeek` and save its parts.
- The other parts of a task appear in their place, only the first one glides.
- No filter by agent in the head. The agent is in the details of a card.
- Sessions only have a start. A session is over when the next one begins or its day ends, and what is left of the running one isn't worked out from the time.
