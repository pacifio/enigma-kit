"use client";

import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { PauseIcon, PlayIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, AutoNext, boxStep, cx, DIAGRAM_FROM, DiagramHead, elbow, layoutLayers, listed, loopRoutes, NODE_GAP, NodeCard, NodeDetails, NodeMore, plural, StatusTag, Style, useAction, useAutoplay, useControllable, useNodeBoxes, useReducedMotion, useSize, Wire, WireLayer, NodePill, spreadRow, trackRows, type Agent, type Box, type Fact, type RunStatus, type TrackRun } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Petri Net – agents that work in parallel and wait for each other. Places hold tokens, and a step starts only when
 * every place before it has one.
 * Built for this kit from specs/components/petri-net.md.
 *
 * The rule is a few pure functions over the tokens (`startNet`, `startStep`, `finishStep`), so two agents that need the
 * same token can't both get it: the first one takes it, and for the second the step simply isn't ready any more. What
 * was hard is standing still for another reason. A net that is through, one that waits for a person and one where two
 * agents hold what the other needs look the same from outside, so `deadlock` tells them apart and names who waits for what.
 */

export type PetriPlace = {
  id: string;
  /** What it means when a token lies here: "Notes ready", "Test database" */
  label: string;
  /** How many it starts with */
  tokens?: number;
  /** The net is through once a token gets here */
  end?: boolean;
};
export type PetriStep = {
  id: string;
  label: string;
  /** Ids of places. One listed twice has to hold two tokens. One that is also in `outputs` is borrowed and given back */
  inputs: string[];
  outputs: string[];
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** This step waits for a person instead of starting by itself */
  person?: { name: string; avatar?: string };
  /** One more sentence, in its details */
  detail?: string;
};
export type Net = { places: PetriPlace[]; steps: PetriStep[] };
export type NetState = {
  /** Per place */
  tokens: Record<string, number>;
  /** Steps that hold their tokens and work */
  working: string[];
  /** How often each step was done */
  done: Record<string, number>;
  /** Steps that broke off, and why. Their tokens are back where they were */
  failed?: Record<string, string>;
};

export type PetriNetProps = {
  places: PetriPlace[];
  /** In this order they get a token that several need */
  steps: PetriStep[];
  /** Where the tokens are. Give it without onStateChange and the net only shows what is going on elsewhere */
  state?: NetState;
  defaultState?: NetState;
  onStateChange?: (state: NetState) => void;
  /** Return a promise and Approve waits for it. If it rejects, the step still waits and says why */
  onApprove?: (stepId: string) => void | Promise<unknown>;
  /** Steps of agents start and finish by themselves, to show how it works. Never with reduced motion */
  autoPlay?: boolean;
  /** Ms per beat, 2000 at least */
  interval?: number;
  title?: string;
  /** From here on it is a list, and this many steps show at once */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/* ---------- The rule ---------- */

const count = (ids: string[]) => ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<string, number>());
const add = (tokens: Record<string, number>, ids: string[], by: 1 | -1) => {
  const next = { ...tokens };
  for (const id of ids) next[id] = (next[id] ?? 0) + by;
  return next;
};
const stepOf = (net: Net, id: string) => net.steps.find((s) => s.id === id);

export const startNet = (net: Net): NetState => ({ tokens: Object.fromEntries(net.places.map((p) => [p.id, Math.max(0, Math.floor(p.tokens ?? 0))])), working: [], done: {} });

/** The places a step still waits for */
export const missing = (state: NetState, step: PetriStep): string[] => [...count(step.inputs)].filter(([id, n]) => (state.tokens[id] ?? 0) < n).map(([id]) => id);
export const canStart = (state: NetState, step: PetriStep) => !state.working.includes(step.id) && !missing(state, step).length;

/** Takes one token from each input. If one is missing nothing changes, so of two steps that need the same one only the first starts */
export function startStep(net: Net, state: NetState, id: string): NetState {
  const step = stepOf(net, id);
  if (!step || !canStart(state, step)) return state;
  const { [id]: _, ...failed } = state.failed ?? {};
  return { ...state, tokens: add(state.tokens, step.inputs, -1), working: [...state.working, id], failed };
}
/** Puts one token into each output */
export function finishStep(net: Net, state: NetState, id: string): NetState {
  const step = stepOf(net, id);
  if (!step || !state.working.includes(id)) return state;
  return { ...state, tokens: add(state.tokens, step.outputs, 1), working: state.working.filter((w) => w !== id), done: { ...state.done, [id]: (state.done[id] ?? 0) + 1 } };
}
/** A step that broke off gives its tokens back, or everybody else would wait for them forever */
export function failStep(net: Net, state: NetState, id: string, why: string): NetState {
  const step = stepOf(net, id);
  if (!step || !state.working.includes(id)) return state;
  return { ...state, tokens: add(state.tokens, step.inputs, 1), working: state.working.filter((w) => w !== id), failed: { ...state.failed, [id]: why } };
}

