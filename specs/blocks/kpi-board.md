# KPI Board

The top of a dashboard – three trend cards, an overview chart that compares this period with the last, and a focus card; every number rolls when the range changes

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 159 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/kpi-board.tsx` |
| Demo at | `src/gallery/demos/kpi-board.tsx` |
| Kernel | `useControllable`, `useSize` |
| Compose from | `stat-card`, `trend-chart`, `segmented-control`, `card`, `select` |
| Reference | `reference/affectui/references/items/kpi-board-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/kpi-board-clean` with a license |

## How to build it

The top of a dashboard: three small cards, one large chart, one focus card. All read one range. Every range is its own data set, so switching is a lookup, and the previous numbers stay visible, dimmed, until the new ones arrive. Compare like with like: the same number of days.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] No layout shift between ranges
- [ ] Comparison days are named
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the pickers, the charts and the action
- Enter / Space / ↓: On a picker: opens its menu
- ↑ / ↓ / Home / End: In an open menu: moves through the choices
- Enter: Picks the highlighted choice
- Esc: Closes the menu without changing anything
- ← / → / Home / End: On a chart: steps through the days and shows that day's value; Esc lets go

## Needs these first

- [Stat Card](../components/stat-card.md)
- [Trend Chart](../components/trend-chart.md)

## Open

- **The chart types of the reference beyond line and area.** Trend Chart draws them, but a switch for each card is not what the spec asks for.
- **First load below 420px.** The legend of a chart moves above it there, and Kpi Chart keeps no place for it while loading, so the first load moves the page by about 26px. Changing the range does not.
- **Dates without a year next to dates from another year** get years on both sides, which makes the line under the title long on a phone.
