# Agent Roadmap

What your agents work on over the coming weeks and months, as lanes on a calendar – progress in each bar and how much later work will land than planned

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 119 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/agent-roadmap.tsx` |
| Demo at | `src/gallery/demos/agent-roadmap.tsx` |
| Kernel | `linear`, `elbow`, `useDrag`, `formatPercent` |
| Compose from | `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-roadmap-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-roadmap-clean` with a license |

## How to build it

Weeks instead of seconds. Bars run from start to target with progress as fill and a dashed tail for how late it will be. Use calendar days as integers for positions, never milliseconds, or daylight saving moves bars. Dependencies are elbows from an end to a start. Today is a line with a date on it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A lane that will be late says by how many days
- [ ] Month and week labels never collide
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Into the lanes, then the button in an open card
- ↑ / ↓: The lane above or below – an open card follows
- Home / End: The first or last lane
- Enter / Space: Open the lane's card, or close it
- Esc: Close the card

## Open

- No milestones on a bar, and no history of moved targets. The spec doesn't ask for them; the reference has both.
- Up to eight weeks the reference writes single days on the axis. Here the finest step is a week, with the exact dates in the card.
- ↑ and ↓ don't take an open card along to the next lane: the popover holds the focus while it is open.
- Two dependencies of one lane that end at about the same height are drawn over each other. The card names each of them.
- Bars can't be dragged to another date (`useDrag` stands in the table above, but the text doesn't ask for it).
