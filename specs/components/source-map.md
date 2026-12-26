# Source Map

What a model pulled out of a document, with a line from every typed field to the words it came from – and "Not in input" where it would otherwise have to guess

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 102 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/source-map.tsx` |
| Demo at | `src/gallery/demos/source-map.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `useReducedMotion` |
| Compose from | `badge`, `segmented-control`, `popover` |
| Reference | `reference/affectui/references/items/source-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/source-map-clean` with a license |

## How to build it

Typed fields with a line to the words each came from. Find the quote in the text with whitespace normalized; if it isn't there, say "Not in the document" instead of drawing a line to the nearest guess. Fields fill one after another. Wires follow text wrapping, so measure ranges, not character counts.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A made-up quote is exposed, not hidden
- [ ] Two fields from one sentence both keep their line
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- **It doesn't play documents by itself.** The reference moves on to the next document in a loop, which suits a landing page. Here a person opens the next one, and only the fields fill one after another.
- **One colour for all lines.** They are gray and the one you point at is blue, because colour means "live" or "chosen" in this kit. With more than about eight fields from one paragraph you have to point at a field to tell its line from the others.
