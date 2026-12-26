# Voice Session

A live voice call with an agent – both voices as audio waves with the pause between them measured, the words as they are spoken, voice-to-voice latency split up against a budget

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 116 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/voice-session.tsx` |
| Demo at | `src/gallery/demos/voice-session.tsx` |
| Kernel | `useNow`, `formatClock`, `formatDuration`, `AgentMark` |
| Compose from | `button`, `badge`, `dropdown-menu`, `avatar` |
| Reference | `reference/affectui/references/items/voice-session-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/voice-session-clean` with a license |

## How to build it

A live call: two lanes of level bars, the gap between them measured. Draw levels on a canvas from a ring buffer; React only sees state changes. The time from the end of one voice to the start of the other is the number that matters, split into its parts against a budget. The transcript marks interrupted words.

## States to design

- `status`: connecting, listening, thinking, speaking, ended
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Levels cost no React renders
- [ ] Barge-in is reachable in one key
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move through the settings icon, the pause labels, the latency parts (each highlights its slice), Pause and Barge in
- Enter / Space: Press a button, open the settings or pick an item
- ↑ / ↓ / Home / End: Move through the settings menu
- Esc: Close the settings menu – focus goes back to its icon

## Open

- The call time comes from the levels that are pushed, not from `useNow`: one clock for the lanes, the pauses and the timer, and on hold it stands still by itself. Without `levels` there are no lanes and no timer.
- The numbers in the lanes are part of the drawing and can't be pointed at. The same numbers stand next to each answer in the transcript. The parts of the pause don't highlight each other on hover.
- No button to hang up. The reference has none either, but a page with a call needs one next to this card.
- The lanes run left to right also in a right-to-left page.
- Escape goes to the call whose agent speaks. With two calls speaking on one page only one of them gets it, and which one isn't defined.
