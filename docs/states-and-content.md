# States and words

Most of the work in an agent interface is what happens when things don't go to plan.

## Every component has these

| State | What it shows |
| --- | --- |
| Loading | Its real outline at its real height, without spinners in every row. After ten seconds, say what takes so long |
| Empty | What will be here and what makes it appear: "No steps yet. They show up here as the run works." |
| One | Looks intended, not like a broken list |
| Too many | The first few and a count. "214 more" opens them |
| Very long text | One line with an ellipsis, whole when opened. Try a 90-character name and a German one |
| Failed | What failed, what that means, what can be done. The rest keeps working |
| Partly there | Shows what it has and says what is missing: "Cost unknown for 2 calls" |
| Offline, or no news for a while | Keeps the last known state and says how old it is. Never shows "running" for something it hasn't heard from |
| Not allowed | Says who can, instead of hiding the button |

## Words for status

Always the same ones, from `STATUS`: Queued, Running, Needs you, Paused, Done, Failed, Stopped, Skipped.

"Needs you" is a request, so it is the only one that addresses the reader. Don't use "Pending", "In progress", "Awaiting input" or "Success" next to it.

## How it talks

- **Say what happened, then what to do.** "The branch is protected. Ask an admin or pick another branch." Not "Error 403".
- **Agents are named, not cute.** "Scout found 11 matches." No "Hang tight" and no "Working its magic".
- **The button says what it does**: "Merge", "Send 3 emails", "Undo". Not "OK" or "Submit".
- **Present while it happens, past when it is over.** "Running tests" becomes "Ran tests". Keep both texts in the data.
- **Numbers are exact, or marked as a guess.** "$0.42", "about 2 minutes".
- **Don't claim more than you know.** "No errors in the last 24 hours", not "Everything is fine".
- **Consequences come before the click.** "3,812 people got this email. It can't be taken back."
- Short sentences, everyday words, no exclamation marks.

## Numbers

| | Example | Function |
| --- | --- | --- |
| Took | 480ms, 2.4s, 1m 04s | `formatDuration(ms)` |
| Still counting | 48s, 1m 04s | `formatDuration(ms, true)` – without tenths, so it doesn't flicker |
| A clock or an axis | 0:42, 1:02:03 | `formatClock(ms)` |
| Money | $0.0042, $41.60, $1,204 | `formatCost(usd)` |
| Tokens, counts | 842, 12.4K, 1.2M | `formatCount(n)` |
| Ago | now, 4m, 2h, 3d | `formatAgo(then, now)` |
| Share | 98.2%, <1% | `formatPercent(share, digits)` – never "100%" for something that isn't |
| Things | 1 file, 2 files | `plural(n, "file")` |

An unknown number is an en dash (–), not 0.

## Demo data

- One believable story. The sample run fixes a rounding error in a checkout, and every demo can show the same one.
- No real companies, people or brands, and no "Lorem ipsum".
- It includes a failure and a wait. A demo where everything works hides the hard half.
- Demo data lives in `src/gallery/`. Nothing in `src/components/` may depend on it.