/** Steps of agents that could start right now. Who had fewer turns comes first, so nobody is passed over forever */
const eager = (net: Net, state: NetState) => net.steps.filter((s) => !s.person && s.inputs.length && !state.failed?.[s.id] && canStart(state, s)).sort((a, b) => (state.done[a.id] ?? 0) - (state.done[b.id] ?? 0));
/** One beat: what works is finished, or else everything that can start does. People and failed steps are left alone */
export function nextBeat(net: Net, state: NetState): NetState {
  if (state.working.length) return state.working.reduce((s, id) => finishStep(net, s, id), state);
  return eager(net, state).reduce((s, step) => startStep(net, s, step.id), state);
}

/** Places whose tokens may stay when all work is done: an end, a lock, a test database. Any other token is work nobody finished yet */
function homes(net: Net): Set<string> {
  const given = new Set(net.steps.flatMap((s) => s.outputs));
  return new Set(net.places.filter((p) => p.end || ((p.tokens ?? 0) > 0 && given.has(p.id))).map((p) => p.id));
}
export type Stuck = {
  /** Steps that have some of what they need, and the places they wait for */
  waits: { step: string; missing: string[] }[];
  /** Places whose tokens nobody can take any more */
  left: string[];
};
/** Nothing works, nothing can start, and it isn't through: who waits for what. Null as long as anything can still happen */
export function deadlock(net: Net, state: NetState): Stuck | null {
  if (!net.steps.length || state.working.length || net.steps.some((s) => canStart(state, s))) return null;
  const home = homes(net);
  const has = (id: string) => (state.tokens[id] ?? 0) > 0;
  const left = net.places.filter((p) => has(p.id) && !home.has(p.id)).map((p) => p.id);
  const ends = net.places.filter((p) => p.end);
  if (!left.length && (!ends.length || ends.some((p) => has(p.id)))) return null;
  const part = net.steps.filter((s) => s.inputs.some(has));
  const real = part.filter((s) => s.inputs.some((id) => left.includes(id)));
  return { waits: (real.length ? real : part).map((s) => ({ step: s.id, missing: missing(state, s) })), left };
}
/** A token got to an end, and nothing can happen any more */
export const isThrough = (net: Net, state: NetState) => !!net.steps.length && !state.working.length && !net.steps.some((s) => canStart(state, s)) && !deadlock(net, state);

/** Repeated ids are dropped. A place that only a step knows is added under its id: a typo should be seen, not hidden */
export function readNet({ places, steps }: Net): Net {
  const seen = new Map<string, PetriPlace>();
  for (const p of places) if (!seen.has(p.id)) seen.set(p.id, p);
  const kept = steps.filter((s, i) => steps.findIndex((o) => o.id === s.id) === i);
  for (const id of kept.flatMap((s) => [...s.inputs, ...s.outputs])) if (!seen.has(id)) seen.set(id, { id, label: id });
  return { places: [...seen.values()], steps: kept };
}

/* ---------- Where everything goes ---------- */

const WIDTH = 224;
const CARD = 62;
const PILL = 28;
/** Between two horizontals in the same gap */
const TRACK = 10;
/** A line that would make a smaller step than this is drawn straight */
const SNAP = 10;

const placeKey = (id: string) => `place ${id}`;
const stepKey = (id: string) => `step ${id}`;
/** Fixed by its text, not measured: whether the net fits must not depend on having drawn it */
const pillWidth = (label: string) => Math.round(Math.min(184, Math.max(72, 46 + label.length * 7.2)));

export type NetArc = { id: string; place: string; step: string; /** Into the step, out of it, or borrowed: the same line both ways */ way: "in" | "out" | "both" };
export function arcsOf(net: Net): NetArc[] {
  return net.steps.flatMap((s) => {
    const [ins, outs] = [new Set(s.inputs), new Set(s.outputs)];
    return [
      ...[...ins].map((place): NetArc => ({ id: `${place} > ${s.id}`, place, step: s.id, way: outs.has(place) ? "both" : "in" })),
      ...[...outs].filter((place) => !ins.has(place)).map((place): NetArc => ({ id: `${s.id} > ${place}`, place, step: s.id, way: "out" })),
    ];
  });
}

