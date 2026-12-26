# Workflow Monitor

An agent at work in its browser with a live log below – every page it visits gets a row, every click and entry a dot, and Take over hands you the screen

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 165 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/workflow-monitor.tsx` |
| Demo at | `src/gallery/demos/workflow-monitor.tsx` |
| Kernel | `useNow`, `linear`, `useFollow` |
| Compose from | `computer-use`, `workflow-run-timeline`, `button` |
| Reference | `reference/affectui/references/items/workflow-monitor-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/workflow-monitor-clean` with a license |

## How to build it

An agent in its browser with a log of what it did under it. The two halves share a clock: choosing an entry in the log shows that moment's screenshot, and Live brings you back. Take over works from both.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] It is always clear if you look at now or at the past
- [ ] The log keeps its place while new entries arrive
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through Take over / Hand back and the runs – a focused run opens its card
- Enter / Space: Opens the run, takes over or hands back

## Needs these first

- [Computer Use](../components/computer-use.md)
- [Workflow Run Timeline](../components/workflow-run-timeline.md)

## Open

- **Pages, not runs.** The second view is a WorkflowRunTimeline with one row per page. Its first column is still headed "Run" and its legend says "Tool" for what the agent does; both words are fixed in that component. It needs a `head` and names for the kinds.
- **A dot on the timeline** can't be chosen. Only the page can, through Open in its card, because the phases there take no clicks. The log has every entry.
- **A past moment in ComputerUse.** It has no such state, so this block passes "running", hides the spinner and draws the dashed edge over it with CSS. `past` (a time to print) would be the clean way.
- **`linear` isn't used.** The only axis on the page belongs to WorkflowRunTimeline.
- **Copying the log, searching it, filtering by kind** are left out.
