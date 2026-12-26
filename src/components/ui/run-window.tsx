"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AgentMark, cx, fits, formatDuration, plural, Style, useControllable, useDrag, useNow, useSize, type Agent } from "@/kernel";
import { Button } from "./button-clean";
import { Card, CardHeader } from "./card-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Run Window – when an agent may run, as a block on a ruler that can be moved and resized.
 * Built for this kit from specs/components/run-window.md.
 *
 * A window is a start and a length on a clock, not two points on a line. That is what makes midnight harmless: the
 * block may leave the ruler on the right and come in again on the left, and is still one window with one label and
 * three sliders. A drag shows a draft; the change is only reported when the hand lets go, so it can be saved as it is.
 */

/** Minutes from midnight, 0 to 1440. An end at or before the start belongs to the next day */
export type WindowTimes = { start: number; end: number };

export type RunWindowProps = {
  /** Null: no window is set */
  value?: WindowTimes | null;
  defaultValue?: WindowTimes | null;
  /** Called after a drag and for every key. With `value` and without this, the window can't be moved */
  onChange?: (next: WindowTimes) => void;
  /** Makes it a picture even where it could be moved */
  readOnly?: boolean;
  /** What the ruler shows, in minutes from midnight. May run past midnight, such as [1080, 1800] for 6 PM to 6 AM */
  range?: [number, number];
  /** What the window snaps to, in minutes. It is at least two of these long */
  step?: number;
  /** Minutes from midnight. Without it the component reads the clock */
  now?: number;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What runs in it */
  label?: string;
  title?: string;
  /** Shows Open */
  onOpen?: () => void;
  loading?: boolean;
  className?: string;
};

const DAY = 1440;
const wrap = (min: number) => ((min % DAY) + DAY) % DAY;

/** How long a window is. The same time twice is a whole day */
export const windowLength = (w: WindowTimes) => wrap(w.end - w.start) || DAY;

/** The parts of a window that lie on the ruler, from left to right: two when midnight is in the way */
export function windowPieces(w: WindowTimes, [from, to]: [number, number]): { start: number; end: number; first: boolean; last: boolean }[] {
  const length = windowLength(w);
  const out = [];
  for (let s = wrap(w.start) - DAY; s < to; s += DAY) {
    const start = Math.max(from, s);
    const end = Math.min(to, s + length);
    if (end > start) out.push({ start, end, first: start === s, last: end === s + length });
  }
  return out;
}

type Part = "move" | "start" | "end";
/** Moves the window or one of its ends by some minutes. It stays on the ruler, on its steps, and between two steps and a day long */
export function changeWindow(w: WindowTimes, part: Part, by: number, { range: [from, to], step }: { range: [number, number]; step: number }): WindowTimes {
  const whole = to - from >= DAY;
  const snap = (v: number) => Math.round(v / step) * step;
  const least = step * 2;
  const length = windowLength(w);
  // Where it lies on this ruler, which may begin before midnight
  let start = wrap(w.start - from) + from;
  let end = start + length;
  if (part === "move") {
    start = snap(start + by);
    if (!whole) start = Math.max(from, Math.min(to - length, start));
    end = start + length;
  } else if (part === "start") {
    start = Math.min(end - least, Math.max(end - (whole ? DAY - step : Infinity), snap(start + by)));
    if (!whole) start = Math.max(from, start);
  } else {
    end = Math.max(start + least, Math.min(start + (whole ? DAY - step : Infinity), snap(end + by)));
    if (!whole) end = Math.min(to, end);
  }
  return { start: wrap(start), end: wrap(end) || DAY };
}

/** Minutes from midnight as people say them: "10 PM", "10:30 PM". `full` always shows the minutes. kernel? */
export function timeOfDay(min: number, full = false): string {
  const m = Math.floor(wrap(min));
  const rest = m % 60;
  return `${Math.floor(m / 60) % 12 || 12}${rest || full ? `:${String(rest).padStart(2, "0")}` : ""} ${m < 720 ? "AM" : "PM"}`;
}

/** "45m", "4h", "4h 15m": no zeros nobody needs */
const lasts = (min: number) => (min < 60 ? `${min}m` : formatDuration(min * 60_000).replace(" 00m", ""));
const span = (min: number) => (min < 1 ? "less than a minute" : min < 60 ? plural(Math.ceil(min), "minute") : lasts(Math.ceil(min)));

