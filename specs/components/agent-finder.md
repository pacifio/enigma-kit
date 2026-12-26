# Agent Finder

A multi-agent run as a macOS Finder window – every agent a folder, every tool call a document, with Quick Look for what was sent and what came back

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 154 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/agent-finder.tsx` |
| Demo at | `src/gallery/demos/agent-finder.tsx` |
| Kernel | `useRoving`, `useDrag`, `formatCount`, `formatCost` |
| Compose from | `context-menu`, `breadcrumb`, `segmented-control`, `code-block` |
| Reference | `reference/affectui/references/items/agent-finder-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-finder-clean` with a license |

## How to build it

A file-manager metaphor: agents are folders, tool calls are documents, a preview shows request and response. Use your own window chrome, not Apple's. The value is in the behavior people already know: type-ahead, arrows, Enter opens, Space previews, breadcrumbs go back. Build the list view first, then icons as another rendering of the same selection model.

## States to design

- `status`: running, waiting, failed, done, idle
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Everything the pointer does has a key, and the menu lists it
- [ ] A 400-file folder opens without a visible pause
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- **One thing is selected at a time.** Shift and Command with a click, and a box drawn over several icons, are left out: every action here is about one agent or one step.
- **Icons have places in an order, not on a pixel** as in the reference. That way nothing ends up outside a window that gets narrower, and an arrow key can do what the pointer does. `onArrangedChange` hands out ids, not positions.
- **Dragging doesn't scroll at the edges.** In a folder of 400 files an icon gets further with Option and the arrow keys. A finger moves icons through the menu, because dragging would take the scrolling away.
- **No progress bar under a running agent.** The data model has no share of work done, and a made-up bar would lie.
- **No Duplicate, Remove or Restart in the menu.** The app can add them once the menu takes actions of its own.
- **The list always unfolds in place, there is no column view.**
