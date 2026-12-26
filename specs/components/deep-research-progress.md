# Deep Research Progress

An agent researching a question – the sources it finds on the left, the report taking shape section by section on the right, a line running from each source to the section it feeds

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 46 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/deep-research-progress.tsx` |
| Demo at | `src/gallery/demos/deep-research-progress.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `useNow`, `formatClock`, `StatusGlyph` |
| Compose from | `badge`, `scroll-area`, `button` |
| Reference | `reference/affectui/references/items/deep-research-progress-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/deep-research-progress-clean` with a license |

## How to build it

Sources left, report outline right, a wire from each source to the section it feeds. The two lists scroll on their own, so wires must follow scroll events and clip at the list edges. A section shows queued, writing, done and its length in words. Stopping early keeps what is there and says which sections are missing.

## States to design

- `status`: running, done, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Wires stay attached while either side scrolls
- [ ] "Dig deeper" is offered per section until it is done
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Stop, then one stop for the source list, then Dig deeper on each open section
- ↑ / ↓: The source before or after – its card shows
- Home / End: The first or the last source
- Enter / Space: Keeps a source's card open; Esc closes it

## Open

- Only sources that are being read or were read have a wire. Dashed ones for the queue were tried and buried the rest.
- Sources far up or down the list still draw their wire, cut off at the edge. With forty read sources that is a bundle; pointing at a section or tabbing to it picks out its own.
- Once the agent took a "Dig deeper", the section says "Going deeper" instead of offering it again.
- No logos: the glyph shows whether a source was read. No totals in a footer, the counts stand over the two lists.
- The sources are a list of buttons with one tab stop, not a listbox: nothing is chosen, a card opens.
