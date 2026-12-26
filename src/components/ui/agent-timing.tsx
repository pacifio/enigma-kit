"use client";

import { memo, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, axisSpan, cx, fits, formatClock, formatCost, formatCount, formatDuration, Hidden, isLive, isOver, lanePlaces, linear, listed, plural, STATUS, StatusTag, stretch, Style, TimeCard, TimeLanes, TimeNow, TimeSpot, TimeTicks, timeTicks, TimeWait, unionLength, useControllable, useNow, useSize, spansAt, type Agent, type Run, type RunStatus, type Span, type TimeLane } from "@/kernel";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Timing – a run as a timing diagram: a line per agent that steps up when it thinks or calls a tool.
 * Built for this kit from specs/components/agent-timing.md, on the lanes shared with blocked-on-you.
 *
 * The line is drawn in milliseconds and stretched to the width by the browser, so neither a resize nor the clock
 * touches what is finished: only the piece after the last change is an element of its own, and it alone grows. Waiting
 * for a person is no level. The agent does nothing then, so its line stays low and the wait lies on it.
 */

export type AgentTimingProps = {
  /** Spans of kind "llm" are thinking, "tool" a tool, "human" a wait for a person. The ones of kind "agent" only hold them together */
  run: Pick<Run, "title" | "status" | "agents" | "spans" | "startedAt"> & Partial<Pick<Run, "handoffs">>;
  /** Ms since the run started. What comes later isn't drawn, also in a finished run. Left out: the clock, or the end */
  now?: number;
  /** The step whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a step */
  onOpen?: (step: Span) => void;
  /** More agents than TIMING_ROWS: shows a button that leads to a picture with room for them, such as agent-lanes */
  onShowAll?: () => void;
  loading?: boolean;
  className?: string;
};

/** More rows than this can't be compared by eye any longer */
export const TIMING_ROWS = 8;

export type TimingLevel = 0 | 1 | 2;
export type TimingPiece = { start: number; end: number; level: TimingLevel };
export type TimingStep = { span: Span; start: number; end: number; level: TimingLevel; goesOn: boolean };

/** What an agent did, as steps on the line. An agent that recorded no calls is as good as thinking for as long as it ran */
export function timingSteps(spans: Span[], agentId: string, now: number): TimingStep[] {
  const mine = spans.filter((s) => s.agentId === agentId);
  const calls = mine.some((s) => s.kind !== "agent") ? mine.filter((s) => s.kind !== "agent") : mine;
  return spansAt(calls, now).map((span): TimingStep => {
    const goesOn = span.end === undefined && !isOver(span.status);
    return { span, start: span.start, end: Math.max(span.start, span.end ?? (goesOn ? now : span.start)), level: span.kind === "tool" ? 2 : span.kind === "human" ? 0 : 1, goesOn };
  }).sort((a, b) => a.start - b.start || a.end - b.end);
}

/** The line from 0 to `now`: the highest level of whatever goes on. Only the last piece changes with the time, all others are final */
export function signalOf(steps: Pick<TimingStep, "start" | "end" | "level" | "goesOn">[], now: number): TimingPiece[] {
  const events = steps.flatMap((s) => (s.level && (s.end > s.start || s.goesOn) ? [{ at: s.start, level: s.level, by: 1 }, ...(s.goesOn ? [] : [{ at: s.end, level: s.level, by: -1 }])] : [])).sort((a, b) => a.at - b.at);
  const on = [0, 0, 0];
  const out: TimingPiece[] = [{ start: 0, end: now, level: 0 }];
  events.forEach((e, i) => {
    on[e.level] += e.by;
    if (events[i + 1]?.at === e.at) return;
    const level: TimingLevel = on[2] ? 2 : on[1] ? 1 : 0;
    const last = out[out.length - 1];
    if (last.level === level) return;
    if (last.start === e.at) {
      out.pop();
      // Back on the level from before: one piece again
      if (out[out.length - 1]?.level === level) out[out.length - 1].end = now;
      else out.push({ start: e.at, end: now, level });
      return;
    }
    last.end = e.at;
    out.push({ start: e.at, end: now, level });
  });
  return out;
}

