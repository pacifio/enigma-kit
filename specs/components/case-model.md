# Case Model

An open case worked by agents and people as a CMMN case plan – stages, tasks that start once their entry criterion holds, optional tasks someone has to plan, milestones

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 135 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/case-model.tsx` |
| Demo at | `src/gallery/demos/case-model.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `StatusGlyph` |
| Compose from | `card`, `badge`, `button`, `tooltip` |
| Reference | `reference/affectui/references/items/case-model-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/case-model-clean` with a license |

## How to build it

A case plan: stages as areas, tasks inside, small diamonds where a task waits for a condition. State comes from the model (what is done opens what depends on it), so write that as a pure reducer first and test it, then draw. Optional tasks have a dashed edge and a Plan button. Several cases are tabs.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The reducer is tested without a DOM
- [ ] Why a task hasn't started is one hover or focus away
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The open case's tab, Pause and Restart, then each task and milestone in turn
- ← / → / Home / End: On the tabs: opens the case before or after, the first or the last
- Enter / Space: Opens its card below it – stage, when it started or how long it took, and everything it waits for, each ticked once there; Approve or Plan task where it applies. The focus moves into the card
- Esc: Closes the card and puts the focus back on the task

## Open

- **When and how long.** The state holds what happened, not at what time. The card of a task shows its stage, who does it and what it waits for, but not when it started or how long it took. `CaseState` would need times for that, best as a list of events.
- **Lines from the case file.** Documents have no lines to the tasks that wait for them: they would run through every stage. Pointing at a document or a task rings the other, and the card names what is missing.
- **Exit criteria, stages in stages, repeated tasks.** CMMN has all three. Here a stage is only an area, and a task runs once.
- **One of several.** Everything in `entry` has to be there. "This or that" can be written with two milestones, but not in one task.
- **Tabs aren't folders.** The reference draws them as overlapping folders. Here they are the kit's segmented tabs. With more than about eight cases a list next to it does better.
- **Order within a stage** is the order given. Two tasks that depend on each other but stand far apart get a long line on the left.
