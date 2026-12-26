# Revenue Chat

A chat that answers with charts, on its own – KPI cards, a trend against last year, a split by region or a forecast; drag across a line or click a bar to ask about just that part

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 173 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/revenue-chat.tsx` |
| Demo at | `src/gallery/demos/revenue-chat.tsx` |
| Kernel | `useWordStream`, `useControllable`, `useDrag`, `useFollow`, `RichText` |
| Compose from | `trend-chart`, `stat-card`, `chat-composer`, `breakdown-chart`, `skeleton` |
| Reference | `reference/affectui/references/items/revenue-chat.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/revenue-chat` with a license |

## How to build it

A chat that answers with charts. An answer is text plus a typed chart spec; validate the spec and fall back to a table if it doesn't fit. Dragging over a stretch of a chart puts it into the composer as a chip, so the next question is about that part. Numbers come from a query and never from the model's prose.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] An invalid spec never breaks the thread
- [ ] Each chart can show the rows behind it
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Into a chart – ← / → step through its points, Home / End jump
- Enter / ← / →: On a line chart: Enter starts a pick at the highlighted point, the arrows stretch it, Enter again opens the field to ask about it
- Enter / Space: On a bar: pick it and ask about it
- Enter: In the composer or the field over a pick: ask
- Esc: Close the field over a pick – back to the chart it came from

## Needs these first

- [Trend Chart](../components/trend-chart.md)
- [Stat Card](../components/stat-card.md)
- [Chat Composer](../components/chat-composer.md)
- [Breakdown Chart](../components/breakdown-chart.md)

## Open

- **Numbers in the text.** Cards, charts and marked parts are worked out from the rows. What the model writes in a sentence is shown as it is and can't be checked here. Tell it to leave numbers to the cards.
- **A field above the marked part.** The reference asks right there. Here the part goes into the composer as a chip, as the spec says.
- **One part per question.** Marking another one replaces the first.
- **A gap before the forecast.** The line isn't joined to the last actual value, because no row has a number for that.
- **Marking reads the plot area from Trend Chart's lines.** Trend Chart should draw the band and report it, then `plotOf` can go.