/** The pieces that are final, as one path in ms and levels. It ends with the step up or down to the piece that still grows */
export const signalPath = (pieces: TimingPiece[]) => pieces.slice(0, -1).reduce((d, p, i) => `${d}H${p.end}V${2 - pieces[i + 1].level}`, `M0 ${2 - (pieces[0]?.level ?? 0)}`);

/** Arrow keys: along the row to the step before or after, up and down to the one closest in time */
export function timingStep(key: string, id: string, rows: { id: string; start: number }[][]): string | undefined {
  const at = rows.findIndex((r) => r.some((s) => s.id === id));
  if (at < 0) return undefined;
  const row = rows[at];
  const i = row.findIndex((s) => s.id === id);
  if (key === "Home") return row[0].id;
  if (key === "End") return row[row.length - 1].id;
  if (key === "ArrowRight") return row[i + 1]?.id;
  if (key === "ArrowLeft") return row[i - 1]?.id;
  if (key !== "ArrowUp" && key !== "ArrowDown") return undefined;
  const way = key === "ArrowDown" ? 1 : -1;
  for (let r = at + way; rows[r]; r += way) if (rows[r].length) return rows[r].reduce((a, b) => (Math.abs(b.start - row[i].start) < Math.abs(a.start - row[i].start) ? b : a)).id;
  return undefined;
}

const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
const DOES = ["Waiting for a person", "Thinking", "Tool"];
/** Rows of 28px a lane is high */
const HIGH = 2;

/** Finished means finished: this is drawn once per change, never per tick */
const Line = memo(function Line({ d, axis }: { d: string; axis: number }) {
  return <svg className="ds-timing__line" viewBox={`0 0 ${axis} 2`} preserveAspectRatio="none" aria-hidden="true"><path d={d} vectorEffect="non-scaling-stroke" /></svg>;
});

