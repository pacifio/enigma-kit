# Agent Workbench

One agent at work: the person who asked, the agent with a work area, the files it was given and its tools as cards, joined by soft connectors with a light on the one in use

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 81 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/agent-workbench.tsx` |
| Demo at | `src/gallery/demos/agent-workbench.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `AgentMark` |
| Compose from | `card`, `popover`, `avatar` |
| Reference | `reference/affectui/references/items/agent-workbench-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-workbench-clean` with a license |

## How to build it

One agent with what it was given on one side and its tools on the other. At most one wire is lit: the thing in use right now. Files and tools beyond four fold into a count that opens a list. What the agent does is a three-line log inside its own card, newest on top.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] It is always clear what is in use, in words too
- [ ] Zero files or tools leaves no empty column
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Pointing at a card doesn't trace its wire, as it does in the other diagrams. Every wire here ends at the one agent, and a second blue line would say that two things are in use.
- Two things in use at once (parallel calls) show as one: the last step that runs.
- The things behind "5 more tools" can be read there, not opened.
