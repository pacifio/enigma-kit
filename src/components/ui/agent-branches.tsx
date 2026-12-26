"use client";

import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GitBranchIcon, PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, axisSpan, cx, fits, formatClock, formatCost, formatCount, formatDuration, formatPercent, Hidden, isLive, isOver, lanePlaces, linear, packRows, pickLanes, plural, runLength, STATUS, StatusTag, stretch, Style, TimeBar, TimeCard, TimeLanes, TimeMore, TimeNow, TimeSlide, TimeSpot, TimeTicks, timeTicks, TimeWait, TimeWires, useControllable, useNow, useRoving, useSize, spansAt, usePlayhead, type Agent, type Run, type RunStatus, type Span, type TimeLane, type TimeLink } from "@/kernel";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";
import { Spinner } from "./spinner-clean";

/*
 * Agent Branches – a run that forks into sub-agents and joins back, like a git graph over time.
 * Built for this kit from specs/components/agent-branches.md, on the lanes shared with blocked-on-you.
 *
 * The point is the dashed stretch: the lead has nothing to do and waits for whoever is slowest. Nobody records a wait,
 * so it is worked out: the time in which its sub-agents were out and it had no step of its own. The picture follows
 * from the run and `now` alone. A finished run at an earlier `now` is drawn as it stood then, and a clock to play it
 * lives in AgentBranchesReplay.
 *
 * Each agent has its color, and its name stands where its branch begins. A lane that has become free is used again, so
 * the card is only as tall as the most agents at once.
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
  /** Ms to show, for a run that is long or goes on: now stands at the right edge and the past slides out on the left. Left out: the whole run */
  window?: number;
  /** For a window: the run is played again and again, one start this many ms after the other. While it begins, the end of the last round is still sliding out */
  again?: number;
  /** Ms between two values of `now`. The window glides from one to the next */
  pace?: number;
  /** Stands at the end of the title bar, in the place of the time */
  action?: ReactNode;
  /** Agents before the rest folds away. One at work, waiting or failed is always there, with those it came from */
  limit?: number;
  loading?: boolean;
  /** Stands under the lanes. Gets the length of the axis in ms, to line up with it */
  controls?: (axis: number) => ReactNode;
  className?: string;
};

type Stretch = { start: number; end: number };
export type BranchLife = Stretch & { id: string; goesOn: boolean; /** The agent it forked off, and joins again */ parent?: string; /** When its parent took up what it brought: at its end, or when everyone was back if the parent waited for more. Nothing while it still waits */ back?: number };
export type BranchStep = Stretch & { span: Span; row: number; goesOn: boolean };
export type BranchHold = Stretch & { goesOn: boolean; /** Who it was for: those who came back in it, else everyone who was out. The last one first */ on: { agent: string; end: number; goesOn: boolean }[] };
export type BranchLane = {
  agent: Agent;
  color: string;
  parent?: string;
  lives: BranchLife[];
  steps: BranchStep[];
  waits: BranchHold[];
  /** From its first span to its last one over the whole run, whatever `now` is. Endless while it goes on */
  from: number;
  to: number;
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
    return [{ agent, color: agent.color ?? agentColor(i), parent: from(ever.find(isTop) ?? ever[0], agent), lives, steps: steps.map((s) => ({ ...s, row: rowOf.get(s.span.id)! })), waits: [], from: Math.min(...ever.map((s) => s.start)), to: Math.max(...ever.map((s) => s.end ?? (goesOn(s) ? Infinity : s.start))), rows: Math.max(1, rows) }];
  });

  for (const l of lanes) for (const life of l.lives) if (!life.goesOn) life.back = life.end;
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
    for (const l of lanes) for (const life of l.lives) {
      const w = life.parent === lane.agent.id && !life.goesOn && lane.waits.find((w) => life.end > w.start && life.end <= w.end);
      if (w) life.back = w.goesOn ? undefined : w.end;
    }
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

/**
 * Which line each agent is drawn on: the first free one below the agent it came from. Given out in the order they
 * started, so nobody changes lines when others come. `needs` is the time an agent takes up beyond its work: its name
 * from the start, and the room for the join at the end.
 */
export function branchSlots(lanes: BranchLane[], needs: (l: BranchLane) => { name: number; join: number } = () => ({ name: 0, join: 0 })): Map<string, number> {
  const slot = new Map<string, number>();
  const free: number[] = [];
  for (const l of [...lanes].sort((a, b) => a.from - b.from)) {
    const { name, join } = needs(l);
    let at = l.parent !== undefined && slot.has(l.parent) ? slot.get(l.parent)! + 1 : 0;
    while (free[at] !== undefined && free[at] > l.from) at++;
    slot.set(l.agent.id, at);
    // The line of somebody without a parent stays its own: others come back to it
    free[at] = l.parent === undefined ? Infinity : Math.max(l.to + join, l.from + name);
  }
  return slot;
}

/**
 * How full an agent's context is: what its latest call to the model had in it. Calls before it are part of that, so
 * they are not added up. During a call whose end is known, as in a replay, it fills up steadily.
 */
export function contextAt(spans: Span[], agentId: string, now: number): number | undefined {
  const calls = spans.filter((s) => s.agentId === agentId && s.kind === "llm" && Number.isFinite(s.tokensIn) && s.start <= now && s.status !== "queued" && s.status !== "skipped");
  return calls.sort((a, b) => a.start - b.start).reduce<number | undefined>((had, s) => {
    const all = s.tokensIn! + (s.tokensOut || 0);
    return s.end === undefined || s.end <= now ? all : (had ?? 0) + (all - (had ?? 0)) * ((now - s.start) / (s.end - s.start));
  }, undefined);
}

