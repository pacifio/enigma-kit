"use client";

import { memo, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { AgentMark, Announce, ChartError, clockAxis, cx, formatClock, formatCount, formatDuration, formatPercent, formatRough, linear, linePath, niceTicks, plotTop, plural, Style, timeTicks, useControllable, useDrag, useLanding, useSize, type Agent, type Span } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Tool Call Lens – every tool call as a thin bar over time, and a window to hold over the part you want to know about.
 * Built for this kit from specs/components/tool-call-lens.md.
 *
 * All numbers are counted again from the calls in the window, never taken from hourly figures, because percentiles
 * can't be averaged. So that nobody reads them as the numbers of the whole period, the line above them always says
 * what they are of. The tools below keep the order they have in the whole period: a list that sorts itself while a
 * hand is dragging can't be read.
 */

/** A tool span. Times are ms since `startedAt`; one without an end is still running and isn't counted */
export type LensCall = Pick<Span, "id" | "name" | "start" | "end" | "status">;
/** Same clock as the calls */
export type LensWindow = { from: number; to: number };
/** What the agent makes of a stretch. Shown when the window covers most of it */
export type LensNote = LensWindow & { text: string };

export type ToolCallLensProps = {
  title?: string;
  calls: LensCall[];
  /** Epoch ms. With it the axis shows the time of day, otherwise it counts from 0 */
  startedAt?: number;
  /** The period on the axis, on the calls' clock. From the first to the last call by default */
  since?: number;
  until?: number;
  /** From how many ms on a call that worked is slow */
  slowAfter?: number;
  window?: LensWindow | null;
  defaultWindow?: LensWindow | null;
  /** While the window is dragged as well */
  onWindowChange?: (window: LensWindow | null) => void;
  /** Whose calls they are, and who wrote the notes */
  agent?: Pick<Agent, "id" | "name" | "color">;
  notes?: LensNote[];
  /** Such as the last day and the last week. No switch without them; pass the matching calls back in */
  periods?: { id: string; label: string }[];
  period?: string;
  defaultPeriod?: string;
  onPeriodChange?: (id: string) => void;
  /** Tools before the ones called least share a row */
  max?: number;
  height?: number;
  /** Placeholders of the same height; with calls it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

type Ended = LensCall & { took: number };
export type LensNumbers = { calls: number; p50: number | null; p95: number | null; failed: number };
const ended = (c: LensCall): c is LensCall & { end: number } => typeof c.end === "number" && Number.isFinite(c.end) && Number.isFinite(c.start) && c.status !== "running";

/** The value that `share` of them don't exceed. One of the values itself, not something between two. null for none. kernel? */
export function percentile(values: number[], share: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(share * sorted.length - 1e-9) - 1)];
}

const inside = (c: LensCall, w: LensWindow | null) => !w || (c.start >= w.from && c.start <= w.to);
const numbers = (calls: Ended[]): LensNumbers => {
  const took = calls.map((c) => c.took);
  return { calls: calls.length, p50: percentile(took, 0.5), p95: percentile(took, 0.95), failed: calls.filter((c) => c.status === "failed").length };
};

/** Counts the calls that began in the window, the others, and each tool. A call that failed took its time as well, so it is in the percentiles */
export function lensOf(calls: LensCall[], window: LensWindow | null, max = 5): { in: LensNumbers; out: LensNumbers; tools: (LensNumbers & { name: string })[]; running: number } {
  const all = calls.filter(ended).map((c): Ended => ({ ...c, took: Math.max(0, c.end - c.start) }));
  const mine = all.filter((c) => inside(c, window));
  const count = new Map<string, number>();
  for (const c of all) count.set(c.name, (count.get(c.name) ?? 0) + 1);
  const names = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([n]) => n);
  const rest = new Set(names.length > max ? names.slice(max - 1) : []);
  const tools = names.filter((n) => !rest.has(n)).map((name) => ({ name, ...numbers(mine.filter((c) => c.name === name)) }));
  if (rest.size) tools.push({ name: `${rest.size} more`, ...numbers(mine.filter((c) => rest.has(c.name))) });
  return { in: numbers(mine), out: numbers(window ? all.filter((c) => !inside(c, window)) : []), tools, running: calls.filter((c) => inside(c, window)).length - mine.length };
}

