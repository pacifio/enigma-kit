# Agent Activity Log

Everything an agent did on a run as a log you read like a story – sub-agents branch off on their own lanes and merge back in, questions wait right in the log

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 40 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-activity-log.tsx` |
| Demo at | `src/gallery/demos/agent-activity-log.tsx` |
| Kernel | `assignLanes`, `useNow`, `formatAgo`, `AgentMark`, `Announce`, `useFollow` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-activity-log-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-activity-log-clean` with a license |

## How to build it

Reads as a story, so each entry is one sentence: mark, verb, a chip for the object, the time. Main-run entries sit on lane 0; a sub-agent's thread gets its own lane from assignLanes and is indented by its lane, never by nesting depth. Draw the rail in one SVG behind the list, measured from row centers, so wrapped text can't break the line. A question is an entry like any other with two buttons in it; once answered the buttons give way to the answer in the same height. Append by id and keep the reader where they are when they have scrolled up.

## States to design

- `status`: running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] A thread that forks right after another merges does not cross it
- [ ] Answering a question changes no row's height
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the log, then through its links and the Approve and Not now buttons
- ↑ / ↓: Scrolls the log once it has focus
- Enter / Space: Opens a chip's link or answers a question

## Open

- **Chapters.** The reference groups entries under short headings (`group`). Left out: the spec doesn't ask for it, and a heading in the list would need a place on the rail.
- **A list made from a `Run`.** Spans have names, not sentences ("run_tests", not "ran the cart suite"), so the caller writes the text. If the app keeps both texts per step, an adapter is a few lines there.
- **Many branches at once.** Every open branch takes 16px of width. With more than about five, a 380px card gets tight.
