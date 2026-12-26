# Agent Mailroom

Incoming mail, chats and tickets sort themselves – a dispatcher agent reads each one and sends it down a line to the team on your board that takes it, or to you when unsure

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 127 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/agent-mailroom.tsx` |
| Demo at | `src/gallery/demos/agent-mailroom.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `useGlide` |
| Compose from | `card`, `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-mailroom-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-mailroom-clean` with a license |

## How to build it

Inbox on top, dispatcher in the middle, teams as columns below. A message is one card that glides from the inbox to its team; the light on the wire runs first and the card follows. Requests the dispatcher was unsure about go to a column for you with the two best guesses as buttons. Cap the inbox at a few cards and count the rest.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A burst of 20 messages queues instead of animating all at once
- [ ] Sending an unsure one takes one click
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the requests in the inbox, the dispatcher, the You card and the columns
- Enter / Space: Opens the request in a window
- Esc: Closes the window and puts focus back on the request

## Open

- **Cards under a resting pointer.** Only the open mail is held in place. New cards in a team's column still push the ones below down while somebody aims at them.
- **A long narrow page.** Below 560px, or with more teams than fit side by side, every team is a list below the other. With many teams that is a lot to scroll.
