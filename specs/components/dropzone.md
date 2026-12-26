# Dropzone

Drag files in and watch them upload – fanning documents, colored type badges, progress with time left, errors with retry

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 65 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/dropzone.tsx` |
| Demo at | `src/gallery/demos/dropzone.tsx` |
| Kernel | `formatDuration`, `formatPercent`, `StatusGlyph`, `useGlide`, `Announce` |
| Compose from | `button`, `badge`, `spinner` |
| Reference | `reference/affectui/references/items/dropzone-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/dropzone-clean` with a license |

## How to build it

Files in, uploads visible. The area is a button too, so it works without dragging. Check type and size before the upload starts and say what is allowed. Each file has its own state; one failure never stops the others. Count nested dragenter events, or the highlight flickers.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Dropping a folder does something sensible
- [ ] Retry sends only what failed
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Reaches the drop area, then Retry and Remove in every row
- ↵: On the drop area: opens the file picker (Space works too)

## Open

- Files can't be pasted, and a file dropped beside the area opens in the browser as always. Both belong to the page.
- No picture previews in the rows. The type badge stands in for them.
- Not tried by hand: right-to-left, touch, high contrast, a screen reader, a real slow connection.
