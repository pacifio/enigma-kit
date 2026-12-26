# Autonomy Dial

How much an agent may do on its own – a three-stop dial, and its real actions gliding between “Runs on its own” and “Asks you first”, with a lock for what always asks

| | |
| --- | --- |
| Family | [Asking a person](../../docs/engines/ask.md) |
| Order | 20 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/autonomy-dial.tsx` |
| Demo at | `src/gallery/demos/autonomy-dial.tsx` |
| Kernel | `useGlide`, `useControllable`, `useRoving` |
| Compose from | `segmented-control`, `badge`, `switch` |
| Reference | `reference/affectui/references/items/autonomy-dial-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/autonomy-dial-clean` with a license |

## How to build it

Three levels and the agent's real actions sorted into two groups by them. Turning the dial moves actions between "runs alone" and "asks first", so people see the consequence instead of reading it. A lock pins an action to always ask, whatever the level. Compute the grouping in one pure function shared with the backend's policy.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The two lists always contain every action exactly once
- [ ] The highest level says plainly what it allows
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ← / →: Picks the previous or next level (also ↑ ↓)
- Tab: Moves from the levels to the locks of the actions
- Space: Sets or removes the focused lock

## Open

- Locks are toggle buttons with a lock, not switches as listed above: a column of switches reads as "action on or off".
- Saving is up to the caller. `error` shows why it failed, but there is no waiting state while a change is on its way.
- "Not allowed to change this" has no state of its own yet.
