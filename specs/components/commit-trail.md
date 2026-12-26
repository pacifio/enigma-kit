# Commit Trail

One line per commit on a blue trail – message, a colored tag for the kind of change and how long ago, open for who wrote it, and merges that fold the commits they brought in

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 72 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/commit-trail.tsx` |
| Demo at | `src/gallery/demos/commit-trail.tsx` |
| Kernel | `assignLanes`, `Fold`, `formatAgo`, `useRoving` |
| Compose from | `badge`, `tooltip`, `dropdown-menu`, `avatar` |
| Reference | `reference/affectui/references/items/commit-trail-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/commit-trail-clean` with a license |

## How to build it

One line per commit on a rail, newest on top. Backticked names in the message become chips, so parse the message once into text and code parts. A merge folds the commits it brought in and opens them as a short branch beside the rail. A commit that is still being written keeps its place at the top and turns solid when it lands. Opening one shows who wrote it, person and agent apart.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] A merge with 40 commits opens without a jump
- [ ] Time shows short and has the full date in its title
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the branch switcher, then into the trail
- ↑ / ↓: Moves between commits – into an open branch's commits too
- Home / End: First or last commit
- Enter / Space: Opens a commit – on a merge, folds its branch's commits open or closed
- Esc: Closes the open commit, or folds the merge you are on
- Tab: In an open commit: Copy hash
- ↓ / Enter: On the branch switcher: opens the menu – ↑ ↓ Home End move, Enter picks, Esc closes and returns to the switcher

## Open

- A merge shows who made it above the commits it brought in, instead of only folding them: otherwise nobody could see who merged.
- A branch is always drawn in full. A merge with several hundred commits would need the "n older commits" button of the trail as well.
- One level of branches. A merge inside of a merged branch shows as a commit there and doesn't unfold.
- No `maxHeight`, `locale`, `labels` or `kinds`. The trail grows in steps of `limit` instead of scrolling inside.
- The kernel's `assignLanes` isn't used: there are never more than two lanes, and which one a commit is in is already in the data.
