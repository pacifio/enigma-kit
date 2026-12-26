"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Clock01Icon, File01Icon, Flag01Icon, PauseIcon, PlayIcon, Tick02Icon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, AutoNext, bent, boxStep, cx, DIAGRAM_FROM, DiagramHead, listed, NodeCard, NodeDetails, NodeMore, StatusGlyph, StatusTag, Style, useAction, useAutoplay, useControllable, useNodeBoxes, useSize, Wire, WireLayer, NodePill, trackRows, type Box, type Point, type RunStatus } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { Tooltip } from "./tooltip-clean";

/*
 * Case Model – an open case that agents and people work on: stages side by side, tasks that start as soon as what they
 * wait for is there, optional ones somebody has to plan, and milestones.
 * Built for this kit from specs/components/case-model.md.
 *
 * A case has no fixed order, so nothing here stores one. The state is only what happened (`CaseState`), and `readCase`
 * says the rest: what runs, what waits and for what. What was hard is the lines. They run between the columns, each in
 * a lane of its own, and pass a stage through a gap between two of its cards, so none ever goes through a card.
 */

export type CaseTask = {
  id: string;
  /** Id of its stage */
  stage: string;
  label: string;
  /** Who does it. A person's task waits for them */
  kind: "agent" | "person" | "tool";
  by: string;
  /** Of an agent: its mark and color */
  agentId?: string;
  color?: string;
  avatar?: string;
  /** Ids of items, tasks and milestones. It starts once all of them are there */
  entry?: string[];
  /** Done only if somebody plans it */
  optional?: boolean;
  /** What a person's button says: "Approve" */
  verb?: string;
  /** One more sentence, in its details */
  detail?: string;
};
export type CaseMilestone = { id: string; stage: string; label: string; entry?: string[] };
export type CaseFile = {
  id: string;
  name: string;
  /** What it is about, in a few words */
  detail?: string;
  /** In the order they usually come */
  stages: { id: string; label: string }[];
  /** Documents and data that come from outside */
  items?: { id: string; label: string }[];
  tasks: CaseTask[];
  milestones?: CaseMilestone[];
};
/** What happened so far. Everything else follows from it */
export type CaseState = {
  /** Items that came in */
  items?: string[];
  /** Optional tasks somebody planned */
  planned?: string[];
  done?: string[];
  /** Task and why */
  failed?: Record<string, string>;
};
export type CaseEvent = { type: "item" | "plan" | "done" | "retry"; id: string } | { type: "fail"; id: string; why: string };