const inList = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);
const COLOR: Partial<Record<RunStatus, string>> = { waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
/** Px behind the last bar for the join and for what somebody does right now */
const ROOM = 84;
/** Px behind now in a window that slides */
const EDGE = 8;
/** Px from a branch to the line it joins */
const JOIN = 12;
/** Px between the lines of branches that leave or come back together */
const APART = 5;
/** Px of a bar from which on it can carry a word */
const WORD = 38;
/** Ms in which a fork or a join is news. Long enough for its light, also when a replay runs four times as fast */
const NEWS = 4800;
/** Px a name takes, with its mark. A guess that is a little too wide */
const nameWidth = (l: BranchLane) => 22 + l.agent.name.length * 7 + (l.steps.some((s) => s.span.status === "failed") ? 50 : 0);

export function AgentBranches({ run, now: nowProp, contextLimit, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, window: span, again, pace, action, limit = 12, loading, controls, className }: AgentBranchesProps) {
  const root = useRef<HTMLElement>(null);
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
  const sliding = !!span && span > 0;
  const px = Math.max(1, (width || 500) - (sliding ? EDGE : 0));
  const need = length * (px / Math.max(px / 2, px - ROOM));
  const axis = sliding ? span : live ? axisSpan(need) : Math.max(1, need);
  const x = linear([0, axis], [0, 100]);
  /** The first moment that can be seen */
  const since = sliding ? now - span : -Infinity;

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

  // The whole run, as far as it is known: a line is taken until the join, and nobody changes lines while it is played
  const known = now < full ? branchLanes(run, full) : all;
  const settled = new Map(known.map((l) => [l.agent.id, l]));
  const slotOf = branchSlots(shown, (l) => {
    const taken = Math.max(...settled.get(l.agent.id)!.lives.map((v) => v.back ?? now));
    return { name: (nameWidth(l) / px) * axis, join: (Number.isFinite(l.to) ? Math.max(0, taken - l.to) : 0) + ((JOIN + 3 * APART) / px) * axis };
  });
  const tags = new Map(shown.map((l) => {
    const at = l.steps.find((s) => s.span.status === "waiting" && s.goesOn) ?? l.steps.find((s) => s.goesOn);
    const failed = l.steps.filter((s) => s.span.status === "failed").length;
    const says = at ? STATUS[at.span.status].label : l.waits.some((w) => w.goesOn) ? "Waits" : "";
    return [l.agent.id, { failed, working: at?.span.status === "running", words: [l.agent.name, l.parent && `started by ${nameOf(l.parent)}`, says, failed > 0 && `${failed} failed`].filter(Boolean).join(", ") }];
  }));
  // One line can hold several agents, one after the other. Read out they are a list, seen they stand at their branch
  const slots = Array.from({ length: Math.max(0, ...slotOf.values()) + 1 }, (_, i): TimeLane => {
    const on = shown.filter((l) => slotOf.get(l.agent.id) === i);
    return { id: `${i}`, rows: Math.max(1, ...on.map((l) => l.rows)), label: <Hidden>{on.map((l) => tags.get(l.agent.id)!.words).join(". ")}</Hidden> };
  });
  const lines = lanePlaces(slots);
  const places = new Map(shown.map((l) => [l.agent.id, lines.get(`${slotOf.get(l.agent.id)}`)!]));

  type Item = Stretch & { id: string; lane: BranchLane; row: number; goesOn: boolean; step?: Span; wait?: BranchHold };
  const itemsOf = (l: BranchLane): Item[] => [
    ...l.steps.map((s): Item => ({ id: s.span.id, lane: l, start: s.start, end: s.end, row: s.row, goesOn: s.goesOn, step: s.span })),
    ...l.waits.map((w): Item => ({ id: `wait:${l.agent.id}:${w.start}`, lane: l, start: w.start, end: w.end, row: 0, goesOn: w.goesOn, wait: w })),
  ].sort((a, b) => a.start - b.start || a.row - b.row);
  const items = shown.flatMap(itemsOf).filter((i) => i.end >= since);
  const keys = useRoving(items.length, { orientation: "both" });
  const picked = all.flatMap(itemsOf).find((i) => i.id === openId);
  // The round before this one, for the eye alone
  const before = sliding && again && now < span ? shown.map((l) => settled.get(l.agent.id)!) : [];
  const gone = before.flatMap(itemsOf).filter((i) => i.end - again! >= since).map((i) => ({ ...i, id: `${i.id}:gone` }));
  // By its bar, not its agent: a bar that is gone, because a replay started over, lights nothing
  const lit = ([...items, ...gone].find((i) => i.id === near) ?? picked)?.lane.agent.id;

  const by = (n: number) => (n / px) * 100;
  const dim = (l: BranchLane) => (lit !== undefined && lit !== l.agent.id) || undefined;

  /* Who leaves together, over the whole run: from one parent, and so close to each other that their lines would cross.
     They all leave where the first one does, the one with the longest way outside */
  const leaving = new Map<string, { start: number; inside: number; of: number }>();
  for (const parent of shown) {
    const out = shown.flatMap((l) => settled.get(l.agent.id)!.lives.filter((v) => v.parent === parent.agent.id).map((v) => ({ id: v.id, start: v.start, slot: slotOf.get(l.agent.id)! }))).sort((a, b) => a.start - b.start);
    while (out.length) {
      const start = out[0].start;
      const group = out.splice(0, out.filter((o) => ((o.start - start) / axis) * px < 24).length);
      for (const o of group) leaving.set(o.id, { start, inside: group.filter((g) => g.slot > o.slot).length, of: group.length });
    }
  }

  /** The run as it stood at `now`. With `shift` the round before, that many ms further left */
  const draw = (lanes: BranchLane[], things: Item[], shift = 0) => {
    const time = now + shift;
    const from = since + shift;
    const at = (t: number) => x(t - shift);
    const node = (life: BranchLife) => `life:${life.id}`;
    // In a picture of a run that is over, nothing is
    const isNew = (t: number) => !shift && (sliding || live || time < full) && time - t < NEWS;
    const lives = lanes.flatMap((l) => l.lives.filter((v) => (v.back ?? time) >= from - axis * 0.1).map((life) => ({ l, life, slot: slotOf.get(l.agent.id)! })));

    /* Out of the parent just before the branch begins, and up again behind the moment it was taken back. Those that
       leave or come back together run side by side, the one with the longest way outside */
    const mates = (me: (typeof lives)[number], when: (v: BranchLife) => number | undefined) => lives.filter((o) => {
      const t = when(o.life);
      return o.life.parent === me.life.parent && t !== undefined && (Math.abs(t - when(me.life)!) / axis) * px < 24;
    });
    const forks = new Map<string, { parent: BranchLane; x: number; fresh: boolean }>();
    const links = lives.flatMap((me): TimeLink[] => {
      const { l, life } = me;
      const parent = lanes.find((o) => o.agent.id === life.parent);
      // An agent can be started more than once. Any of its lines will do, they are all on one height
      const home = parent && lives.find((o) => o.l === parent);
      if (!parent || !home) return [];
      const group = leaving.get(life.id) ?? { start: life.start, inside: 0, of: 1 };
      const left = at(group.start) - by(JOIN + APART * (group.of - 1));
      // At the very beginning there may be no room on the left, so they move closer to each other
      const first = sliding ? left : Math.max(0, left);
      const start = first + Math.min(by(APART), Math.max(0, at(group.start) - first - by(JOIN / 2)) / Math.max(1, group.of - 1)) * group.inside;
      const near = [...forks].find(([, f]) => f.parent === parent && (Math.abs(f.x - start) / 100) * px < 24);
      if (near) near[1].x = Math.min(near[1].x, start);
      else forks.set(life.id, { parent, x: start, fresh: isNew(life.start) });
      const behind = life.back === undefined ? 0 : mates(me, (v) => v.back).filter((o) => o.slot < me.slot).length;
      const look = { color: l.color, muted: dim(l) };
      const [left_, came] = [isNew(life.start), life.back !== undefined && isNew(life.back)];
      return [
        { id: `fork:${life.id}`, from: node(home.life), to: node(life), start, end: at(life.start), turn: "first", light: left_, draw: left_, delay: 45 * group.inside, ...look },
        ...(life.back === undefined ? [] : [{ id: `join:${life.id}`, from: node(life), to: node(home.life), start: at(life.back), end: at(life.back) + by(JOIN + APART * behind), turn: "last" as const, light: came, draw: came, delay: 220 + 45 * behind, ...look }]),
      ];
    });

    // A ring only where the line is free. On a step it would cover the name
    const rings = [...forks].filter(([, f]) => !f.parent.steps.some((s) => s.row === 0 && at(s.start) - by(4) < f.x && f.x < at(s.end) - by(2)));
    /** The longest free stretch of a wait, between the rings on it: where its words go */
    const roomIn = (l: BranchLane, a: number, b: number) => {
      const marks = [a, ...rings.filter(([, f]) => f.parent === l && f.x > a && f.x < b).map(([, f]) => f.x).sort((p, q) => p - q), b];
      return marks.slice(1).map((end, i) => ({ mid: (marks[i] + end) / 2, wide: ((end - marks[i]) / 100) * px })).reduce((p, q) => (q.wide > p.wide ? q : p));
    };

    /* Those that were out at the same time are one round: how many of it are back, where they join */
    const rounds = lanes.flatMap((parent) => {
      const out = lanes.flatMap((l) => l.lives.filter((v) => v.parent === parent.agent.id)).map((v) => ({ ...v, end: v.back ?? time }));
      return joined(out).flatMap((r) => {
        const of = out.filter((o) => o.start >= r.start && o.start <= r.end);
        const last = Math.max(...of.map((o) => o.back ?? -Infinity));
        const home = of.filter((o) => o.back !== undefined).length;
        const lines = of.filter((o) => o.back === last).length;
        return of.length < 2 || !home || last < from ? [] : [{ id: `${parent.agent.id}:${r.start}`, parent, all: home === of.length && !(isNew(last) && time - last < NEWS * 0.6), fresh: isNew(last), says: `${home}/${of.length}`, x: at(last) + by(JOIN + (APART * (lines - 1)) / 2) }];
      });
    });

    return (
      <TimeWires key={shift ? "gone" : "now"} links={links} layout={lanes.map((l) => `${l.agent.id}:${slotOf.get(l.agent.id)}:${l.rows}`).join()}>
        {lanes.map((l) => {
          const place = places.get(l.agent.id)!;
          const end = Math.max(l.tail ?? 0, ...l.lives.map((v) => v.end));
          return (
            // Pale as a whole, or its line would show through its steps
            <div key={l.agent.id} className="ds-branch__lane" data-dim={dim(l)} data-fresh={(l.parent && l.lives.length === 1 && isNew(l.lives[0].start)) || undefined}>
              <div aria-hidden="true">
                {lives.filter((o) => o.l === l).map(({ life }) => (
                  <Fragment key={life.id}>
                    <Line node={node(life)} place={place} from={at(life.start)} to={at(life.end)} color={l.color} grows={life.goesOn} />
                    {/* Done, but nobody has come for it yet */}
                    {!life.goesOn && (life.back ?? time) > life.end && <Line place={place} from={at(life.end)} to={at(life.back ?? time)} color={l.color} grows={life.back === undefined} dashed />}
                  </Fragment>
                ))}
                {l.tail !== undefined && <Line node={`tail:${l.agent.id}`} place={place} from={at(Math.max(...l.lives.map((v) => v.end)))} to={at(l.tail)} color={l.color} dashed more={JOIN} />}
                {/* After the run, up to the next round */}
                {sliding && !live && !l.parent && time > full && <Line place={place} from={at(end)} to={at(Math.min(time, again ?? time))} color={l.color} dashed />}
                {/* In a window that slides, the one that started it all has its name at the edge */}
                {!(sliding && !l.parent) && l.lives.slice(0, 1).map((v) => <Name key="name" lane={l} tag={tags.get(l.agent.id)!} place={place} still={!!shift} at={sliding ? `${at(v.start)}%` : `min(${at(v.start)}%, 100% - ${nameWidth(l)}px)`} />)}
              </div>
              <ul aria-label={shift ? undefined : l.agent.name}>
                {things.map((it, i) => {
                  if (it.lane !== l) return null;
                  const { step: s, wait: w } = it;
                  const state = s?.status ?? (it.goesOn ? "running" : "done");
                  const wide = ((it.end - Math.max(it.start, from)) / axis) * px;
                  const word = s?.status === "failed" || s?.status === "waiting" ? STATUS[s.status].label : (s?.name ?? "");
                  // In the bar if it is long enough. What matters now and has no room in it goes beside it, up to the next one
                  const next = items.reduce((m, o) => (o.lane === l && o !== it && o.row === it.row && o.start >= it.end ? Math.min(m, o.start) : m), it.goesOn ? axis : it.end);
                  const beside = !!s && wide < WORD && !sliding && (it.goesOn || s.status === "failed") && fits(word, ((next - it.end) / axis) * px - 4);
                  const took = stretch(it.end - it.start);
                  const who = w ? inList([...new Set((w.goesOn ? w.on.filter((o) => o.goesOn) : w.on).map((o) => nameOf(o.agent)))]) : "";
                  const room = roomIn(l, at(Math.max(it.start, from)), at(it.end));
                  const says = w && [`${w.goesOn ? "Waits" : "Waited"} for ${who}`, `${w.goesOn ? "Waits" : "Waited"} ${took}`, took].find((t) => fits(t, room.wide - 24));
                  const at_work = !!s && state === "running";
                  const hover = { onPointerEnter: () => setNear(it.id), onPointerLeave: () => setNear(null) };
                  const { ref, ...item } = shift ? { ref: undefined, onFocus: () => {} } : keys.item(i);
                  return (
                    <li key={it.id} data-state={state} data-beside={beside || undefined} {...hover}>
                      <TimeBar
                        id={it.id} place={place} row={it.row} start={at(it.start)} end={at(it.end)} open={it.goesOn} hatched={s?.status === "waiting"} color={COLOR[state] ?? l.color} title={w ? `${w.goesOn ? "Waits" : "Waited"} for ${who}` : s!.name}
                        name={w ? `${l.agent.name} ${w.goesOn ? "waits" : "waited"} for ${who}, ${took}` : `${s!.name}, ${l.agent.name}, ${STATUS[state].label}, ${took}`}
                        expanded={openId === it.id} onOpen={shift ? undefined : (el) => { anchor.current = el; setOpenId(openId === it.id ? null : it.id); }}
                        keys={shift ? undefined : { ...item, ref, onFocus: () => { item.onFocus(); setNear(it.id); }, onBlur: () => setNear(null) }}
                        label={s && (wide >= WORD || beside || at_work) ? <>{(wide >= WORD || beside) && <em data-ask={s.status === "waiting" ? "" : undefined} data-bad={s.status === "failed" ? "" : undefined}>{word}</em>}{at_work && !beside && <i className="ds-branch__sheen" />}</> : undefined}
                      />
                      {says && !sliding && <TimeSpot place={place} className="ds-branch__says" style={{ insetInlineStart: `${room.mid}%` }}><span aria-hidden="true">{says}</span></TimeSpot>}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {rounds.map((r) => <TimeSpot key={r.id} place={places.get(r.parent.agent.id)!} className="ds-branch__back" style={{ insetInlineStart: `${r.x}%`, "--of": r.parent.color } as CSSProperties}><span aria-hidden="true" data-all={r.all || undefined} data-fresh={r.fresh || undefined}>{r.says}</span></TimeSpot>)}
        {rings.map(([id, f]) => <TimeSpot key={id} place={places.get(f.parent.agent.id)!} className="ds-branch__fork" style={{ insetInlineStart: `${f.x}%`, color: f.parent.color }}><i data-fresh={f.fresh || undefined} /></TimeSpot>)}
      </TimeWires>
    );
  };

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
    : working ? <>{plural(working, "agent")} at work</>
    : <>Between two steps</>;

  const filled = contextLimit && contextLimit > 0 ? all.filter((l) => run.spans.some((s) => s.agentId === l.agent.id && s.kind === "llm" && Number.isFinite(s.tokensIn))).map((l) => ({ lane: l, used: contextAt(run.spans, l.agent.id, now) })) : [];
  const step = picked?.step;

  // In one line, for the title bar of a window: who is at work
  const subs = all.filter((l) => l.parent && l.steps.some((s) => s.goesOn)).length;
  const brief = over ? `${STATUS[run.status].label}${branches.length ? ` · ${plural(new Set(branches.map((b) => b.id)).size, "sub-agent")}` : ""}` : asks.length ? `${asks[0].who} needs your answer` : subs ? `${plural(subs, "sub-agent")} at work` : `${lead?.agent.name} at work`;

  // Back in time, on to the next round, or on a longer axis: there at once instead of rushing through everything between
  const last = useRef({ now, axis });
  useLayoutEffect(() => {
    const el = root.current;
    if (el && (now < last.current.now || axis !== last.current.axis)) {
      el.dataset.cut = "";
      // Takes the new places without a transition. Afterwards nothing is left of it, the same moment is the same picture
      void el.offsetWidth;
      delete el.dataset.cut;
    }
    last.current = { now, axis };
  });

  return (
    <section ref={root} className={cx("ds-branch", className)} data-window={sliding || undefined} style={{ "--tick": `${pace ?? (nowProp === undefined ? 1000 : 250)}ms` } as CSSProperties} aria-label={run.title} aria-busy={loading || undefined}>
      <Style name="agent-branches">{css}</Style>
      <header>
        <HugeiconsIcon icon={GitBranchIcon} size={16} strokeWidth={1.8} aria-hidden="true" />
        <h3 title={run.title}>{run.title}</h3>
        {loading && !all.length && <p className="ds-branch__brief"><Skeleton line="20px" width={140} height={10} /></p>}
        {!loading && all.length > 0 && (
          <p className="ds-branch__brief" data-status={status}>
            {status === "running" ? <Spinner size={12} aria-hidden="true" /> : <i aria-hidden="true" />}
            {sliding ? <span>{brief}</span> : <span>{over && `${STATUS[status].label} · `}<span className="ds-branch__sum">{sum}</span></span>}
          </p>
        )}
        {!loading && all.length > 0 && (action ?? <span className="ds-branch__clock">{formatDuration(Math.min(now, length), !over)}</span>)}
      </header>
      {loading && !all.length ? <TimeWait label="Loading the run" /> : !all.length ? (
        <p className="ds-branch__empty">No agents yet. The first one gets a line here, and whoever it starts branches off.</p>
      ) : (
        <>
          <TimeLanes lanes={slots} field={field}>
            {sliding ? (
              <>
                {/* How long ago. The times stand still, the run passes under them */}
                <div className="ds-branch__ago" style={{ insetInlineEnd: EDGE }}><TimeTicks ticks={timeTicks(axis, px, 170).filter((t) => t > 0 && t < axis * 0.98)} place={(t) => 100 - x(t)} label={ago} sliding /></div>
                <div className="ds-branch__tape"><TimeSlide by={100 - x(now)} after={EDGE}>{before.length > 0 && <div aria-hidden="true">{draw(before, gone, again)}</div>}{draw(shown, items)}</TimeSlide></div>
                {shown.filter((l) => !l.parent).map((l) => <Name key={l.agent.id} lane={l} tag={tags.get(l.agent.id)!} place={places.get(l.agent.id)!} at="0px" dim={dim(l)} />)}
              </>
            ) : <><TimeTicks ticks={timeTicks(axis, px)} place={x} label={axis < 5000 ? formatDuration : formatClock} />{draw(shown, items)}</>}
            {/* The end of what is being done stands at now, whatever slides under it */}
            {items.filter((i) => i.step?.status === "running" && i.goesOn && !dim(i.lane) && ((now - i.start) / axis) * px > 12).map((i) => <TimeSpot key={i.id} place={places.get(i.lane.agent.id)!} row={i.row} className="ds-branch__tip" style={{ insetInlineEnd: sliding ? EDGE : `${100 - x(now)}%`, color: i.lane.color }}><i /></TimeSpot>)}
            {slots.length > 1 && <TimeSpot place={lines.get("1")!} className="ds-branch__rule"><i /></TimeSpot>}
            {sliding && <span className="ds-branch__now" aria-hidden="true">now</span>}
            {(!over || sliding) && <TimeNow at={sliding ? `calc(100% - ${EDGE}px)` : `${x(now)}%`} />}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} onToggle={() => setWhole(!whole)} />}
          {controls?.(sliding ? Math.max(1, length) : axis)}
          {filled.length > 0 && (
            <div className="ds-branch__fill">
              <p><span>Context</span> <span>{formatCount(contextLimit!)} tokens each</span></p>
              <ul>
                {filled.map(({ lane: l, used }) => (
                  <li key={l.agent.id} data-full={(used ?? 0) > contextLimit! * 0.9 || undefined} data-off={used === undefined || undefined} data-dim={dim(l)}>
                    <AgentMark id={l.agent.id} color={l.color} />
                    <span title={l.agent.name}>{l.agent.name}</span>
                    <i aria-hidden="true" style={{ color: l.color }}><b style={{ width: `${Math.min(100, ((used ?? 0) / contextLimit!) * 100)}%` }} /></i>
                    <span>{used === undefined ? <><span aria-hidden="true">–</span><Hidden>Nothing yet</Hidden></> : <>{formatCount(Math.round(used))}<Hidden>, {formatPercent(used / contextLimit!)} full</Hidden></>}</span>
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

/** 45000 → "−45s", 120000 → "−2m" */
const ago = (ms: number) => `−${ms < 60_000 ? `${Math.round(ms / 1000)}s` : ms % 60_000 ? formatClock(ms) : `${ms / 60_000}m`}`;

/** The thin line an agent's bars sit on, from its fork to its join */
const Line = ({ node, place, from, to, color, dashed, grows, more = 0 }: { /** Its end is now */ grows?: boolean; node?: string; /** Px it reaches further */ more?: number; place: { lanes: number; rows: number }; from: number; to: number; color: string; dashed?: boolean }) => (
  <TimeSpot place={place} className={cx("ds-branch__line", grows && "ds-branch__grows")} style={{ insetInlineStart: `${from}%`, width: `calc(${Math.max(0, to - from)}% + ${more}px)`, color }}><i data-node={node} data-dashed={dashed || undefined} /></TimeSpot>
);

/** Who a branch belongs to, above its beginning. For the eye: the list of the lanes says it as well */
const Name = ({ lane: l, tag, place, at, dim, still }: { /** Of a round that is over */ still?: boolean; lane: BranchLane; tag: { failed: number; working: boolean }; place: { lanes: number; rows: number }; at: string; dim?: boolean }) => (
  <TimeSpot place={place} className="ds-branch__name" style={{ insetInlineStart: at }}>
    <span data-dim={dim} title={l.agent.name} aria-hidden="true"><AgentMark id={l.agent.id} color={l.color} working={tag.working && !still} /><b>{l.agent.name}</b>{tag.failed > 0 && !still && <small>{tag.failed} failed</small>}</span>
  </TimeSpot>
);

/* ---------- Playing a run again ---------- */

export type AgentBranchesReplayProps = Omit<AgentBranchesProps, "now" | "controls" | "again" | "pace" | "action"> & {
  /** Where the replay stands, ms since the run started */
  at?: number;
  defaultAt?: number;
  onAtChange?: (at: number) => void;
  /** How much faster than it really was */
  speed?: number;
  /** Starts by itself. Never with reduced motion: leave it out there, or let a click start it */
  autoPlay?: boolean;
  /** Starts over at the end, after resting there for a moment */
  loop?: boolean;
};
/** Ms at the end before it starts over */
const REST = 1500;

/** A finished run with a clock of its own: play, pause, and a slider that lies right under the time axis. With a `window` the clock is in the title bar, and there is no slider */
export function AgentBranchesReplay({ at, defaultAt, onAtChange, speed = 4, autoPlay, loop, ...rest }: AgentBranchesReplayProps) {
  const length = runLength(rest.run.spans, 0);
  const head = usePlayhead(length, { at, defaultAt, onChange: onAtChange, speed, autoPlay, loop: loop ? REST : undefined });
  const button = <IconButton size="sm" icon={head.playing ? PauseIcon : PlayIcon} label={head.playing ? "Pause" : "Play"} onClick={head.toggle} />;
  // While it rests at the end, the window goes on sliding
  if (rest.window) return <AgentBranches {...rest} now={head.at + head.rested * speed} again={loop ? length + REST * speed : undefined} pace={110} action={<><span className="ds-branch__clock">{formatClock(head.at)} / {formatClock(length)}</span>{button}</>} />;
  return (
    <AgentBranches
      {...rest} now={head.at} pace={110}
      controls={(axis) => (
        <div className="ds-branch__play" style={{ "--played": head.at / axis, "--all": length / axis } as CSSProperties}>
          {button}
          <span>{formatClock(head.at)} / {formatClock(length)}</span>
          <span>{speed}× speed</span>
          {/* As long as the axis, so that its thumb stands under the now line. It can't go beyond the end */}
          <input type="range" aria-label="Time in the run" aria-valuetext={`${formatClock(head.at)} of ${formatClock(length)}`} min={0} max={axis} step={Math.max(1, Math.round(length / 200))} value={head.at} onChange={(e) => head.seek(Number(e.target.value))} />
        </div>
      )}
    />
  );
}

const css = `
.ds-branch { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: clip; }
.ds-branch header { display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 44px; padding: 10px 16px; }
.ds-branch h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch header > :not(h3) { flex: none; }
.ds-branch__brief { display: flex; flex: 0 1 auto !important; align-items: center; gap: 6px; min-width: 0; margin: 0; color: var(--ds-muted); font-size: 12px; }
.ds-branch__brief > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch__brief .ui-spnc { color: var(--ds-accent); }
.ds-branch__brief > i { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--ds-muted); }
.ds-branch__brief[data-status="done"] > i { background: var(--ds-green); }
.ds-branch__brief[data-status="failed"] > i { background: var(--ds-red); }
.ds-branch__brief[data-status="waiting"] > i { background: var(--ds-orange); }
.ds-branch__brief[data-status="waiting"] { color: var(--ds-warning); }
.ds-branch__clock { margin-inline-start: auto; padding-inline: 6px; border-radius: 5px; background: var(--ds-subtle-strong); color: var(--ds-muted); font-size: 12px; font-weight: 500; line-height: 18px; font-variant-numeric: tabular-nums; }
/* Who is at work gets a line of its own before it would be cut off */
@container (max-width: 520px) { .ds-branch header { flex-wrap: wrap; row-gap: 2px; } .ds-branch header h3 { flex: 1; } .ds-branch__brief { order: 1; flex-basis: 100% !important; align-items: baseline; } .ds-branch__brief > span:last-child { white-space: normal; } }
.ds-branch__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-branch__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
/* No column for the names: they stand above the beginning of their branch, and the bars are tall enough for a word */
.ds-branch .ds-time__in { --name: 16px; --row: 28px; --lead: 24px; --bar: 4px; }
.ds-branch .ds-time__head { color: transparent; }
.ds-branch .ds-time__names > li { position: relative; width: auto; }
.ds-branch__name { width: 0; pointer-events: none; }
.ds-branch__name > span { position: absolute; bottom: calc(100% - 2px); display: flex; align-items: center; gap: 6px; width: max-content; max-width: 220px; height: 20px; padding-inline-end: 4px; background: var(--ds-surface); line-height: 20px; transition: opacity var(--ds-dur-2) ease; }
.ds-branch__name b { min-width: 0; font-weight: 500; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch__name small { flex: none; color: var(--ds-danger); font-size: 11px; }
.ds-branch__line { pointer-events: none; }
.ds-branch__line > i { position: absolute; inset-inline: 0; top: calc(var(--bar) + 9px); height: 2px; }
/* Whole pixels, and one way to draw a dash: in another way it would be thicker or paler next to it */
.ds-branch { --dash: repeating-linear-gradient(to right, currentColor 0 3px, transparent 3px 7px); }
.ds-branch__line > i::before { content: ""; position: absolute; inset-inline: 0; top: 0; height: 1px; background: currentColor; }
.ds-branch__line > i[data-dashed]::before { background: var(--dash); }
.ds-branch__name > span[data-dim], .ds-branch__lane[data-dim] { opacity: 0.45; }
.ds-branch__lane { transition: opacity var(--ds-dur-2) ease; }
/* Where others leave. Hollow, so it isn't taken for a step */
.ds-branch__fork { pointer-events: none; }
.ds-branch__fork > i { position: absolute; top: calc(var(--bar) + 6px); inset-inline-start: -4px; box-sizing: border-box; width: 8px; height: 8px; border: 1.5px solid currentColor; border-radius: 50%; background: var(--ds-surface); }
.ds-branch__back { pointer-events: none; }
.ds-branch__back > span { position: absolute; bottom: calc(100% - 1px); box-shadow: inset 0 0 0 0.5px var(--ds-border); transform: translateX(-50%); padding-inline: 4px; border-radius: 4px; background: var(--ds-surface); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-branch__back > span:dir(rtl) { transform: translateX(50%); }
.ds-branch__back > span[data-all] { color: color-mix(in srgb, var(--of) 55%, var(--ds-ink)); background: color-mix(in srgb, var(--of) 18%, var(--ds-surface)); }
.ds-branch__now { position: absolute; top: 4px; inset-inline-end: -8px; padding-inline: 5px; border-radius: 4px; background: linear-gradient(var(--ds-accent-soft), var(--ds-accent-soft)), var(--ds-surface); color: var(--ds-accent-ink); font-size: 11px; font-weight: 500; line-height: 16px; }
.ds-branch .ds-time__bar::before { height: 20px; border-radius: 5px; background: color-mix(in srgb, currentColor 20%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 45%, transparent); }
/* At work: stronger, and it ends in an edge that moves on */
.ds-branch li[data-state="running"] > .ds-time__bar:not([data-bar^="wait:"])::before { background: linear-gradient(currentColor, currentColor) right / 2px 100% no-repeat, color-mix(in srgb, currentColor 36%, var(--ds-surface)); }
.ds-branch .ds-time__bar > .ds-time__label { box-sizing: border-box; top: var(--bar); inset-inline: 0; height: 20px; margin: 0; padding: 2px 7px; overflow: hidden; border-radius: 5px; background: none; color: inherit; }
.ds-branch .ds-time__label > em { min-width: 0; color: color-mix(in srgb, currentColor 55%, var(--ds-ink)); }
.ds-branch li[data-beside] > .ds-time__bar > .ds-time__label { inset-inline: calc(100% + 6px) auto; padding-inline: 0; }
.ds-branch .ds-time__label > em { overflow: hidden; text-overflow: ellipsis; }
.ds-branch li:not([data-beside]) > .ds-time__bar em[data-ask] { height: 14px; margin-block: 1px; padding-inline: 4px; border-radius: 3px; background: var(--ds-surface); line-height: 14px; }
/* Nothing happens in it: only its line goes on, dashed. The first layer hides the whole one below */
.ds-branch .ds-time__bar[data-bar^="wait:"]::before { top: calc(var(--bar) + 8px); height: 4px; border-radius: 0; box-shadow: none; background: var(--dash) 0 1px / 100% 1px no-repeat, var(--ds-surface); }
.ds-branch .ds-time button.ds-time__bar[data-bar^="wait:"]:is(:hover, [aria-expanded="true"])::before { box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 14%, transparent); }
.ds-branch__says { pointer-events: none; }
.ds-branch__says > span { position: absolute; top: calc(var(--bar) + 2px); transform: translateX(-50%); padding-inline: 6px; background: var(--ds-surface); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-branch__says > span:dir(rtl) { transform: translateX(50%); }
/* The light of a fork or a join glows, or it would be lost on a line in its own color */
.ds-branch .ds-wire-light { stroke-width: 2.5px; filter: drop-shadow(0 0 2px currentColor) drop-shadow(0 0 4px currentColor); }
/* A band of light over what is being done, its name included */
.ds-branch__sheen { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--ds-surface) 75%, transparent) 50%, transparent 70%); animation: ds-branch-sheen 1.8s linear infinite; }
@keyframes ds-branch-sheen { from { transform: translateX(-80%); } to { transform: translateX(80%); } }
/* The end of a step at work: a rounded edge that stands a little before now. It covers what slides under it */
.ds-branch__tip { width: 0; pointer-events: none; }
.ds-branch__tip > i { position: absolute; inset-inline-end: 0; top: calc(var(--bar) - 1px); width: 10px; height: 22px; background: linear-gradient(currentColor, currentColor) right / 4px 1.25px no-repeat, var(--ds-surface); }
.ds-branch__tip > i::before { content: ""; position: absolute; box-sizing: border-box; inset: 1px 4px 1px 0; border-inline-end: 2px solid currentColor; border-start-end-radius: 5px; border-end-end-radius: 5px; background: color-mix(in srgb, currentColor 36%, var(--ds-surface)); }
.ds-branch__rule { inset-inline: -16px; pointer-events: none; }
.ds-branch__rule > i { position: absolute; inset-inline: 0; top: calc(-1 * var(--lead) + 2px); border-top: 0.5px solid var(--ds-border); }
.ds-branch__ago { position: absolute; inset-block: 0; inset-inline-start: 0; pointer-events: none; }
.ds-branch .ds-time__tick i { width: 0; background: none; border-inline-start: 1px dashed var(--ds-grid-line); }
/* What comes, comes once: the ring pops, and a branch is there when its line has arrived */
.ds-branch__fork > i[data-fresh] { animation: ds-branch-pop var(--ds-dur-3) var(--ds-spring) backwards; }
@keyframes ds-branch-pop { from { transform: scale(0.4); opacity: 0; } }
.ds-branch__lane[data-fresh] { animation: ds-branch-in var(--ds-dur-2) ease 300ms backwards; }
@keyframes ds-branch-in { from { opacity: 0; } }
.ds-branch__back > span { transition: background-color var(--ds-dur-3) ease, color var(--ds-dur-3) ease; }
.ds-branch__back > span[data-fresh] { animation: ds-branch-in var(--ds-dur-2) ease; }
.ds-branch .ds-twires span.ds-time__bar { pointer-events: auto; }
/* The clock comes in steps, the window doesn't */
.ds-branch .ds-time__slide { transition: transform var(--tick) linear; }
.ds-branch:not([data-window]) .ds-time__now, .ds-branch:not([data-window]) .ds-branch__tip { transition: inset-inline var(--tick) linear; }
.ds-branch:not([data-window]) li[data-state="running"] > .ds-time__bar, .ds-branch:not([data-window]) .ds-branch__grows { transition: width var(--tick) linear; }
.ds-branch[data-cut] :is(.ds-time__slide, .ds-time__now, .ds-branch__tip, .ds-time__bar, .ds-branch__grows) { transition: none !important; }
.ds-branch .ds-time__clip button { pointer-events: auto; }
.ds-branch[data-window] .ds-time__clip { mask-image: linear-gradient(to right, transparent, var(--ds-ink) 56px); }
.ds-branch[data-window] .ds-time__clip:dir(rtl) { mask-image: linear-gradient(to left, transparent, var(--ds-ink) 56px); }
@media (prefers-reduced-motion: reduce) { .ds-branch__sheen { display: none; } .ds-branch__brief .ui-spnc { animation: none; } .ds-branch__fork > i[data-fresh], .ds-branch__lane[data-fresh], .ds-branch__back > span[data-fresh] { animation: none; } .ds-branch .ds-branch__fill b, .ds-branch__back > span, .ds-branch .ds-branch__fill li, .ds-branch:not([data-window]) :is(.ds-time__now, .ds-branch__tip, .ds-branch__grows, li > .ds-time__bar), .ds-branch .ds-time__slide, .ds-branch__lane, .ds-branch__name > span { transition: none; } }
.ds-branch .ds-time__more { margin-top: 4px; }
.ds-branch .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-branch__play { position: relative; display: flex; align-items: center; gap: 6px; box-sizing: border-box; height: 60px; padding-inline: 10px; padding-bottom: 24px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-branch__play { --from: 16px; --mid: 42px; }
.ds-branch__play > span:first-of-type { margin-inline-end: 6px; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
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
.ds-branch__fill { padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); background: var(--ds-subtle); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-branch__fill p { display: flex; justify-content: space-between; margin: 0 0 6px; font-size: 11px; }
.ds-branch__fill p > span:first-child { color: var(--ds-ink); }
.ds-branch__fill ul { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 32px; margin: 0; padding: 0; }
.ds-branch__fill li { display: grid; grid-template-columns: 16px minmax(0, 1fr) minmax(40px, 80px) 40px; align-items: center; gap: 6px; height: 20px; }
.ds-branch__fill li > span:not([style]) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-branch__fill li > span:first-of-type { color: var(--ds-ink); }
.ds-branch__fill li > span:last-child { position: relative; text-align: end; font-variant-numeric: tabular-nums; }
.ds-branch__fill i { height: 4px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-branch__fill b { transition: width var(--tick) linear; display: block; height: 100%; border-radius: 2px; background: currentColor; }
.ds-branch__fill li { transition: opacity var(--ds-dur-2) ease; }
.ds-branch__fill li[data-off], .ds-branch__fill li[data-dim] { opacity: 0.55; }
.ds-branch__fill li[data-full] b { background: var(--ds-orange); }
.ds-branch__fill li[data-full] > span:last-child { color: var(--ds-warning); }
@container (max-width: 520px) {
  .ds-branch__fill ul { grid-template-columns: 1fr; }
}
`;
