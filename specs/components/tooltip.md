# Tooltip

A small dark label for one control – shows on hover after a short wait and at once under keyboard focus, neighbours follow instantly, an optional shortcut inside, flips on screen

**Ships as source.** Nothing to build: use it, and adapt it through tokens and props.

| | |
| --- | --- |
| File | `src/components/ui/tooltip-clean.tsx` |
| Demo | `src/gallery/demos/tooltip.tsx` |
| Reference | `reference/affectui/references/items/tooltip-clean.md` – props, keyboard, accessibility |
| Classic style | `vendor/affectui-classic/components/tooltip.tsx` – same props, softer look |
| License | MIT, © Florian Höller – keep `licenses/affectui-MIT.txt` with the code |

## Changed here

`arrow` was added in 1.0.1: a small tip that points at the middle of the trigger. It is off by default, so nothing that uses the tooltip looks different. The vendor's reference doesn't know it, and a fresh copy of the vendor's file would lose it.

- It takes the label's own color, on all four sides and in both themes.
- It keeps pointing at the trigger when the label flips, or is pushed back inside the window. Only the round corners stop it.
- `offset` is measured from the tip, and is 2 instead of 6 with an arrow.

Used by 22 specs in this kit, among them `agent-cursors`, `agent-ledger`, `agent-ops-sidebar`, `automation-sidebar`, `breakdown-chart`, `case-model`. A change here shows up in all of them, so check the gallery after editing.
