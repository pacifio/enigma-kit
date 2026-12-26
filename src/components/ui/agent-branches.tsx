"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { agentColor, AgentMark, Announce, axisSpan, cx, fits, formatClock, formatCost, formatCount, formatDuration, formatPercent, Hidden, isLive, isOver, lanePlaces, linear, packRows, pickLanes, plural, runLength, STATUS, StatusTag, stretch, Style, TimeBar, TimeCard, TimeLanes, TimeMore, TimeNow, TimeSpot, TimeTicks, timeTicks, TimeWait, TimeWires, useControllable, useNow, useRoving, useSize, spansAt, usePlayhead, type Agent, type Run, type RunStatus, type Span, type TimeLane, type TimeLink } from "@/kernel";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Branches – a run that forks into sub-agents and joins back, like a git graph over time.
 * Built for this kit from specs/components/agent-branches.md, on the lanes shared with blocked-on-you.
 *
 * The point is the hollow stretch: the lead has nothing to do and waits for whoever is slowest. Nobody records a wait,
 * so it is worked out: the time in which its sub-agents were out and it had no step of its own. The picture follows
 * from the run and `now` alone. A finished run at an earlier `now` is drawn as it stood then, and a clock to play it
 * lives in AgentBranchesReplay.
 */

export type AgentBranchesProps = {
  /** An agent's branch is its span of kind "agent" inside a span of another agent. The spans in it are its steps */
  run: Pick<Run, "title" | "status" | "agents" | "spans" | "startedAt"> & Partial<Pick<Run, "endedAt">>;
  /** Ms since the run started. What comes later isn't drawn, also in a finished run. Left out: the clock, or the end */
  now?: number;
  /** Tokens that fit into an agent's context window. Adds a list that says how full each one is */
  contextLimit?: number;
  /** The step or wait whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a step */
  onOpen?: (step: Span) => void;
  /** Agents before the rest folds away. One at work, waiting or failed is always there, with those it came from */
  limit?: number;
  loading?: boolean;
  /** Stands under the lanes. Gets the length of the axis in ms, to line up with it */
  controls?: (axis: number) => ReactNode;
  className?: string;
};

type Stretch = { start: number; end: number };
export type BranchLife = Stretch & { id: string; goesOn: boolean; /** The agent it forked off, and joins again */ parent?: string };
export type BranchStep = Stretch & { span: Span; row: number; goesOn: boolean };
export type BranchHold = Stretch & { goesOn: boolean; /** Who it was for: those who came back in it, else everyone who was out. The last one first */ on: { agent: string; end: number; goesOn: boolean }[] };
export type BranchLane = {
  agent: Agent;
  color: string;
  parent?: string;
  lives: BranchLife[];
  steps: BranchStep[];
  waits: BranchHold[];
  rows: number;
  /** Its own work was over, but a sub-agent came back after that: how far its line has to reach for the join */
  tail?: number;
};

/** Overlapping stretches as one */
const joined = (list: Stretch[]) => {
  const out: Stretch[] = [];
  for (const s of [...list].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ start: s.start, end: s.end });
  }
  return out;
};
/** What is left of `list` without `cuts` */
const without = (list: Stretch[], cuts: Stretch[]) => cuts.reduce((left, c) => left.flatMap((s) => (c.end <= s.start || c.start >= s.end ? [s] : [{ start: s.start, end: c.start }, { start: c.end, end: s.end }].filter((p) => p.end > p.start))), joined(list));

