# Extraction Review

Checking what an agent pulled out of documents – every field shows where it came from, and a wrong lookup becomes a failure case the agent learns from

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 101 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/extraction-review.tsx` |
| Demo at | `src/gallery/demos/extraction-review.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `useRoving`, `useControllable` |
| Compose from | `text-field`, `badge`, `button`, `select`, `tag-input` |
| Reference | `reference/affectui/references/items/extraction-review-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/extraction-review-clean` with a license |

## How to build it

A document on one side, the fields pulled from it on the other. Selecting a field scrolls to and marks its source. A correction asks for a reason from a short list and saves both, because the reason is what the agent can learn from. A value that came from a lookup names the system and the call.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Next and previous field work without the mouse
- [ ] "Not in the document" is a possible, clear answer
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- **No list of saved failure cases.** Every correction goes out through `onSave` with its reason, but the component doesn't show the cases of earlier documents or how often a lesson has helped. That is a list of its own, close to feedback-memory.
- **The right words can't be picked in the text.** A correction is typed. Selecting the passage in the document would also give the agent the place it missed.