type Part = "move" | "start" | "end";
/** Moves the window or one of its edges. It stays in the period and at least `least` wide */
export function moveLens(w: LensWindow, part: Part, by: number, [lo, hi]: [number, number], least: number): LensWindow {
  if (part === "start") return { from: Math.max(lo, Math.min(w.to - least, w.from + by)), to: w.to };
  if (part === "end") return { from: w.from, to: Math.min(hi, Math.max(w.from + least, w.to + by)) };
  const from = Math.max(lo, Math.min(hi - (w.to - w.from), w.from + by));
  return { from, to: from + w.to - w.from };
}

/** The note this window covers best, if it covers at least half of it */
export function noteFor(notes: LensNote[], w: LensWindow | null): LensNote | null {
  if (!w) return null;
  const share = (n: LensNote) => (Math.min(n.to, w.to) - Math.max(n.from, w.from)) / Math.max(1, n.to - n.from);
  return notes.reduce<LensNote | null>((best, n) => (share(n) >= 0.5 && (!best || share(n) > share(best)) ? n : best), null);
}

const CHAR = 6.6;
const FOOT = 22;
/** With fewer calls p95 is simply the slowest one */
const FEW = 20;
const second = (ms: number) => (ms === 0 ? "0" : formatDuration(ms, ms % 1000 === 0));

