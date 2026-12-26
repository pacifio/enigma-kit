"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import {
  agentColor, AgentMark, Announce, areaPath, cx, fits, formatCount, formatPercent, formatRough, lanePlaces, linear, linePath, listed, niceTicks, pickLanes, Style, TimeBar, TimeBeside, TimeGhost, TimeLanes, TimeMore, TimeNow, TimeTicks, TimeWait,
  useControllable, useDrag, useSize, wallText, type LanePlace, type TimeLane,
} from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { NumberInput } from "./number-input-clean";
import { Popover } from "./popover-clean";
import { rulerTicks } from "./run-window";
import { Select } from "./select-clean";
import { Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Rate Limit Planner – when the runs of a day start, so that together they stay under the limit of an API.
 * Built for this kit from specs/components/rate-limit-planner.md, on the lanes shared with blocked-on-you.
 *
 * A run is three numbers: how long its load climbs, how long it holds, and how fast it fades. The curve on top is
 * their sum every five minutes and nothing else, so Spread out can try start times on the same function that draws it.
 * Spread out isn't after the lowest peak there is. It moves as little as it takes to get under the line, because every
 * run that starts at another time is one that somebody has to be told about.
 */

export type PlannedRun = {
  id: string;
  name: string;
  /** Minutes after midnight, 0 to 1440 */
  at: number;
  /** The most it uses, in the unit of the limit */
  peak: number;
  /** Minutes until it uses that much */
  rise?: number;
  /** Minutes it goes on using that much */
  hold?: number;
  /** Minutes until half of it is left, once it fades */
  halfLife?: number;
  /** Of the mark, and of its part of the curve */
  color?: string;
};

export type RateLimitPlannerProps = {
  /** With it and without `onRunsChange` the plan can only be read */
  runs?: PlannedRun[];
  defaultRuns?: PlannedRun[];
  /** After every key, when a drag ends, and after Spread out, Add run, Remove and Undo */
  onRunsChange?: (runs: PlannedRun[]) => void;
  /** What the API allows at one time */
  limit: number;
  /** Share of the limit to stay under. Spread out aims for it, and above it the plan is close to the limit */
  buffer?: number;
  /** "tokens a minute" */
  unit?: string;
  /** The hour the day begins at. It is 24 hours long, over midnight */
  startHour?: number;
  /** Minutes after midnight, for a plan of today: what has started stays, and nothing moves before it. Leave it out for any other day */
  now?: number;
  /** Minutes a run snaps to */
  step?: number;
  /** The run whose settings are open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Rows before the rest folds away. Those that make up a peak over the limit are always there */
  rows?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/* ---------- The load ---------- */

const DAY = 1440;
/** Minutes between two points of the curve */
const EVERY = 5;
const POINTS = DAY / EVERY + 1;
const some = (v: number | undefined, or: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : or);
const shapeOf = (r: PlannedRun) => ({ peak: some(r.peak, 0), rise: some(r.rise, 30), hold: some(r.hold, 0), halfLife: some(r.halfLife, 45) });

/** What a run uses, `since` minutes after it started: up in an S, level, then half and half again */
export function loadOf(run: PlannedRun, since: number): number {
  const { peak, rise, hold, halfLife } = shapeOf(run);
  if (since < 0) return 0;
  if (since < rise) { const p = since / rise; return peak * p * p * (3 - 2 * p); }
  const fading = since - rise - hold;
  if (fading <= 0) return peak;
  // After eight halves there is nothing worth counting
  return halfLife === 0 || fading > halfLife * 8 ? 0 : peak * 0.5 ** (fading / halfLife);
}
/** Minutes until a run is down to a quarter: how long its bar is, and what has to fit into the day */
export const lengthOf = (run: PlannedRun) => { const { rise, hold, halfLife } = shapeOf(run); return Math.max(EVERY, rise + hold + halfLife * 2); };

/** A time of day as a point on a ruler that begins at `from`, over midnight */
const onRuler = (at: number, from: number) => ((((some(at, from) - from) % DAY) + DAY) % DAY) + from;

/** All runs together, every five minutes from `from` on, 24 hours */
export function curveOf(runs: PlannedRun[], from: number): number[] {
  const out = Array<number>(POINTS).fill(0);
  for (const r of runs) {
    const at = onRuler(r.at, from);
    for (let i = Math.max(0, Math.ceil((at - from) / EVERY)); i < POINTS; i++) out[i] += loadOf(r, from + i * EVERY - at);
  }
  return out;
}
export function peakOf(curve: number[], from: number): { value: number; at: number } {
  const i = curve.reduce((m, v, k) => (v > curve[m] + 1e-9 ? k : m), 0);
  return { value: curve[i] ?? 0, at: from + i * EVERY };
}

type Rules = { limit: number; buffer: number; from: number; now?: number; step: number };
/** The first and the last start a run may have, on the ruler. The same twice when it has started already */
export function startsOf(run: PlannedRun, { from, now, step }: Pick<Rules, "from" | "now" | "step">): { first: number; last: number; started: boolean } {
  const at = onRuler(run.at, from);
  const clock = now === undefined ? null : onRuler(now, from);
  if (clock !== null && at <= clock) return { first: at, last: at, started: true };
  const first = clock === null ? from : Math.min(at, Math.ceil((clock + 0.001) / step) * step);
  // One that was put later than it fits stays there, it just can't go further
  return { first, last: Math.max(at, first, Math.floor((from + DAY - lengthOf(run)) / step) * step), started: false };
}

/**
 * Other start times for a lower peak. One run after the other, the largest first, goes where the day is best off, again
 * and again until none finds a better place. Better is: a lower peak, down to `buffer` of the limit; then less above
 * that; then closer to where it was. Only what is better counts, so the peak never gets worse
 */
export function spreadOut(runs: PlannedRun[], rules: Rules): PlannedRun[] {
  const { from, step } = rules;
  const goal = rules.limit * rules.buffer;
  const at = runs.map((r) => onRuler(r.at, from));
  const curve = curveOf(runs, from);
  if (peakOf(curve, from).value <= goal) return runs;
  const score = (rest: number[], load: (i: number) => number): [number, number] => {
    let most = goal;
    let above = 0;
    for (let i = 0; i < POINTS; i++) {
      const v = rest[i] + load(i);
      if (v > most) most = v;
      if (v > goal) above += v - goal;
    }
    return [most, above];
  };
  const order = runs.map((_, i) => i).filter((i) => !startsOf(runs[i], rules).started).sort((a, b) => shapeOf(runs[b]).peak - shapeOf(runs[a]).peak);
  for (let round = 0, moved = true; moved && round < 8; round++) {
    moved = false;
    for (const k of order) {
      const run = runs[k];
      const home = onRuler(run.at, from);
      const shape = Array.from({ length: POINTS }, (_, i) => loadOf(run, i * EVERY));
      const now = Array.from({ length: POINTS }, (_, i) => loadOf(run, from + i * EVERY - at[k]));
      const rest = curve.map((v, i) => v - now[i]);
      const { first, last } = startsOf(run, rules);
      let best = { at: at[k], score: score(rest, (i) => now[i]) };
      // Only times on the grid: they are the ones a person would pick, and the shape can just be shifted
      for (let t = from + Math.ceil((first - from) / step) * step; t <= last; t += step) {
        const shift = (t - from) / EVERY;
        const s = score(rest, Number.isInteger(shift) ? (i) => shape[i - shift] ?? 0 : (i) => loadOf(run, from + i * EVERY - t));
        const by = s[0] - best.score[0] || 0;
        const less = s[1] - best.score[1];
        if (by < -0.5 || (Math.abs(by) <= 0.5 && s[0] <= best.score[0] && (less < -1 || (Math.abs(less) <= 1 && Math.abs(t - home) < Math.abs(best.at - home))))) best = { at: t, score: s };
      }
      if (best.at === at[k]) continue;
      moved = true;
      at[k] = best.at;
      for (let i = 0; i < POINTS; i++) curve[i] = rest[i] + loadOf(run, from + i * EVERY - at[k]);
    }
  }
  return runs.map((r, i) => (at[i] === onRuler(r.at, from) ? r : { ...r, at: at[i] % DAY }));
}

/* ---------- The card ---------- */

const HEIGHT = 132;
const TOP = 10;
const PLAIN = "var(--ds-slate)";
const clock = (at: number) => wallText(((Math.round(at) % DAY) + DAY) % DAY);
const same = (a: PlannedRun[], b: PlannedRun[]) => a.length === b.length && a.every((r, i) => r.id === b[i].id && r.at === b[i].at);

export function RateLimitPlanner({ runs: runsProp, defaultRuns = [], onRunsChange, limit, buffer = 0.8, unit = "tokens a minute", startHour = 6, now, step = 15, openId: openProp, defaultOpenId = null, onOpenChange, rows: rowLimit = 10, loading, title = "Rate limit", className }: RateLimitPlannerProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const sentence = useRef<HTMLParagraphElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const px = width || 500;
  const [runs, setRuns] = useControllable(runsProp, defaultRuns, onRunsChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [draft, setDraft] = useState<{ id: string; at: number; top: number; /** Of the sentence, or a shorter one would pull the bar away from the hand */ height?: number } | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  /** Spread out and Remove can be taken back as long as nothing else was changed */
  const [undo, setUndo] = useState<{ back: PlannedRun[]; from: PlannedRun[] } | null>(null);
  const fixed = runsProp !== undefined && !onRunsChange;

  const from = (((Math.round(startHour) % 24) + 24) % 24) * 60;
  const rules: Rules = { limit, buffer, from, now, step };
  const plan = useMemo(() => (draft ? runs.map((r) => (r.id === draft.id ? { ...r, at: draft.at } : r)) : runs), [runs, draft]);
  const curve = useMemo(() => curveOf(plan, from), [plan, from]);
  const better = useMemo(() => {
    if (fixed) return null;
    const next = spreadOut(runs, { limit, buffer, from, now, step });
    return same(runs, next) ? null : next;
  }, [runs, fixed, limit, buffer, from, now, step]);
  const peak = peakOf(curve, from);
  const over = peak.value > limit;
  const near80 = !over && peak.value > limit * buffer;
  const long = curve.filter((v) => v > limit).length * EVERY;
  // Who makes up the peak: with at least a tenth of it
  const makers = plan.map((r) => ({ r, load: loadOf(r, peak.at - onRuler(r.at, from)) })).filter((m) => m.load >= peak.value / 10 && m.load > 0).sort((a, b) => b.load - a.load).map((m) => m.r);

  const x = linear([from, from + DAY], [0, 100]);
  // While a hand is on a bar the scale only grows, or the line of the limit would move with it
  const ticks = niceTicks(0, Math.max(limit * 1.15, peak.value * 1.04, draft?.top ?? 0, 1), 3);
  const top = ticks[ticks.length - 1];
  const y = linear([0, top], [HEIGHT, TOP]);
  const at = (i: number) => (i / (POINTS - 1)) * px;
  const line = (values: number[]) => linePath(values.map((v, i) => ({ x: at(i), y: y(v) })));
  const area = (values: number[]) => areaPath(line(values), { x: 0, y: 0 }, { x: px, y: 0 }, HEIGHT);
  const total = line(curve);
  const color = (r: PlannedRun) => r.color ?? agentColor(runs.findIndex((o) => o.id === r.id));
  const lit = plan.find((r) => r.id === (draft?.id ?? near ?? openId));
  // Lines ease to their new shape, but not when only the card got wider
  const drawn = useRef(px);
  const eases = !draft && drawn.current === px;
  drawn.current = px;

  const shown = whole ? plan : pickLanes(plan, rowLimit, (r) => r.id === openId || (over && makers.some((m) => m.id === r.id)));
  const lanes: TimeLane[] = shown.map((r) => ({ id: r.id, label: <><AgentMark id={r.id} color={color(r)} /><span title={r.name}>{r.name || "Unnamed run"}</span></> }));
  const places = lanePlaces(lanes);
  const hours = rulerTicks([from, from + DAY], px);
  const picked = runs.find((r) => r.id === openId);
  const span = picked && startsOf(picked, rules);
  const change = (id: string, to: Partial<PlannedRun>) => setRuns(runs.map((r) => (r.id === id ? { ...r, ...to } : r)));

  const focusBar = (id: string | undefined) => (id === undefined ? heading.current : (root.current?.querySelector<HTMLElement>(`button[data-bar="${CSS.escape(id)}"]`) ?? heading.current))?.focus();
  function remove(id: string) {
    const i = shown.findIndex((r) => r.id === id);
    const next = runs.filter((r) => r.id !== id);
    focusBar((shown[i + 1] ?? shown[i - 1])?.id);
    setOpenId(null);
    setUndo({ back: runs, from: next });
    setRuns(next);
  }
  function add() {
    let n = runs.length + 1;
    while (runs.some((r) => r.id === `run-${n}`)) n++;
    const run: PlannedRun = { id: `run-${n}`, name: "New run", at: 0, peak: Math.round(limit / 5), rise: 30, hold: 0, halfLife: 45 };
    // Where the day has the most room for it, the earliest such place
    const first = now === undefined ? from : Math.min(from + DAY - step, Math.ceil((onRuler(now, from) + 0.001) / step) * step);
    let best = { at: first, peak: Infinity };
    for (let t = first; t <= Math.max(first, from + DAY - lengthOf(run)); t += step) {
      const { value } = peakOf(curveOf([...runs, { ...run, at: t }], from), from);
      const own = Math.max(value, limit * buffer);
      if (own < best.peak - 0.5) best = { at: t, peak: own };
    }
    setRuns([...runs, { ...run, at: best.at % DAY }]);
    setWhole(true);
    anchor.current = null;
    setOpenId(run.id);
  }
  const canUndo = !fixed && undo && same(undo.from, runs) ? undo : null;
  const spread = () => { if (better) { setUndo({ back: runs, from: better }); setRuns(better); } };
  const takeBack = () => { if (canUndo) { setRuns(canUndo.back); setUndo(null); } };

  const names = listed(makers.map((r) => r.name));
  const peakText = `${formatCount(peak.value)} at ${clock(peak.at)}`;

  return (
    <section ref={root} className={cx("ds-rlp", className)} aria-label={title} aria-busy={loading || undefined} data-held={draft ? "" : undefined}>
      <Style name="rate-limit-planner">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {!loading && runs.length > 0 && (over || near80) && <Badge tone={over ? "danger" : "warning"}>{over ? "Over the limit" : "Close to the limit"}</Badge>}
        {/* While a drag has solved it, there is nothing left to spread. Its room stays, or the head would move */}
        <div style={draft && peak.value <= limit * buffer ? { visibility: "hidden" } : undefined}>
          {/* The same button turns from one into the other, so the focus stays on it */}
          {(better || canUndo) && !loading && <Button key="first" size="sm" variant={better ? "primary" : "secondary"} onClick={better ? spread : takeBack}>{better ? "Spread out" : "Undo"}</Button>}
          {better && canUndo && <Button key="second" size="sm" variant="secondary" onClick={takeBack}>Undo</Button>}
        </div>
      </header>
      {loading && !runs.length ? <>
        <p className="ds-rlp__sum"><Skeleton line="20px" width={260} height={10} /></p>
        <div className="ds-rlp__chart"><div style={{ height: HEIGHT }}><Skeleton height={HEIGHT} /></div></div>
        <TimeWait label="Loading the plan" head="Run" />
      </> : !runs.length ? (
        <div className="ds-rlp__empty"><p>No runs planned yet. Each one shows up here with the load it brings.</p>{!fixed && <Button size="sm" variant="secondary" onClick={add}>Add run</Button>}</div>
      ) : <>
        <p className="ds-rlp__sum" ref={sentence} style={draft ? { minHeight: draft.height } : undefined}>
          Peak <strong>{peakText}</strong>, {over ? <>{formatPercent(peak.value / limit - 1)} too much for {formatRough(long * 60_000)}. {makers.length > 1 ? `${names} run at the same time` : names && `${names} alone is too large`}{!fixed && !better && !draft && makers.length > 1 && ", and moving them doesn’t help any more"}</> : <>{formatPercent(peak.value / Math.max(1, limit))} of the limit</>}
        </p>
        <div className="ds-rlp__chart" aria-hidden="true">
          <div style={{ height: HEIGHT }}>
            {ticks.map((t) => Math.abs(y(t) - y(limit)) > 13 && <span key={t} className="ds-rlp__y" style={{ top: y(t) }}>{formatCount(t)}</span>)}
            <span className="ds-rlp__y" data-limit="" style={{ top: y(limit) }}>Limit {formatCount(limit)}</span>
            {width > 0 && <svg width={px} height={HEIGHT} data-eases={eases || undefined}>
              <clipPath id={`${uid}over`}><rect x={0} y={-HEIGHT} width={px} height={HEIGHT + y(limit)} /></clipPath>
              <clipPath id={`${uid}under`}><rect x={0} y={y(limit)} width={px} height={HEIGHT} /></clipPath>
              <pattern id={`${uid}hatch`} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={5} height={5} fill="var(--ds-red)" opacity={0.14} /><rect width={2} height={5} fill="var(--ds-red)" opacity={0.6} /></pattern>
              {ticks.map((t) => <line key={t} x1={0} x2={px} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />)}
              <g clipPath={`url(#${uid}under)`}><Shape d={area(curve)} fill="var(--ds-blue)" opacity={0.1} /></g>
              <g clipPath={`url(#${uid}over)`}><Shape name="over" d={area(curve)} fill={`url(#${uid}hatch)`} /></g>
              {lit && <Shape name="share" d={area(curveOf([lit], from))} fill={color(lit)} opacity={0.32} />}
              <g clipPath={`url(#${uid}under)`}><Shape name="load" d={total} stroke="var(--ds-blue)" /></g>
              <g clipPath={`url(#${uid}over)`}><Shape d={total} stroke="var(--ds-red)" /></g>
              <line x1={0} x2={px} y1={y(limit)} y2={y(limit)} stroke={over ? "var(--ds-red)" : "var(--ds-muted)"} strokeDasharray="4 3" />
              <circle r={3.5} fill={over ? "var(--ds-red)" : "var(--ds-blue)"} stroke="var(--ds-surface)" strokeWidth={1.5} style={{ transform: `translate(${(x(peak.at) / 100) * px}px, ${y(peak.value)}px)` }} />
            </svg>}
            {now !== undefined && <TimeNow at={`${x(onRuler(now, from))}%`} />}
          </div>
        </div>
        <TimeLanes lanes={lanes} head="Run" field={field}>
          <TimeTicks ticks={hours} place={x} label={(t) => wallText(t)} />
          {now !== undefined && <TimeNow at={`${x(onRuler(now, from))}%`} />}
          <ul className="ds-rlp__bars" aria-label="Runs">
            {shown.map((r) => {
              const real = runs.find((o) => o.id === r.id)!;
              return (
                <li key={r.id}>
                  <Row
                    run={r} place={places.get(r.id)!} x={x} from={from} px={px} starts={startsOf(real, rules)} now={now === undefined ? undefined : onRuler(now, from)} step={step} fixed={fixed} open={openId === r.id} held={draft?.id === r.id ? onRuler(real.at, from) : undefined}
                    onNear={(on) => setNear(on ? r.id : null)} onOpen={(el) => { anchor.current = el; setOpenId(openId === r.id ? null : r.id); }} onRemove={() => remove(r.id)}
                    onDraft={(to) => setDraft(to === null ? null : { id: r.id, at: to % DAY, top: draft?.top ?? top, height: draft?.height ?? sentence.current?.clientHeight })} onMove={(to) => { if (to !== onRuler(real.at, from)) change(r.id, { at: to % DAY }); }}
                  />
                </li>
              );
            })}
          </ul>
        </TimeLanes>
        {(shown.length < plan.length || whole && plan.length > rowLimit + 1) && <TimeMore hidden={plan.length - shown.length} what="run" onToggle={() => setWhole(!whole)} />}
        {!fixed && <footer><Button size="sm" variant="secondary" onClick={add}>Add run</Button><p>Drag a run to another time, or press it to change it.</p></footer>}
      </>}
      {!fixed && picked && span && <Settings key={picked.id} run={picked} root={root} anchor={anchor} span={span} from={from} step={step} unit={unit} limit={limit} onChange={(to) => change(picked.id, to)} onRemove={() => remove(picked.id)} onClose={() => setOpenId(null)} />}
      <Announce>{loading || !runs.length || draft ? "" : `Peak ${peakText}, ${over ? "over the limit" : near80 ? "close to the limit" : "under the limit"}`}</Announce>
    </section>
  );
}

/** Given twice, like a Wire: the attribute draws it everywhere, the property lets browsers that can ease from one to the other */
const Shape = ({ d, name, fill = "none", stroke, opacity }: { d: string; name?: string; fill?: string; stroke?: string; opacity?: number }) => (
  <path data-line={name} d={d} style={{ d: `path("${d}")` } as CSSProperties} fill={fill} stroke={stroke} strokeWidth={stroke && 1.75} strokeLinejoin="round" opacity={opacity} />
);

type RowProps = {
  run: PlannedRun; place: LanePlace; x: (t: number) => number; from: number; px: number; starts: ReturnType<typeof startsOf>; now?: number; step: number; fixed: boolean; open: boolean;
  /** Where it was when the hand took it */
  held?: number;
  onNear: (on: boolean) => void; onOpen: (bar: HTMLElement) => void; onRemove: () => void; onDraft: (at: number | null) => void; onMove: (at: number) => void;
};
/** A run as a bar that is also a slider: it can be dragged, moved with the arrow keys, and pressed */
function Row({ run, place, x, from, px, starts, now, step, fixed, open, held, onNear, onOpen, onRemove, onDraft, onMove }: RowProps) {
  const bar = useRef<HTMLButtonElement>(null);
  const { first, last, started } = starts;
  const at = onRuler(run.at, from);
  const end = Math.min(from + DAY, at + lengthOf(run));
  const goes = !fixed && !started;
  const keep = (t: number) => Math.min(last, Math.max(first, t));
  const rtl = () => (bar.current && getComputedStyle(bar.current).direction === "rtl" ? -1 : 1);
  const begin = held ?? at;
  const there = (dx: number) => keep(Math.round((begin + (dx * rtl() * DAY) / px) / step) * step);
  const { handle } = useDrag({ onMove: ({ dx }) => onDraft(there(dx)), onEnd: ({ dx }, cancelled) => { onDraft(null); if (!cancelled) onMove(there(dx)); } });
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || fixed) return;
    const far = e.shiftKey ? 60 : step;
    const by = { ArrowRight: far * rtl(), ArrowLeft: -far * rtl(), ArrowUp: far, ArrowDown: -far, PageUp: 60, PageDown: -60, Home: -DAY, End: DAY }[e.key];
    if (e.key === "Delete" || e.key === "Backspace") onRemove();
    else if (by === undefined) return;
    else if (goes) onMove(keep(Math.abs(by) === DAY ? at + by : Math.round((at + by) / step) * step));
    e.preventDefault();
  }
  const live = now !== undefined && started && now < end;
  const text = `${clock(at)}${started ? (live ? ", running" : ", started") : ""}`;
  const right = (1 - x(end) / 100) * px;
  const side = fits(text, right + 14) ? "after" : fits(text, (x(at) / 100) * px) ? "before" : null;
  const says = `${clock(at)}, up to ${formatCount(shapeOf(run).peak)}${started ? `, ${live ? "running" : "has started"}, can’t be moved` : ""}`;
  return (
    <>
      {held !== undefined && held !== at && <TimeGhost place={place} start={x(held)} end={x(Math.min(from + DAY, held + lengthOf(run)))} />}
      <TimeBar
        id={run.id} place={place} start={x(at)} end={x(end)} color={live ? "var(--ds-accent)" : PLAIN} name={fixed ? `${run.name}, ${says}` : run.name} expanded={open} onOpen={fixed ? undefined : onOpen}
        keys={{
          ref: bar, onKeyDown, onFocus: () => onNear(true), onBlur: () => onNear(false), onPointerEnter: () => onNear(true), onPointerLeave: () => onNear(false), "data-goes": goes || undefined, onPointerDown: goes ? handle.onPointerDown : undefined,
          role: "slider", "aria-valuemin": first, "aria-valuemax": last, "aria-valuenow": at, "aria-valuetext": says, "aria-disabled": started || undefined,
        }}
      />
      {side && <TimeBeside at={side === "after" ? x(end) : x(at)} place={place} side={side}>{held !== undefined ? <em>{text}</em> : text}</TimeBeside>}
      {fixed && <span className="ds-rlp__said">{`${run.name}, ${says}`}</span>}
    </>
  );
}

function Settings({ run, root, anchor, span, from, step, unit, limit, onChange, onRemove, onClose }: {
  run: PlannedRun; root: RefObject<HTMLElement | null>; anchor: RefObject<HTMLElement | null>; span: ReturnType<typeof startsOf>; from: number; step: number; unit: string; limit: number;
  onChange: (to: Partial<PlannedRun>) => void; onRemove: () => void; onClose: () => void;
}) {
  // One that was just added has no bar yet that could have been pressed
  const at = { get current() { return anchor.current?.dataset.bar === run.id && anchor.current.isConnected ? anchor.current : (root.current?.querySelector<HTMLElement>(`button[data-bar="${CSS.escape(run.id)}"]`) ?? null); } };
  const here = onRuler(run.at, from);
  const times = span.started ? [here] : [...new Set([here, ...Array.from({ length: Math.floor((span.last - span.first) / step) + 1 }, (_, i) => span.first + i * step)])].sort((a, b) => a - b);
  const grain = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, limit))) - 2);
  return (
    <Popover open onClose={onClose} anchor={at} title="Change the run" width={288} className="ds-rlp__card">
      <TextField size="sm" label="Name" value={run.name} onChange={(e) => onChange({ name: e.target.value })} />
      <Select size="sm" label="Starts at" disabled={span.started} hint={span.started ? "It has started already" : undefined} options={times.map((t) => ({ value: String(t), label: clock(t) }))} value={String(here)} onChange={(v) => onChange({ at: Number(v) % DAY })} />
      <NumberInput size="sm" label="Uses up to" unit={unit} locale="en-US" min={0} step={grain} value={shapeOf(run).peak} onValueChange={(v) => v !== null && onChange({ peak: v })} />
      <NumberInput size="sm" label="Stays there for" unit="min" locale="en-US" min={0} max={720} step={5} value={shapeOf(run).hold} onValueChange={(v) => v !== null && onChange({ hold: v })} />
      <div><Button size="sm" variant="destructive" onClick={onRemove}>Remove</Button></div>
    </Popover>
  );
}

