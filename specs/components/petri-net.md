# Petri Net

Agents working in parallel and waiting on each other, as a Petri net – tokens in places, steps that fire only when every input is ready, a person's step waiting for approval

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 137 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/petri-net.tsx` |
| Demo at | `src/gallery/demos/petri-net.tsx` |
| Kernel | `Wire`, `elbow`, `useNodeBoxes`, `useReducedMotion` |
| Compose from | `card`, `badge`, `button` |
| Reference | `reference/affectui/references/items/petri-net-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/petri-net-clean` with a license |

## How to build it

Places hold tokens, steps fire when every input has one. Write the net as a pure function (state, transition → state) and test it: two agents that both need one token must never both get it. Drawing comes after. Tokens travel along the wires in, wait while the step works, and travel out. A person's step waits with Approve.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The firing rule is covered by tests
- [ ] A deadlock is detected and named
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Pause and Reset, then each step in turn
- Enter / Space: Opens the step's card – what it needs and gives, with Fire or Approve when it can fire; Esc closes it

## Open

- **Time.** Steps have no duration. The app says when one starts and ends through `state`, and `autoPlay` moves in beats: everything that works ends together. It shows how the net works, not how long it takes.
- **Part of it stuck.** A deadlock is named once nothing can happen any more. Two agents that block each other while a third one still works look like two that wait. Finding that needs a search through all states the net can reach.
- **No cells by hand.** The reference places everything by `col` and `row`. Here the rows follow from who gives what to whom, so a run from a backend can be drawn as it is. There is no way to move a card.
- **Wide nets are a list.** More than three steps side by side don't fit in 760px, and then the list with its places in the cards takes over. It doesn't zoom out or scroll sideways.
- **Crowded locks.** With three or more steps that hand back the same lock, the ways back are a bundle on the right that only pointing at a card takes apart.
- **What a token carries.** All tokens are alike. A colored net, where a token is a certain ticket or file, would need `tokens` to be ids.
