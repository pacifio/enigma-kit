# Agent Ops Sidebar

The side menu of an app that runs AI agents – pinned agents as cards with the apps they use and a switch to pause them, and a bar per hour for the last 24 hours

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 166 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/agent-ops-sidebar.tsx` |
| Demo at | `src/gallery/demos/agent-ops-sidebar.tsx` |
| Kernel | `useControllable`, `useRoving`, `AgentMark` |
| Compose from | `switch`, `badge`, `avatar`, `kbd`, `scroll-area`, `tooltip` |
| Reference | `reference/affectui/references/items/agent-ops-sidebar.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-ops-sidebar` with a license |

## How to build it

The side menu of a product that runs agents: places, pinned agents with an on/off switch, runs per hour, the person at the foot. All five sidebars share one frame: write SidebarFrame (collapse to a 52px rail, sections, foot, resize) once and make this a composition of it. In the rail, labels become tooltips.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Collapsing moves no icon sideways
- [ ] Pausing an agent here updates every other place at once
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the rows, agents and switches – folded, only what you can see
- Space: Pauses or runs the agent whose switch has focus
- ← / → / Home / End: With the chart focused, move through the hours – each shows its card
- Esc: Hides the hour's card

## Open

- An agent can't be paused from the rail: a 52px switch without a name is too easy to hit by mistake. Opening the menu is one click.
- If the app doesn't change `on` until the server answers, the switch waits too and the row says "Pausing…". That is on purpose: only one place knows the truth.
