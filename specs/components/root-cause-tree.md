# Root Cause Tree

How an agent finds out why a run failed, as a fault tree – it checks one hypothesis after another, rules some out, confirms the cause, and the way up to the failure lights up

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 89 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/root-cause-tree.tsx` |
| Demo at | `src/gallery/demos/root-cause-tree.tsx` |
| Kernel | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `StatusGlyph` |
| Compose from | `card`, `popover`, `code-block`, `button`, `badge` |
| Reference | `reference/affectui/references/items/root-cause-tree-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/root-cause-tree-clean` with a license |

## How to build it

Failure on top, hypotheses below. The agent checks one after another: checking, ruled out, confirmed. Ruled-out branches step back but keep their reason. When a cause is confirmed the path up to the failure lights. Evidence (log, diff, call) opens on the card, with Fix or Retry there.

## States to design

- `status`: open, checking, ruled-out, confirmed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Every ruled-out cause has a reason
- [ ] "All must hold" and "any is enough" are written, not only drawn
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Up to the parent, down to the first child – narrow, the previous and next row
- ← / →: Along the row, from one branch into the next – narrow, out to the parent and in to the first child
- Home / End: The failure on top, the last hypothesis
- Enter / Space: Shows that cause's evidence; again goes back
- Tab: From the tree on to the evidence – its code scrolls with the arrow keys – and Fix it / Retry from here
- Esc: Back to what the agent works on

## Open

- The arrow keys are the family's (up and down in reading order, right and left between levels), not the reference's (up and down between levels). Every tree in the kit has the same keys.
- Esc only closes the evidence. It doesn't jump back to what the agent works on.
- A gate that isn't met isn't checked: a cause is confirmed when the agent says so.
- At most two lines of a cause and two of its reason show on the card, the rest in the details.
