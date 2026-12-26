"use client";

import { useRef, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { Button } from "../components/ui/button-clean";
import { Popover } from "../components/ui/popover-clean";
import { Loading, Skeleton } from "../components/ui/skeleton-clean";
import { formatClock, formatDuration, formatRough, plural } from "./format";
import { useNodeBoxes, useSize } from "./measure";
import { bent, elbow } from "./path";
import { clockAxis, timeTicks } from "./scale";
import { cx, Style, Wire, WireLayer } from "./ui";

/*
 * Lanes on a time axis, with the measures of trace-waterfall: 28px a row, a 12px bar 8px down, names in 34% (at least
 * 150px), 24px of axis on top. All bars lie in one layer over the lanes, so their order in the document is free.
 */

export type TimeLane = { id: string; label: ReactNode; /** Rows of bars, more than one when some overlap */ rows?: number };
export type LanePlace = { lanes: number; rows: number };

/** How many lanes and rows lie above each lane. The rest of its place is CSS, because it differs on a narrow card */
export function lanePlaces(lanes: TimeLane[]): Map<string, LanePlace> {
  const out = new Map<string, LanePlace>();
  let rows = 0;
  lanes.forEach((l, i) => {
    out.set(l.id, { lanes: i, rows });
    rows += Math.max(1, l.rows ?? 1);
  });
  return out;
}

/** Which lanes to show when there are too many: those that must be seen, then the first ones, all in their old order */
export function pickLanes<T>(all: T[], limit: number, must: (lane: T) => boolean): T[] {
  if (all.length <= limit + 1) return all;
  let room = Math.max(0, limit - all.filter(must).length);
  return all.filter((l) => must(l) || room-- > 0);
}

/** Names on the left, an empty field on the right that has the time axis on top. Its children place themselves in percent */
export function TimeLanes({ lanes, head = "Agent", field, children }: { lanes: TimeLane[]; head?: string; /** The field, to measure its width */ field?: Ref<HTMLDivElement>; children: ReactNode }) {
  return (
    <div className="ds-time">
      <Style name="time-lanes">{timeCss}</Style>
      <div className="ds-time__in">
        <p className="ds-time__head">{head}</p>
        <ul className="ds-time__names">
          {lanes.map((l) => <li key={l.id} style={{ "--rows": Math.max(1, l.rows ?? 1) } as CSSProperties}>{l.label}</li>)}
        </ul>
        <div className="ds-time__field" ref={field}>{children}</div>
      </div>
    </div>
  );
}

/** Labels on top and one set of gridlines behind all lanes. `place` gives percent of the field. `sliding`: they move, so none is at an edge */
export const TimeTicks = ({ ticks, place, label, sliding }: { ticks: number[]; place: (t: number) => number; label: (t: number) => string; sliding?: boolean }) => (
  <div aria-hidden="true">
    {ticks.map((t) => {
      const x = place(t);
      return <span key={t} className="ds-time__tick" data-edge={sliding ? undefined : x >= 0 && x < 3 ? "start" : x > 97 && x <= 100 ? "end" : undefined} style={{ insetInlineStart: `${x}%` }}><span>{label(t)}</span>{(sliding || x !== 0) && <i />}</span>;
    })}
  </div>
);

export const TimeNow = ({ at }: { /** Any inset: "62%" */ at: string }) => <b className="ds-time__now" aria-hidden="true" style={{ insetInlineStart: at }} />;

/** Anything else that belongs into a row, such as a label that stays where it is while the bars slide */
export const TimeSpot = ({ place, row = 0, style, className, children }: { place: LanePlace; row?: number; style?: CSSProperties; className?: string; children: ReactNode }) => (
  <span className={cx("ds-time__spot", className)} style={{ ...style, "--lanes": place.lanes, "--at": place.rows + row } as CSSProperties}>{children}</span>
);

export type TimeBarProps = {
  id: string;
  /** From lanePlaces, and the row inside the lane */
  place: LanePlace;
  row?: number;
  /** Percent of the field. Without `end` it goes on past the edge, for a field that cuts it off at now */
  start: number;
  end?: number;
  color: string;
  /** Hatched: stood still for a person */
  hatched?: boolean;
  /** Goes on: its end is not round */
  open?: boolean;
  /** Next to the bar, on the side where there is room */
  label?: ReactNode;
  side?: "after" | "before";
  title?: string;
  /** A bar that opens something is a button and needs a name. One without is a picture for the eye */
  name?: string;
  expanded?: boolean;
  onOpen?: (bar: HTMLButtonElement) => void;
  keys?: Record<string, unknown>;
};
export function TimeBar({ id, place, row = 0, start, end, color, hatched, open, label, side = "after", title, name, expanded, onOpen, keys }: TimeBarProps) {
  const style = { "--lanes": place.lanes, "--at": place.rows + row, color, insetInlineStart: `${start}%`, insetInlineEnd: end === undefined ? "-10000%" : undefined, width: end === undefined ? undefined : `max(3px, ${end - start}%)` } as CSSProperties;
  const all = { className: "ds-time__bar", title, "data-bar": id, "data-node": id, "data-hatched": hatched || undefined, "data-open": open || undefined, style };
  const text = label !== undefined && <span className="ds-time__label" data-side={side}>{label}</span>;
  return onOpen ? <button type="button" {...all} aria-label={name} aria-haspopup="dialog" aria-expanded={!!expanded} onClick={(e) => onOpen(e.currentTarget)} {...keys}>{text}</button> : <span {...all} aria-hidden="true">{text}</span>;
}

/** What a bar opens: what it was, the facts, and for one that waits the two answers */
export function TimeCard({ open, anchor, onClose, title, who, facts = [], text, wrong, busy, error, onApprove, onReject, onOpen }: {
  open: boolean; anchor: RefObject<HTMLElement | null>; onClose: () => void; title: string; who?: ReactNode; facts?: [string, ReactNode][];
  /** The question, or what came out of it */ text?: string; wrong?: string; busy?: "approve" | "reject" | null; error?: string; onApprove?: () => void; onReject?: () => void; onOpen?: () => void;
}) {
  return (
    <Popover open={open} onClose={onClose} anchor={anchor} title={title} description={who} width={288} className="ds-time__card">
      <Style name="time-lanes">{timeCss}</Style>
      {text && <p>{text}</p>}
      {wrong && <p data-wrong="">{wrong}</p>}
      {facts.length > 0 && <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {error && <p data-wrong="" role="alert">{error}</p>}
      {(onApprove || onReject || onOpen) && (
        <div className="ds-time__acts">
          {onApprove && <Button size="sm" loading={busy === "approve"} disabled={busy === "reject"} onClick={onApprove}>Approve</Button>}
          {onReject && <Button size="sm" variant={onApprove ? "ghost" : "secondary"} loading={busy === "reject"} disabled={busy === "approve"} onClick={onReject}>Reject</Button>}
          {onOpen && <Button size="sm" variant="secondary" onClick={onOpen}>Open</Button>}
        </div>
      )}
    </Popover>
  );
}

/** The lanes folded away. With none hidden it folds them again */
export const TimeMore = ({ hidden, what = "agent", onToggle }: { hidden: number; /** One of what is folded away */ what?: string; onToggle: () => void }) => <button type="button" className="ds-time__more" onClick={onToggle}>{hidden ? plural(hidden, `more ${what}`) : "Show fewer"}</button>;

/** A moment on the axis, as a line across all lanes: dashed, or in the color of now */
export const TimeMark = ({ at, live }: { /** Percent of the field */ at: number; live?: boolean }) => (
  <i className="ds-tmark" data-live={live || undefined} aria-hidden="true" style={{ insetInlineStart: `${at}%` }} />
);
/** A label at a moment instead of at a bar: a line, or two bars that share one. For the eye only, say it in the lane as well */
export const TimeBeside = ({ at, place, side = "after", children }: { at: number; place: LanePlace; side?: "before" | "after"; children: ReactNode }) => (
  <TimeSpot place={place} className="ds-tmark__at" style={{ insetInlineStart: `${at}%`, pointerEvents: "none" }}><span className="ds-time__label" data-side={side} aria-hidden="true">{children}</span></TimeSpot>
);

/** Lanes that are on their way: the same heights and columns, so nothing jumps when they arrive */
export function TimeWait({ label, head }: { label: string; head?: string }) {
  const lanes = [64, 88, 52].map((w, i): TimeLane => ({ id: `${i}`, label: <><Skeleton width={16} height={16} radius={4} style={{ marginTop: 2 }} /><Skeleton line="20px" width={w} height={10} /></> }));
  const places = lanePlaces(lanes);
  return <Loading label={label} style={{ display: "block" }}><TimeLanes lanes={lanes} head={head}>{[[0, 44], [18, 76], [40, 92]].map(([a, b], i) => <TimeBar key={i} id={`${i}`} place={places.get(`${i}`)!} start={a} end={b} color="var(--ds-border-strong)" />)}</TimeLanes></Loading>;
}

/** Where something was planned to be: a dashed outline, a little larger than a bar, so that it stays visible around it. */
export const TimeGhost = ({ id, place, row = 0, start, end }: { id?: string; place: LanePlace; row?: number; start: number; end: number }) => (
  <>
    <Style name="time-ghost">{ghostCss}</Style>
    <TimeSpot place={place} row={row} style={{ insetInlineStart: `${start}%`, width: `max(5px, ${end - start}%)` }}><i className="ds-ghost" data-ghost={id} aria-hidden="true" /></TimeSpot>
  </>
);
const ghostCss = `
.ds-ghost { position: absolute; inset-inline: -2px; top: calc(var(--bar, 8px) - 3px); box-sizing: border-box; height: 18px; border: 1px dashed color-mix(in srgb, var(--ds-muted) 70%, transparent); border-radius: 5px; pointer-events: none; }
`;

export type TimeLink = {
  id: string;
  /** Ids of two bars */
  from: string;
  to: string;
  /** Percent of the field: where it leaves the first bar and where the second one begins */
  start: number;
  end: number;
  active?: boolean;
  dashed?: boolean;
  /** Whose line it is. Without it gray, or blue while `active` */
  color?: string;
  muted?: boolean;
  /** Runs one light along it. Set it for as long as it is news, and the picture still follows from the data alone */
  light?: boolean;
  /** Grows from its start when it first shows, with the light at its tip */
  draw?: boolean;
  /** Ms to hold both back */
  delay?: number;
  /** Turns only once: right where it leaves ("first"), or right where it arrives ("last"). Without it in the middle, twice */
  turn?: "first" | "last";
};
/**
 * Lines from bar to bar, behind them. Put the bars inside. Across comes from the axis, so a line never lags behind a
 * bar that moved; up and down is measured, because it differs on a narrow card. Change `layout` when bars change lanes.
 */
export function TimeWires({ links, layout, children }: { links: TimeLink[]; layout: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const [boxes] = useNodeBoxes(box, `${layout}|${links.map((l) => l.id).join()}`);
  return (
    <div className="ds-twires" ref={box}>
      <Style name="time-wires">{wiresCss}</Style>
      <WireLayer width={width} height={height}>
        {links.map((l) => {
          const [a, b] = [boxes.get(l.from), boxes.get(l.to)];
          if (!a || !b) return null;
          const to = { x: (l.end / 100) * width, y: b.y + b.height / 2 };
          const from = { x: (l.start / 100) * width, y: a.y + a.height / 2 };
          // In the middle at least 12px across, or the line would be a stroke without a bend
          const d = l.turn ? bent([from, l.turn === "first" ? { x: from.x, y: to.y } : { x: to.x, y: from.y }, to], 6) : elbow({ x: Math.min(from.x, to.x - 12), y: from.y }, to, 6, "right");
          return <Wire key={l.id} d={d} draw={l.draw} delay={l.delay} active={l.active} dashed={l.dashed} color={l.color} muted={l.muted} light={l.light} lightColor={l.color} />;
        })}
      </WireLayer>
      {children}
    </div>
  );
}
const wiresCss = `
.ds-twires { position: absolute; inset: 0; }
.ds-twires ul { list-style: none; margin: 0; padding: 0; }
.ds-twires span.ds-time__bar { pointer-events: none; }
/* Time moves the bars at once, so nothing may ease after them */
.ds-twires .ds-wire > path:first-child { transition: none; }
`;

/** Whether a label fits into `px`, at 11px type. A guess that is a little too wide */
export const fits = (text: string, px: number) => text.length * 6.2 + 14 <= px;

/** The length of a stretch: seconds while there are only seconds, then "12m", "1h 02m" */
export const stretch = (ms: number) => (ms < 60_000 ? formatDuration(ms, true) : formatRough(ms));

/** Round times in a window that slides. Below ten minutes they count from the start of the run, not of the window */
export function slidingTicks(startedAt: number, from: number, to: number, px: number): { ticks: number[]; label: (t: number, exact?: boolean) => string } {
  if (to - from >= 600_000) {
    const axis = clockAxis(startedAt + from, startedAt + to, px, 72);
    return { ticks: axis.ticks.map((t) => t - startedAt), label: (t, exact) => axis.label(startedAt + t, exact) };
  }
  const step = timeTicks(to - from, px, 72)[1] ?? to - from;
  const first = Math.max(0, Math.ceil(from / step));
  return { ticks: Array.from({ length: Math.max(0, Math.floor(to / step) - first + 1) }, (_, i) => (first + i) * step), label: (t) => formatClock(t) };
}

/** A layer that slides under a window. `by` is percent of the time it shows, `after` the px it keeps free for what is still ahead */
export const TimeSlide = ({ by, after, ahead, children }: { by: number; after: number; /** Shows also what lies ahead of now */ ahead?: boolean; children: ReactNode }) => (
  <div className="ds-time__clip" data-ahead={ahead || undefined} style={{ insetInlineEnd: ahead ? 0 : after }}>
    <div className="ds-time__slide" style={{ insetInlineEnd: ahead ? after : 0, transform: `translateX(${by}%)` }}>{children}</div>
  </div>
);

const timeCss = `
.ds-time { container-type: inline-size; }
.ds-time__in { --name: max(150px, 34%); --row: 28px; --lead: 0px; --bar: 8px; position: relative; padding-bottom: 4px; }
.ds-time__head { box-sizing: border-box; height: 24px; margin: 0 0 4px; padding: 3px 16px 0; border-block: 0.5px solid var(--ds-border); font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-time__names { list-style: none; margin: 0; padding: 0; }
.ds-time__names > li { box-sizing: border-box; display: flex; align-items: flex-start; gap: 6px; width: var(--name); height: calc(var(--lead) + var(--rows) * var(--row)); padding: 4px 12px 0 16px; line-height: 20px; }
.ds-time__names > li > * { flex: none; }
.ds-time__names > li > :is(.ds-mark, .ds-glyph) { margin-top: 2px; }
.ds-time__names > li > span:not([style]) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-time__names > li > span:not([style]):first-of-type { flex: 0 1 auto; }
.ds-time__names small { color: var(--ds-muted); font-size: 12px; white-space: nowrap; }
.ds-time__field { position: absolute; inset-block: 0; inset-inline: var(--name) 16px; }
.ds-time__tick { position: absolute; inset-block: 0; width: 0; padding-top: 4px; display: flex; justify-content: center; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.ds-time__tick[data-edge="start"] { justify-content: flex-start; }
/* The last one may reach over the field, but not over the card */
.ds-time__tick[data-edge="end"] { justify-content: flex-end; }
.ds-time__tick[data-edge="end"] > span { margin-inline-end: -8px; }
.ds-time__tick i, .ds-time__now { position: absolute; inset-block: 24px 0; width: 1px; background: var(--ds-grid-line); }
.ds-time__tick i { inset-inline-start: 0; }
.ds-time__now { background: color-mix(in srgb, var(--ds-accent) 60%, transparent); pointer-events: none; }
.ds-time__bar { all: unset; }
.ds-time__bar.ds-time__bar, .ds-time__spot { position: absolute; top: calc(28px + (var(--lanes) + 1) * var(--lead) + var(--at) * var(--row)); height: var(--row); }
.ds-time__bar::before { content: ""; position: absolute; inset-inline: 0; top: var(--bar); height: 12px; border-radius: 3.5px; background: color-mix(in srgb, currentColor 34%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 60%, transparent); }
.ds-time__bar[data-open]::before { border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-time__bar[data-hatched]::before { background: repeating-linear-gradient(-45deg, color-mix(in srgb, currentColor 52%, var(--ds-surface)) 0 2px, color-mix(in srgb, currentColor 14%, var(--ds-surface)) 2px 5px); }
.ds-time button.ds-time__bar { cursor: pointer; }
/* A short bar is still 24px to the finger */
.ds-time button.ds-time__bar::after { content: ""; position: absolute; inset-block: 0; inset-inline: min(0px, (100% - 24px) / 2); }
.ds-time button.ds-time__bar:is(:hover, [aria-expanded="true"])::before { box-shadow: inset 0 0 0 1px currentColor; }
.ds-time button.ds-time__bar:focus-visible::before { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-tmark { position: absolute; inset-block: 24px 0; width: 0; border-inline-start: 1px dashed var(--ds-muted); pointer-events: none; }
.ds-tmark[data-live] { border-inline-start: 1px solid color-mix(in srgb, var(--ds-accent) 60%, transparent); }
.ds-time__label { position: absolute; top: calc(var(--bar) - 2px); display: flex; gap: 6px; margin-inline: -3px; padding-inline: 3px; background: var(--ds-surface); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-time__label[data-side="after"] { inset-inline-start: calc(100% + 6px); }
.ds-time__label[data-side="before"] { inset-inline-end: calc(100% + 6px); }
.ds-time em { font-style: normal; color: var(--ds-ink); }
.ds-time em[data-bad] { color: var(--ds-danger); }
.ds-time em[data-ask] { color: var(--ds-warning); }
.ds-time__card p, .ds-time__card dl, .ds-time__card dd { margin: 0; }
.ds-time__card .ui-popc__desc { display: flex; align-items: center; gap: 6px; }
.ds-time__card.ds-time__card > * + * { margin-top: 10px; }
.ds-time__card > p { overflow-wrap: anywhere; }
.ds-time__card > p[data-wrong] { color: var(--ds-danger); }
.ds-time__card dl { display: grid; gap: 2px; }
.ds-time__card dl > div { display: flex; justify-content: space-between; gap: 12px; }
.ds-time__card dt { flex: none; color: var(--ds-muted); }
.ds-time__card dd { min-width: 0; text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-time__acts { display: flex; gap: 6px; }
.ds-time__more { all: unset; box-sizing: border-box; display: block; margin: 0 0 8px 12px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-time__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-time__clip { position: absolute; inset-block: 0; inset-inline-start: 0; overflow: clip; mask-image: linear-gradient(to right, transparent, var(--ds-ink) 16px); mask-mode: alpha; pointer-events: none; }
.ds-time__clip:dir(rtl) { mask-image: linear-gradient(to left, transparent, var(--ds-ink) 16px); }
.ds-time__clip[data-ahead] { mask-image: linear-gradient(to right, transparent, var(--ds-ink) 16px calc(100% - 48px), transparent); }
.ds-time__slide { position: absolute; inset-block: 0; inset-inline-start: 0; will-change: transform; }
/* Narrow: names on their own line above the bars instead of a squeezed column */
@container (max-width: 520px) {
  .ds-time__in { --name: 16px; --row: 20px; --lead: 26px; --bar: 4px; }
  .ds-time__names { position: relative; z-index: 1; pointer-events: none; }
  .ds-time__names > li { width: auto; }
  .ds-time__names > li > * { pointer-events: auto; }
  .ds-time__names > li > .ds-mark, .ds-time__names > li > small, .ds-time__names > li > span:not([style]) { background: var(--ds-surface); }
  .ds-time__head { position: relative; color: transparent; }
}
`;
