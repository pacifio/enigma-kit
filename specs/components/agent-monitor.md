# Agent Monitor

One agent at work, as a card – its current step with a clock and the bill so far, the finished steps with each tool's logo, and the exact command when it needs your OK

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 11 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/agent-monitor.tsx` |
| Demo at | `src/gallery/demos/agent-monitor.tsx` |
| Kernel | `useNow`, `formatClock`, `formatCost`, `StatusGlyph`, `Announce` |
| Compose from | `card`, `button`, `code-block`, `badge` |
| Reference | `reference/affectui/references/items/agent-monitor-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-monitor-clean` with a license |

## How to build it

One agent at work: a well with the current step and clock, the finished steps under it, the cost so far. The well keeps its height through every state. When it needs an OK, the exact command replaces the step line and Allow and Decline appear; Enter and Escape work only while the card has focus. Paused time is left out of the clock.

## States to design

- `state`: idle, running, waiting, paused, finished, failed, cancelled
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Running, waiting, failed and finished have the same card height
- [ ] A screen reader hears state changes, not the clock
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Fold away, the step list when it scrolls, then the controls at the foot
- ↑ / ↓: On the focused step list: scroll through the finished steps
- Enter: Waiting, with the card focused: Allow
- Escape: Waiting, with the card focused: Decline – with an info card open, it closes the info card and puts the focus back on its row
- Enter / Space: On a step row: open or close its info card, the focus moving to its close button – on the folded bar: open the card, the focus landing on Fold away

## Open

- No folded bar and no "Fold away". Order 9, running-now, is the small version.
- A finished step doesn't open into an info card with its tool, input and output. `onOpenLog` leads there; trace-waterfall has the panel.
- Steps have no logo slot. The glyph shows how a step ended, which a logo can't.
- The command is plain monospace text, not `code-block`: its header and padding don't fit a well that keeps its height. Two and a half lines are visible, longer commands scroll.
- An error of a failed step longer than two lines is cut in the card and whole in the hover title and the log.
- The words are the kernel's: Queued, Done and Stopped instead of the reference's idle, finished and cancelled.
