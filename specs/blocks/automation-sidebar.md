# Automation Sidebar

The side menu of a workflow automation app – each workflow with the apps it connects and a strip of its last runs, what runs right now, and the task runs left

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 158 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/automation-sidebar.tsx` |
| Demo at | `src/gallery/demos/automation-sidebar.tsx` |
| Kernel | `useControllable`, `useRoving`, `AgentMark`, `formatCount` |
| Compose from | `badge`, `button`, `avatar`, `tooltip` |
| Reference | `reference/affectui/references/items/automation-sidebar.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/automation-sidebar` with a license |

## How to build it

SidebarFrame with workflows as the main list: the apps each connects and a strip of its last runs. The strip is a dozen small bars and needs a label such as "11 of 12 runs worked". What runs right now is one live dot on the Runs item. Usage left sits at the foot.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Failed runs in the strip differ by height or shape too
- [ ] A long workflow name truncates and keeps its strip
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the workspace, the fold key, the main button, the rows and the foot – folded, everything hidden is skipped
- Enter / Space: Opens a row or presses a button