const css = `
.ds-rlp { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-rlp header { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 8px 12px 0 16px; }
.ds-rlp h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rlp h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: var(--ds-radius-sm); }
.ds-rlp header > :not(h3) { flex: none; }
.ds-rlp header > div { display: flex; gap: 8px; margin-inline-start: auto; }
.ds-rlp__sum { margin: 0; box-sizing: border-box; padding: 2px 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-rlp__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-rlp__empty { display: grid; justify-items: center; gap: 12px; padding: 18px 16px 24px; }
.ds-rlp__empty p { margin: 0; text-align: center; text-wrap: balance; color: var(--ds-muted); }
/* The curve stands on the same columns as the bars below it */
.ds-rlp__chart { padding: 4px 16px 10px; padding-inline-start: max(150px, 34%); }
.ds-rlp__chart > div { position: relative; }
.ds-rlp__chart svg { position: absolute; inset: 0; display: block; overflow: visible; }
.ds-rlp__chart .ds-time__now { inset-block: 0 -10px; position: absolute; width: 1px; background: color-mix(in srgb, var(--ds-accent) 60%, transparent); }
.ds-rlp__chart:dir(rtl) svg { transform: scaleX(-1); }
.ds-rlp__y { position: absolute; inset-inline-end: calc(100% + 8px); margin-top: -8px; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-rlp__y[data-limit] { color: var(--ds-ink); }
.ds-rlp__chart svg[data-eases] path { transition: d var(--ds-dur-4) var(--ds-ease); }
.ds-rlp__chart svg[data-eases] circle { transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-rlp__bars { list-style: none; margin: 0; padding: 0; }
.ds-rlp__bars button[data-goes] { cursor: grab; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
.ds-rlp[data-held] .ds-rlp__bars button { cursor: grabbing; }
.ds-rlp:not([data-held]) .ds-rlp__bars :is(.ds-time__bar, .ds-tmark__at) { transition: inset-inline-start var(--ds-dur-4) var(--ds-ease); }
/* What has started can't be moved any more, and steps back */
.ds-rlp__bars .ds-time__bar[aria-disabled]:not([aria-expanded="true"])::before { background: color-mix(in srgb, currentColor 18%, var(--ds-surface)); }
.ds-rlp__said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ds-rlp footer { display: flex; align-items: center; gap: 12px; padding: 8px 16px 12px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-rlp footer > button { flex: none; }
.ds-rlp footer p { margin: 0; }
.ds-rlp__card > * + * { margin-top: 12px; }
@container (max-width: 520px) {
  .ds-rlp__chart { padding-inline: 16px; }
  /* No column for the numbers here. The one that counts stands on its line */
  .ds-rlp__y { display: none; }
  .ds-rlp__y[data-limit] { display: block; inset-inline: 0 auto; margin-top: -18px; padding-inline-end: 4px; background: var(--ds-surface); z-index: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .ds-rlp__chart svg[data-eases] :is(path, circle), .ds-rlp:not([data-held]) .ds-rlp__bars :is(.ds-time__bar, .ds-tmark__at) { transition: none; }
}
`;
