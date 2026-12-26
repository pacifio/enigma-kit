# Setup Guide

Onboarding panel with a progress bar and collapsible task groups that strike through when done

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 70 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/setup-guide.tsx` |
| Demo at | `src/gallery/demos/setup-guide.tsx` |
| Kernel | `Fold`, `useControllable`, `formatPercent` |
| Compose from | `button`, `checkbox`, `progress-tracker`, `card` |
| Reference | `reference/affectui/references/items/setup-guide-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/setup-guide-clean` with a license |

## How to build it

Onboarding in groups that fold. Items complete from real events, not from being clicked, wherever you can detect it. The next open item is expanded, the rest are one line. It can be put away and found again. When everything is done it congratulates once and leaves.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Progress survives a reload and another device
- [ ] Skipping an item is possible and visible
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move between groups, tasks and header buttons
- Enter / Space: Open or close a group, tick or untick a task

## Open

- **`progress-tracker` isn't used.** It is a checklist that keeps its own state and can tick itself; here every tick comes from outside. `formatPercent` neither: "4 of 6" says more than 67%.
- **The app keeps three things:** the steps (`done`, `skipped`), `away` and `finished`. Without storing `finished` it congratulates again after a reload.
- **Finishing while it is put away is silent.** It leaves without the congratulation, because somebody had asked it to be quiet.