/** A lane per agent that ever started, each below the one it came from. The lanes don't depend on `now`, so a replay keeps its height */
export function branchLanes({ agents, spans }: Pick<Run, "agents" | "spans">, now: number): BranchLane[] {
  const all = spans.filter((s) => s.status !== "queued" && s.status !== "skipped");
  const byId = new Map(all.map((s) => [s.id, s]));
  const known = new Set(agents.map((a) => a.id));
  const holds = new Set(all.map((s) => s.parentId));
  const goesOn = (s: Span) => s.end === undefined && !isOver(s.status);
  const from = (s: Span, agent: Agent) => {
    const parent = (s.parentId !== undefined ? byId.get(s.parentId)?.agentId : undefined) ?? agent.parentId;
    return parent !== undefined && parent !== agent.id && known.has(parent) ? parent : undefined;
  };
  // Where a span begins somebody's branch: the one above it belongs to another agent
  const isTop = (s: Span) => s.kind === "agent" && (s.parentId === undefined ? undefined : byId.get(s.parentId)?.agentId) !== s.agentId;

  const lanes = agents.flatMap((agent, i): BranchLane[] => {
    const ever = all.filter((s) => s.agentId === agent.id).sort((a, b) => a.start - b.start);
    if (!ever.length) return [];
    const mine = spansAt(ever, now);
    const endOf = (s: Span) => (goesOn(s) ? Math.max(now, s.start) : Math.max(s.start, s.end ?? mine.reduce((m, x) => (x.parentId === s.id ? Math.max(m, x.end ?? x.start) : m), s.start)));
    const steps = mine.filter((s) => !(s.kind === "agent" && holds.has(s.id))).map((span) => ({ span, start: span.start, end: endOf(span), goesOn: goesOn(span) }));
    const tops = mine.filter(isTop);
    const lives = tops.length
      ? tops.map((s): BranchLife => ({ id: s.id, start: s.start, end: endOf(s), goesOn: goesOn(s), parent: from(s, agent) }))
      : steps.length && !ever.some(isTop) ? [{ id: `${agent.id}/life`, start: steps[0].start, end: Math.max(...steps.map((s) => s.end)), goesOn: steps.some((s) => s.goesOn), parent: from(steps[0].span, agent) }] : [];
    // Rows are given out over the whole run, or a step would change its row when it ends
    const packed = ever.map((span) => ({ span, start: span.start, end: span.end ?? (goesOn(span) ? Infinity : span.start) })).filter((s) => !(s.span.kind === "agent" && holds.has(s.span.id)));
    const { row, rows } = packRows(packed);
    const rowOf = new Map(packed.map((p) => [p.span.id, row.get(p)!]));
    return [{ agent, color: agent.color ?? agentColor(i), parent: from(ever.find(isTop) ?? ever[0], agent), lives, steps: steps.map((s) => ({ ...s, row: rowOf.get(s.span.id)! })), waits: [], rows: Math.max(1, rows) }];
  });

  for (const lane of lanes) {
    const out = lanes.flatMap((l) => l.lives.filter((life) => life.parent === lane.agent.id).map((life) => ({ ...life, agent: l.agent.id })));
    if (!out.length || !lane.lives.length) continue;
    const alive = joined(lane.lives);
    const last = alive[alive.length - 1].end;
    lane.waits = without(without(out, lane.steps), without([{ start: -Infinity, end: Infinity }], alive)).map((w): BranchHold => {
      const all = out.filter((o) => o.start < w.end && o.end > w.start).sort((a, b) => Number(b.goesOn) - Number(a.goesOn) || b.end - a.end);
      // It went on when these were back. Whoever was still out then is not who it waited for
      const came = w.end < now ? all.filter((o) => o.end <= w.end) : [];
      const on = came.length ? came : all;
      return { ...w, goesOn: lane.lives.some((l) => l.goesOn) && w.end >= now && on.some((o) => o.goesOn), on: on.map(({ agent, end, goesOn: still }) => ({ agent, end, goesOn: still })) };
    });
    const back = Math.max(...out.map((o) => o.end));
    if (back > last && !lane.lives.some((l) => l.goesOn)) lane.tail = back;
  }

  // Each below its parent, brothers and sisters in the order they started
  const order: BranchLane[] = [];
  const first = (l: BranchLane) => all.reduce((m, s) => (s.agentId === l.agent.id ? Math.min(m, s.start) : m), Infinity);
  const put = (l: BranchLane) => {
    if (order.includes(l)) return;
    order.push(l);
    lanes.filter((c) => c.parent === l.agent.id).sort((a, b) => first(a) - first(b)).forEach(put);
  };
  lanes.filter((l) => !l.parent || !lanes.some((p) => p.agent.id === l.parent)).forEach(put);
  // Whoever is left started each other in a circle
  lanes.forEach(put);
  return order;
}

