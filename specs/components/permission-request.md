# Permission Request

An agent asks for one specific right – who, why and exactly what will happen – and you allow it once, for an hour or always; then it folds into one line with Revoke

| | |
| --- | --- |
| Family | [Asking a person](../../docs/engines/ask.md) |
| Order | 22 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/permission-request.tsx` |
| Demo at | `src/gallery/demos/permission-request.tsx` |
| Kernel | `useControllable`, `useNow`, `formatClock` |
| Compose from | `card`, `button`, `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/permission-request-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/permission-request-clean` with a license |

## How to build it

One right, one reason, one preview, three durations: once, for an hour, always. The scope sits next to Allow so nobody grants "always" without seeing it, and destructive rights don't offer it. Granted, it folds into a line with the time left and Revoke. Deny is as easy to reach as Allow.

## States to design

- `risk`: safe, risky, destructive
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The exact resource is shown, not a category
- [ ] An hour's grant counts down and ends on its own
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter: Allows, with the chosen scope – while the focus is in the card
- Esc: Denies
- ← / →: Picks how long

## Open

- `risk` uses the kernel's words: low is safe, medium is risky, high is destructive.
- The request itself has no deadline, only the permission. If it needs one, share the countdown of approval-card through the kernel.
- No bar that drains with the time left. The clock says it already.
- "Ask again" is left to the agent: a new request is a new card.