export type NetLayout = { boxes: Map<string, Box>; /** From the place or step the arc starts at to the other */ wires: Map<string, string>; /** Keys in reading order */ order: string[]; width: number; height: number };

/** Rows of places and steps from top to bottom. No line runs through a card, and none lies on one that leads elsewhere */
export function layoutNet(net: Net, heightOf: (key: string) => number = (k) => (k.startsWith("step ") ? CARD : PILL)): NetLayout {
  const widths = new Map([...net.places.map((p): [string, number] => [placeKey(p.id), pillWidth(p.label)]), ...net.steps.map((s): [string, number] => [stepKey(s.id), WIDTH])]);
  const ids = [...widths.keys()];
  const links = arcsOf(net).map((a) => (a.way === "out" ? { id: a.id, from: stepKey(a.step), to: placeKey(a.place) } : { id: a.id, from: placeKey(a.place), to: stepKey(a.step) }));
  const size = (id: string) => ({ width: widths.get(id)!, height: heightOf(id) });
  // Giving a lock back is a way back, whatever the search for loops comes across first
  const leadsTo = (id: string, to: string, seen = new Set<string>()): boolean => id === to || links.some((l) => l.from === id && !seen.has(l.to) && leadsTo(l.to, to, seen.add(l.to)));
  const stock = new Set(net.places.filter((p) => (p.tokens ?? 0) > 0).map((p) => placeKey(p.id)));
  const ahead = links.filter((l) => !(stock.has(l.to) && leadsTo(l.to, l.from)));
  const layers = (extra: { from: string; to: string }[]) => layoutLayers(ids, [...ahead, ...extra], { size, direction: "down" });

  /* What nobody gives, such as a test database, belongs right above the step that takes it, not at the very top */
  const first = layers([]);
  const at = new Map(first.nodes.map((n) => [n.id, n.rank]));
  const backs = new Set(first.back.map((b) => b.id));
  const forth = ahead.filter((l) => !backs.has(l.id));
  const lower = ids.flatMap((id) => {
    const next = forth.filter((l) => l.from === id).map((l) => l.to).sort((a, b) => at.get(a)! - at.get(b)!)[0];
    if (!next || forth.some((l) => l.to === id) || at.get(next)! - at.get(id)! < 3) return [];
    let up = next;
    while (at.get(up)! > at.get(next)! - 2) up = forth.find((l) => l.to === up && at.get(l.from) === at.get(up)! - 1)!.from;
    return [{ from: up, to: id }];
  });
  const { nodes } = lower.length ? layers(lower) : first;
  const rank = new Map(nodes.map((n) => [n.id, n.rank]));
  const rows: string[][] = [];
  for (const n of [...nodes].sort((a, b) => a.rank - b.rank || a.order - b.order)) (rows[n.rank] ??= []).push(n.id);

  /* Each row moves under the one before and over the one after it */
  const mid = new Map(nodes.map((n) => [n.id, n.x + n.width / 2]));
  const direct = links.filter((l) => rank.get(l.to)! - rank.get(l.from)! === 1);
  for (let sweep = 0; sweep < 12; sweep++) {
    for (const row of sweep % 2 ? [...rows].reverse() : rows) {
      const want = row.map((id) => {
        const near = direct.flatMap((l) => (l.from === id ? [mid.get(l.to)!] : l.to === id ? [mid.get(l.from)!] : []));
        return near.length ? near.reduce((a, b) => a + b, 0) / near.length : mid.get(id)!;
      });
      spreadRow(want, row.map((id) => widths.get(id)!), NODE_GAP).forEach((x, i) => mid.set(row[i], x));
    }
  }

  /* A row of its own for each horizontal that would hide another one, and the gap grows with them */
  const shift = new Map<string, number>();
  for (const l of direct) {
    const off = mid.get(l.to)! - mid.get(l.from)!;
    if (Math.abs(off) < SNAP && Math.abs(off) < Math.abs(shift.get(l.from) ?? SNAP)) shift.set(l.from, off);
  }
  const port = (id: string) => mid.get(id)! + (shift.get(id) ?? 0);
  const tops: number[] = [0];
  const tracks = rows.map((row, r) => {
    const runs = row.map((id): TrackRun => ({ from: id, a: port(id), ends: direct.filter((l) => l.from === id).map((l) => mid.get(l.to)!) })).filter((x) => x.ends.length);
    const made = trackRows(runs);
    const bottom = tops[r] + Math.max(...row.map(heightOf));
    tops[r + 1] = bottom + 36 + Math.max(0, made.rows - 1) * TRACK;
    return { ...made, y: bottom + 18 };
  });
  const from = ids.length ? Math.min(...ids.map((id) => mid.get(id)! - widths.get(id)! / 2)) : 0;
  const at0 = (dx: number) => new Map(ids.map((id): [string, Box] => [id, { x: mid.get(id)! - widths.get(id)! / 2 - from + dx, y: tops[rank.get(id)!], width: widths.get(id)!, height: heightOf(id) }]));

  /* Everything else goes around: ahead over a row on the left, back on the right */
  const label = { width: 0, height: 0 };
  const over = links.filter((l) => rank.get(l.to)! - rank.get(l.from)! > 1);
  const back = links.filter((l) => rank.get(l.to)! <= rank.get(l.from)!);
  const dx = Math.ceil(loopRoutes(at0(0), over, { axis: "down", side: -1, label }).depth);
  const boxes = at0(dx);
  const right = loopRoutes(boxes, back, { axis: "down", side: 1, label });
  const around = new Map([...loopRoutes(boxes, over, { axis: "down", side: -1, label }).routes, ...right.routes]);

  const wires = new Map<string, string>();
  for (const l of links) {
    const [a, b] = [boxes.get(l.from)!, boxes.get(l.to)!];
    const loop = around.get(l.id);
    if (loop) { wires.set(l.id, loop.d); continue; }
    const start = { x: a.x + a.width / 2 + (shift.get(l.from) ?? 0), y: a.y + a.height };
    const track = tracks[rank.get(l.from)!];
    wires.set(l.id, elbow(start, { x: b.x + b.width / 2, y: b.y }, 8, "down", (track.y + (track.row.get(l.from) ?? 0) * TRACK - start.y) / (b.y - start.y)));
  }
  const all = [...boxes.values()];
  return { boxes, wires, order: rows.flat(), width: Math.ceil(Math.max(0, ...all.map((b) => b.x + b.width)) + right.depth), height: Math.max(0, ...all.map((b) => b.y + b.height)) };
}