/** How full an agent's context is: what its latest call to the model had in it. Calls before it are part of that, so they are not added up */
export function contextOf(steps: BranchStep[]): number | undefined {
  const calls = steps.map((s) => s.span).filter((s) => s.kind === "llm" && Number.isFinite(s.tokensIn));
  const last = calls.reduce<Span | undefined>((a, b) => (!a || b.start >= a.start ? b : a), undefined);
  return last && last.tokensIn! + (last.tokensOut || 0);
}

const inList = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);
const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
/** Px behind the last bar for the join and for what somebody does right now */
const ROOM = 84;
/** Px from a branch to the line it joins */
const JOIN = 12;

export function AgentBranches({ run, now: nowProp, contextLimit, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, limit = 12, loading, controls, className }: AgentBranchesProps) {
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [near, setNear] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);

  const live = run.spans.some((s) => s.end === undefined && isLive(s.status));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const full = runLength(run.spans.filter((s) => s.status !== "queued"), 0);
  const now = Math.max(0, nowProp ?? (live ? wall - run.startedAt : full));
  const length = live ? Math.max(now, full) : full;
  const px = width || 500;
  const need = length * (px / Math.max(px / 2, px - ROOM));
  const axis = live ? axisSpan(need) : Math.max(1, need);
  const x = linear([0, axis], [0, 100]);

  const all = branchLanes(run, now);
  const byAgent = new Map(all.map((l) => [l.agent.id, l]));
  const nameOf = (id: string) => byAgent.get(id)?.agent.name ?? id;
  const must = new Set<string>();
  for (const l of all) {
    if (!l.steps.some((s) => s.goesOn || s.span.status === "failed")) continue;
    // With everyone up to the lead, or its branch would start nowhere
    for (let at: BranchLane | undefined = l; at && !must.has(at.agent.id); at = at.parent ? byAgent.get(at.parent) : undefined) must.add(at.agent.id);
  }
  const shown = whole ? all : pickLanes(all, limit, (l) => must.has(l.agent.id));

  const names = shown.map((l): TimeLane => {
    const at = l.steps.find((s) => s.span.status === "waiting" && s.goesOn) ?? l.steps.find((s) => s.goesOn);
    const failed = l.steps.filter((s) => s.span.status === "failed").length;
    const says = at ? STATUS[at.span.status].label : l.waits.some((w) => w.goesOn) ? "Waits" : "";
    return { id: l.agent.id, rows: l.rows, label: <><AgentMark id={l.agent.id} color={l.color} working={at?.span.status === "running"} /><span title={l.agent.name}>{l.agent.name}</span>{failed > 0 && <small>{failed} failed</small>}<Hidden>{[l.parent && `started by ${nameOf(l.parent)}`, says].filter(Boolean).map((t) => `, ${t}`)}</Hidden></> };
  });
  const places = lanePlaces(names);

  type Item = Stretch & { id: string; lane: BranchLane; row: number; goesOn: boolean; step?: Span; wait?: BranchHold };
  const itemsOf = (l: BranchLane): Item[] => [
    ...l.steps.map((s): Item => ({ id: s.span.id, lane: l, start: s.start, end: s.end, row: s.row, goesOn: s.goesOn, step: s.span })),
    ...l.waits.map((w): Item => ({ id: `wait:${l.agent.id}:${w.start}`, lane: l, start: w.start, end: w.end, row: 0, goesOn: w.goesOn, wait: w })),
  ].sort((a, b) => a.start - b.start || a.row - b.row);
  const items = shown.flatMap(itemsOf);
  const keys = useRoving(items.length, { orientation: "both" });
  const picked = all.flatMap(itemsOf).find((i) => i.id === openId);
  const lit = near ?? picked?.lane.agent.id;

  /* Out of the parent just before the branch begins, and back into it just behind its end */
  const at = (life: BranchLife) => `life:${life.id}`;
  const links = shown.flatMap((l) => l.lives.flatMap((life): TimeLink[] => {
    const parent = life.parent ? byAgent.get(life.parent) : undefined;
    if (!parent?.lives.length) return [];
    // An agent can be started more than once. Any of its lines will do, they are all on one height
    const to = at(parent.lives[0]);
    const active = life.goesOn || lit === l.agent.id;
    return [
      { id: `fork:${life.id}`, from: to, to: at(life), start: x(life.start), end: x(life.start), active },
      ...(life.goesOn ? [] : [{ id: `join:${life.id}`, from: at(life), to, start: x(life.end), end: x(life.end) + (JOIN / px) * 100, active }]),
    ];
  }));

  const lead = all.find((l) => !l.parent);
  const branches = all.flatMap((l) => l.lives.filter((x) => x.parent));
  const back = branches.filter((b) => !b.goesOn).length;
  const hold = lead?.waits.find((w) => w.goesOn);
  const lost = lead?.waits.reduce((sum, w) => sum + w.end - w.start, 0) ?? 0;
  const over = !live && now >= full;
  const working = all.filter((l) => l.steps.some((s) => s.goesOn && s.span.status === "running")).length;
  const asks = all.flatMap((l) => l.steps.filter((s) => s.goesOn && s.span.status === "waiting").map((s) => ({ who: l.agent.name, what: s.span.name })));
  const status: RunStatus = over ? run.status : asks.length ? "waiting" : live && nowProp === undefined ? run.status : "running";
  const slowest = lead?.waits.flatMap((w) => w.on.slice(0, 1).map((o) => ({ agent: o.agent, ms: w.end - w.start }))).reduce<{ agent: string; ms: number } | undefined>((a, b) => (!a || b.ms > a.ms ? b : a), undefined);
  const sum = !lead ? null
    : asks.length ? <><strong>{asks[0].who}</strong> needs your answer: {asks[0].what}{asks.length > 1 && `, and ${asks.length - 1} more`}</>
    : hold ? <><strong>{lead.agent.name}</strong> waits for <strong>{inList([...new Set(hold.on.filter((o) => o.goesOn).map((o) => nameOf(o.agent)))])}</strong></>
    : over && lost > 0 ? <><strong>{lead.agent.name}</strong> waited <strong>{stretch(lost)}</strong> for others{slowest && <>, longest for <strong>{nameOf(slowest.agent)}</strong></>}</>
    : over ? (branches.length ? <><strong>{lead.agent.name}</strong> never had to wait</> : <><strong>{lead.agent.name}</strong> did it alone</>)
    : <>{plural(working, "agent")} at work</>;

  const filled = contextLimit && contextLimit > 0 ? all.flatMap((l) => { const used = contextOf(l.steps); return used === undefined ? [] : [{ lane: l, used }]; }) : [];
  const step = picked?.step;

  return (
    <section className={cx("ds-branch", className)} aria-label={run.title} aria-busy={loading || undefined}>
      <Style name="agent-branches">{css}</Style>
      <header>
        <h3 title={run.title}>{run.title}</h3>
        {!loading && all.length > 0 && <StatusTag status={status} />}
        {!loading && all.length > 0 && <span className="ds-branch__time">{formatDuration(Math.min(now, length), !over)}</span>}
      </header>
      {loading && !all.length ? <><p className="ds-branch__sum"><Skeleton line="20px" width={180} height={10} /></p><TimeWait label="Loading the run" /></> : !all.length ? (
        <p className="ds-branch__empty">No agents yet. The first one gets a line here, and whoever it starts branches off.</p>
      ) : (
        <>
          <p className="ds-branch__sum">{sum}</p>
          <TimeLanes lanes={names} field={field}>
            <TimeTicks ticks={timeTicks(axis, px)} place={x} label={axis < 5000 ? formatDuration : formatClock} />
            {!over && <TimeNow at={`${x(now)}%`} />}
            <TimeWires links={links} layout={shown.map((l) => `${l.agent.id}:${l.rows}`).join()}>
              {shown.map((l) => (
                <div key={l.agent.id} aria-hidden="true">
                  {l.lives.map((life) => <Line key={life.id} node={at(life)} place={places.get(l.agent.id)!} from={x(life.start)} to={x(life.end)} active={!!life.parent && (life.goesOn || lit === l.agent.id)} />)}
                  {l.tail !== undefined && <Line node={`tail:${l.agent.id}`} place={places.get(l.agent.id)!} from={x(Math.max(...l.lives.map((v) => v.end)))} to={x(l.tail)} dashed />}
                </div>
              ))}
              {shown.map((l) => (
                <ul key={l.agent.id} aria-label={l.agent.name}>
                  {items.map((it, i) => {
                    if (it.lane !== l) return null;
                    const { ref, ...item } = keys.item(i);
                    const { step: s, wait: w } = it;
                    const state = s?.status ?? (it.goesOn ? "running" : "done");
                    // Up to the next bar in this row, or to where the branch goes back
                    const ends = l.lives.find((v) => it.start >= v.start && it.end <= v.end);
                    const next = items.reduce((m, o) => (o.lane === l && o !== it && o.row === it.row && o.start >= it.end ? Math.min(m, o.start) : m), it.goesOn ? axis : l.tail !== undefined ? l.tail - (40 / px) * axis : ends?.parent ? ends.end : axis);
                    const word = s?.status === "failed" || s?.status === "waiting" ? STATUS[s.status].label : (s?.name ?? "");
                    const roomy = s && fits(word, ((next - Math.max(it.end, it.start)) / axis) * px - 4);
                    const took = stretch(it.end - it.start);
                    const who = w ? inList([...new Set((w.goesOn ? w.on.filter((o) => o.goesOn) : w.on).map((o) => nameOf(o.agent)))]) : "";
                    const says = w && [`${w.goesOn ? "Waits" : "Waited"} for ${who}`, w.goesOn ? "Waits" : `Waited ${took}`, took].find((t) => fits(t, ((it.end - it.start) / axis) * px));
                    return (
                      <li key={it.id}>
                        <TimeBar
                          id={it.id} place={places.get(l.agent.id)!} row={it.row} start={x(it.start)} end={x(it.end)} open={it.goesOn} hatched={s?.status === "waiting"} color={w ? "var(--ds-muted)" : COLOR[state] ?? "var(--ds-kind-agent)"} title={w ? `${w.goesOn ? "Waits" : "Waited"} for ${who}` : s!.name}
                          name={w ? `${l.agent.name} ${w.goesOn ? "waits" : "waited"} for ${who}, ${took}` : `${s!.name}, ${l.agent.name}, ${STATUS[state].label}, ${took}`}
                          expanded={openId === it.id} onOpen={(el) => { anchor.current = el; setOpenId(openId === it.id ? null : it.id); }}
                          keys={{ ...item, ref, onFocus: () => { item.onFocus(); setNear(l.agent.id); }, onBlur: () => setNear(null), onPointerEnter: () => setNear(l.agent.id), onPointerLeave: () => setNear(null) }}
                          label={roomy ? <em data-ask={s.status === "waiting" ? "" : undefined} data-bad={s.status === "failed" ? "" : undefined} data-rest={isOver(s.status) && s.status !== "failed" ? "" : undefined}>{word}</em> : undefined}
                        />
                        {says && <TimeSpot place={places.get(l.agent.id)!} className="ds-branch__says" style={{ insetInlineStart: `${x(it.start)}%` }}><span aria-hidden="true">{says}</span></TimeSpot>}
                      </li>
                    );
                  })}
                </ul>
              ))}
            </TimeWires>
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} onToggle={() => setWhole(!whole)} />}
          {controls?.(axis)}
          {filled.length > 0 && (
            <div className="ds-branch__fill">
              <p>Context, of {formatCount(contextLimit!)} tokens each</p>
              <ul>
                {filled.map(({ lane: l, used }) => (
                  <li key={l.agent.id} data-full={used > contextLimit! * 0.9 || undefined}>
                    <AgentMark id={l.agent.id} color={l.color} />
                    <span title={l.agent.name}>{l.agent.name}</span>
                    <i aria-hidden="true"><b style={{ width: `${Math.min(100, (used / contextLimit!) * 100)}%` }} /></i>
                    <span>{formatCount(used)}<Hidden>, {formatPercent(used / contextLimit!)} full</Hidden></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={step?.name ?? (picked?.goesOn ? "Waits" : "Waited")} text={step?.detail} wrong={step?.error}
        who={picked && <><AgentMark id={picked.lane.agent.id} color={picked.lane.color} />{picked.lane.agent.name}{step && <StatusTag status={step.status} />}</>}
        facts={picked && [
          [picked.wait ? "Since" : "Started", formatClock(picked.start)],
          [picked.goesOn ? "So far" : picked.wait ? "For" : "Took", stretch(picked.end - picked.start)],
          ...(picked.wait?.on.slice(0, 6).map((o): [string, ReactNode] => [nameOf(o.agent), o.goesOn ? "Not back yet" : `Back at ${formatClock(o.end)}`]) ?? []),
          ...(step?.tokensIn || step?.tokensOut ? [["Tokens", formatCount((step.tokensIn ?? 0) + (step.tokensOut ?? 0))] as [string, ReactNode]] : []),
          ...(step?.cost ? [["Cost", formatCost(step.cost)] as [string, ReactNode]] : []),
        ]}
        onOpen={step && onOpen ? () => onOpen(step) : undefined}
      />
      <Announce>{loading || !all.length ? "" : `${STATUS[status].label}${branches.length ? `, ${back} of ${plural(branches.length, "branch", "branches")} back` : ""}`}</Announce>
    </section>
  );
}

/** The thin line an agent's bars sit on, from its fork to its join */
const Line = ({ node, place, from, to, active, dashed }: { node: string; place: { lanes: number; rows: number }; from: number; to: number; active?: boolean; dashed?: boolean }) => (
  <TimeSpot place={place} className="ds-branch__line" style={{ insetInlineStart: `${from}%`, width: `calc(${Math.max(0, to - from)}% + ${dashed ? JOIN : 0}px)` }}><i data-node={node} data-active={active || undefined} data-dashed={dashed || undefined} /></TimeSpot>
);

/* ---------- Playing a run again ---------- */

export type AgentBranchesReplayProps = Omit<AgentBranchesProps, "now" | "controls"> & {
  /** Where the replay stands, ms since the run started */
  at?: number;
  defaultAt?: number;
  onAtChange?: (at: number) => void;
  /** How much faster than it really was */
  speed?: number;
  /** Starts by itself. Never with reduced motion: leave it out there, or let a click start it */
  autoPlay?: boolean;
};

/** A finished run with a clock of its own: play, pause, and a slider that lies right under the time axis */
export function AgentBranchesReplay({ at, defaultAt, onAtChange, speed = 4, autoPlay, ...rest }: AgentBranchesReplayProps) {
  const length = runLength(rest.run.spans, 0);
  const head = usePlayhead(length, { at, defaultAt, onChange: onAtChange, speed, autoPlay });
  return (
    <AgentBranches
      {...rest} now={head.at}
      controls={(axis) => (
        <div className="ds-branch__play" style={{ "--played": head.at / axis, "--all": length / axis } as CSSProperties}>
          <IconButton size="sm" icon={head.playing ? PauseIcon : PlayIcon} label={head.playing ? "Pause" : "Play"} onClick={head.toggle} />
          <span>{speed}× speed</span>
          {/* As long as the axis, so that its thumb stands under the now line. It can't go beyond the end */}
          <input type="range" aria-label="Time in the run" aria-valuetext={`${formatClock(head.at)} of ${formatClock(length)}`} min={0} max={axis} step={Math.max(1, Math.round(length / 200))} value={head.at} onChange={(e) => head.seek(Number(e.target.value))} />
        </div>
      )}
    />
  );
}

const css = `
.ds-branch { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-branch header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-branch h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch header > :not(h3) { flex: none; }
.ds-branch__time { margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-branch__sum { margin: 0; min-height: 20px; padding: 2px 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-branch__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-branch__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
.ds-branch__line { pointer-events: none; }
.ds-branch__line > i { position: absolute; inset-inline: 0; top: calc(var(--bar, 8px) + 5px); height: 2px; }
.ds-branch__line > i::before { content: ""; position: absolute; inset-inline: 0; top: 0.375px; border-top: 1.25px solid var(--ds-wire); }
.ds-branch__line > i[data-active]::before { border-color: var(--ds-wire-active); }
.ds-branch__line > i[data-dashed]::before { border-top-style: dashed; }
/* Hollow: nothing happens in it */
.ds-branch .ds-time__bar[data-bar^="wait:"]::before { background: var(--ds-surface); box-shadow: inset 0 0 0 1px var(--ds-wire); }
.ds-branch .ds-time__bar[data-bar^="wait:"]:is(:hover, [aria-expanded="true"])::before { box-shadow: inset 0 0 0 1px var(--ds-muted); }
.ds-branch__says { pointer-events: none; }
.ds-branch__says > span { position: absolute; top: calc(var(--bar, 8px)); inset-inline-start: 6px; font-size: 10px; line-height: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-branch .ds-time em[data-rest] { color: var(--ds-muted); }
.ds-branch .ds-time__more { margin-top: 4px; }
.ds-branch .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-branch__play { position: relative; display: flex; align-items: center; gap: 6px; box-sizing: border-box; height: 36px; padding-inline: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-branch__play { --from: max(150px, 34%); --mid: 16px; }
/* The track is drawn by hand: the browser's own would begin half a thumb before the axis */
.ds-branch__play::before, .ds-branch__play::after { content: ""; position: absolute; top: var(--mid); inset-inline-start: var(--from); height: 4px; width: calc((100% - var(--from) - 16px) * var(--all)); border-radius: 2px; background: var(--ds-subtle-strong-solid); }
.ds-branch__play::after { width: calc((100% - var(--from) - 16px) * var(--played)); background: var(--ds-accent); }
.ds-branch__play > input { appearance: none; position: absolute; z-index: 1; top: calc(var(--mid) - 10px); inset-inline: calc(var(--from) - 6px) 10px; width: auto; height: 24px; margin: 0; background: none; cursor: pointer; }
.ds-branch__play > input::-webkit-slider-runnable-track { height: 4px; background: none; }
.ds-branch__play > input::-moz-range-track { height: 4px; background: none; }
.ds-branch__play > input::-webkit-slider-thumb { appearance: none; box-sizing: border-box; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%; border: 0; background: var(--ds-surface); box-shadow: inset 0 0 0 3px var(--ds-accent), 0 0 0 1px var(--ds-surface); }
.ds-branch__play > input::-moz-range-thumb { box-sizing: border-box; width: 12px; height: 12px; border: 3px solid var(--ds-accent); border-radius: 50%; background: var(--ds-surface); }
.ds-branch__play > input:focus-visible { outline: none; }
.ds-branch__play > input:focus-visible::-webkit-slider-thumb { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-branch__play > input:focus-visible::-moz-range-thumb { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-branch__fill { padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-branch__fill p { margin: 0 0 6px; font-size: 11px; }
.ds-branch__fill ul { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 32px; margin: 0; padding: 0; }
.ds-branch__fill li { display: grid; grid-template-columns: 16px minmax(0, 1fr) minmax(40px, 80px) 40px; align-items: center; gap: 6px; height: 20px; }
.ds-branch__fill li > span:not([style]) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch__fill li > span:first-of-type { color: var(--ds-ink); }
.ds-branch__fill li > span:last-child { position: relative; text-align: end; font-variant-numeric: tabular-nums; }
.ds-branch__fill i { height: 4px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-branch__fill b { display: block; height: 100%; border-radius: 2px; background: var(--ds-kind-agent); }
.ds-branch__fill li[data-full] b { background: var(--ds-orange); }
.ds-branch__fill li[data-full] > span:last-child { color: var(--ds-warning); }
@container (max-width: 520px) {
  .ds-branch__fill ul { grid-template-columns: 1fr; }
  .ds-branch__play { --from: 16px; --mid: 42px; height: 60px; padding-bottom: 24px; }
}
`;
