# Stepper Form

A multi-step flow for onboarding and setup – steps that fill and check off, sliding steps, a card that morphs to each step, inline validation and a success state

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 66 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/stepper-form.tsx` |
| Demo at | `src/gallery/demos/stepper-form.tsx` |
| Kernel | `useSize`, `useControllable`, `prefersReducedMotion`, `Announce` |
| Compose from | `text-field`, `button`, `form-field`, `progress-tracker` |
| Reference | `reference/affectui/references/items/stepper-form-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/stepper-form-clean` with a license |

## How to build it

Several steps in one card. Each step validates itself; going back never does and never loses anything. The card's height glides between steps by measuring the next one first. Focus goes to the step's heading, and "Step 2 of 4" is announced. The URL carries the step, so reload and Back work.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Back and forth keeps every value
- [ ] An error on submit opens the step it belongs to
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↵: Continues (in a chip field: adds the typed entry first, Continue when it's empty)
- Tab: Moves through the fields, then Back and Continue
- ← / →: In the plan cards: moves and selects; ↵ picks and continues
- , / ⌫: In a chip field: comma adds, Backspace in the empty field removes the last chip

## Open

- `progress-tracker-clean` isn't used: it is a checklist with a state of its own, and these steps follow the form.
- A step can't check something with the server on Continue, only at the end. Checks per step are synchronous.
- The draft is handed out (`onValuesChange`), not saved. That is the app's part.
- Not tried by hand: touch, high contrast, a screen reader.
