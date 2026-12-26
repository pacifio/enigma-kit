# Inference Trace

One request to a local model as a waterfall – loading, prefill, decode and streaming on one time axis, with time to first token and tokens per second

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 118 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/inference-trace.tsx` |
| Demo at | `src/gallery/demos/inference-trace.tsx` |
| Kernel | `linear`, `timeTicks`, `useNow`, `formatDuration`, `formatCount` |
| Compose from | `badge`, `card` |
| Reference | `reference/affectui/references/items/inference-trace-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/inference-trace-clean` with a license |

## How to build it

One request to a local model: load, prefill, decode, stream on one axis. Two numbers matter, time to the first token and tokens per second; draw the first as a dashed line across all rows. Overlapping phases (decode and stream) keep their own rows. The axis has a fixed span while it runs.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Load time is separate from time to first token
- [ ] A warm start without loading looks right
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Phases have no colors of their own. In this kit the color of a bar is its status, and the lane already has the name of the phase.
- No card per step. Everything known about a step stands in its lane, so the bars are only a picture. A detail that doesn't fit is in the tooltip.
- Bars don't grow smoothly between two updates and have no light running over them.
