# Agent Metro Map

A multi-agent run drawn as a metro map – every agent a line, every step a station, lines meeting at an interchange where work is handed over, a train riding each one

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 134 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/agent-metro-map.tsx` |
| Demo at | `src/gallery/demos/agent-metro-map.tsx` |
| Kernel | `Wire`, `useRoving`, `useSize` |
| Compose from | `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-metro-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-metro-map-clean` with a license |

## How to build it

Agents as lines, steps as stations, handovers as interchanges. The caller gives grid cells (col, row); you draw octilinear lines (0, 45, 90 degrees) with rounded corners. Parallel lines on the same stretch are offset by their width plus two pixels. Label placement is the hard part: try below, above, right, left and take the first spot that hits no line and no other label.

## States to design

- `status (station)`: waiting, failed
- `status (line)`: running, done, idle
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] No label sits on a line at 100% and at 200% text size
- [ ] A legend names every line, so color is not the only key
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

What this first version leaves out, and why:

- **Whole map scaled to fit.** The reference shrinks the map. Here it scrolls sideways like the other diagrams, and is a strip per line below 560px. Shrunk names can't be read.
- **`tools` of a station and logos of models.** A station says what happens there in `detail`, a line its `model` as text.
- **The entrance on first view and the waiting station that breathes.** Nothing animates when a page loads here, and one thing moves at a time.
- **A line that calls at the same station twice.** It is drawn, but `at` always means the first call, so its train can't get to the second. Needs an index next to `at`.
- **More than eight lines.** Colors start over after eight. The mark, the name and pointing at a line still tell them apart.
- **A train that is sent on while it rides** starts over from the station it was going to, instead of from where it is.
- **Names on a very crowded map.** If a name finds no place even with the rows and columns apart, it is left out and shows while its station is pointed at or has the focus. It never lies on a line.
- **Lines that cross where many bundles meet.** Side by side lines are ordered by where they turn off, not by the fewest crossings over the whole map.
