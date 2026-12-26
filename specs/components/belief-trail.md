# Belief Trail

Watch an agent change its mind source by source – every source it reads pulls a trail toward yes or no, until it lands on a verdict with how sure it is

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 146 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/belief-trail.tsx` |
| Demo at | `src/gallery/demos/belief-trail.tsx` |
| Kernel | `linear`, `smoothPath`, `useGlide`, `formatPercent` |
| Compose from | `badge` |
| Reference | `reference/affectui/references/items/belief-trail-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/belief-trail-clean` with a license |

## How to build it

Sources read one after another pull a line between no and yes. The axis is belief from 0 to 100 with the middle marked. Reserve the rows for sources still to come so the verdict doesn't push the page. Each point carries its source and how much it moved the needle, because one source that swings it by 40 points deserves a look.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The final verdict states confidence as a number and a word
- [ ] The biggest swing can be found without hovering
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to sources with an href; the trail itself is read, not operated

## Open

- No replay of the reading. It would need the kernel's replay clock and a second way to pass the sources.
- The belief is one number between no and yes. Questions with more than two answers need another component.