export function AgentTiming({ run, now: nowProp, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, onShowAll, loading, className }: AgentTimingProps) {
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [at, setAt] = useState<string | null>(null);

  const live = isLive(run.status);
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const full = useMemo(() => run.spans.reduce((m, s) => (s.status === "queued" || s.status === "skipped" ? m : Math.max(m, s.start, s.end ?? 0)), 0), [run.spans]);
  const now = Math.max(0, nowProp ?? (live ? wall - run.startedAt : full));
  const over = !live && now >= full;
  const upTo = over ? full : now;
  const length = live ? Math.max(now, full) : full;
  const axis = live ? axisSpan(length) : Math.max(1, length * 1.02);
  const px = width || 500;
  const x = linear([0, axis], [0, 100]);

  const all = run.agents.map((agent, i) => {
    const steps = timingSteps(run.spans, agent.id, upTo);
    return { agent, id: agent.id, color: agent.color ?? agentColor(i), steps, signal: signalOf(steps, upTo), busy: unionLength(steps.filter((s) => s.level).map((s): [number, number] => [s.start, s.end])) };
  });
  // Who needs a person comes first, then whoever failed or works. They stand in the order they had
  const rank = (l: (typeof all)[number]) => (l.steps.some((s) => s.goesOn && s.span.kind === "human") ? 0 : l.steps.some((s) => s.span.status === "failed") ? 1 : l.steps.some((s) => s.goesOn) ? 2 : 3);
  const best = new Set([...all].sort((a, b) => rank(a) - rank(b)).slice(0, TIMING_ROWS));
  const shown = all.filter((l) => best.has(l));
  const hidden = all.length - shown.length;
  const nameOf = (id: string) => run.agents.find((a) => a.id === id)?.name ?? id;
  const handoffs = (run.handoffs ?? []).filter((h) => h.at <= upTo && h.from !== h.to);

  const says = (l: (typeof all)[number]): { text: string; ask?: boolean } => {
    const on = l.steps.filter((s) => s.goesOn);
    const top = on.find((s) => s.span.kind === "human") ?? on.reduce<TimingStep | undefined>((a, b) => (!a || b.level >= a.level ? b : a), undefined);
    const bad = l.steps.filter((s) => s.span.status === "failed").length;
    // Which tool stands at the step
    const state = top ? (top.span.kind === "human" ? STATUS.waiting.label : top.level === 2 ? "Using a tool" : "Thinking") : over ? (!l.busy ? "Never started" : all.length > 1 ? `${stretch(l.busy)} at work` : "Finished") : l.busy ? "Idle" : "Not started";
    return { text: `${state}${bad && all.length > 1 ? `, ${bad} failed` : ""}`, ask: top?.span.kind === "human" };
  };
  const lanes = shown.map((l): TimeLane => {
    const state = says(l);
    return {
      id: l.id, rows: HIGH,
      label: <><AgentMark id={l.id} color={l.color} working={l.steps.some((s) => s.goesOn && s.span.kind !== "human")} /><span title={l.agent.name}>{l.agent.name}</span><small title={state.text} data-ask={state.ask || undefined}><Hidden>, </Hidden>{state.text}</small><i className="ds-timing__levels" aria-hidden="true"><b>Tool</b><b>Thinking</b><b>Idle</b></i></>,
    };
  });
  const places = lanePlaces(lanes);

  const rows = shown.map((l) => l.steps.map((s) => ({ id: s.span.id, start: s.start })));
  const flat = rows.flat();
  const stop = flat.some((s) => s.id === at) ? at : flat[0]?.id;
  function onKeyDown(e: KeyboardEvent<HTMLElement>, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const back = getComputedStyle(e.currentTarget).direction === "rtl" ? { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" }[e.key] : undefined;
    const to = timingStep(back ?? e.key, id, rows);
    if (to === undefined) return;
    e.preventDefault();
    field.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(to)}"]`)?.focus();
  }

  const picked = all.flatMap((l) => l.steps.map((s) => ({ ...s, lane: l }))).find((s) => s.span.id === openId);
  // Who sent it to work: the last handoff before the step, as long as none of its own steps lies in between
  const got = picked && handoffs.filter((h) => h.to === picked.lane.id && h.at <= picked.start && !picked.lane.steps.some((s) => s.start >= h.at && s.start < picked.start)).at(-1);
  const steps = all.flatMap((l) => l.steps.map((s) => ({ ...s, lane: l })));
  const asks = steps.filter((s) => s.goesOn && s.span.kind === "human");
  const working = all.filter((l) => l.steps.some((s) => s.goesOn && s.level));
  const failed = steps.filter((s) => s.span.status === "failed").length;
  const together = unionLength(steps.filter((s) => s.level).map((s): [number, number] => [s.start, s.end]));
  const waited = unionLength(steps.filter((s) => s.span.kind === "human").map((s): [number, number] => [s.start, s.end]));
  const status: RunStatus = over ? run.status : asks.length ? "waiting" : live ? run.status : "running";
  const sum: ReactNode = asks.length ? <><strong>{asks[0].lane.agent.name}</strong> needs your answer: {asks[0].span.name}{asks.length > 1 && `, and ${asks.length - 1} more`}</>
    : !over ? (working.length ? <><strong>{listed(working.map((l) => l.agent.name))}</strong> at work</> : <>Nobody is at work right now</>)
    : <>Somebody was at work for <strong>{stretch(together)}</strong>{waited > 0 && <>, and it waited <strong>{stretch(waited)}</strong> for a person</>}{failed > 0 && `, ${plural(failed, "step")} failed`}</>;
  const step = picked?.span;

  return (
    <section className={cx("ds-timing", className)} aria-label={run.title} aria-busy={loading || undefined}>
      <Style name="agent-timing">{css}</Style>
      <header>
        <h3 title={run.title}>{run.title}</h3>
        {!loading && steps.length > 0 && <StatusTag status={status} />}
        {!loading && steps.length > 0 && <span className="ds-timing__time">{formatDuration(Math.min(now, length), !over)}</span>}
      </header>
      {loading && !steps.length ? <><p className="ds-timing__sum"><Skeleton line="20px" width={180} height={10} /></p><TimeWait label="Loading the run" /></> : !steps.length ? (
        <p className="ds-timing__empty">Nobody has started yet. Each agent gets a line here that steps up when it works.</p>
      ) : (
        <>
          <p className="ds-timing__sum">{sum}</p>
          <TimeLanes lanes={lanes} field={field}>
            <TimeTicks ticks={timeTicks(axis, px)} place={x} label={axis < 5000 ? formatDuration : formatClock} />
            {!over && <TimeNow at={`${x(now)}%`} />}
            {shown.map((l) => {
              const place = places.get(l.id)!;
              const last = l.signal[l.signal.length - 1];
              return (
                <div key={l.id} data-lane={l.id}>
                  <ul aria-label={l.agent.name}>
                    {l.steps.map((s) => {
                      const { span } = s;
                      const w = ((s.end - s.start) / axis) * px;
                      const ask = span.kind === "human";
                      const word = span.status === "failed" ? STATUS.failed.label : span.name;
                      // Behind now there is nothing yet, so what runs may write there
                      const after = s.goesOn && !ask && w <= 64 && fits(word, px - (s.end / axis) * px + 8);
                      return (
                        <li key={span.id}>
                          <TimeSpot place={place} style={{ insetInlineStart: `${x(s.start)}%`, width: `max(3px, ${x(s.end) - x(s.start)}%)` }}>
                            <button
                              type="button" className="ds-timing__step" data-step={span.id} data-level={s.level} data-wait={ask || undefined} data-open={s.goesOn || undefined} title={span.name}
                              style={{ "--level": s.level, color: COLOR[span.status] ?? (ask ? "var(--ds-orange)" : "var(--ds-kind-agent)") } as CSSProperties}
                              aria-label={`${span.name}, ${DOES[s.level]}, ${span.status === "done" ? "" : `${STATUS[span.status].label}, `}from ${formatClock(s.start)} for ${stretch(s.end - s.start)}`} aria-haspopup="dialog" aria-expanded={openId === span.id} tabIndex={span.id === stop ? 0 : -1}
                              onFocus={() => setAt(span.id)} onKeyDown={(e) => onKeyDown(e, span.id)} onClick={(e) => { anchor.current = e.currentTarget; setOpenId(openId === span.id ? null : span.id); }}
                            >
                              {after ? <em data-after="">{word}</em> : !ask && w > (fits(word, w) ? 0 : 64) && <em data-bad={span.status === "failed" ? "" : undefined}>{word}</em>}
                            </button>
                          </TimeSpot>
                        </li>
                      );
                    })}
                  </ul>
                  <TimeSpot place={place} style={{ insetInline: 0 }} className="ds-timing__signal">
                    <Line d={signalPath(l.signal)} axis={axis} />
                    <i className="ds-timing__live" data-live={(!over && last.level > 0) || undefined} style={{ "--level": last.level, insetInlineStart: `${x(last.start)}%`, width: `${x(last.end) - x(last.start)}%` } as CSSProperties}><Line d="M0 0H1" axis={1} /></i>
                  </TimeSpot>
                </div>
              );
            })}
            <ul aria-label="Handoffs">
              {handoffs.map((h) => {
                const [a, b] = [places.get(h.from), places.get(h.to)];
                const up = !!a && !!b && b.rows < a.rows;
                const [top, low] = up ? [b, a] : [a, b];
                return (
                  <li key={h.id}>
                    <Hidden>{nameOf(h.from)} to {nameOf(h.to)}{h.task && `: ${h.task}`}, at {formatClock(h.at)}</Hidden>
                    {top && low && (
                      <TimeSpot place={top} style={{ insetInlineStart: `${x(h.at)}%` }} className="ds-timing__hand">
                        <i data-up={up || undefined} title={h.task} style={{ "--d-lanes": low.lanes - top.lanes, "--d-rows": low.rows - top.rows } as CSSProperties} aria-hidden="true"><svg width={9} height={6} viewBox="0 0 9 6"><path d="M1 0.75 4.5 5 8 0.75" /></svg></i>
                      </TimeSpot>
                    )}
                  </li>
                );
              })}
            </ul>
          </TimeLanes>
          {hidden > 0 && <p className="ds-timing__more">{plural(hidden, "more agent")}{onShowAll ? <Button size="sm" variant="ghost" onClick={onShowAll}>Show all {all.length}</Button> : ". This picture has room for eight."}</p>}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={step?.name ?? ""} text={step?.detail} wrong={step?.error}
        who={picked && <><AgentMark id={picked.lane.id} color={picked.lane.color} />{picked.lane.agent.name}<StatusTag status={step!.status} /></>}
        facts={picked && [
          ["Does", DOES[picked.level]],
          ["Started", formatClock(picked.start)],
          [picked.goesOn ? "So far" : "Took", stretch(picked.end - picked.start)],
          ...(got ? [["Sent by", nameOf(got.from)] as [string, ReactNode], ...(got.task ? [["Task", got.task] as [string, ReactNode]] : [])] : []),
          ...(step!.tokensIn || step!.tokensOut ? [["Tokens", formatCount((step!.tokensIn ?? 0) + (step!.tokensOut ?? 0))] as [string, ReactNode]] : []),
          ...(step!.cost ? [["Cost", formatCost(step!.cost)] as [string, ReactNode]] : []),
        ]}
        onOpen={step && onOpen ? () => onOpen(step) : undefined}
      />
      <Announce>{loading || !steps.length ? "" : `${STATUS[status].label}${working.length && !over ? `, ${plural(working.length, "agent")} at work` : ""}${failed ? `, ${failed} failed` : ""}`}</Announce>
    </section>
  );
}

const css = `
.ds-timing { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-timing header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-timing h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-timing header > :not(h3) { flex: none; }
.ds-timing__time { margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-timing__sum { margin: 0; min-height: 20px; padding: 2px 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-timing__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-timing__empty { margin: 0; padding: 18px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-timing__more { display: flex; align-items: center; gap: 4px; min-height: 28px; margin: 0; padding: 4px 16px 8px; color: var(--ds-muted); }
/* The heights of the three levels inside of a lane, for the names on the left and the line on the right */
.ds-timing .ds-time__in:has(.ds-timing__levels) { --row: 32px; --top: 10px; --gap: 17px; }
.ds-timing .ds-time__names > li:has(.ds-timing__levels) { position: relative; flex-wrap: wrap; align-content: flex-start; row-gap: 0; padding-block: 11px 0; padding-inline: 16px 68px; }
.ds-timing .ds-time__names > li > span:first-of-type { max-width: calc(100% - 22px); }
.ds-timing .ds-time__names small { box-sizing: border-box; width: 100%; padding-inline-start: 22px; overflow: hidden; text-overflow: ellipsis; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-timing .ds-time__names small[data-ask] { color: var(--ds-warning); }
.ds-timing__levels { position: absolute; inset-inline-end: 8px; top: calc(var(--lead, 0px) + var(--top) - 6px); font-style: normal; }
.ds-timing__levels > b { display: block; height: var(--gap); font-size: 10px; line-height: 12px; font-weight: 400; text-align: end; color: var(--ds-muted); }
.ds-timing .ds-time__field ul { list-style: none; margin: 0; padding: 0; }
.ds-timing__step { all: unset; position: absolute; box-sizing: border-box; inset-inline: 0; top: calc(var(--top) + (2 - var(--level)) * var(--gap)); height: calc(var(--level) * var(--gap)); background: color-mix(in srgb, currentColor 14%, var(--ds-surface)); cursor: pointer; }
/* Where one step follows right on another */
.ds-timing__step { box-shadow: inset 1px 0 0 color-mix(in srgb, currentColor 24%, var(--ds-surface)); }
.ds-timing__step[data-open][data-level]:not([data-wait]) { background: color-mix(in srgb, currentColor 22%, var(--ds-surface)); }
.ds-timing__step:is(:hover, [aria-expanded="true"]) { background: color-mix(in srgb, currentColor 30%, var(--ds-surface)); }
/* A wait lies on the low line like any other bar */
.ds-timing__step[data-wait] { top: calc(var(--top) + 2 * var(--gap) - 12px); height: 12px; border-radius: 3.5px 3.5px 0 0; box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 60%, transparent); background: repeating-linear-gradient(-45deg, color-mix(in srgb, currentColor 52%, var(--ds-surface)) 0 2px, color-mix(in srgb, currentColor 14%, var(--ds-surface)) 2px 5px); }
.ds-timing__step[data-wait]:is(:hover, [aria-expanded="true"]) { box-shadow: inset 0 0 0 1px currentColor; }
.ds-timing__step::after { content: ""; position: absolute; bottom: 0; height: max(100%, 24px); inset-inline: min(0px, (100% - 24px) / 2); }
.ds-timing__step:focus-visible { z-index: 1; outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-timing__step > em { position: absolute; top: 1px; inset-inline: 6px 2px; overflow: hidden; text-overflow: ellipsis; font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-timing__step > em[data-after] { inset-inline: calc(100% + 6px) auto; overflow: visible; margin-inline: -3px; padding-inline: 3px; background: var(--ds-surface); }
.ds-timing__signal { pointer-events: none; }
/* A quarter of a pixel down, so that both parts of the line fall on whole pixels of a sharp screen */
.ds-timing__line { position: absolute; top: calc(var(--top) + 0.25px); inset-inline: 0; width: 100%; height: calc(2 * var(--gap)); overflow: visible; }
.ds-timing__line:dir(rtl) { transform: scaleX(-1); }
.ds-timing__line path { fill: none; stroke: var(--ds-kind-agent); stroke-width: 1.5px; stroke-linejoin: round; }
.ds-timing__live { position: absolute; top: calc(var(--top) + (2 - var(--level)) * var(--gap) + 0.25px); height: calc(2 * var(--gap)); }
.ds-timing__live > svg { top: 0; }
.ds-timing .ds-timing__live[data-live] path { stroke: var(--ds-accent); }
.ds-timing__hand { pointer-events: none; }
.ds-timing__hand > i { position: absolute; top: calc(var(--top) + 2 * var(--gap)); inset-inline-start: -0.625px; width: 1.25px; height: calc(var(--d-lanes) * var(--lead, 0px) + var(--d-rows) * var(--row, 28px)); background: var(--ds-placeholder); pointer-events: auto; }
/* Where it left */
.ds-timing__hand > i::before { content: ""; position: absolute; top: -2px; inset-inline-start: -1.875px; width: 5px; height: 5px; border-radius: 50%; background: var(--ds-placeholder); }
.ds-timing__hand > i[data-up]::before { top: auto; bottom: -2px; }
.ds-timing__hand svg { position: absolute; bottom: 0.75px; left: 50%; transform: translateX(-50%); fill: none; stroke: var(--ds-placeholder); stroke-width: 1.25px; stroke-linecap: round; stroke-linejoin: round; }
.ds-timing__hand > i[data-up] svg { bottom: auto; top: 0.75px; transform: translateX(-50%) scaleY(-1); }
/* Narrow: the level names stay at the left of the row, so the field begins after them */
@container (max-width: 520px) {
  .ds-timing .ds-time__in:has(.ds-timing__levels) { --name: 62px; --row: 20px; --lead: 30px; --top: 1px; --gap: 15px; }
  .ds-timing .ds-time__names > li:has(.ds-timing__levels) { flex-wrap: nowrap; padding: 6px 16px 0; }
  .ds-timing .ds-time__names small { flex: 0 1 auto; width: auto; min-width: 0; padding: 0; line-height: 20px; }
  .ds-timing__levels { inset-inline: 16px auto; }
  .ds-timing__levels > b { text-align: start; }
  .ds-timing__step > em { font-size: 10px; line-height: 14px; }
}
`;