/* ---------- The picture ---------- */

/** Up to four tokens are dots, more are a number */
const DOTS: [number, number][][] = [[], [[8, 8]], [[5.5, 8], [10.5, 8]], [[8, 5.4], [5.5, 10], [10.5, 10]], [[5.7, 5.7], [10.3, 5.7], [5.7, 10.3], [10.3, 10.3]]];
function Tokens({ n, end, fresh = 0, wait = 0 }: { n: number; end?: boolean; /** The last ones of them are on their way, and show after `wait` ms */ fresh?: number; wait?: number }) {
  return (
    <span className="ds-petri__ring">
      {end && n > 0 ? <span className="ds-petri__check" data-fresh={fresh >= n || undefined} style={{ animationDelay: `${wait}ms` }}><HugeiconsIcon icon={Tick02Icon} size={12} strokeWidth={2.4} /></span> : n > 4 ? <b>{n > 99 ? "99" : n}</b> : (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">{DOTS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={n === 1 ? 3 : 2} fill="currentColor" style={i >= n - fresh ? { animationDelay: `${wait}ms` } : undefined} data-fresh={i >= n - fresh || undefined} />)}</svg>
      )}
    </span>
  );
}

/** How long a token travels along a line */
const TRAVEL = 520;
const BONES: Net = {
  places: ["a", "b", "c", "d", "e"].map((id) => ({ id, label: "waiting" })),
  steps: [{ id: "1", label: "", inputs: ["a"], outputs: ["c"] }, { id: "2", label: "", inputs: ["b"], outputs: ["d"] }, { id: "3", label: "", inputs: ["c", "d"], outputs: ["e"] }],
};

