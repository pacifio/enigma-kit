# Agent Trail

The steps an agent works through, as one quiet trail – done steps with their time, the current one branching into live sub-steps, approvals waiting with a dashed ring

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 14 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/agent-trail.tsx` |
| Demo at | `src/gallery/demos/agent-trail.tsx` |
| Kernel | `Fold`, `useNow`, `StatusGlyph`, `formatDuration`, `Announce` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-trail-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-trail-clean` with a license |

## How to build it

The calmest way to show one agent's steps: a thin rail, one line per step, time on the right. The running step opens its sub-steps on its own; finished ones fold back unless a person opened them. A step that will need approval says so in advance. Approve and Decline open under the row and leave the decision behind in one line.

## States to design

- `state`: done, running, pending, waiting, failed, declined
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A step a person opened stays open
- [ ] Pending approvals are visible before they are reached
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to each step that has sub-steps
- Enter / Space: Opens or closes its sub-steps
- Tab / Enter: On "+N earlier" or "+N more": shows every sub-step; "Show fewer" folds them again – focus stays on the row
- Enter: On "Needs you": opens Approve and Decline – focus lands on Approve
- Esc: Closes the answer panel and returns to "Needs you"

## Open

- **A tool's logo per step** and **custom labels** from the reference are left out: the kit has one set of status words, and a logo needs a picture source the spec doesn't name.
- **Long details** end in "…" at the end, not in the middle. The whole text is in the tooltip only.
- **The names of the states** follow the kernel: pending is `queued`, declined is `stopped` on a step with a gate.
