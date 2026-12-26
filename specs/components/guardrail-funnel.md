# Guardrail Funnel

The guardrails an agent's traffic passes through, as a funnel – input check, PII redaction, tool allowlist, output check – with how many each stage stopped and what it caught

| | |
| --- | --- |
| Family | [Bands](../../docs/engines/flow.md) |
| Order | 91 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/guardrail-funnel.tsx` |
| Demo at | `src/gallery/demos/guardrail-funnel.tsx` |
| Kernel | `band`, `formatCount`, `formatPercent`, `useControllable` |
| Compose from | `segmented-control`, `badge`, `button` |
| Reference | `reference/affectui/references/items/guardrail-funnel-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/guardrail-funnel-clean` with a license |

## How to build it

Stages from what came in to what got out, narrowing by what each one stopped. Widths share one scale. When a stage stops very little its step would be invisible, so give a cut a minimum of two pixels and print the number. Choosing a stage shows real examples under it with "allow once" and "override".

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The printed numbers explain every change in width
- [ ] Examples are redacted by the caller, and the docs say so
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The range switch, then one stop for the stages, then the cards' Allow once and Override buttons
- ← / →: The range before or after
- ↑ / ↓: The stage before or after – the panel shows what it caught
- Home / End: The first or the last stage
- Enter / Space: Picks the stage, so its catches stay when you move on
- Esc: Back to the picked stage's catches

## Open

- Pointing at a band itself does nothing; pointing at its row does. The row is the larger target, and a band has no fact the row doesn't print.
- More than nine stages scroll inside the card instead of folding, because a fold in the middle would hide a change in width.
- At 380px a number with six digits cuts the word behind it ("185,000 stop…"). The color and the tooltip still say which it is.