export type CaseModelProps = {
  /** Several of them are tabs */
  cases: CaseFile[];
  /** By case id. Give it without onStatesChange, and the buttons only call onApprove, onPlan and onRetry */
  states?: Record<string, CaseState>;
  defaultStates?: Record<string, CaseState>;
  onStatesChange?: (states: Record<string, CaseState>) => void;
  /** Return a promise and the button waits for it. If it rejects, nothing changes and it says why */
  onApprove?: (taskId: string, caseId: string) => void | Promise<unknown>;
  onPlan?: (taskId: string, caseId: string) => void | Promise<unknown>;
  onRetry?: (taskId: string, caseId: string) => void | Promise<unknown>;
  /** The case in front */
  selected?: string;
  defaultSelected?: string;
  onSelectedChange?: (caseId: string) => void;
  /** Agents finish and items come in by themselves, to show how it works. Never with reduced motion */
  autoPlay?: boolean;
  /** Ms per beat, 2000 at least */
  interval?: number;
  /** Above the tabs */
  title?: string;
  /** Tasks shown at once in each stage. What runs, failed or needs somebody stays visible */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/* ---------- The case ---------- */

export type CaseEntry = { id: string; label: string; met: boolean; /** It only comes if somebody plans it */ unplanned?: boolean };
export type CaseLook = {
  /** Per task: queued waits for its entry, skipped was optional and never planned */
  tasks: Map<string, { status: RunStatus; entry: CaseEntry[]; unplanned: boolean; error?: string }>;
  milestones: Map<string, { reached: boolean; entry: CaseEntry[] }>;
  /** Everything that has to be done is done */
  closed: boolean;
  /** Nobody can do anything, although it isn't closed: neither an agent nor you, and all items are in */
  stands: boolean;
};

/** What the case looks like after what happened. Pure, and the same whatever order it happened in */
export function readCase(file: CaseFile, state: CaseState = {}): CaseLook {
  const has = (list: string[] | undefined, id: string) => !!list?.includes(id);
  const [items, tasks, marks] = [file.items ?? [], file.tasks, file.milestones ?? []];
  const reached = new Set<string>();
  const met = (id: string): boolean => {
    if (items.some((i) => i.id === id)) return has(state.items, id);
    if (tasks.some((t) => t.id === id)) return has(state.done, id);
    return reached.has(id);
  };
  // A milestone may wait for another one, in any order
  for (let i = 0; i < marks.length; i++) for (const m of marks) if ((m.entry ?? []).every(met)) reached.add(m.id);
  const planned = (t: CaseTask) => !t.optional || has(state.planned, t.id) || has(state.done, t.id);
  const entry = (ids: string[] = []): CaseEntry[] => ids.map((id) => {
    const task = tasks.find((t) => t.id === id);
    return { id, label: items.find((i) => i.id === id)?.label ?? task?.label ?? marks.find((m) => m.id === id)?.label ?? id, met: met(id), ...(task && !planned(task) && { unplanned: true }) };
  });
  const closed = tasks.length > 0 && tasks.every((t) => !planned(t) || has(state.done, t.id)) && marks.every((m) => reached.has(m.id) || (m.entry ?? []).some((id) => tasks.some((t) => t.id === id && !planned(t))));
  const look: CaseLook["tasks"] = new Map(tasks.map((t) => {
    const list = entry(t.entry);
    const unplanned = !planned(t);
    const status: RunStatus = has(state.done, t.id) ? "done" : unplanned ? (closed ? "skipped" : "queued") : !list.every((e) => e.met) ? "queued" : state.failed?.[t.id] !== undefined ? "failed" : t.kind === "person" ? "waiting" : "running";
    return [t.id, { status, entry: list, unplanned, error: status === "failed" ? state.failed![t.id] : undefined }];
  }));
  const alive = [...look.values()].some((t) => ["running", "waiting", "failed"].includes(t.status));
  return { tasks: look, milestones: new Map(marks.map((m) => [m.id, { reached: reached.has(m.id), entry: entry(m.entry) }])), closed, stands: tasks.length > 0 && !closed && !alive && items.every((i) => has(state.items, i.id)) };
}

/** What happened, plus one more thing. What can't be is left out: a task that hasn't started can't be done */
export function caseReducer(file: CaseFile, state: CaseState, event: CaseEvent): CaseState {
  const task = readCase(file, state).tasks.get(event.id);
  const { [event.id]: _, ...failed } = state.failed ?? {};
  switch (event.type) {
    case "item": return file.items?.some((i) => i.id === event.id) && !state.items?.includes(event.id) ? { ...state, items: [...(state.items ?? []), event.id] } : state;
    case "plan": return task?.unplanned ? { ...state, planned: [...(state.planned ?? []), event.id] } : state;
    case "done": return task?.status === "running" || task?.status === "waiting" ? { ...state, done: [...(state.done ?? []), event.id], failed } : state;
    case "fail": return task?.status === "running" || task?.status === "waiting" ? { ...state, failed: { ...state.failed, [event.id]: event.why } } : state;
    case "retry": return task?.status === "failed" ? { ...state, failed } : state;
  }
}

/** What would happen next without a person: an agent finishes, or else the next item comes in */
export function nextEvent(file: CaseFile, state: CaseState): CaseEvent | null {
  const { tasks } = readCase(file, state);
  const working = file.tasks.find((t) => tasks.get(t.id)!.status === "running");
  if (working) return { type: "done", id: working.id };
  const item = file.items?.find((i) => !state.items?.includes(i.id));
  return item ? { type: "item", id: item.id } : null;
}

/* ---------- The lines ---------- */

/** Room for a diamond and the end of a line before a card */
const PORT = 14;
const LANE = 8;
export type CaseRoute = { points: Point[]; /** Where it comes in: from the side, or from the card right above */ side: "left" | "top" };

/**
 * Ways from card to card, one lane for each card they start at. `columns` are the ids of each stage from top to
 * bottom. A line leaves on the right for a later stage, on the left for its own or an earlier one.
 */
export function routeCase(boxes: Map<string, Box>, columns: string[][], links: { id: string; from: string; to: string }[]): Map<string, CaseRoute> {
  const cols = columns.map((c) => c.filter((id) => boxes.has(id)));
  const colOf = new Map(cols.flatMap((c, i) => c.map((id): [string, number] => [id, i])));
  const known = links.filter((l) => l.from !== l.to && colOf.has(l.from) && colOf.has(l.to));
  const mid = (id: string) => boxes.get(id)!.y + boxes.get(id)!.height / 2;
  const left = cols.map((c) => Math.min(...c.map((id) => boxes.get(id)!.x)));
  const right = cols.map((c) => Math.max(...c.map((id) => boxes.get(id)!.x + boxes.get(id)!.width)));
  /** The free strip before column i */
  const strip = (i: number): [number, number] => [i ? Math.max(...right.slice(0, i).filter(Number.isFinite), left[i] - 60) : left[i] - 24, left[i]];

  const routes = new Map<string, CaseRoute>();
  // The card right above, and nothing else to wait for: straight down
  const above = (l: { from: string; to: string }) => {
    const col = cols[colOf.get(l.to)!];
    return col.indexOf(l.to) - 1 === col.indexOf(l.from) && col.includes(l.from) && known.filter((o) => o.to === l.to).length === 1;
  };
  for (const l of known.filter(above)) {
    const [a, b] = [boxes.get(l.from)!, boxes.get(l.to)!];
    const x = Math.max(a.x, b.x) + Math.min(a.width, b.width) / 2;
    routes.set(l.id, { points: [{ x, y: a.y + a.height }, { x, y: b.y }], side: "top" });
  }

  /* Which strips a line runs in, and at what height it gets from one to the next */
  type Leg = { strip: number; from: number; to: number };
  const taken = new Map<string, string[]>();
  const pass = (source: string, i: number, y: number) => {
    const c = cols[i];
    if (!c.length) return y;
    const gaps = [boxes.get(c[0])!.y - 8, ...c.slice(1).map((id, k) => (boxes.get(c[k])!.y + boxes.get(c[k])!.height + boxes.get(id)!.y) / 2), boxes.get(c.at(-1)!)!.y + boxes.get(c.at(-1)!)!.height + 8];
    // Up to three run through one gap beside each other, the next one takes the gap after it
    const users = (at: number) => taken.get(`${i} ${at}`) ?? [];
    const near = gaps.map((_, k) => k).sort((a, b) => Math.abs(gaps[a] - y) - Math.abs(gaps[b] - y));
    const best = near.find((k) => users(k).includes(source) || users(k).length < 3) ?? near[0];
    if (!users(best).includes(source)) taken.set(`${i} ${best}`, [...users(best), source]);
    return gaps[best] + ([0, -4, 4][users(best).indexOf(source)] ?? 0);
  };
  const legs = new Map<string, Leg[]>();
  for (const l of known.filter((o) => !routes.has(o.id))) {
    const [i, j] = [colOf.get(l.from)!, colOf.get(l.to)!];
    const out: Leg[] = [];
    // Off the middle on the left, where the diamond is
    let y = j > i ? mid(l.from) : mid(l.from) + Math.min(12, boxes.get(l.from)!.height / 2 - 6);
    for (let s = j > i ? i + 1 : i; s !== j; s += j > i ? 1 : -1) {
      const to = pass(l.from, j > i ? s : s - 1, y);
      out.push({ strip: s, from: y, to });
      y = to;
    }
    legs.set(l.id, [...out, { strip: j, from: y, to: mid(l.to) }]);
  }

  /* A lane of its own in each strip for every card that lines start at */
  const lanes = cols.map((_, s) => {
    const runs = new Map<string, { from: string; a: number; ends: number[] }>();
    for (const l of known) for (const leg of legs.get(l.id) ?? []) {
      if (leg.strip !== s) continue;
      const run = runs.get(l.from) ?? { from: l.from, a: leg.from, ends: [] };
      runs.set(l.from, { ...run, ends: [...run.ends, leg.to] });
    }
    const { row, rows } = trackRows([...runs.values()]);
    const [x0, x1] = strip(s);
    const pitch = Math.min(LANE, Math.max(0, x1 - PORT - x0 - 6) / Math.max(1, rows - 1));
    return (source: string) => x1 - PORT - (rows - 1 - (row.get(source) ?? 0)) * pitch;
  });
  for (const l of known) {
    const own = legs.get(l.id);
    if (!own) continue;
    const [a, b] = [boxes.get(l.from)!, boxes.get(l.to)!];
    const forth = colOf.get(l.to)! > colOf.get(l.from)!;
    const points: Point[] = [{ x: forth ? a.x + a.width : a.x, y: own[0].from }];
    for (const leg of own) {
      const x = lanes[leg.strip](l.from);
      points.push({ x, y: leg.from }, { x, y: leg.to });
    }
    points.push({ x: b.x, y: mid(l.to) });
    // Two corners in one place would leave a kink
    routes.set(l.id, { points: points.filter((p, i) => !i || Math.abs(p.x - points[i - 1].x) + Math.abs(p.y - points[i - 1].y) > 0.5), side: "left" });
  }
  return routes;
}

/* ---------- The picture ---------- */

/** A stage gets narrower down to this, and then the case scrolls sideways */
const STAGE = 224;
const BONES: CaseFile = {
  id: "bones", name: "", stages: ["a", "b", "c"].map((id) => ({ id, label: "" })),
  tasks: [["1", "a"], ["2", "a"], ["3", "b"], ["4", "b"], ["5", "c"]].map(([id, stage]) => ({ id, stage, label: "", kind: "agent", by: "" })),
};
const small = (icon: typeof File01Icon, size = 14) => <HugeiconsIcon icon={icon} size={size} strokeWidth={1.8} aria-hidden />;

export function CaseModel({ cases, states: statesProp, defaultStates = {}, onStatesChange, onApprove, onPlan, onRetry, selected: selectedProp, defaultSelected, onSelectedChange, autoPlay = false, interval = 2000, title = "Cases", limit = 6, loading, className }: CaseModelProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [states, setStates] = useControllable(statesProp, defaultStates, onStatesChange);
  const [selected, setSelected] = useControllable(selectedProp, defaultSelected ?? cases[0]?.id ?? "", onSelectedChange);
  const { busy, error, run, clearError } = useAction(root, heading);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState<string[]>([]);

  const bones = !!loading && !cases.length;
  const given = cases.find((c) => c.id === selected) ?? cases[0];
  const file = bones ? BONES : given;
  const state = (file && states[file.id]) ?? EMPTY;
  const look = useMemo(() => (file ? readCase(file, state) : null), [file, state]);
  const moves = statesProp === undefined || !!onStatesChange;
  const auto = useAutoplay(autoPlay && moves && !bones);

  /* ---- What is new since the last picture: noted while rendering, so its line lights up in the same frame ---- */
  const met = (l: CaseLook | null) => new Set(!l ? [] : [...[...l.tasks].filter(([, t]) => t.status === "done"), ...[...l.milestones].filter(([, m]) => m.reached)].map(([id]) => id));
  const [last, setLast] = useState({ look, id: file?.id, fresh: new Set<string>(), turn: 0 });
  if (last.look !== look) {
    const [was, is] = [met(last.look), met(look)];
    setLast({ look, id: file?.id, fresh: new Set(last.id === file?.id ? [...is].filter((id) => !was.has(id)) : []), turn: last.turn + 1 });
  }

  /* ---- What shows ---- */
  const live = (id: string) => ["running", "waiting", "failed"].includes(look?.tasks.get(id)?.status ?? "");
  const columns = (file?.stages ?? []).map((stage) => {
    const tasks = file!.tasks.filter((t) => t.stage === stage.id);
    const few = all.includes(`${file!.id} ${stage.id}`) || tasks.length <= limit + 1 ? tasks : tasks.filter((t, i) => i < limit || live(t.id));
    const marks = (file!.milestones ?? []).filter((m) => m.stage === stage.id);
    const must = tasks.filter((t) => !look?.tasks.get(t.id)?.unplanned);
    return { stage, tasks: few, hidden: tasks.length - few.length, marks, must: must.length, done: must.filter((t) => look?.tasks.get(t.id)?.status === "done").length };
  });
  const ids = columns.map((c) => [...c.tasks.map((t) => t.id), ...c.marks.map((m) => m.id)]);
  const order = ids.flat();
  const [boxes] = useNodeBoxes(canvas, `${wide}|${file?.id}|${bones}|${order.join("\n")}`);
  const entries = (id: string) => look?.tasks.get(id)?.entry ?? look?.milestones.get(id)?.entry ?? [];
  const links = order.flatMap((to) => entries(to).filter((e) => order.includes(e.id)).map((e) => ({ id: `${e.id} > ${to}`, from: e.id, to })));
  const key = links.map((l) => l.id).join("\n");
  const routes = useMemo(() => (wide ? routeCase(boxes, ids, links) : new Map<string, CaseRoute>()), [wide, boxes, key]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- Words ---- */
  const count = (status: RunStatus) => [...(look?.tasks.values() ?? [])].filter((t) => t.status === status).length;
  const missing = file?.items?.filter((i) => !state.items?.includes(i.id)) ?? [];
  const sum = (): string => {
    if (!file || !look || bones || !file.tasks.length) return "";
    if (look.closed) return "Closed";
    const parts = [count("running") && `${count("running")} running`, count("waiting") && `${count("waiting")} ${count("waiting") > 1 ? "need" : "needs"} you`, count("failed") && `${count("failed")} failed`].filter(Boolean);
    return parts.join(", ") || (missing.length ? `Waits for ${listed(missing.map((i) => i.label))}` : "Stands still");
  };
  const summary = sum();
  const lost = look?.stands ? file!.tasks.filter((t) => look.tasks.get(t.id)!.status === "queued" && !look.tasks.get(t.id)!.unplanned) : [];
  const waitsFor = (list: CaseEntry[]) => `Waits for ${listed(list.filter((e) => !e.met).map((e) => (e.unplanned ? `${e.label}, which nobody planned` : e.label)))}`;
  const stands = lost.length ? `Nobody can go on. ${lost.slice(0, 2).map((t) => `${t.label} ${waitsFor(look!.tasks.get(t.id)!.entry).replace("Waits", "waits")}`).join(". ")}.` : "";
  const WORD: Partial<Record<RunStatus, string>> = { running: "Running", waiting: "Needs you", failed: "Failed", done: "Done", skipped: "Wasn't needed" };
  const wordOf = (id: string) => {
    const t = look!.tasks.get(id)!;
    return t.status === "queued" ? (t.unplanned ? "Optional" : waitsFor(t.entry)) : WORD[t.status]!;
  };

  /* ---- What a person can do ---- */
  const send = (event: CaseEvent) => file && setStates((now) => ({ ...now, [file.id]: caseReducer(file, now[file.id] ?? EMPTY, event) }));
  const act = (id: string, event: CaseEvent, call?: CaseModelProps["onApprove"]) => void run(id, () => call?.(id, file!.id), { fallback: "That didn't work. Nothing was changed.", done: () => moves && send(event) });
  const actionOf = (t: CaseTask) => {
    const { status, unplanned } = look!.tasks.get(t.id)!;
    if (status === "waiting" && (moves || onApprove)) return { label: t.verb ?? "Approve", main: true, go: () => act(t.id, { type: "done", id: t.id }, onApprove) };
    if (status === "queued" && unplanned && (moves || onPlan)) return { label: "Plan", main: false, go: () => act(t.id, { type: "plan", id: t.id }, onPlan) };
    if (status === "failed" && (moves || onRetry)) return { label: "Try again", main: false, go: () => act(t.id, { type: "retry", id: t.id }, onRetry) };
    return null;
  };
  const beat = file && !bones ? nextEvent(file, state) : null;
  const asks = order.find((id) => look?.tasks.get(id)?.status === "waiting") ?? order.find((id) => look?.tasks.get(id)?.status === "failed");
  const again = !beat && !asks;
  const nextUp = () => {
    if (auto.moves && !auto.paused) auto.toggle();
    clearError();
    if (beat) send(beat);
    else if (asks) go(asks);
    else if (file) setStates((now) => ({ ...now, [file.id]: EMPTY }));
  };
  const pick = (id: string) => { setSelected(id); setOpen(null); setOver(null); clearError(); };

  /* ---- Keyboard: tasks and milestones are one stop, and arrows go to the one that lies there ---- */
  const stop = focused && order.includes(focused) ? focused : asks ?? order[0];
  const element = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  const go = (id: string) => {
    const el = element(id);
    el?.focus();
    // focus() alone leaves a card half outside when the case scrolls sideways
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) go(to);
  }
  const node = (id: string) => ({
    node: id, open: open === id, "aria-haspopup": "dialog" as const, "aria-expanded": open === id, tabIndex: id === stop ? 0 : -1, near: near(id),
    onClick: () => setOpen(open === id ? null : id), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id),
    onFocus: () => { setFocused(id); setOver(id); }, onBlur: () => setOver(null), onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null),
  });

  /* ---- Wires ---- */
  const touches = (l: { from: string; to: string }) => over === l.from || over === l.to;
  const near = (id: string) => !!over && over !== id && (entries(id).some((e) => e.id === over) || entries(over).some((e) => e.id === id));
  const wireOf = (l: { from: string; to: string }) => {
    const there = entries(l.to).find((e) => e.id === l.from)!.met;
    const status = look!.tasks.get(l.to)?.status;
    const color = over ? (touches(l) ? "var(--ds-wire-active)" : undefined) : status === "running" ? "var(--ds-wire-active)" : status === "waiting" ? "var(--ds-orange)" : status === "failed" ? "var(--ds-red)" : undefined;
    return { color, dashed: !there && !bones, z: color ? 1 : 0 };
  };
  /** Hollow while it waits, full once everything is there */
  const diamond = (id: string) => entries(id).length > 0 && wide && <i className="ds-case__diamond" aria-hidden="true" data-side={routes.get(links.find((l) => l.to === id)?.id ?? "")?.side ?? "left"} data-met={entries(id).every((e) => e.met) || undefined} />;
  const details = (id: string, name: string, stage: string, more: { note?: string; by?: string; error?: string }) => (
    <NodeDetails title={name} note={more.note} open={open === id} onClose={() => setOpen(null)} rows={[{ label: "Stage", value: stage }, ...(more.by ? [{ label: "By", value: more.by }] : [])]}>
      {entries(id).length > 0 && (
        <div className="ds-case__entry">
          <p>Starts once this is there</p>
          <ul>{entries(id).map((e) => <li key={e.id}><StatusGlyph status={e.met ? "done" : "queued"} title={e.met ? "There" : "Missing"} /><span>{e.label}{e.unplanned && <em> nobody planned it</em>}</span></li>)}</ul>
        </div>
      )}
      {more.error && <p className="ds-case__error">{more.error}</p>}
    </NodeDetails>
  );

  const tabs = cases.length > 1;
  const waitingIn = (c: CaseFile) => [...readCase(c, states[c.id]).tasks.values()].filter((t) => t.status === "waiting").length;

  return (
    <section className={cx("ds-case", className)} ref={root} aria-label={tabs ? title : given?.name ?? title} aria-busy={loading || undefined} {...auto.hold}>
      <Style name="case-model">{css}</Style>
      <DiagramHead title={tabs ? title : given?.name ?? title} headingRef={heading} summary={tabs ? "" : [given?.detail, summary].filter(Boolean).join(". ")}>
        {moves && !!file?.tasks.length && !bones && (
          <span className="ds-case__play">
            {auto.moves && !again && <IconButton size="sm" icon={auto.paused ? PlayIcon : PauseIcon} label={auto.paused ? "Play" : "Pause"} onClick={auto.toggle} />}
            <Button size="sm" variant="secondary" onClick={nextUp}>{again ? "Start over" : "Next step"}</Button>
          </span>
        )}
      </DiagramHead>
      {tabs && (
        <div className="ds-case__tabs">
          <SegmentedControl kind="tabs" size="sm" aria-label={title} value={file!.id} onChange={pick} options={cases.map((c) => ({ value: c.id, label: c.name, controls: `${uid}-panel`, badge: waitingIn(c) ? "Needs you" : undefined }))} />
          <p>{[file!.detail, summary].filter(Boolean).join(". ")}</p>
        </div>
      )}
      {stands && <p className="ds-case__stands">{stands}</p>}
      {!file || (!file.tasks.length && !bones) ? <p className="ds-diagram__none">{file ? "This case has no tasks yet. They show up here, and start as soon as what they wait for is there." : "No open cases. A new one shows up here with everything that has to happen before it is closed."}</p> : (
        <div {...(tabs ? { role: "tabpanel", id: `${uid}-panel`, "aria-label": file.name } : {})}>
          {!!file.items?.length && (
            <ul className="ds-case__items" aria-label="Case file">
              {file.items.map((i) => {
                const there = !!state.items?.includes(i.id);
                return (
                  <li key={i.id} data-there={there || undefined} data-near={(over && entries(over).some((e) => e.id === i.id)) || undefined} title={there ? i.label : `${i.label}, not in yet`} onPointerEnter={() => setOver(i.id)} onPointerLeave={() => setOver(null)}>
                    {small(there ? File01Icon : Clock01Icon)}<span>{i.label}</span>{!there && <em>not in yet</em>}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="ds-case__scroll">
            <div className="ds-case__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, minWidth: columns.length * (STAGE + 16) - 16, maxWidth: columns.length * 316 - 16 } : undefined}>
              {columns.map(({ stage, tasks, hidden, marks, must, done }) => (
                <section key={stage.id} className="ds-case__stage" aria-label={bones ? undefined : stage.label}>
                  <header>{bones ? <Skeleton line="20px" width={72} height={10} /> : <><h4 title={stage.label}>{stage.label}</h4>{must > 0 && <span className="ds-case__count">{`${done} of ${must}`}</span>}</>}</header>
                  <ul>
                    {tasks.map((t) => {
                      if (bones) return <li key={t.id}><NodeCard node={t.id} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />} line={<Skeleton line="20px" width={120} height={8} />} /></li>;
                      const { status, unplanned, error: why, entry } = look!.tasks.get(t.id)!;
                      const tag = status === "running" || status === "waiting" || status === "failed";
                      const action = actionOf(t);
                      const word = wordOf(t.id);
                      return (
                        <li key={t.id} data-dashed={unplanned || undefined} data-does={!!action || undefined}>
                          <Tooltip content={status === "queued" && !entry.every((e) => e.met) ? `Waits for ${entry.filter((e) => !e.met).map((e) => (e.unplanned ? `${e.label}, which nobody planned` : e.label)).join(", ")}` : ""} side="bottom">
                            <NodeCard
                              {...node(t.id)} as="button" className="ds-case__task" data-look={status} status={status === "queued" || status === "skipped" ? "queued" : undefined} data-person={t.kind === "person" || undefined}
                              aria-label={[t.label, t.by, word, why, t.optional && word !== "Optional" && "optional"].filter(Boolean).join(", ")}
                              lead={t.kind === "person" ? <Avatar name={t.by} src={t.avatar} size={20} aria-hidden /> : t.kind === "agent" ? <AgentMark id={t.agentId ?? t.by} color={t.color} working={status === "running"} /> : small(Wrench01Icon, 16)}
                              name={<>{t.label}</>} aside={t.by}
                              line={<span className="ds-case__line">{tag ? <StatusTag status={status} /> : <span>{word}</span>}{why && <span className="ds-case__why">{why}</span>}</span>}
                            />
                          </Tooltip>
                          {diamond(t.id)}
                          {action && <Button className="ds-case__go" size="sm" variant={action.main ? "primary" : "secondary"} loading={busy === t.id} disabled={!!busy && busy !== t.id} aria-label={`${action.label}: ${t.label}`} onClick={action.go}>{action.label}</Button>}
                          {error?.action === t.id && <p className="ds-case__error" role="alert">{error.text}</p>}
                          {details(t.id, t.label, stage.label, { note: t.detail, by: t.by, error: why })}
                        </li>
                      );
                    })}
                    {hidden > 0 && <li><NodeMore onClick={() => setAll([...all, `${file.id} ${stage.id}`])}>{`${hidden} more`}</NodeMore></li>}
                    {marks.map((m) => {
                      const { reached, entry } = look!.milestones.get(m.id)!;
                      return (
                        <li key={m.id} className="ds-case__mark">
                          <Tooltip content={reached ? "" : waitsFor(entry)} side="bottom">
                            <NodePill {...node(m.id)} quiet={!reached} aria-label={`Milestone: ${m.label}, ${reached ? "reached" : "not reached yet"}`} name={m.label} lead={<span className="ds-case__flag" data-reached={reached || undefined}>{reached ? <HugeiconsIcon icon={Tick02Icon} size={12} strokeWidth={2.4} /> : small(Flag01Icon)}</span>} />
                          </Tooltip>
                          {diamond(m.id)}
                          {details(m.id, m.label, stage.label, { note: reached ? "Reached" : "Not reached yet" })}
                        </li>
                      );
                    })}
                    {!tasks.length && !marks.length && <li className="ds-case__none">Nothing to do here</li>}
                  </ul>
                </section>
              ))}
              {/* Behind the cards, but over the stages they run through */}
              {wide && links.map((l) => {
                const route = routes.get(l.id);
                if (!route) return null;
                const { color, dashed, z } = wireOf(l);
                const d = bent(route.points);
                return <WireLayer key={l.id} width={1} height={1} z={z}><Wire d={d} color={color} dashed={dashed} light={last.fresh.has(l.from)} lightKey={last.turn} /></WireLayer>;
              })}
            </div>
          </div>
        </div>
      )}
      {/* An open card is somebody reading */}
      <AutoNext on={auto.playing && !!beat && !open && !busy} id={`${file?.id} ${last.turn} ${state.items?.length ?? 0}`} every={interval} onNext={() => beat && send(beat)} />
      <Announce>{summary && `${tabs ? `${file!.name}: ` : ""}${stands || summary}`}</Announce>
    </section>
  );
}
const EMPTY: CaseState = {};

const css = `
.ds-case { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-case__play { display: flex; align-items: center; gap: 4px; align-self: center; }
.ds-case__tabs { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-bottom: 12px; }
.ds-case__tabs .ui-segc .ui-segc__badge { background: var(--ds-warning-soft); color: var(--ds-warning); }
.ds-case__tabs p { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-case__stands { margin: -4px 0 12px; color: var(--ds-warning); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-case ul { list-style: none; margin: 0; padding: 0; }
.ds-case__items { display: flex; flex-wrap: wrap; gap: 6px; }
.ds-case .ds-case__items { margin-bottom: 12px; }
.ds-case__items li { box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 24px; padding: 0 8px; border-radius: var(--ds-radius-sm); border: 1px dashed var(--ds-border-strong); color: var(--ds-muted); font-size: 12px; line-height: 16px; transition: box-shadow var(--ds-dur-2) ease; }
.ds-case__items li[data-there] { border: 1px solid transparent; background: var(--ds-subtle-strong); color: var(--ds-ink); }
.ds-case__items li[data-near] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-case__items svg { flex: none; color: var(--ds-muted); }
.ds-case__items span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-case__items em { flex: none; font-style: normal; }
.ds-case__scroll { margin: -4px; padding: 4px; overflow-x: auto; }
.ds-case__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
/* The lines are drawn from left to right */
.ds-case__canvas[data-wide] { direction: ltr; gap: 16px; }
.ds-case__stage { box-sizing: border-box; min-width: 0; padding: 8px 10px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-subtle); outline: 1px solid transparent; }
.ds-case__canvas[data-wide] > .ds-case__stage { padding-inline-start: 26px; }
.ds-case__stage > header { display: flex; align-items: baseline; gap: 8px; height: 20px; margin-bottom: 8px; padding-inline: 2px; }
.ds-case__stage h4 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-case__count { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-case__stage > ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-case__canvas:not([data-wide]) .ds-case__stage > ul { gap: 8px; }
/* Over the lines, which are absolute and would cover them */
.ds-case__stage > ul > li { position: relative; z-index: 2; min-width: 0; }
.ds-case__mark { justify-self: start; max-width: 100%; }
/* Room for its diamond */
.ds-case__canvas[data-wide] .ds-case__mark > .ds-nodepill { padding-inline-start: 10px; }
.ds-case__none { color: var(--ds-muted); font-size: 12px; }
.ds-case .ds-nodemore { margin-top: 0; }
.ds-case__diamond { position: absolute; box-sizing: border-box; width: 9px; height: 9px; top: 50%; left: 0; margin: -4.5px 0 0 -4.5px; transform: rotate(45deg); border: 1px solid var(--ds-muted); border-radius: 1.5px; background: var(--ds-surface); transition: background-color var(--ds-dur-3) ease; }
.ds-case__diamond[data-side="top"] { top: 0; left: 50%; }
.ds-case__diamond[data-met] { background: var(--ds-slate); border-color: var(--ds-slate); }
.ds-case .ds-node, .ds-case .ds-nodepill { transition: box-shadow var(--ds-dur-2) ease; scroll-margin-inline: 14px; }
.ds-case__task[data-person] > .ds-node__who > .ds-node__lead { width: 20px; height: 20px; }
.ds-case [data-dashed] > .ds-case__task { box-shadow: none; background: transparent; outline: 1px dashed var(--ds-placeholder); outline-offset: -1px; }
.ds-case [data-dashed] > .ds-case__task:hover, .ds-case [data-dashed] > .ds-case__task[data-open] { background: var(--ds-subtle-strong); }
.ds-case [data-dashed] > .ds-case__task:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-case .ds-case__task[data-look="waiting"] { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-case .ds-case__task[data-look="failed"] { box-shadow: 0 0 0 1px var(--ds-red); }
.ds-case .ds-case__task[data-near] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
/* The name is never cut for the sake of who does it */
.ds-case .ds-node__name { flex: none; max-width: calc(100% - 26px); }
.ds-case .ds-node__line { display: block; }
.ds-case__line { display: flex; align-items: center; gap: 6px; height: 20px; }
.ds-case__line > span:not(.ui-bdgc) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-case__line > .ds-case__why { color: var(--ds-danger); }
/* The button lies over the end of the line */
.ds-case li[data-does] .ds-case__line { padding-inline-end: 76px; }
.ds-case li > .ds-case__go { position: absolute; top: 32px; inset-inline-end: 8px; }
.ds-case__flag { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; }
.ds-case__flag[data-reached] { background: var(--ds-success-soft); color: var(--ds-success); animation: ds-case-pop var(--ds-dur-3) var(--ds-spring); }
@keyframes ds-case-pop { from { transform: scale(0.86); } }
.ds-case__error { margin: 6px 0 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-case__entry p { margin: 0 0 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-case__entry ul { display: grid; gap: 4px; font-size: 12px; line-height: 16px; }
.ds-case__entry li { display: flex; gap: 8px; }
.ds-case__entry li span { min-width: 0; overflow-wrap: anywhere; }
.ds-case__entry em { color: var(--ds-muted); font-style: normal; }
@media (prefers-reduced-motion: reduce) { .ds-case .ds-node, .ds-case__diamond, .ds-case__items li { transition: none; } .ds-case__flag[data-reached] { animation: none; } }
`;