/** The sentence: how much is left, or how long until it begins */
export function windowState(w: WindowTimes, now: number): { open: boolean; text: string } {
  const since = wrap(now - w.start);
  const length = windowLength(w);
  return since < length ? { open: true, text: `Open now, ${span(length - since)} left` } : { open: false, text: `Opens in ${span(DAY - since)}` };
}

const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720];
/** Round times on the ruler that keep 60px between them */
export function rulerTicks([from, to]: [number, number], px: number): number[] {
  const step = STEPS.find((s) => (s / (to - from)) * px >= 60) ?? DAY;
  return Array.from({ length: Math.floor(to / step) - Math.ceil(from / step) + 1 }, (_, i) => (Math.ceil(from / step) + i) * step);
}

export function RunWindow({ value, defaultValue = null, onChange, readOnly = value !== undefined && !onChange, range = [0, DAY], step = 15, now: nowProp, agent, label, title = "Run window", onOpen, loading, className }: RunWindowProps) {
  const [times, setTimes] = useControllable<WindowTimes | null>(value, defaultValue, (next) => next && onChange?.(next));
  const track = useRef<HTMLDivElement>(null);
  const { width } = useSize(track);
  const [draft, setDraft] = useState<WindowTimes | null>(null);
  const [part, setPart] = useState<Part | null>(null);
  const wall = useNow(!loading, 15_000, nowProp === undefined ? undefined : 0);
  const clock = new Date(wall);
  const now = nowProp ?? clock.getHours() * 60 + clock.getMinutes() + clock.getSeconds() / 60;

  const [from, to] = range;
  const rules = { range, step };
  const shown = draft ?? times;
  const x = (min: number) => ((min - from) / Math.max(1, to - from)) * 100;
  const pieces = shown ? windowPieces(shown, range) : [];
  // The one label stands in the longer part, and so does the slider that moves the whole window
  const main = pieces.reduce<(typeof pieces)[number] | null>((a, b) => (a && a.end - a.start >= b.end - b.start ? a : b), null);
  const tight = !!shown && (windowLength(shown) / Math.max(1, to - from)) * (width || 600) < 26;
  const state = shown && windowState(shown, now);
  const nowAt = [now - DAY, now, now + DAY].find((n) => n >= from && n <= to);

  function grab(which: Part) {
    const minutes = (dx: number) => {
      const rtl = track.current && getComputedStyle(track.current).direction === "rtl" ? -1 : 1;
      return (dx * rtl * (to - from)) / Math.max(1, width);
    };
    return {
      onStart: () => setPart(which),
      onMove: ({ dx }: { dx: number }) => times && setDraft(changeWindow(times, which, minutes(dx), rules)),
      onEnd: ({ dx }: { dx: number }, cancelled: boolean) => {
        if (times && !cancelled) commit(changeWindow(times, which, minutes(dx), rules));
        setDraft(null);
        setPart(null);
      },
    };
  }
  const commit = (next: WindowTimes) => (next.start !== times?.start || next.end !== times?.end) && setTimes(next);
  const move = useDrag(grab("move"));
  const left = useDrag(grab("start"));
  const right = useDrag(grab("end"));

  function onKeyDown(e: KeyboardEvent, which: Part) {
    if (!times || e.altKey || e.ctrlKey || e.metaKey) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const far = Math.max(step, e.shiftKey ? 30 : step);
    const by = { ArrowRight: far * rtl, ArrowLeft: -far * rtl, ArrowUp: far, ArrowDown: -far, PageUp: 60, PageDown: -60, Home: -DAY, End: DAY }[e.key];
    // A whole day has no first place for a window to go to
    if (by === undefined || (which === "move" && Math.abs(by) === DAY && to - from >= DAY)) return;
    e.preventDefault();
    commit(changeWindow(times, which, by, rules));
  }
  const slider = (which: Part, name: string, min: number, text: string) => (readOnly ? {} : {
    role: "slider", tabIndex: 0, "aria-label": name, "aria-valuemin": from, "aria-valuemax": to, "aria-valuenow": Math.min(to, wrap(min - from) + from || (which === "end" ? to : from)), "aria-valuetext": text, onKeyDown: (e: KeyboardEvent) => onKeyDown(e, which),
  });
  const says = shown && `${timeOfDay(shown.start, true)} to ${timeOfDay(shown.end, true)}`;
  const what = label ?? agent?.name ?? title;

  function add() {
    // An hour from the next full one, or the first one on the ruler
    const next = Math.ceil(now / 60) * 60;
    const start = next >= from && next + 60 <= to ? next : from;
    setTimes(changeWindow({ start: wrap(start), end: wrap(start + 60) || DAY }, "move", 0, rules));
  }

  return (
    <Card as="section" aria-label={title} aria-busy={loading || undefined} className={cx("ds-window", className)}>
      <Style name="run-window">{css}</Style>
      <CardHeader title={title} description={loading ? <Skeleton line="20px" width={132} height={10} /> : state ? state.text : "No window is set"} action={onOpen && !loading && <Button size="sm" variant="secondary" onClick={onOpen}>Open</Button>} />
      <div className="ds-window__ruler">
        <div className="ds-window__track" ref={track} data-part={part ?? undefined} data-open={state?.open || undefined}>
          <div aria-hidden="true">
            {rulerTicks(range, width || 600).map((t) => <span key={t} className="ds-window__tick" data-edge={x(t) < 4 ? "start" : x(t) > 96 ? "end" : undefined} style={{ insetInlineStart: `${x(t)}%` }}><span>{timeOfDay(t)}</span></span>)}
          </div>
          {loading ? <Loading label="Loading the window"><Skeleton width="34%" height={36} radius={7} style={{ position: "absolute", top: 24, insetInlineStart: "28%" }} /></Loading> : [...pieces].sort((a, b) => Number(b === main) - Number(a === main)).map((p) => {
            const px = (x(p.end) - x(p.start)) * (width || 600) / 100;
            const place = { insetInlineStart: `${x(p.start)}%`, width: `${x(p.end) - x(p.start)}%` } as CSSProperties;
            const past = nowAt !== undefined && state?.open ? Math.max(0, Math.min(1, (nowAt - p.start) / (p.end - p.start))) : 0;
            const isMain = p === main;
            return (
              <div
                // Always first and always the same element, so the focus stays when the longer part changes sides at midnight
                key={isMain ? "main" : "rest"} className="ds-window__piece" data-cut-start={!p.first || undefined} data-cut-end={!p.last || undefined} data-fixed={readOnly || undefined}
                {...(readOnly ? {} : { ...move.handle, style: { ...move.handle.style, touchAction: "pan-y", ...place } })} {...(readOnly ? { style: place } : {})}
                {...(isMain && shown ? slider("move", what, shown.start, `${says}, ${lasts(windowLength(shown))}`) : { "aria-hidden": true })}
              >
                {past > 0 && past < 1 && <i style={{ width: `${past * 100}%` }} />}
                {isMain && agent && px >= 40 && <AgentMark id={agent.id} color={state?.open ? agent.color : "var(--ds-muted)"} />}
                {isMain && agent && fits(agent.name, (px - 52) * 0.85) && <span>{agent.name}</span>}
              </div>
            );
          })}
          {nowAt !== undefined && !loading && <b className="ds-window__now" aria-hidden="true" style={{ insetInlineStart: `${x(nowAt)}%` }} />}
          {!readOnly && !loading && shown && says && (
            <>
              {pieces.filter((p) => p.first).slice(0, 1).map((p) => <Grip key="start" side="start" at={x(p.start)} tight={tight} hold={left.handle} {...slider("start", `${what}, start`, shown.start, timeOfDay(shown.start, true))} />)}
              {pieces.filter((p) => p.last).slice(-1).map((p) => <Grip key="end" side="end" at={x(p.end)} tight={tight} hold={right.handle} {...slider("end", `${what}, end`, shown.end, timeOfDay(shown.end, true))} />)}
            </>
          )}
        </div>
        {loading ? <p className="ds-window__foot"><Skeleton line="20px" width={96} height={10} /></p> : shown && says ? (
          <p className="ds-window__foot"><span title={label}>{label}</span><span className="ds-window__when">{says}</span><span>{lasts(windowLength(shown))}</span></p>
        ) : (
          <p className="ds-window__foot"><span>{agent?.name ?? "The agent"} has no time of its own yet.</span>{!readOnly && <Button size="sm" variant="secondary" onClick={add}>Set a window</Button>}</p>
        )}
      </div>
    </Card>
  );
}