export function PetriNet({ places, steps, state: stateProp, defaultState, onStateChange, onApprove, autoPlay = false, interval = 2000, title = "Parallel work", limit = 14, loading, className }: PetriNetProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const calm = useReducedMotion();
  const bones = !!loading && !steps.length;
  const net = useMemo(() => (bones ? BONES : readNet({ places, steps })), [bones, places, steps]);
  const [state, setState] = useControllable(stateProp, defaultState ?? startNet(net), onStateChange);
  const live = !bones && (stateProp === undefined || !!onStateChange);
  const auto = useAutoplay(autoPlay && live);
  const { busy, error, run, clearError } = useAction(root, heading);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  /* ---- What moved since the last picture: noted while rendering, so the tokens leave in the same frame ---- */
  type Move = { step: string; in: boolean; out: boolean };
  const [last, setLast] = useState<{ state: NetState; moves: Move[]; turn: number }>({ state, moves: [], turn: 0 });
  if (last.state !== state) {
    const moves = net.steps.flatMap((s): Move[] => {
      const [was, is] = [last.state.working.includes(s.id), state.working.includes(s.id)];
      const more = (state.done[s.id] ?? 0) > (last.state.done[s.id] ?? 0);
      return more ? [{ step: s.id, in: !was, out: true }] : is && !was ? [{ step: s.id, in: true, out: false }] : [];
    });
    setLast({ state, moves, turn: last.turn + 1 });
  }
  const arrived = (id: string) => {
    const from = last.moves.filter((m) => m.out && stepOf(net, m.step)?.outputs.includes(id));
    return { fresh: from.length, wait: from.some((m) => !m.in) || !from.length ? TRAVEL : TRAVEL * 2 };
  };

  /* ---- Places ---- */
  const arcs = useMemo(() => arcsOf(net), [net]);
  const [measured] = useNodeBoxes(canvas, `${width >= DIAGRAM_FROM}|${net.steps.map((s) => s.id).join("\n")}`);
  const heights = net.steps.map((s) => measured.get(stepKey(s.id))?.height ?? 0).join();
  const layout = useMemo(() => layoutNet(net, (k) => (k.startsWith("step ") ? Math.max(CARD, measured.get(k)?.height ?? 0) : PILL)), [net, heights]); // eslint-disable-line react-hooks/exhaustive-deps
  const wide = width >= DIAGRAM_FROM && net.steps.length <= limit && layout.width <= width;

  /* ---- Words ---- */
  const nameOf = (id: string) => net.places.find((p) => p.id === id)?.label ?? id;
  const stuck = useMemo(() => (bones ? null : deadlock(net, state)), [bones, net, state]);
  const through = !bones && isThrough(net, state);
  const home = useMemo(() => homes(net), [net]);
  const holds = (step: string) => stuck?.waits.some((w) => w.step === step);
  type Look = { status: RunStatus; word?: string; wrong?: boolean };
  const lookOf = (s: PetriStep): Look => {
    if (bones) return { status: "queued" };
    if (state.working.includes(s.id)) return { status: "running" };
    if (state.failed?.[s.id]) return { status: "failed", word: state.failed[s.id] };
    const gone = missing(state, s);
    if (gone.length) {
      // Once done, what it lacks matters only when new work for it has come in. A database that lies ready is none
      if (state.done[s.id] && !holds(s.id) && !s.inputs.some((id) => (state.tokens[id] ?? 0) > 0 && !home.has(id))) return { status: "done", word: state.done[s.id] > 1 ? `Done ${plural(state.done[s.id], "time")}` : "Done" };
      return { status: "queued", word: `Waits for ${listed(gone.map(nameOf))}`, wrong: holds(s.id) };
    }
    return s.person ? { status: "waiting" } : { status: "paused", word: "Can start" };
  };
  const looks = new Map(net.steps.map((s) => [s.id, lookOf(s)]));
  const of = (status: RunStatus) => net.steps.filter((s) => looks.get(s.id)!.status === status);
  const [running, waiting, failed] = [of("running"), of("waiting"), of("failed")];
  const jam = !stuck ? "" : `Deadlock: nothing can start any more. ${stuck.waits.length ? stuck.waits.slice(0, 3).map((w) => `${stepOf(net, w.step)!.label} waits for ${listed(w.missing.map(nameOf))}`).join(". ") : `Nobody takes ${listed(stuck.left.map(nameOf)) || "part in it"}`}.`;
  const summary = bones || !steps.length ? "" : stuck ? `${plural(net.steps.length, "step")}, stuck` : through ? "All done" : [running.length && `${running.length} running`, waiting.length && `${waiting.length} ${waiting.length > 1 ? "need" : "needs"} you`, failed.length && `${failed.length} failed`].filter(Boolean).join(", ") || plural(net.steps.length, "step");

  /* ---- What a person can do ---- */
  const move = (next: NetState) => { clearError(); setState(next); };
  const start = (id: string) => move(startStep(net, state, id));
  const approve = (s: PetriStep) => void run(s.id, () => onApprove?.(s.id), {
    fallback: "That didn't work. The step still waits for you.",
    // The net may have moved on while the answer was on its way
    done: () => setState((now) => finishStep(net, startStep(net, now, s.id), s.id)),
  });
  const beat = nextBeat(net, state);
  const moves = beat !== state;
  const ask = waiting[0] ?? failed[0];
  const again = stuck || through || (!moves && !ask);
  const nextUp = () => {
    if (auto.moves && !auto.paused) auto.toggle();
    if (again) return move(startNet(net));
    if (moves) return move(beat);
    // Only a person can go on: there it is
    if (ask === failed[0]) setOpen(ask.id);
    else go(ask.id);
  };

  /* ---- Keyboard: the steps are one stop, and arrows go to the one that lies there ---- */
  const rank = (s: PetriStep) => layout.order.indexOf(stepKey(s.id));
  const sorted = useMemo(() => [...net.steps].sort((a, b) => rank(a) - rank(b)), [net, layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const cut = !wide && !all && sorted.length > limit + 1;
  const shown = cut ? sorted.filter((s, i) => i < limit || ["running", "waiting", "failed"].includes(looks.get(s.id)!.status) || holds(s.id)) : sorted;
  const order = shown.map((s) => s.id);
  const stop = focused && order.includes(focused) ? focused : waiting.find((s) => order.includes(s.id))?.id ?? order[0];
  const go = (id: string) => {
    const el = canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(stepKey(id))}"]`);
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const cards = new Map(order.map((o) => [o, layout.boxes.get(stepKey(o))!]));
    const to = wide ? boxStep(e.key, id, order, cards) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) go(to);
  }

  /* ---- Wires ---- */
  const touches = (a: NetArc) => over === stepKey(a.step) || over === placeKey(a.place);
  const wireOf = (a: NetArc) => {
    const look = looks.get(a.step)!;
    const into = a.way !== "out";
    const color = over ? (touches(a) ? "var(--ds-wire-active)" : undefined) : look.status === "running" && into ? "var(--ds-wire-active)" : look.status === "waiting" && into ? "var(--ds-orange)" : look.wrong && into && missing(state, stepOf(net, a.step)!).includes(a.place) ? "var(--ds-red)" : undefined;
    return { color, z: color ? 1 : 0 };
  };
  const near = (key: string) => !!over && over !== key && arcs.some((a) => touches(a) && (stepKey(a.step) === key || placeKey(a.place) === key));
  // Each token on its way: along the line, against it, or first in and then out
  const travels = last.moves.flatMap((m) => arcs.filter((a) => a.step === m.step).flatMap((a) => [
    ...(m.in && a.way !== "out" ? [{ id: `${a.id} in`, d: layout.wires.get(a.id)!, back: false, wait: 0 }] : []),
    ...(m.out && a.way !== "in" ? [{ id: `${a.id} out`, d: layout.wires.get(a.id)!, back: a.way === "both", wait: m.in ? TRAVEL : 0 }] : []),
  ]));

  const spot = (key: string): CSSProperties | undefined => {
    const b = wide ? layout.boxes.get(key) : undefined;
    return b && { left: b.x, top: b.y, width: b.width };
  };
  const pill = (p: PetriPlace, key?: string) => {
    const n = state.tokens[p.id] ?? 0;
    return (
      <NodePill
        quiet={!n} near={!!key && near(key)} title={bones ? undefined : `${p.label}, ${n ? plural(n, "token") : "empty"}`}
        lead={bones ? <Skeleton width={16} height={16} radius={8} /> : <Tokens key={arrived(p.id).fresh ? last.turn : "still"} n={n} end={p.end} {...(wide ? arrived(p.id) : {})} />}
        name={bones ? <Skeleton line="20px" width={48} height={8} /> : p.label}
      />
    );
  };
  const facts = (s: PetriStep): Fact[] => [
    ...(s.inputs.length ? [{ label: "Needs", value: [...count(s.inputs)].map(([id, n]) => `${nameOf(id)}${n > 1 ? ` ×${n}` : ""}${state.working.includes(s.id) ? "" : (state.tokens[id] ?? 0) >= n ? " (there)" : " (missing)"}`).join(", ") }] : []),
    ...(s.outputs.some((id) => !s.inputs.includes(id)) ? [{ label: "Leads to", value: listed([...new Set(s.outputs.filter((id) => !s.inputs.includes(id)))].map(nameOf)) }] : []),
    ...(s.outputs.some((id) => s.inputs.includes(id)) ? [{ label: "Gives back", value: listed([...new Set(s.outputs.filter((id) => s.inputs.includes(id)))].map(nameOf)) }] : []),
    ...(state.done[s.id] ? [{ label: "Done", value: state.done[s.id] === 1 ? "once" : plural(state.done[s.id], "time") }] : []),
  ];
  const says = (s: PetriStep, look: Look) => [s.label, s.agent?.name ?? s.person?.name, look.status === "running" ? "Running" : look.status === "waiting" ? "Needs you" : look.status === "failed" ? `Failed, ${look.word}` : look.word].filter(Boolean).join(", ");

  return (
    <section className={cx("ds-petri", className)} ref={root} aria-label={title} aria-busy={loading || undefined} {...auto.hold}>
      <Style name="petri-net">{css}</Style>
      <DiagramHead title={title} summary={summary} headingRef={heading}>
        {live && steps.length > 0 && (
          <span className="ds-petri__play">
            {auto.moves && !again && <IconButton size="sm" icon={auto.paused ? PlayIcon : PauseIcon} label={auto.paused ? "Play" : "Pause"} onClick={auto.toggle} />}
            <Button size="sm" variant="secondary" onClick={nextUp}>{again ? "Start over" : "Next step"}</Button>
          </span>
        )}
      </DiagramHead>
      {jam && <p className="ds-petri__jam">{jam}</p>}
      {!steps.length && !bones ? <p className="ds-diagram__none">No steps yet. Each step shows up here with what it waits for, and starts once all of it is there.</p> : (
        <div className="ds-petri__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { width: layout.width, height: layout.height } : undefined}>
          {wide && arcs.map((a) => {
            const { color, z } = wireOf(a);
            return <WireLayer key={a.id} width={1} height={1} z={z}><Wire d={layout.wires.get(a.id)!} color={color} /></WireLayer>;
          })}
          {wide && !calm && travels.map((t) => <i key={`${last.turn} ${t.id}`} className="ds-petri__token" data-back={t.back || undefined} aria-hidden="true" style={{ offsetPath: `path("${t.d}")`, animationDelay: `${t.wait}ms` }} />)}
          {wide && (
            <ul aria-label="Places">
              {net.places.map((p) => <li key={p.id} style={spot(placeKey(p.id))} onPointerEnter={() => setOver(placeKey(p.id))} onPointerLeave={() => setOver(null)}>{pill(p, placeKey(p.id))}</li>)}
            </ul>
          )}
          <ol aria-label="Steps">
            {shown.map((s) => {
              const key = stepKey(s.id);
              if (bones) return <li key={s.id} style={spot(key)}><NodeCard node={key} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />} line={<Skeleton line="20px" width={140} height={8} />} /></li>;
              const look = looks.get(s.id)!;
              const tag = ["running", "waiting", "failed"].includes(look.status);
              const wait = look.status === "waiting" && live;
              return (
                <li key={s.id} style={spot(key)} data-asks={wait || undefined}>
                  <NodeCard
                    as="button" node={key} status={look.status === "queued" && !look.wrong ? "queued" : undefined} className="ds-petri__step" open={open === s.id} near={near(key)} data-look={look.status} data-person={!!s.person || undefined} data-stuck={look.wrong || undefined}
                    aria-haspopup="dialog" aria-expanded={open === s.id} aria-label={says(s, look)} tabIndex={s.id === stop ? 0 : -1}
                    onClick={() => setOpen(open === s.id ? null : s.id)} onKeyDown={(e) => onKeyDown(e, s.id)} onFocus={() => { setFocused(s.id); setOver(key); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(key)} onPointerLeave={() => setOver(null)}
                    lead={s.person ? <Avatar name={s.person.name} src={s.person.avatar} size={20} aria-hidden /> : s.agent ? <AgentMark id={s.agent.id} color={s.agent.color} working={look.status === "running"} /> : <i className="ds-petri__plain" />}
                    name={s.label} aside={s.agent?.name ?? s.person?.name}
                    line={<span className="ds-petri__line" data-wrong={look.wrong || look.status === "failed" || undefined}>{tag && <StatusTag status={look.status} />}{look.word && <span title={look.word}>{look.word}</span>}</span>}
                  >
                    {!wide && s.inputs.length > 0 && <span className="ds-petri__needs">{[...new Set(s.inputs)].map((id) => <span key={id}>{pill(net.places.find((p) => p.id === id)!)}</span>)}</span>}
                  </NodeCard>
                  {wait && <Button className="ds-petri__go" size="sm" loading={busy === s.id} disabled={!!busy && busy !== s.id} aria-label={`Approve: ${s.label}`} onClick={() => approve(s)}>Approve</Button>}
                  {error?.action === s.id && <p className="ds-petri__error" role="alert">{error.text}</p>}
                  <NodeDetails title={s.label} note={s.detail} open={open === s.id} onClose={() => setOpen(null)} rows={facts(s)}>
                    {look.status === "failed" && <p className="ds-petri__why">{look.word}</p>}
                    {live && (look.status === "failed" || look.status === "paused") && canStart(state, s) && <Button size="sm" variant={look.status === "failed" ? "primary" : "secondary"} onClick={() => { start(s.id); setOpen(null); }}>{look.status === "failed" ? "Try again" : "Start"}</Button>}
                  </NodeDetails>
                </li>
              );
            })}
          </ol>
          {cut && shown.length < sorted.length && <NodeMore onClick={() => setAll(true)}>{`${sorted.length - shown.length} more`}</NodeMore>}
          {!wide && !bones && net.places.some((p) => p.end) && <ul className="ds-petri__ends" aria-label="Ends">{net.places.filter((p) => p.end).map((p) => <li key={p.id}>{pill(p)}</li>)}</ul>}
        </div>
      )}
      {/* An open card is somebody reading */}
      <AutoNext on={auto.playing && moves && !open && !busy} id={String(last.turn)} every={interval} onNext={() => move(beat)} />
      <Announce>{jam || (bones || !steps.length ? "" : [summary, ...waiting.map((s) => s.label)].join(": "))}</Announce>
    </section>
  );
}

