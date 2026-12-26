# Tool Access Map

An agent in the middle with every tool it can reach around it – which ones it used, which failed and which it calls right now; open a tool for its calls and replay one on its own

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 90 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/tool-access-map.tsx` |
| Demo at | `src/gallery/demos/tool-access-map.tsx` |
| Kernel | `ring`, `useNodeBoxes`, `curve`, `Wire`, `StatusGlyph` |
| Compose from | `card`, `popover`, `code-block`, `button`, `segmented-control` |
| Reference | `reference/affectui/references/items/tool-access-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/tool-access-map-clean` with a license |

## How to build it

What an agent can reach, used and unused. Unused rights are the finding: name them and offer to remove them. Tools split left and right in a fixed order so switching agents doesn't shuffle them. A tool opens into its calls, and a call can be edited and replayed by itself, after a confirmation if it writes.

## States to design

- `status`: queued, running, waiting, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Tools with access but no calls are easy to spot
- [ ] Replaying a write asks first
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ← / →: Moves between the agent tabs
- Tab: Moves through the tools; Enter opens the calls of one
- ↑ / ↓: Moves through the calls of a tool and shows each – the list is one tab stop
- Esc: Back from the calls to the map – focus returns to the tool
- ⌘ / Enter: Runs the changed input

## Open

- `ring` isn't used. Cards are three times as wide as high, so a circle of them needs twice the height; two columns with a fixed half on each side keep every tool in its place when the agent changes.
- The calls of a tool open next to its card, not as a view that slides over the map.
- A tool counts as used when it was called in this run. Rights that were used in earlier runs aren't known here; the owner can add those spans.
- Giving a right back. Removing one has no undo in here.
