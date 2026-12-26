# Tool Calls Network

Every LLM and tool call of an agent run as rows, like the Network tab of DevTools – a waterfall per call, filters, sorting, and each call's request, response and retries as JSON

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 62 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/tool-calls-network.tsx` |
| Demo at | `src/gallery/demos/tool-calls-network.tsx` |
| Kernel | `linear`, `axisSpan`, `timeTicks`, `useNow`, `useRoving`, `formatDuration`, `formatCount` |
| Compose from | `text-field`, `toggle-group`, `badge`, `code-block`, `resizable`, `scroll-area` |
| Reference | `reference/affectui/references/items/tool-calls-network-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/tool-calls-network-clean` with a license |

## How to build it

Calls as rows with columns and a waterfall, like a browser's network panel. Virtualize above a few hundred rows with a fixed row height. Filters and sorting never touch the open row. The bar shows phases: queued, waiting, streaming. Details open beside the table with request, response and retries as JSON.

## States to design

- `kind / status`: llm, tool, queued, running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] 2,000 calls scroll smoothly
- [ ] Sorting by time returns the original order
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- **A time range over the waterfall.** The reference has an overview strip to pick a stretch of time. Without it the waterfall always shows the whole run, so in a run of an hour a short call is only a mark. It needs a brush with a keyboard twin that charts would want too.
- **Size in bytes.** The column counts tokens. A tool's answer has none, and bytes and tokens in one column can't be sorted together.
- **The waterfall below 560px has no axis.** The bars sit under the names and keep their proportions, but there are no times above them.
- **More than about a million pixels of rows** (some 30,000 calls) can meet the browser's limit for the height of one element. Page such runs on the server.
