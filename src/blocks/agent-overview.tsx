"use client";

import { useId, useRef, type ReactNode } from "react";
import { Announce, ChartError, cx, Style, useControllable, useSize, useLastKnown } from "@/kernel";
import { AgentTimeSplit, type AgentTimeSplitProps } from "@/components/ui/agent-time-split";
import { Button } from "@/components/ui/button-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { LatencyRange, type LatencyRangeProps } from "@/components/ui/latency-range";
import { RunTransit, type RunTransitProps } from "@/components/ui/run-transit";
import { RunWindow, type RunWindowProps } from "@/components/ui/run-window";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { TokenBudget, type TokenBudgetProps } from "@/components/ui/token-budget";
import { ToolActivity, type ToolActivityProps } from "@/components/ui/tool-activity";

/*
 * Agent Overview – one agent's page: what it did, what it costs, how fast it is, what it is doing and when it may run.
 * Built for this kit from specs/blocks/agent-overview.md.
 *
 * What was hard is that six cards are one statement. They change together or not at all: the numbers of a range come
 * as one set, and the last set stays, dimmed, until the next one is complete. Each card draws its own states, and the
 * page has only one of its own. An agent that never ran gets one answer instead of five empty charts.
 */

export type OverviewRange = { id: string; label: string };
/** What the cards show for one range. Leave a card out and the others close up */
export type OverviewData = {
  activity?: ToolActivityProps;
  timeSplit?: AgentTimeSplitProps;
  budget?: TokenBudgetProps;
  latency?: LatencyRangeProps;
  /** What it carries now, or carried last in a range that is over */
  transit?: RunTransitProps;
  window?: RunWindowProps;
};
export type OverviewCard = keyof OverviewData;

export type AgentOverviewProps = {
  /** The agent */
  title: string;
  subtitle?: string;
  /** One switch for all cards. With one range there is none */
  ranges: OverviewRange[];
  range?: string;
  defaultRange?: string;
  /** Load the range here if it isn't in `data` yet */
  onRangeChange?: (id: string) => void;
  /** By range. While one is missing, the cards of the last one stay, dimmed */
  data: Record<string, OverviewData | undefined>;
  /** Gives every card an Open button */
  onOpen?: (card: OverviewCard, range: string) => void;
  /** The agent never ran. One answer instead of five empty charts. The run window stays, if there is one */
  isNew?: boolean;
  newText?: string;
  /** What to do about it: a button that starts the first run */
  newAction?: ReactNode;
  /** Why the range didn't load, as a sentence */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const TITLES = { activity: "Tool calls", timeSplit: "Time", budget: "Tokens per run", latency: "Response time", transit: "Current job", window: "Run window" };
const NONE: never[] = [];
/** From here on there are three columns, and the large card is as high as the two next to it. The CSS below says the same */
const [WIDE, TALL] = [1060, 236];

export function AgentOverview({ title, subtitle, ranges, range: rangeProp, defaultRange, onRangeChange, data, onOpen, isNew, newText = "What it does, what it costs and how fast it is show up here after the first run.", newAction, error, onRetry, className }: AgentOverviewProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const { width } = useSize(root);
  const [range, setRange] = useControllable(rangeProp, defaultRange ?? ranges[0]?.id ?? "", onRangeChange);
  const { shown, old } = useLastKnown(data[range]);
  const first = !shown && !error && !isNew;
  const d: OverviewData = shown ?? {};
  const nameOf = (id: string) => ranges.find((r) => r.id === id)?.label ?? "";

  const open = (card: OverviewCard) => onOpen && shown && (() => onOpen(card, range));
  const button = (card: OverviewCard, name = TITLES[card]) => {
    const go = open(card);
    return go && <Button size="sm" variant="secondary" aria-label={`Open ${name}`} onClick={go}>Open</Button>;
  };
  const has = (card: OverviewCard) => first || !!d[card];

  return (
    <section ref={root} className={cx("ds-overview", className)} aria-labelledby={`${uid}-t`} aria-busy={first || (old && !error) || undefined}>
      <Style name="agent-overview">{css}</Style>
      <header>
        <div>
          <h2 id={`${uid}-t`} title={title}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {ranges.length > 1 && !isNew && <SegmentedControl size="sm" aria-label="Range" options={ranges.map((r) => ({ value: r.id, label: r.label }))} value={range} onChange={setRange} />}
      </header>
      {error && <ChartError text={error} onRetry={onRetry} />}
      {isNew ? (
        <div className="ds-overview__new">
          <EmptyState title={`${title} hasn't run yet`} text={newText} action={newAction} />
          {d.window && <RunWindow title={TITLES.window} onOpen={open("window") || undefined} {...d.window} />}
        </div>
      ) : (shown || first) && (
        <div className="ds-overview__grid" data-old={old || undefined}>
          {has("activity") && <ToolActivity title={TITLES.activity} tools={NONE} days={NONE} loading={first} action={button("activity", d.activity?.title)} {...d.activity} />}
          {has("timeSplit") && <AgentTimeSplit title={TITLES.timeSplit} slices={NONE} loading={first} onOpen={open("timeSplit") || undefined} {...d.timeSplit} />}
          {has("budget") && <TokenBudget title={TITLES.budget} runs={NONE} loading={first} action={button("budget", d.budget?.title)} {...d.budget} />}
          {/* Its two neighbors stand on top of each other where there are three columns */}
          {has("latency") && <LatencyRange title={TITLES.latency} points={NONE} loading={first} height={width >= WIDE ? TALL : undefined} action={button("latency", d.latency?.title)} {...d.latency} className={cx("ds-overview__wide", d.latency?.className)} />}
          {has("transit") && (d.transit ? <RunTransit onOpen={open("transit") || undefined} {...d.transit} /> : <RunTransit title={TITLES.transit} from={{ name: "" }} to={{ name: "" }} agent={{ id: "", name: "" }} loading />)}
          {has("window") && <RunWindow title={TITLES.window} loading={first} onOpen={open("window") || undefined} {...d.window} />}
        </div>
      )}
      <Announce>{first || (old && !error) ? `Loading ${nameOf(range)}` : shown ? `Showing ${nameOf(range)}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-overview { container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-overview > header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
.ds-overview > header > div:first-child { min-width: 0; }
.ds-overview h2 { margin: 0; font-size: 16px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-overview > header p { margin: 0; color: var(--ds-muted); }
.ds-overview > .ds-cherr { margin: 0; }
/* Cards in a row are as high as the highest one: they stretch, which is what a grid does by itself */
.ds-overview__grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; transition: opacity var(--ds-dur-2) ease; }
.ds-overview__grid[data-old] { opacity: 0.5; }
.ds-overview__grid > *, .ds-overview__new > * { box-sizing: border-box; min-width: 0; max-width: none; margin: 0; }
.ds-overview__new { display: grid; gap: 12px; }
@container (min-width: 720px) {
  .ds-overview__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-overview__grid > :last-child:nth-child(odd) { grid-column: 1 / -1; }
}
@container (min-width: 1060px) {
  .ds-overview__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ds-overview__grid > :last-child:nth-child(odd) { grid-column: auto; }
  .ds-overview__grid > .ds-overview__wide { grid-column: span 2; }
  .ds-overview__grid > .ds-overview__wide:nth-last-child(3) { grid-row: span 2; }
}
@media (prefers-reduced-motion: reduce) { .ds-overview__grid { transition: none; } }
`;