export function ToolCallLens({
  title = "Tool calls", calls, startedAt, since, until, slowAfter = 1000, window: windowProp, defaultWindow = null, onWindowChange, agent, notes = [], periods = [], period: periodProp, defaultPeriod, onPeriodChange, max = 5, height = 168,
  loading, error, onRetry, emptyText = "No tool calls yet. Each one becomes a bar here.", className,
}: ToolCallLensProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [picked, setPicked] = useControllable<LensWindow | null>(windowProp, defaultWindow, onWindowChange);
  const [period, setPeriod] = useControllable(periodProp, defaultPeriod ?? periods[0]?.id ?? "", onPeriodChange);
  const before = useRef<LensWindow | null>(null);
  const [part, setPart] = useState<Part | "new" | null>(null);

  const drawn = useMemo(() => calls.filter(ended), [calls]);
  const [lo, hi] = useMemo(() => {
    const starts = calls.map((c) => c.start).filter(Number.isFinite);
    const from = since ?? starts.reduce((a, b) => Math.min(a, b), Infinity);
    const to = until ?? starts.reduce((a, b) => Math.max(a, b), -Infinity);
    return Number.isFinite(from) && Number.isFinite(to) ? [from, Math.max(from + 1000, to)] : [0, 1000];
  }, [calls, since, until]);
  const least = (hi - lo) / 100;
  // A window from another period would show nothing: it isn't one then
  const at = picked && picked.to > lo && picked.from < hi ? { from: Math.max(lo, Math.min(picked.from, picked.to)), to: Math.min(hi, Math.max(picked.from, picked.to)) } : null;
  const data = useMemo(() => lensOf(calls, at, max), [calls, at?.from, at?.to, max]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cut above what 99 in 100 take: one timeout must not flatten the rest, and a slow stretch must not be cut
  const top = useMemo(() => { const took = drawn.map((c) => c.end - c.start); const t = niceTicks(0, plotTop(took, percentile(took, 0.99) ?? 0, true), 3); return t.length > 1 ? t : [0, 1]; }, [drawn]);
  const left = Math.max(...top.map((t) => second(t).length)) * CHAR + 10;
  const plot = Math.max(1, width - left);
  const x = useMemo(() => linear([lo, hi], [left, left + plot], true), [lo, hi, left, plot]);
  const axis = startedAt === undefined
    ? { ticks: timeTicks(hi - lo, plot).map((t) => lo + t), label: (t: number) => formatClock(t) }
    : (() => { const a = clockAxis(startedAt + lo, startedAt + hi, plot, 64); return { ticks: a.ticks.map((t) => t - startedAt), label: (t: number, exact?: boolean) => a.label(startedAt + t, exact) }; })();
  const say = (t: number) => axis.label(t, true);

  const set = (w: LensWindow | null) => setPicked(w && { from: Math.round(w.from), to: Math.round(w.to) });
  const land = useLanding(() => box.current?.querySelector<HTMLElement>('[data-part="move"]') ?? box.current?.querySelector<HTMLElement>('[data-part="new"]'));
  const clear = () => { set(null); land(); };
  const time = (clientX: number) => Math.min(hi, Math.max(lo, x.invert(clientX - box.current!.getBoundingClientRect().left)));
  const grab = (which: Part) => ({
    threshold: 2,
    onStart: () => { before.current = at; setPart(which); },
    onMove: ({ dx }: { dx: number }) => before.current && set(moveLens(before.current, which, (dx / plot) * (hi - lo), [lo, hi], least)),
    onEnd: (_: unknown, cancelled: boolean) => { if (cancelled) set(before.current); setPart(null); },
  });
  const [move, start, end] = [useDrag(grab("move")), useDrag(grab("start")), useDrag(grab("end"))];
  const draw = useDrag({
    onStart: () => { before.current = at; setPart("new"); },
    onMove: ({ x: to, dx }) => { const [a, b] = [time(to - dx), time(to)].sort((p, q) => p - q); set(moveLens({ from: a, to: b }, "end", 0, [lo, hi], least)); },
    onEnd: (_, cancelled) => { if (cancelled) set(before.current); setPart(null); },
  });
  // The parts lie in the area that draws a new window
  const only = (hold: ReturnType<typeof useDrag>["handle"]) => ({ onPointerDown: (e: PointerEvent) => { e.stopPropagation(); hold.onPointerDown(e); }, style: { ...hold.style, touchAction: "pan-y" } as const });

  function onKeyDown(e: KeyboardEvent, which: Part) {
    if (!at || e.altKey || e.ctrlKey || e.metaKey) return;
    const by = ((hi - lo) / 100) * (e.shiftKey ? 10 : 1);
    const go = { ArrowRight: by, ArrowUp: by, ArrowLeft: -by, ArrowDown: -by, PageUp: by * 10, PageDown: -by * 10, Home: lo - hi, End: hi - lo }[e.key];
    if (go === undefined) return;
    e.preventDefault();
    set(moveLens(at, which, go, [lo, hi], least));
  }
  // A fifth of the period, in the middle: something to move from
  const open = () => { set({ from: lo + (hi - lo) * 0.4, to: lo + (hi - lo) * 0.6 }); land(); };
  const slider = (which: Part, name: string, now: number, text: string) => ({ role: "slider", tabIndex: 0, "data-part": which, "aria-label": name, "aria-valuemin": Math.round(lo), "aria-valuemax": Math.round(hi), "aria-valuenow": Math.round(now), "aria-valuetext": text, onKeyDown: (e: KeyboardEvent) => onKeyDown(e, which) });

  const { in: mine, out } = data;
  const known = drawn.length > 0;
  const first = loading && !calls.length;
  const nothing = !calls.length;
  const slow = known && drawn.some((c) => c.status !== "failed" && c.end - c.start >= slowAfter);
  const failed = known && drawn.some((c) => c.status === "failed");
  const over = drawn.filter((c) => c.end - c.start > top[top.length - 1]).length;
  const note = noteFor(notes, at);
  const scope = at ? `${say(at.from)} to ${say(at.to)}` : "";
  const long = at && (at.to - at.from < 60_000 ? formatDuration(at.to - at.from) : formatRough(at.to - at.from));
  const vs = (value: ReactNode) => (at ? <>{value} outside</> : null);

  return (
    <Card as="section" className={cx("ds-lens", className)} aria-labelledby={uid} aria-busy={loading || undefined} onKeyDown={(e) => { if (e.key === "Escape" && at && !part) { e.preventDefault(); clear(); } }}>
      <Style name="tool-call-lens">{css}</Style>
      <header>
        {agent && <AgentMark id={agent.id} name={agent.name} color={agent.color} />}
        <h3 id={uid} title={title}>{title}</h3>
        {periods.length > 1 && <SegmentedControl size="sm" aria-label="Period" options={periods.map((p) => ({ value: p.id, label: p.label }))} value={period} onChange={setPeriod} />}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {error && nothing ? null : nothing && !first ? <p className="ds-lens__empty" style={{ minHeight: height + 84 }}>{emptyText}</p> : (
        <div className="ds-lens__body">
          <div className="ds-lens__scope">
            {first ? <Skeleton line width={160} height={10} /> : at ? (
              <>
                <b>In this window</b><span title={scope}>{scope}, {long}</span>
                <Button size="sm" variant="ghost" onClick={clear}>Clear</Button>
              </>
            ) : <><b>All calls</b><span>Drag across the chart to look at a part of it</span></>}
          </div>
          <dl>
            <Figure label="p95" value={first ? undefined : mine.p95 === null ? "–" : formatDuration(mine.p95)} note={mine.calls && mine.calls < FEW ? `the slowest of ${mine.calls}` : vs(out.p95 === null ? "–" : formatDuration(out.p95)) ?? "1 in 20 is slower"} />
            <Figure label="p50" value={first ? undefined : mine.p50 === null ? "–" : formatDuration(mine.p50)} note={vs(out.p50 === null ? "–" : formatDuration(out.p50)) ?? "half are slower"} />
            <Figure label="Calls" value={first ? undefined : formatCount(mine.calls)} note={data.running ? `and ${formatCount(data.running)} running` : at ? `of ${formatCount(mine.calls + out.calls)}` : ""} />
            <Figure label="Failed" value={first ? undefined : formatCount(mine.failed)} bad={mine.failed > 0} note={mine.calls ? <>{formatPercent(mine.failed / mine.calls, 1)}{at && out.calls > 0 && <span className="ds-lens__wide">, {formatPercent(out.failed / out.calls, 1)} outside</span>}</> : ""} />
          </dl>
          {first ? <Skeleton height={height} /> : (
            <div className="ds-lens__plot" ref={box} style={{ height }} role="group" aria-label={`${plural(drawn.length, "call")} over time`} data-on={part ?? undefined}>
              {width > 0 && (
                <>
                  <svg width={width} height={height} aria-hidden="true">
                    {top.map((t) => { const y = linear([0, top[top.length - 1]], [height - FOOT, 14])(t); return <g key={t}><line x1={left} x2={width} y1={y} y2={y} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} /><text x={left - 8} y={y + 4} textAnchor="end">{second(t)}</text></g>; })}
                    {axis.ticks.map((t) => { const half = (axis.label(t).length * CHAR) / 2; return <text key={t} x={Math.max(left + half - 4, Math.min(width - half, x(t)))} y={height - 4} textAnchor="middle">{axis.label(t)}</text>; })}
                    <clipPath id={`${uid}c`}><rect x={at ? x(at.from) : 0} width={at ? x(at.to) - x(at.from) : width} y={0} height={height} /></clipPath>
                    {at && <g opacity={0.28}><Bars calls={drawn} x={x} top={top[top.length - 1]} height={height} slowAfter={slowAfter} plot={plot} /></g>}
                    <g clipPath={at ? `url(#${uid}c)` : undefined}><Bars calls={drawn} x={x} top={top[top.length - 1]} height={height} slowAfter={slowAfter} plot={plot} /></g>
                  </svg>
                  {/* The one stop without a window. With one, its three parts are */}
                  <div
                    className="ds-lens__touch" data-part="new" {...draw.handle} style={{ ...draw.handle.style, touchAction: "pan-y", left, bottom: FOOT }}
                    {...(at ? {} : { role: "button", tabIndex: 0, "aria-label": "Mark a window", onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } })}
                  />
                  {at && (
                    <>
                      <div className="ds-lens__window" {...slider("move", "Window", at.from, `${scope}: ${plural(mine.calls, "call")}`)} {...only(move.handle)} style={{ ...only(move.handle).style, left: x(at.from), width: x(at.to) - x(at.from), bottom: FOOT }} />
                      <Grip side="start" left={x(at.from)} tight={x(at.to) - x(at.from) < 28} {...slider("start", "Start of the window", at.from, say(at.from))} {...only(start.handle)} />
                      <Grip side="end" left={x(at.to)} tight={x(at.to) - x(at.from) < 28} {...slider("end", "End of the window", at.to, say(at.to))} {...only(end.handle)} />
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {(slow || failed) && (
            <ul className="ds-lens__key" aria-label="Colors">
              <li><i style={{ background: "var(--ds-slate)" }} />Worked</li>
              {slow && <li><i style={{ background: "var(--ds-amber)" }} />Slow, {formatDuration(slowAfter, slowAfter % 1000 === 0)} or more</li>}
              {failed && <li><i data-failed="" style={{ background: "var(--ds-red)" }} />Failed</li>}
              {over > 0 && <li>{plural(over, "call")} cut off at {second(top[top.length - 1])}</li>}
            </ul>
          )}
          {known && (
            <table>
              <caption>{at ? "Tools in this window" : "Tools"}</caption>
              <thead><tr><th scope="col">Tool</th><th scope="col">Calls</th><th scope="col">Failed</th><th scope="col">p95</th></tr></thead>
              <tbody>{data.tools.map((t) => <tr key={t.name} data-none={!t.calls || undefined}><th scope="row" title={t.name}>{t.name}</th><td>{formatCount(t.calls)}</td><td data-bad={t.failed > 0 || undefined}>{formatCount(t.failed)}</td><td>{t.p95 === null ? "–" : formatDuration(t.p95)}</td></tr>)}</tbody>
            </table>
          )}
          {notes.length > 0 && known && (
            <div className="ds-lens__note" data-none={!note || undefined}>
              {agent && <AgentMark id={agent.id} color={agent.color} />}
              {note ? <p><b>{agent?.name ?? "The agent"}'s reading</b> {note.text}</p> : <p>{at ? `${agent?.name ?? "The agent"} wrote nothing about this window.` : `Mark a window to read what ${agent?.name ?? "the agent"} makes of it.`}</p>}
            </div>
          )}
        </div>
      )}
      <Announce>{loading || !known ? "" : at ? `Window ${scope}: ${plural(mine.calls, "call")}${mine.p95 === null ? "" : `, p95 ${formatDuration(mine.p95)}`}, ${formatCount(mine.failed)} failed${note ? `. ${agent?.name ?? "The agent"}'s reading: ${note.text}` : ""}` : `All ${plural(mine.calls, "call")}`}</Announce>
    </Card>
  );
}

/** One path per color, so thousands of calls are three elements. Failed ones are drawn last, with a head on top */
const Bars = memo(function Bars({ calls, x, top, height, slowAfter, plot }: { calls: (LensCall & { end: number })[]; x: (t: number) => number; top: number; height: number; slowAfter: number; plot: number }) {
  const y = linear([0, top], [height - FOOT, 14], true);
  const w = Math.max(1, Math.min(3, (plot / Math.max(1, calls.length)) * 0.6));
  const kind = (c: (typeof calls)[number]) => (c.status === "failed" ? 2 : c.end - c.start >= slowAfter ? 1 : 0);
  const sorted: (typeof calls)[] = [[], [], []];
  for (const c of calls) sorted[kind(c)].push(c);
  const px = (c: (typeof calls)[number]) => x(c.start);
  const bars = (list: typeof calls) => list.map((c) => linePath([{ x: px(c), y: y(0) }, { x: px(c), y: Math.min(y(0) - 2, y(c.end - c.start)) }])).join("");
  return (
    <>
      {sorted.map((list, k) => list.length > 0 && <path key={k} data-kind={["ok", "slow", "failed"][k]} d={bars(list)} fill="none" stroke={["var(--ds-slate)", "var(--ds-amber)", "var(--ds-red)"][k]} strokeWidth={k ? Math.max(1.5, w) : w} />)}
      {/* A line of no length with round ends is a dot */}
      <path d={sorted[2].map((c) => `M${px(c)} ${Math.min(y(0) - 2, y(c.end - c.start))}h0`).join("")} fill="none" stroke="var(--ds-red)" strokeWidth={5} strokeLinecap="round" />
    </>
  );
});

/** kernel? The same as the ones of Run Window: what can be caught is wider than what is seen, and it moves outside of a narrow window */
const Grip = ({ side, left, tight, style, ...rest }: { side: "start" | "end"; left: number; tight: boolean; style: object } & Record<string, unknown>) => (
  <div {...rest} className="ds-lens__grip" data-side={side} data-tight={tight || undefined} style={{ ...style, left, bottom: FOOT }}><i /></div>
);

const Figure = ({ label, value, note, bad }: { label: string; value: string | undefined; note?: ReactNode; bad?: boolean }) => (
  <div><dt>{label}</dt><dd data-bad={bad || undefined}>{value ?? <Skeleton line={28} width={56} height={18} />}</dd><dd>{value === undefined ? " " : note || " "}</dd></div>
);

const css = `
.ds-lens.ds-lens { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-lens header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 24px; }
.ds-lens h3 { flex: 1 1 100px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-lens p, .ds-lens dl, .ds-lens dd { margin: 0; }
.ds-lens b { font-weight: 500; }
.ds-lens .ds-lens__empty { display: grid; place-items: center; padding: 0 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-lens header + .ds-cherr { margin-top: 10px; }
.ds-lens__body { transition: opacity var(--ds-dur-2) ease; }
.ds-lens[aria-busy] .ds-lens__body:not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-lens__scope { display: flex; align-items: center; gap: 8px; height: 24px; margin: 4px 0 8px; white-space: nowrap; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-lens__scope b { flex: none; color: var(--ds-ink); }
.ds-lens__scope > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-lens__scope > button { flex: none; margin-inline-start: auto; }
.ds-lens dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 16px; margin-bottom: 14px; font-variant-numeric: tabular-nums; }
.ds-lens :is(dt, dd + dd) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-lens dt + dd { font-size: 20px; line-height: 28px; font-weight: 500; }
.ds-lens dt + dd[data-bad] { color: var(--ds-danger); }
.ds-lens__plot { position: relative; direction: ltr; }
.ds-lens__plot svg { display: block; overflow: visible; }
.ds-lens__plot text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-lens__touch { position: absolute; inset: 0; cursor: crosshair; border-radius: var(--ds-radius-sm); outline: none; }
.ds-lens__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-lens__window { position: absolute; top: 0; box-sizing: border-box; cursor: grab; border-inline: 1px solid var(--ds-accent); background: var(--ds-accent-soft); outline: none; }
.ds-lens__plot[data-on="move"] .ds-lens__window { cursor: grabbing; }
.ds-lens__window:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: 1px; }
.ds-lens__grip { position: absolute; top: 0; display: flex; align-items: center; width: 24px; box-sizing: border-box; cursor: ew-resize; border-radius: var(--ds-radius-sm); }
.ds-lens__grip[data-side="start"] { margin-left: -14px; justify-content: flex-end; padding-right: 7px; }
.ds-lens__grip[data-side="end"] { margin-left: -10px; padding-left: 7px; }
.ds-lens__grip[data-tight][data-side="start"] { margin-left: -20px; padding-right: 1px; }
.ds-lens__grip[data-tight][data-side="end"] { margin-left: -4px; padding-left: 1px; }
.ds-lens__grip i { flex: none; width: 6px; height: 20px; border-radius: 3px; background: var(--ds-accent); box-shadow: 0 0 0 1.5px var(--ds-surface); }
.ds-lens__grip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-lens__key { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 8px 0 0; padding: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-lens__key li { display: flex; align-items: center; gap: 6px; }
.ds-lens__key i { flex: none; width: 3px; height: 10px; border-radius: 1px; }
.ds-lens__key i[data-failed] { position: relative; margin-inline: 1px; }
.ds-lens__key i[data-failed]::before { content: ""; position: absolute; top: -1px; left: -1.5px; width: 6px; height: 6px; border-radius: 50%; background: inherit; }
.ds-lens table { width: 100%; margin-top: 12px; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-variant-numeric: tabular-nums; }
.ds-lens caption { position: absolute; clip-path: inset(50%); }
.ds-lens :is(th, td) { height: 28px; padding: 0; text-align: end; font-weight: 400; white-space: nowrap; }
.ds-lens tr > :first-child { width: 46%; overflow: hidden; text-overflow: ellipsis; text-align: start; }
.ds-lens thead th { height: 24px; border-bottom: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-lens tbody tr[data-none] > * { color: var(--ds-muted); }
.ds-lens td[data-bad] { color: var(--ds-danger); }
.ds-lens__note { display: flex; gap: 8px; min-height: 40px; margin-top: 8px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-ink); }
.ds-lens__note > svg { margin-top: 2px; }
.ds-lens__note p { min-width: 0; overflow-wrap: anywhere; }
.ds-lens__note b { margin-inline-end: 4px; }
.ds-lens__note[data-none] { color: var(--ds-muted); }
@container (max-width: 480px) {
  .ds-lens__scope { display: grid; grid-template: "name clear" 24px "when when" 18px / 1fr auto; gap: 0 8px; height: 42px; }
  .ds-lens__scope > span { grid-area: when; line-height: 18px; }
  .ds-lens__scope + dl { margin-top: 12px; }
  .ds-lens dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-lens__note { min-height: 60px; }
}
@media (pointer: coarse) { .ds-lens__grip { width: 32px; } .ds-lens__grip[data-side="start"] { margin-left: -22px; } }
@media (forced-colors: active) { .ds-lens__window { outline: 1px solid transparent; } }
`;
