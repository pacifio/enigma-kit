# Agent Flame Graph

A multi-agent run's call stack as a flame graph – the orchestrator on top, then subagents and their LLM and tool calls, every block as wide as it took

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 76 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-flame-graph.tsx` |
| Demo at | `src/gallery/demos/agent-flame-graph.tsx` |
| Kernel | `linear`, `timeTicks`, `flatten`, `rollup`, `useRoving`, `formatDuration` |
| Compose from | `popover`, `segmented-control`, `text-field` |
| Reference | `reference/affectui/references/items/agent-flame-graph-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-flame-graph-clean` with a license |

## How to build it

Blocks as wide as their time, stacked by depth. Draw blocks as absolutely positioned divs with a minimum width of one pixel, and skip children of anything under two pixels. Zoom sets a new domain and glides there; the parents above stay as full-width bars, which is how you get back. Search dims what does not match and keeps the layout. Switching the measure to cost re-lays out by own cost, where time order no longer applies, so say that in the axis label.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] 5,000 spans scroll and zoom smoothly
- [ ] Zooming in and out twice returns to the exact start
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No popover: a step is told in a line below the graph. A card would cover the thin blocks one points at, and Retry in it could not be reached with the pointer.
- No breadcrumb: the gray bars above the zoomed step are it.
- Steps thinner than a pixel are left out when one lies right next to them, and so is what is inside of steps thinner than two. They show when zoomed in. Only failed ones always show, and the search counts all.
- By tokens or cost the steps keep the order they started in instead of the widest first, so nothing changes places in a run that goes on.
- No icons of model makers or tools: the kernel's `Span` has none.
