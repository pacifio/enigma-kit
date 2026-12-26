"use client";

import { PauseIcon, PlayIcon, ReloadIcon } from "@hugeicons/core-free-icons";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { agentColor, AgentMark, Announce, cx, formatClock, formatDuration, Hidden, listed, NodeDetails, plural, prefersReducedMotion, StatusGlyph, StatusTag, Style, useNow, usePlayhead, useReducedMotion, useRoving, useSize, type Agent, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Handoff Relay – one task on its way through a row of agents, live or played again.
 * Built for this kit from specs/components/handoff-relay.md.
 *
 * Everything on the picture, also how far a line is filled, comes out of one function of the time: `relayAt`. Nothing
 * is animated beside it and nothing remembers what was there before. So a live run, a replay and somebody who pulls
 * the slider back all see the same picture at the same moment.
 */

export type RelayEvent = {
  /** Ms since the start of the run */
  at: number;
  /** Whose step it is. The first event says who starts */
  agentId: string;
  /** "11 matches found" */
  text: string;
  /** Hands the task on to this agent */
  to?: string;
  /** The run is over with this event */
  end?: "done" | "failed" | "stopped";
};

export type HandoffRelayProps = {
  /** In the order they stand in the row */
  agents: Agent[];
  events: RelayEvent[];
  title?: string;
  /** Epoch ms. For a run that is still going: it follows the clock of the page and has no controls */
  startedAt?: number;
  /** Ms since the start, from a clock of your own. No controls either */
  time?: number;
  /** Where the replay stands, ms since the start. Its end, if left out */
  at?: number;
  defaultAt?: number;
  onAtChange?: (at: number) => void;
  /** Starts from the beginning by itself. Never with reduced motion */
  autoPlay?: boolean;
  /** How much faster than it really was. If left out, a replay takes 20 seconds at most */
  speed?: number;
  loading?: boolean;
  className?: string;
};

/* ---------- The run at a moment ---------- */

export type Hold = { from: number; /** Left out while the agent still has it */ to?: number; /** Who handed it over */ by?: string };
export type RelaySeat = {
  /** running has the task, queued never had it so far */
  status: RunStatus;
  holds: Hold[];
  /** Ms with the task, all times added up */
  held: number;
  /** How much of the tile is filled, 0 to 1 */
  fill: number;
};
/** A line between two neighbors: whether the task ever went over it, and how far the newest handoff is */
export type RelayLeg = { passed: boolean; fill: number; back: boolean };
export type RelayMoment = { holder: string | null; since: number; seats: Map<string, RelaySeat>; legs: RelayLeg[]; past: RelayEvent[]; end?: RelayEvent };

/** How long a line takes to fill, and then the tile behind it. In ms on the screen */
const PASS = 450;
const EMPTY: RelaySeat = { status: "queued", holds: [], held: 0, fill: 0 };

export const inOrder = (events: RelayEvent[]) => events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i).map((x) => x.e);

/** The whole picture at `t`. `pass` is what a line takes in ms of the run; 0 fills at once. Events in order of time */
export function relayAt(agentIds: string[], events: RelayEvent[], t: number, pass = PASS): RelayMoment {
  const share = (since: number) => (t < since ? 0 : pass > 0 ? Math.min(1, (t - since) / pass) : 1);
  const stop = events.findIndex((e) => e.end);
  // What comes after the end belongs to no run
  const past = (stop < 0 ? events : events.slice(0, stop + 1)).filter((e) => e.at <= t);
  const end = past.find((e) => e.end);
  const now = end?.at ?? t;
  const seats = new Map(agentIds.map((id) => [id, { ...EMPTY, holds: [] as Hold[] }]));
  const legs: RelayLeg[] = agentIds.slice(1).map(() => ({ passed: false, fill: 0, back: false }));
  let holder: string | null = null;
  let since = 0;
  let handed = false;
  const take = (id: string, at: number, by?: string) => {
    holder = id;
    since = at;
    if (!seats.has(id)) seats.set(id, { ...EMPTY, holds: [] });
    seats.get(id)!.holds.push({ from: at, by });
  };
  for (const e of past) {
    if (holder === null) take(e.agentId, e.at);
    if (!e.to || e.to === holder || e.end) continue;
    const from = agentIds.indexOf(holder!);
    const to = agentIds.indexOf(e.to);
    seats.get(holder!)!.holds.at(-1)!.to = e.at;
    take(e.to, e.at, holder!);
    handed = true;
    for (const l of legs) if (l.fill) Object.assign(l, { passed: true, fill: 0 });
    if (from < 0 || to < 0) continue;
    // Over several agents, one line after the other
    const steps = Math.abs(to - from);
    for (let k = 0; k < steps; k++) {
      const leg = legs[to > from ? from + k : from - k - 1];
      leg.back = to < from;
      leg.fill = Math.min(1, Math.max(0, share(e.at) * steps - k)) || Number.MIN_VALUE;
    }
  }
  for (const [id, seat] of seats) {
    const last = seat.holds.at(-1);
    if (!last) continue;
    seat.held = seat.holds.reduce((s, h) => s + (h.to ?? now) - h.from, 0);
    if (id === holder) {
      seat.status = end?.end ?? "running";
      // It fills once the line has arrived, and nothing is held any more after the end
      seat.fill = end ? 1 - share(end.at) : share(last.from + (handed ? pass : 0));
      if (end) last.to = end.at;
    } else {
      seat.status = "done";
      seat.fill = 1 - share(last.to!);
    }
  }
  if (end) for (const l of legs) if (l.fill) Object.assign(l, { passed: true, fill: 0 });
  return { holder, since, seats, legs, past, end };
}