const css = `
.ds-petri { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-petri__play { display: flex; align-items: center; gap: 4px; align-self: center; }
.ds-petri__jam { margin: -4px 0 12px; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-petri__canvas { position: relative; max-width: 480px; }
.ds-petri__canvas[data-wide] { max-width: none; margin-inline: auto; direction: ltr; }
.ds-petri__canvas > ol, .ds-petri__canvas > ul { list-style: none; margin: 0; padding: 0; }
.ds-petri__canvas:not([data-wide]) > ol { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-petri__canvas > ol > li { position: relative; min-width: 0; }
.ds-petri__canvas[data-wide] > ul > li, .ds-petri__canvas[data-wide] > ol > li { position: absolute; }
.ds-petri__ring { flex: none; box-sizing: border-box; display: grid; place-items: center; width: 18px; height: 18px; border: 1px solid var(--ds-placeholder); border-radius: 50%; color: var(--ds-ink); }
.ds-petri__ring b { font-weight: 500; font-size: 10px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* Over the empty ring, so the ring stands there until the token has arrived */
.ds-petri__check { display: grid; place-items: center; width: 18px; height: 18px; margin: -1px; border-radius: 50%; background: linear-gradient(var(--ds-success-soft), var(--ds-success-soft)), var(--ds-surface); color: var(--ds-success); }
.ds-petri__ring [data-fresh] { transform-origin: center; transform-box: fill-box; animation: ds-petri-in var(--ds-dur-3) var(--ds-spring) both; }
@keyframes ds-petri-in { from { opacity: 0; transform: scale(0.4); } }
.ds-petri__token { position: absolute; z-index: 1; top: 0; left: 0; width: 8px; height: 8px; border-radius: 50%; background: var(--ds-ink); box-shadow: 0 0 0 2px var(--ds-page); opacity: 0; offset-rotate: 0deg; pointer-events: none; animation: ds-petri-travel ${TRAVEL}ms ease-in-out; }
.ds-petri__token[data-back] { animation-direction: reverse; }
@keyframes ds-petri-travel { 0% { offset-distance: 0%; opacity: 1; } 100% { offset-distance: 100%; opacity: 1; } }
.ds-petri .ds-node { transition: box-shadow var(--ds-dur-2) ease; }
.ds-petri__step[data-person] > .ds-node__who > .ds-node__lead { width: 20px; height: 20px; }
.ds-petri__plain { width: 10px; height: 10px; border-radius: 3px; border: 1.5px solid currentColor; }
/* The name is never cut for the sake of who does it */
.ds-petri .ds-node__name { flex: none; max-width: calc(100% - 26px); }
.ds-petri .ds-node__line { display: block; }
.ds-petri__line { display: flex; align-items: center; gap: 6px; height: 20px; }
.ds-petri__line > span:last-child:not(:first-child), .ds-petri__line > span[title] { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-petri__line[data-wrong] { color: var(--ds-danger); }
.ds-petri .ds-petri__step[data-look="waiting"] { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-petri .ds-petri__step[data-stuck] { box-shadow: 0 0 0 1px var(--ds-red); }
.ds-petri .ds-petri__step[data-near] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-petri li > .ds-petri__go { position: absolute; top: 32px; inset-inline-end: 8px; }
.ds-petri__needs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ds-petri__needs > span { min-width: 0; max-width: 100%; }
.ds-petri__needs .ds-nodepill { box-shadow: none; background: var(--ds-subtle); }
.ds-petri__canvas > .ds-petri__ends { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.ds-petri__error { margin: 6px 0 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-petri__canvas[data-wide] .ds-petri__error { position: absolute; z-index: 2; inset: 100% 0 auto; padding: 6px 10px; border-radius: var(--ds-radius); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); }
.ds-petri__why { margin: 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .ds-petri .ds-node { transition: none; } .ds-petri__ring [data-fresh], .ds-petri__token { animation: none; } }
`;
