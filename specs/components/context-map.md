# Context Map

What fills an agent's context window, as a living treemap – system prompt, tools, memory, files and chat as tiles that glide as it grows, and compaction squeezing old turns

| | |
| --- | --- |
| Family | [Treemaps](../../docs/engines/treemap.md) |
| Order | 94 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/context-map.tsx` |
| Demo at | `src/gallery/demos/context-map.tsx` |
| Kernel | `treemap`, `useSize`, `useGlide`, `formatCount`, `formatPercent` |
| Compose from | `popover`, `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/context-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/context-map-clean` with a license |

## How to build it

What fills the window, as tiles with the free space as a dashed tile. Use keepOrder so tiles stay near their place while it grows; a treemap that re-sorts on every token is unreadable. Labels appear only in tiles that fit them, the rest is in the popover and in a plain list below. Compaction glides old tiles into one.

## States to design

- `view / onViewChange`: before, after
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A tile for free space is always there until it is full
- [ ] Tiles under 24px show no cut-off text
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Below 480px there is no map but the list with a bar per part, as the family guide says. Free space is the last row there.
- The smallest tiles are drawn larger than their share, so that a pointer can hit them (at least 8px). The list and the card have the exact number.
- No menu to switch between agents: the caller passes the entries of the agent in question.
