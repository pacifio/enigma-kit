# Model Pull

A local model downloading like ollama pull, only calmer – each layer fills its own bar with speed and time left, then the digests are checked and it loads until Ready

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 117 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/model-pull.tsx` |
| Demo at | `src/gallery/demos/model-pull.tsx` |
| Kernel | `formatDuration`, `formatPercent`, `Fold`, `StatusGlyph` |
| Compose from | `badge`, `button`, `card` |
| Reference | `reference/affectui/references/items/model-pull-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-pull-clean` with a license |

## How to build it

A model download with a bar per layer. Average speed over a few seconds before you print it, and round the time left to steps people believe. Verifying and loading are phases with their own words. A failure keeps what was downloaded and resumes. Ready turns the footer into Run.

## States to design

- `phase`: pulling, verifying, loading, ready, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The time left doesn't flicker
- [ ] Resuming starts from the bytes already there
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the Run or Retry button
- Enter / Space: Runs the model or retries the pull

## Open

- No pause and no cancel. The spec has neither, and both need a phase of their own.
- The left-out rows of a long list move along with the file at work. Pinning them would hide what is happening.
