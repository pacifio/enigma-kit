# Context Compaction

An agent's context window filling up and being compacted – a bar of slices as wide as their tokens, folding into one summary row, or by hand with Compact now

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 49 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/context-compaction.tsx` |
| Demo at | `src/gallery/demos/context-compaction.tsx` |
| Kernel | `formatCount`, `formatPercent`, `useGlide` |
| Compose from | `badge`, `button`, `scroll-area` |
| Reference | `reference/affectui/references/items/context-compaction-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/context-compaction-clean` with a license |

## How to build it

A bar with one slice per entry, as wide as its tokens, over the same list as rows. When compaction runs, the slices it folds shimmer, then glide together into the summary's slice, while their rows collapse into one. Show what it saved in tokens. Mark the threshold on the bar so the next one is no surprise.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Before and after token counts are both shown
- [ ] The summary can be opened to read what was kept
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: One stop for the list, then Compact now
- ↑ / ↓: The entry before or after – its slice lights up, a summary or a row with apps shows its card
- Enter / Space: Keeps a row's card open; Esc closes it
- Home / End: The first or the newest entry
- Space / Enter: Compact now, on the button

## Open

- The summary opens inside the list, not in a hover card, so that it works by touch and keyboard as well.
- Entries have no app logos.
