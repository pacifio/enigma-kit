# Agent Findings

A swarm of agents checking something – one calm row per agent with its progress, and their findings sliding into a short feed as they're found

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 35 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/agent-findings.tsx` |
| Demo at | `src/gallery/demos/agent-findings.tsx` |
| Kernel | `useGlide`, `formatAgo`, `StatusGlyph`, `Announce` |
| Compose from | `badge` |
| Reference | `reference/affectui/references/items/agent-findings-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-findings-clean` with a license |

## How to build it

Two short lists: agents with progress, and what they found. New findings enter at the top of a feed with a fixed number of rows, so the card grows once and then stands still. Severity is a word in a badge, not a colored row. An agent that found nothing says so when it is done; silence would read as "still working".

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The feed's height is stable after it first fills
- [ ] Findings of one agent can be isolated from its row
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the agents and the findings in the feed
- Enter / Space: On an agent: shows only its findings (again: all); on a finding: opens it

## Open

- An agent that failed or needs you says so in its row, but there is no Retry or Answer button. The row already is a filter; a second action needs a decision on where it goes.
- The feed holds the newest 100 findings. Older ones are counted, not reachable. A product with more needs a page of its own for them.
- A cut-off title is only whole in its tooltip. The whole text belongs to what `onOpen` opens.
