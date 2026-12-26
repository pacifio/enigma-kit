# How a component is made

One component, one file, one test, one demo. Follow `src/components/ui/approval-card.tsx` for the shape, and the worked example of the family you are in for the rest.

## The file

```tsx
"use client";

import { cx, plural, Style, useControllable, type Run } from "@/kernel";
import { Button } from "@/components/ui/button-clean";

/*
 * Example Card – what it is for, in one sentence.
 * Built for this kit from specs/components/example-card.md.
 *
 * Two or three sentences on the idea and on what was hard. Not a list of features.
 */

export type ExampleCardProps = {
  run: Pick<Run, "agents" | "spans">;
  /** Ids of the open rows. Leave it out and the card keeps track itself */
  open?: string[];
  defaultOpen?: string[];
  onOpenChange?: (ids: string[]) => void;
  /** Shows Retry. Return a promise and the button waits for it */
  onRetry?: (spanId: string) => void | Promise<unknown>;
  className?: string;
};

export function ExampleCard({ run, open: openProp, defaultOpen = [], onOpenChange, onRetry, className }: ExampleCardProps) {
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  return (
    <section className={cx("ds-example", className)} aria-label="Example">
      <Style name="example-card">{css}</Style>
      <p>{plural(run.spans.length, "step")}, {open.length} open</p>
      {onRetry && <Button size="sm" onClick={() => onRetry(run.spans[0].id)}>Retry</Button>}
      <button type="button" onClick={() => setOpen([])}>Close all</button>
    </section>
  );
}

const css = `
.ds-example { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-example button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
`;
```

## Props

- **Data in, events out.** A component never fetches, stores or knows a URL.
- **Take a slice of `Run`**, not a shape of your own: `Pick<Run, "agents" | "spans">`. That is what lets a tree, a trace and an inbox show the same run. See [data-model.md](data-model.md).
- **What a person can change comes in threes**: `open`, `defaultOpen`, `onOpenChange`. `useControllable` does the work.
- **An action without a handler isn't shown.** No disabled buttons that never work.
- **Time is a prop** (`now`) with the kernel's clock as the default.
- **Room for the caller**: `children` or a `render…` prop where products differ, such as the preview in an approval.
- Comment what isn't obvious: units, what happens when it is left out.

The names in the vendor's reference are a good start for props. The kit's own model wins where they differ.

## Styles

- `<Style name="<slug>">` puts the CSS into the head once, however often the component renders. It needs React 19.
- One short prefix per component: `.ds-appr`, `.ds-trace`. Parts are `.ds-appr__foot`. States are attributes: `[data-open]`, `[aria-selected="true"]`.
- `container-type: inline-size` on the root and `@container` for narrow layouts. Not `@media (max-width)`.
- Logical properties (`margin-inline-start`, `inset-inline-start`), so it mirrors in right-to-left languages.
- `font-variant-numeric: tabular-nums` on every number that changes.
- `min-width: 0` on flex children that hold text, or long names push the layout apart.

## Demo

`src/gallery/demos/<slug>.tsx`, default export, optional `still` prop for pictures. The gallery finds it by itself; `npm run previews -- <slug>` takes its picture for the front page. Use `useSampleRun` from `src/gallery/sample-run.ts` where it fits, so all demos tell the same story. Show the states that matter side by side: the normal one, the one that needs you, the one that failed.

## Test

`<slug>.test.tsx` next to the component. Start it with `// @vitest-environment jsdom`. Test what a person would notice, through roles and names: `getByRole("button", { name: "Approve" })`. At least one test per point under "Done when" that isn't about looks.

Pure logic (placing, grouping, forecasting) is an exported function with its own tests.

## Kernel

| Need | Use |
| --- | --- |
| Durations, clocks, money, counts, "4m ago", "3 minutes" | `waitInWords`, `listed` ("A, B and C"), `formatIn`, `formatRough`, `formatDuration`, `formatClock`, `formatCost`, `formatCount`, `formatAgo`, `formatPercent`, `plural`, and `formatNumber`, `formatDate` for the rest. Never `toLocaleString`: it is many times slower |
| A ticking time | `useNow`, `useElapsed` – one shared timer for the page |
| Status as a glyph or tag | `StatusGlyph`, `StatusTag`, `STATUS` |
| An agent's face | `AgentMark` for 16px, `Avatar kind="agent"` for a tile |
| Fold open and shut | `Fold`, `Chevron` |
| The filled part of a bar | `Fill`, inside a rounded track with `overflow: hidden` |
| Keyframes worked out from data | `Keyframes`. What is in `<Style>` can't change |
| Rows and cards that move | `useGlide` with `data-glide` |
| A pill that opens into a panel, a label that gets longer | `useMorph`, after `useGlide` |
| A label that changes faster than people read | `useCalm`; `usePassed` for "after 8 seconds" |
| A day in a calendar (not a moment) | `Day`, `addDays`, `localDay`, `everyDay` (a slot for each missing one), `weekdayOf`, `weeksOf`, `formatDay`, `formatRange`, `parseDay` |
| File sizes | `formatBytes`, `formatBytesOf` ("3.1 of 8.4 MB") |
| Lines between cards | `useNodeBoxes`, `WireLayer`, `Wire`, `elbow`, `curve`, `loopBack` |
| A diagram of cards and wires | `NodeCard` (`near` for the ring), `NodeMeta`, `NodeDetails`, `NodeMore` ("9 more"), `NodePill` (a state between cards), `DiagramHead`, `Wires`, `wirePath`, `treeStep`, and `NODE_WIDTH`, `NODE_GAP`, `LEVEL_GAP`, `NODE_INDENT`, `DIAGRAM_FROM` |
| Lines back, to itself, or over a card | `loopRoutes` (no line crosses a card), `LoopWires`, `WireLabel` (a word on a wire), `bent` |
| Cards that stand anywhere | `boxStep` (arrow keys), `facing` (which sides a wire joins) |
| Bars in a chart card | `BarPlot` (parts, a limit, new ones from the right), `plotTop`, `ChartTip`, `ChartError` |
| Lanes on a time axis | `TimeLanes`, `TimeTicks`, `TimeBar`, `TimeNow`, `TimeSpot`, `TimeCard`, `TimeMore`, `TimeWait`, `lanePlaces`, `pickLanes`, and `TimeSlide` with `slidingTicks` when now stands still |
| Lines from bar to bar, planned outlines | `TimeWires`, `TimeGhost` |
| An axis from seconds to years | `calendarAxis` (days begin at midnight, months on the first) |
| A table | `TableStyle`, `SortHead`, `nextSort`, `sortRows`, `useSteadyOrder` (rows stand still), `useRowWindow` with `rowSlots` and `RowGap` (thousands of rows), `useLanding`, `isNarrow`, `TABLE_ROW`, `TABLE_HEAD` |
| A stack of cards, one at a time | `useDeck` (who is in front, and `tooSoon` against a double press), `Deck` |
| A moment across all lanes, with its label | `TimeMark`, `TimeBeside` |
| Wait until something was on the screen | `afterPaint` |
| Bands that split and join | `placeFlow`, `FlowPlot`, `useFlowTrace` |
| Cards joined by such bands | `placeCards`, `FlowCards`, `FLOW_CARD` |
| A time left that doesn't jump | `useSteady`, `timeLeft` |
| Tiles as large as what they stand for | `placeTiles`, `TileMap`, `holdOrder`, `fitLabel` |
| The hours of a day, also when the clocks change | `wallMinutes`, `clockChange`, `formatHours`, `saidTwice` |
| Cards that move between columns | `useBoard`, `BoardColumns`, `BoardColumn`, `BoardCard`, `BoardGrip`, `BoardVoice`, `useKeptFocus` |
| Playing a run again | `spansAt` (the run as it stood at a moment), `usePlayhead` |
| A time axis that zooms | `zoomTicks`, `useZoomGlide` |
| Buttons in many rows at once | `useRowActions` (busy and error per row); for one at a time `useAction` |
| Cards that go on by themselves | `useAutoplay` (stops for a pointer, the focus, reduced motion), `AutoNext` |
| Several words marked in a text | `cutAtWords` |
| A rail with dots, lanes and rows | `Rail`, `RailDot`, `LANE` |
| The part of a long list around the current row | `around` |
| What a tool was called with, on one line | `inWords` |
| All of what was sent or came back | `Payload`, `payloadText` |
| Layout | `layoutTree`, `layoutLayers`, `spreadRow` and `trackRows` (its rows and the lines between them), `assignLanes`, `packRows`, `treemap`, `layoutFlow`, `ring`, `stackPlaces` (decks) |
| Which ends of a scroll box have more behind them | `useScrollEdges`; `linear-fade` and `scroll-fade` draw the edge |
| Axes and lines | `linear`, `niceTicks`, `timeTicks`, `clockAxis` (real hours), `axisSpan`, `linePath`, `smoothPath`, `areaPath`, `band` |
| Undo and redo around a value | `useUndo` |
| The last value, while the next one loads | `useLastKnown` |
| A period and the one before it | `daysBefore`, `comparedDays` |
| Exact amounts, also typed ones | `moneyIn` (never through a float) |
| Short dollars for an axis, a cell of a CSV file | `formatDollars`, `csvCell` |
| Parts that must add up | `allot` |
| Arrow keys in a list or grid | `useRoving` |
| Find by name: match, rank, mark the hit, newest answer wins, scroll to a row | `findMatch`, `rankBy`, `Marked`, `useSearch`, `reveal` |
| A page-wide shortcut that stays quiet while someone types | `keysTaken` |
| An action that takes time: no double send, busy, error, focus kept | `useAction`, `errorText` |
| Dragging | `useDrag`, plus a keyboard way of your own |
| Text from a model | `useCalmText` (stands still when stopped or selected), `useWordStream`, `RichText`, `useFollow` |
| Say it to a screen reader | `Announce`, `Hidden` |
| A number that rolls | `useRolling`, `Rolling` as its own part so the card isn't redrawn |
| Up or down by 12.4%, as a badge and in words | `Change`, `changeWords` (shares: 0.124) |
| Colors that stay with an id whatever its rank | `keepColors` |

If two components need the same thing and it isn't here, add it to the kernel with a test. Don't copy it.
