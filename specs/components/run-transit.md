# Run Transit

An agent carrying a job from one place to another like a flight on its way – where it comes from, where it goes, the time left and a bar its pixel mark rides on

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 114 of 174, wave 3 |
| Size | S |
| Build at | `src/components/ui/run-transit.tsx` |
| Demo at | `src/gallery/demos/run-transit.tsx` |
| Kernel | `formatDuration`, `AgentMark`, `linear` |
| Compose from | `card`, `badge`, `button` |
| Reference | `reference/affectui/references/items/run-transit-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/run-transit-clean` with a license |

## How to build it

A job moving from one system to another, as a progress bar with the agent's mark riding on it. From and to in large type, time left in a pill. Smooth the estimate: change what is printed only when it differs by more than ten percent. Paused rests, failed keeps the place where it stopped.

## States to design

- `status`: running, paused, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The estimate doesn't jump up and down
- [ ] It is a real progress bar for assistive tech
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to Open

## Open

- No light that sweeps over the bar as in the reference. The mark works and the bar glides, a third motion would compete.
- On a card narrower than 440px the time stands under the bar: between two names there is no room for a sentence.
- A longer time is printed only from a quarter more on, not a tenth: with a tenth both ways the demo still went 3, 2, 3, 2 minutes.
