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

### Version 2

- **Chapters.** `group` puts a small heading above the entry where it changes. It belongs to that entry's list item, so the rail runs past it and no row is remounted when older ones are loaded.
- **Results.** `result` ends the sentence as a badge: red on a failed entry, green on a finished one. `after` stays the quiet fact, such as "+6 −9".
- **Icons in chips.** `object.icon` takes any 12px element.
- **Quotes** stand in a soft box. "@name" is set in medium weight if that is one of the agents.
- **Time of day** by default. `time="ago"` brings back how long ago it was.
- **The rail is lit while the run goes on**: every line that led to now, but not a failed branch that nobody took over. When the run is over it goes gray.
- **Arrival.** The line draws itself out of the step before with a glint at its tip (`fresh` on the kernel's `RailLink`), then the dot lands. Lines already there stand still. The running entry has a ring around its dot, and only its agent's mark moves.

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

- **The scroll itself doesn't glide.** When a new entry arrives in a full log, the rows above move up at once, because `useFollow` jumps to the end. A glide belongs in the kernel, where every log would get it.
- **A list made from a `Run`.** Spans have names, not sentences ("run_tests", not "ran the cart suite"), so the caller writes the text. If the app keeps both texts per step, an adapter is a few lines there.
- **Many branches at once.** Every open branch takes 16px of width. With more than about five, a 380px card gets tight.