/** One end of the window. What the hand can catch lies mostly outside of the block, so a short one still has all three. kernel? */
const Grip = ({ side, at, tight, hold, ...rest }: { side: "start" | "end"; at: number; tight: boolean; hold: ReturnType<typeof useDrag>["handle"] } & Record<string, unknown>) => (
  <div {...rest} className="ds-window__grip" data-side={side} data-tight={tight || undefined} onPointerDown={hold.onPointerDown} style={{ ...hold.style, insetInlineStart: `${at}%` }}><i /></div>
);

const css = `
.ds-window { container-type: inline-size; }
.ds-window__track { position: relative; height: 64px; }
.ds-window__track::before { content: ""; position: absolute; inset: 24px 0 4px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-window__tick { position: absolute; inset-block: 0 4px; width: 1px; display: flex; justify-content: center; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.ds-window__tick[data-edge="start"] { justify-content: flex-start; }
.ds-window__tick[data-edge="end"] { justify-content: flex-end; margin-inline-start: -1px; }
.ds-window__tick:not([data-edge])::after { content: ""; position: absolute; inset: 24px 0 0; background: var(--ds-grid-line); }
.ds-window__piece { --tone: var(--ds-kind-agent); position: absolute; top: 24px; height: 36px; box-sizing: border-box; display: flex; align-items: center; gap: 6px; min-width: 3px; overflow: hidden; border-radius: var(--ds-radius); background: color-mix(in srgb, var(--tone) 22%, var(--ds-surface)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 55%, transparent); color: var(--ds-ink); font-size: 13px; line-height: 20px; font-weight: 500; white-space: nowrap; cursor: grab; }
/* Blue only while it is open */
.ds-window__track[data-open] .ds-window__piece { --tone: var(--ds-accent); }
.ds-window__piece[data-fixed] { cursor: default; }
.ds-window__track[data-part="move"] .ds-window__piece { cursor: grabbing; }
.ds-window__piece > * { position: relative; }
.ds-window__piece > .ds-mark { margin-inline-start: 14px; }
.ds-window__piece > i { position: absolute; inset-block: 0; inset-inline-start: 0; background: color-mix(in srgb, var(--tone) 26%, transparent); }
/* Goes on at the other end of the ruler */
.ds-window__piece[data-cut-start] { --a: transparent; }
.ds-window__piece[data-cut-end] { --b: transparent; }
.ds-window__piece[data-cut-start], .ds-window__piece[data-cut-end] { mask-image: linear-gradient(to right, var(--a, var(--ds-surface)), var(--ds-surface) 14px calc(100% - 14px), var(--b, var(--ds-surface))); }
.ds-window__piece[data-cut-start]:dir(rtl), .ds-window__piece[data-cut-end]:dir(rtl) { mask-image: linear-gradient(to left, var(--a, var(--ds-surface)), var(--ds-surface) 14px calc(100% - 14px), var(--b, var(--ds-surface))); }
.ds-window__piece:focus-visible { outline: none; }
.ds-window__track:has(.ds-window__piece:focus-visible) .ds-window__piece { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-window__grip { position: absolute; top: 24px; width: 24px; height: 36px; box-sizing: border-box; display: flex; align-items: center; cursor: ew-resize; border-radius: var(--ds-radius-sm); }
.ds-window__grip[data-side="start"] { margin-inline-start: -14px; justify-content: flex-end; padding-inline-end: 3px; }
.ds-window__grip[data-side="end"] { margin-inline-start: -10px; padding-inline-start: 3px; }
/* Too short for both inside: they stand next to it */
.ds-window__grip[data-side="start"][data-tight] { margin-inline-start: -26px; }
.ds-window__grip[data-side="end"][data-tight] { margin-inline-start: 2px; }
.ds-window__grip i { width: 3px; height: 14px; border-radius: 2px; background: var(--ds-muted); }
.ds-window__track[data-open] .ds-window__grip i { background: var(--ds-accent-ink); }
.ds-window__grip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-window__now { position: absolute; inset-block: 20px 0; width: 1px; background: var(--ds-accent); pointer-events: none; }
.ds-window__foot { display: flex; align-items: center; gap: 12px; min-height: 24px; margin: 0; margin-top: 6px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-window__foot > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-window__foot > .ds-window__when { color: var(--ds-ink); }
@container (max-width: 380px) {
  .ds-window__foot { flex-wrap: wrap; gap: 2px 12px; }
  .ds-window__foot > span:first-child:not(:only-child) { flex: 1 0 100%; }
  .ds-window__foot > .ds-window__when { flex: 1; }
}
`;
