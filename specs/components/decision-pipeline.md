# Decision Pipeline

One request through a chain of small, typed model calls – extract, check, infer, route – with each value travelling on the line to the next and what the run cost

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 126 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/decision-pipeline.tsx` |
| Demo at | `src/gallery/demos/decision-pipeline.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `formatCost`, `formatDuration` |
| Compose from | `card`, `badge` |
| Reference | `reference/affectui/references/items/decision-pipeline-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/decision-pipeline-clean` with a license |

## How to build it

A short chain of small, typed model calls. The values travelling on the wires are the content, so give each a label chip on the wire and let it wrap. A missing value is a dashed chip with "asks for it". Time and cost per step at its foot, totals at the end.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Every value on a wire can be read without hovering
- [ ] A person as the last step looks different from a tool
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Two values between the same cards stand above and below the wire, which runs through between them.
- The last row leaves its right side empty when the cards don't fill it.