/** "Writer has the task", or how it ended. Without a clock, so that it can be read out */
export function relayInWords(m: RelayMoment, nameOf: (id: string) => string): string {
  if (!m.holder) return "Not started yet";
  if (m.end) return { done: `${nameOf(m.holder)} finished the task`, failed: `The task failed at ${nameOf(m.holder)}`, stopped: `The task was stopped at ${nameOf(m.holder)}` }[m.end.end!];
  return `${nameOf(m.holder)} has the task`;
}

/** Each time it had the task, and from whom. Two within the same second share a line */
function turnsOf(holds: Hold[], nameOf: (id: string) => string) {
  const lines = new Map<string, string[]>();
  for (const h of holds) {
    const label = `${formatClock(h.from)} – ${h.to === undefined ? "now" : formatClock(h.to)}`;
    lines.set(label, [...(lines.get(label) ?? []), h.by ? nameOf(h.by) : ""]);
  }
  return [...lines].map(([label, by]) => ({ label, value: by.some(Boolean) ? `From ${listed([...new Set(by.filter(Boolean))])}` : "Started with it" }));
}

/** Lines of the log */
const LINES = 5;
/** Below this width each, agents stand under each other */
const SEAT = 96;

export function HandoffRelay({ agents, events: given, title = "Handoffs", startedAt, time, at, defaultAt, onAtChange, autoPlay, speed: speedProp, loading, className }: HandoffRelayProps) {
  const lane = useRef<HTMLUListElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(lane);
  const calm = useReducedMotion();
  const [openId, setOpenId] = useState<string | null>(null);
  const events = useMemo(() => inOrder(given), [given]);
  const ids = useMemo(() => agents.map((a) => a.id), [agents]);
  const last = events.find((e) => e.end)?.at ?? events.at(-1)?.at ?? 0;
  const over = events.some((e) => e.end);

  /* ---- What time it is: somebody else's, the page's, or the one of the replay ---- */

  const own = time !== undefined;
  const live = !own && startedAt !== undefined;
  const speed = speedProp ?? Math.max(1, Math.ceil(last / 20_000));
  const pass = calm ? 0 : own || live ? PASS : PASS * speed;
  // A little behind the last event, or the end would not be seen to arrive
  const length = events.length ? last + pass : 0;
  const head = usePlayhead(length, { at, defaultAt: defaultAt ?? (autoPlay && !prefersReducedMotion() ? 0 : Infinity), onChange: onAtChange, speed, autoPlay: !!autoPlay && !own && !live && !prefersReducedMotion() });
  const slow = useNow(live && !over, 1000);
  const latest = events.reduce((m, e) => (e.to ? e.at : m), 0);
  // Ten times a second only while something is handed over
  const quick = useNow(live && !over && !calm && slow - startedAt! < latest + 2 * PASS + 1500, 100);
  const t = own ? time : live ? (over ? length : Math.max(last, Math.max(slow, quick) - startedAt!)) : head.at;

  const m = relayAt(ids, events, t, pass);
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const shownTime = Math.min(t, over ? last : Infinity);
  const words = relayInWords(m, nameOf);
  const status: RunStatus = m.end?.end ?? (m.holder ? "running" : "queued");
  const moving = !m.end && (live || own || head.playing);

  const across = !width || !agents.length || width / agents.length >= SEAT;
  const keys = useRoving(agents.length, { orientation: "both" });
  // Under each other they may scroll. Whoever has the task stays in sight, unless somebody is reading another one
  const holderAt = m.holder ? ids.indexOf(m.holder) : -1;
  useLayoutEffect(() => {
    const box = lane.current;
    const li = box?.children[holderAt] as HTMLElement | undefined;
    if (!box || !li || across || box.contains(document.activeElement)) return;
    if (li.offsetTop < box.scrollTop) box.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop + li.offsetHeight - box.clientHeight;
  }, [holderAt, across]);

  const picked = agents.find((a) => a.id === openId);
  const seat = picked && (m.seats.get(picked.id) ?? EMPTY);
  // Where the replay can go, also when that is still ahead
  const first = useMemo(() => (openId ? relayAt(ids, events, Infinity, 0).seats.get(openId)?.holds[0] : undefined), [openId, ids, events]);
  const hidden = m.past.length - LINES;
  const bare = <h3 title={title}>{title}</h3>;

  if (loading || !agents.length) {
    return (
      <section className={cx("ds-baton", className)} aria-label={title}>
        <Style name="handoff-relay">{css}</Style>
        <header>{bare}</header>
        {loading ? (
          <Loading label="Loading the run">
            <p className="ds-baton__says"><Skeleton line="20px" height={10} width={170} /></p>
            <ul className="ds-baton__lane" data-across="">{[0, 1, 2, 3].map((i) => <li key={i}><span className="ds-baton__agent"><Skeleton width={40} height={40} radius={10} /><Skeleton line="20px" height={10} width={56} /><Skeleton line="16px" height={8} width={36} /></span></li>)}</ul>
            <div className="ds-baton__log">{[52, 38, 46, 60, 34].map((w) => <Skeleton key={w} line="24px" height={9} width={`${w}%`} />)}</div>
          </Loading>
        ) : <p className="ds-baton__none">No agents yet. They stand here in a row, and the task goes from one to the next.</p>}
      </section>
    );
  }
  return (
    <section className={cx("ds-baton", className)} aria-label={title}>
      <Style name="handoff-relay">{css}</Style>
      <header>
        {bare}
        <StatusTag status={status} />
        <span className="ds-baton__time">{formatClock(shownTime)}</span>
      </header>
      <p className="ds-baton__says">{words}{m.holder && !m.end && <span>for {formatDuration(shownTime - m.since, true)}</span>}</p>
      <ul className="ds-baton__lane" ref={lane} data-across={across || undefined} aria-label="Agents, in order">
        {agents.map((a, i) => {
          const s = m.seats.get(a.id) ?? EMPTY;
          const leg = m.legs[i] as RelayLeg | undefined;
          const color = a.color ?? agentColor(i);
          const has = a.id === m.holder && !m.end;
          const says = s.status === "queued" ? "Queued" : formatDuration(s.held, true);
          return (
            <li key={a.id} style={{ "--agent": color } as CSSProperties}>
              {leg && <i className="ds-baton__leg" data-passed={leg.passed || undefined} data-back={leg.back || undefined} aria-hidden="true"><b style={{ "--fill": leg.fill } as CSSProperties} /></i>}
              <button
                type="button" className="ds-baton__agent" data-status={s.status} {...keys.item(i)} aria-haspopup="dialog" aria-expanded={openId === a.id} title={a.name} aria-current={has || undefined}
                aria-label={[a.name, a.role, has ? "has the task" : s.status === "queued" ? "didn't have it yet" : s.status === "done" ? `had it for ${says}` : `${s.status === "failed" ? "failed" : "stopped"} after ${says}`].filter(Boolean).join(", ")}
                onClick={(e) => { anchor.current = e.currentTarget; setOpenId(openId === a.id ? null : a.id); }}
              >
                <span className="ds-baton__tile"><i style={{ "--fill": s.fill } as CSSProperties} /><AgentMark id={a.id} color={color} working={has && moving} /></span>
                <span className="ds-baton__name">{a.name}</span>
                <span className="ds-baton__state">{!has && <StatusGlyph status={s.status} size={12} />}{says}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ds-baton__log">
        {!m.past.length ? <p>{events.length ? "Nothing happened up to here." : "Nothing happened yet. Every step shows up here."}</p> : (
          <ol aria-label={hidden > 0 ? `The last ${LINES} of ${m.past.length} steps` : "Steps"}>
            {m.past.slice(-LINES).map((e, k) => {
              const n = Math.max(0, hidden) + k;
              const failed = e.end === "failed";
              return (
                <li key={n} data-failed={failed || undefined}>
                  <span>{formatClock(e.at)}</span>
                  <p title={`${nameOf(e.agentId)}${e.to ? ` to ${nameOf(e.to)}` : ""}: ${e.text}`}><b>{nameOf(e.agentId)}{e.to && <> <span aria-hidden="true">→</span><Hidden>to</Hidden> {nameOf(e.to)}</>}</b> {e.text}</p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {!own && !live && events.length > 1 && (
        <footer>
          <IconButton size="sm" icon={head.playing ? PauseIcon : head.at >= length ? ReloadIcon : PlayIcon} label={head.playing ? "Pause" : head.at >= length ? "Play again" : "Play"} onClick={head.toggle} />
          <span className="ds-baton__slider" style={{ "--played": length ? head.at / length : 0 } as CSSProperties}>
            <input type="range" aria-label="Time in the run" aria-valuetext={`${formatClock(shownTime)} of ${formatClock(last)}, ${words}`} min={0} max={length} step={Math.max(1, Math.round(length / 200))} value={head.at} onChange={(e) => head.seek(Number(e.target.value))} />
          </span>
          {speed > 1 && <span className="ds-baton__speed">{speed}× speed</span>}
        </footer>
      )}
      <NodeDetails
        title={picked?.name ?? ""} note={picked?.role} open={!!picked} onClose={() => setOpenId(null)} anchor={anchor}
        rows={seat && [
          ...(picked?.model ? [{ label: "Model", value: picked.model }] : []),
          { label: "Had the task", value: !seat.holds.length ? "Not yet" : seat.holds.length > 1 ? `${formatDuration(seat.held, true)}, ${plural(seat.holds.length, "time")}` : formatDuration(seat.held, true) },
          ...turnsOf(seat.holds, nameOf).slice(-4),
        ]}
      >
        {!own && !live && first && <div className="ds-node__actions"><Button size="sm" variant="secondary" onClick={() => { head.seek(first.from); setOpenId(null); }}>Go to {formatClock(first.from)}</Button></div>}
      </NodeDetails>
      <Announce>{words}</Announce>
    </section>
  );
}

const css = `
.ds-baton { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-baton :is(p, ul, ol) { margin: 0; padding: 0; list-style: none; }
.ds-baton header { display: flex; align-items: center; gap: 8px; min-height: 40px; box-sizing: border-box; padding: 6px 16px 0; }
.ds-baton h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-baton__time { margin-inline-start: auto; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-baton .ds-baton__says { padding: 0 16px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-baton__says > span:not([class]) { margin-inline-start: 4px; color: var(--ds-muted); }
.ds-baton .ds-baton__none { padding: 20px 24px 28px; text-align: center; text-wrap: balance; color: var(--ds-muted); }

.ds-baton .ds-baton__lane { position: relative; max-height: 408px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; margin-top: 8px; padding: 0 8px 4px; }
.ds-baton__lane > li { position: relative; }
.ds-baton__agent { all: unset; box-sizing: border-box; position: relative; display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; column-gap: 10px; width: 100%; height: 48px; padding: 0 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-baton__lane span.ds-baton__agent { cursor: default; }
.ds-baton__agent:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-baton__tile { position: relative; display: grid; place-items: center; width: 32px; height: 32px; overflow: hidden; border-radius: 9px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-baton__tile > i { position: absolute; inset: 0; border-radius: inherit; background: color-mix(in srgb, var(--agent) 26%, transparent); transform: scaleY(var(--fill)); transform-origin: 50% 100%; }
.ds-baton__tile > svg { position: relative; }
.ds-baton__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-baton__agent:hover .ds-baton__name { text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
.ds-baton__agent[aria-current] .ds-baton__name { font-weight: 500; }
.ds-baton__state { display: flex; align-items: center; gap: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-baton__agent[data-status="done"] .ds-glyph { color: var(--ds-muted) !important; }
.ds-baton__agent[data-status="queued"] > :is(.ds-baton__name, .ds-baton__state) { color: var(--ds-muted); }
.ds-baton__agent[data-status="queued"] .ds-mark { opacity: 0.45; }

/* From the edge of one tile to the edge of the next. The way back fills from the other end */
.ds-baton__leg { position: absolute; top: 44px; inset-inline-start: 23px; width: 2px; height: 8px; border-radius: 1px; overflow: hidden; background: var(--ds-border); }
.ds-baton__leg[data-passed] { background: var(--ds-slate); }
.ds-baton__leg > b { position: absolute; inset: 0; background: var(--ds-wire-active); transform: scaleY(var(--fill)); transform-origin: 50% 0; }
.ds-baton__leg[data-back] > b { transform-origin: 50% 100%; }

.ds-baton .ds-baton__lane[data-across] { display: flex; max-height: none; overflow: visible; margin-top: 0; padding: 14px 8px 12px; }
.ds-baton__lane[data-across] > li { flex: 1 1 0; min-width: 0; }
.ds-baton__lane[data-across] .ds-baton__agent { grid-template-columns: minmax(0, 1fr); justify-items: center; row-gap: 0; height: auto; padding: 2px 4px; text-align: center; }
.ds-baton__lane[data-across] .ds-baton__tile { width: 40px; height: 40px; border-radius: var(--ds-radius-lg); margin-bottom: 6px; }
.ds-baton__lane[data-across] .ds-baton__name { max-width: 100%; }
.ds-baton__lane[data-across] .ds-baton__leg { top: 21px; inset-inline-start: calc(50% + 26px); width: calc(100% - 52px); height: 2px; }
.ds-baton__lane[data-across] .ds-baton__leg > b { transform: scaleX(var(--fill)); transform-origin: 0 50%; }
.ds-baton__lane[data-across] .ds-baton__leg[data-back] > b { transform-origin: 100% 50%; }
.ds-baton:dir(rtl) .ds-baton__lane[data-across] .ds-baton__leg > b { transform-origin: 100% 50%; }
.ds-baton:dir(rtl) .ds-baton__lane[data-across] .ds-baton__leg[data-back] > b { transform-origin: 0 50%; }

/* As high as five lines, however many there are */
.ds-baton__log { height: ${LINES * 24}px; padding: 8px 16px 10px; border-top: 0.5px solid var(--ds-border); }
.ds-baton__log > p { color: var(--ds-muted); line-height: 24px; }
.ds-baton__log li { display: flex; gap: 10px; height: 24px; align-items: center; }
.ds-baton__log li > span { flex: none; min-width: 30px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* Positioned, or the words that are only heard would reach out of it */
.ds-baton__log li > p { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-baton__log b { margin-inline-end: 4px; font-weight: 400; color: var(--ds-ink); }
.ds-baton__log [data-failed] > p { color: var(--ds-danger); }

.ds-baton footer { display: flex; align-items: center; gap: 8px; height: 36px; padding-inline: 12px 16px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-baton__speed { flex: none; margin-inline-start: 6px; }
.ds-baton footer > .ds-baton__slider { position: relative; flex: 1; min-width: 0; height: 24px; }
.ds-baton__slider::before, .ds-baton__slider::after { content: ""; position: absolute; top: 10px; inset-inline-start: 0; width: 100%; height: 4px; border-radius: 2px; background: var(--ds-subtle-strong-solid); }
.ds-baton__slider::after { width: calc(100% * var(--played)); background: var(--ds-accent); }
.ds-baton__slider > input { appearance: none; position: absolute; z-index: 1; inset: 0 -6px; width: calc(100% + 12px); height: 24px; margin: 0; background: none; cursor: pointer; }
.ds-baton__slider > input::-webkit-slider-runnable-track { height: 4px; background: none; }
.ds-baton__slider > input::-moz-range-track { height: 4px; background: none; }
.ds-baton__slider > input::-webkit-slider-thumb { appearance: none; box-sizing: border-box; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%; border: 0; background: var(--ds-surface); box-shadow: inset 0 0 0 3px var(--ds-accent), 0 0 0 1px var(--ds-surface); }
.ds-baton__slider > input::-moz-range-thumb { box-sizing: border-box; width: 12px; height: 12px; border: 3px solid var(--ds-accent); border-radius: 50%; background: var(--ds-surface); }
.ds-baton__slider > input:focus-visible { outline: none; }
.ds-baton__slider > input:focus-visible::-webkit-slider-thumb { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-baton__slider > input:focus-visible::-moz-range-thumb { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
/* Between two ticks of the clock. At rest it is where the time says, whichever way it came */
.ds-baton__tile > i, .ds-baton__leg > b { transition: transform 100ms linear; }
@media (prefers-reduced-motion: reduce) { .ds-baton__tile > i, .ds-baton__leg > b { transition: none; } }
`;
