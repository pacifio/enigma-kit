"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Add01Icon, ArrowDown01Icon, ArrowTurnBackwardIcon, ArrowTurnForwardIcon, ArrowUp01Icon, Calendar03Icon, Clock01Icon, DatabaseIcon, Delete02Icon, File01Icon, FlashIcon, GitBranchIcon, GlobeIcon, Mail01Icon, Message01Icon, MoreHorizontalIcon, MoveIcon, PencilEdit02Icon, PlayIcon, StopIcon, TaskDone01Icon, UserIcon, WebhookIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, layoutTree, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, NodeDetails, plural, StatusTag, Style, useAction, useControllable, useDrag, useGlide, useSize, Wires, NodePill, useUndo, type Box, type RunStatus, type TreeInput, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { ContextMenu, type ContextMenuItem } from "./context-menu-clean";
import { DropdownMenu, type DropdownMenuItem } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Flow Builder – an automation built in place: from a trigger downwards, a + on every line, If / else with named
 * paths, and a test run that lights the way it took.
 * Built for this kit from specs/components/flow-builder.md.
 *
 * The flow is a tree and stays one. A branch ends its path: what stood after it goes on in its first path. So every
 * edit is a small function from one tree to the next, and undo is a list of the trees before. What was hard is moving
 * without a mouse. "Move" turns every + into a place to drop, which is the same thing a drag does, so pointer,
 * keyboard and buttons share one set of targets and one rule for where a step may go.
 */

export type FlowKind = "trigger" | "action" | "agent" | "branch" | "wait";
export type FlowIcon = "webhook" | "schedule" | "form" | "mail" | "message" | "database" | "web" | "wait" | "branch" | "person" | "task" | "flash";
export type FlowCondition = { field: string; op: string; value: string };
/** `when` left out: everything that fits no other path */
export type FlowPath = { id: string; label: string; when?: FlowCondition; steps: FlowStep[] };
/** Plain data, to be saved as it is. Ids are unique across steps and paths */
export type FlowStep = {
  id: string;
  kind: FlowKind;
  title: string;
  /** With which tool, to whom, for how long */
  detail?: string;
  /** What it says while it runs: "Reads the company's website" */
  note?: string;
  icon?: FlowIcon;
  /** Of an agent step: whose mark it has. By default the step's own */
  agentId?: string;
  /** Of a branch, two or more */
  paths?: FlowPath[];
};
/** What the + offers. `paths` are the names of a new branch's paths */
export type FlowTemplate = Omit<FlowStep, "id" | "paths"> & { paths?: string[] };
/** What a condition can ask about, and the words it is built from */
export type FlowField = { id: string; label: string; ops?: string[]; values: string[] };
export type FlowStatus = "idle" | "running" | "done" | "failed" | "skipped";

export type FlowBuilderProps = {
  /** The first one is the trigger. Give it without onStepsChange and nothing can be edited */
  steps?: FlowStep[];
  defaultSteps?: FlowStep[];
  onStepsChange?: (steps: FlowStep[]) => void;
  templates?: FlowTemplate[];
  /** Offered while there is no trigger, and to change it */
  triggers?: FlowTemplate[];
  /** With these the condition of a path can be put together as a sentence */
  fields?: FlowField[];
  /** The test run, by step id. A path that wasn't taken is found by itself, or say it with the path's id */
  status?: Record<string, FlowStatus>;
  /** Why a step failed */
  errors?: Record<string, string>;
  /** Shows Run test. Return a promise and the button waits for it */
  onRun?: () => void | Promise<unknown>;
  /** Shows Stop while something runs */
  onStop?: () => void;
  /** The step an inspector next to it is about */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  title?: string;
  /** Px. A longer flow scrolls inside. As a list on a narrow screen it scrolls with the page */
  maxHeight?: number;
  loading?: boolean;
  className?: string;
};

/* ---------- The tree ---------- */

/** Between two steps: the list it is in (null is the flow itself) and the index a step would get there */
export type FlowPlace = { path: string | null; index: number };
export type FlowItem = { key: string; id: string; name: string; depth: number; /** Where the + after it adds. A branch has none */ after?: FlowPlace } & ({ step: FlowStep; place: FlowPlace; path?: undefined } | { path: FlowPath; branch: FlowStep; step?: undefined });

/** One list after the other. A branch ends a list, so the rest goes on in its first path */
export function join(first: FlowStep[], rest: FlowStep[]): FlowStep[] {
  const last = first.at(-1);
  if (!rest.length || !last?.paths?.length) return rest.length ? [...first, ...rest] : first;
  return [...first.slice(0, -1), { ...last, paths: last.paths.map((p, i) => (i ? p : { ...p, steps: join(p.steps, rest) })) }];
}
/** Changes one list. Everything that isn't on the way to it stays the same object */
function change(steps: FlowStep[], path: string | null, how: (list: FlowStep[]) => FlowStep[]): FlowStep[] {
  if (path === null) return how(steps);
  let touched = false;
  const next = steps.map((s) => {
    if (!s.paths) return s;
    const paths = s.paths.map((p) => {
      const list = p.id === path ? how(p.steps) : change(p.steps, path, how);
      return list === p.steps ? p : { ...p, steps: list };
    });
    if (paths.every((p, i) => p === s.paths![i])) return s;
    touched = true;
    return { ...s, paths };
  });
  return touched ? next : steps;
}
/** Every step and path from top to bottom, a path before its steps */
export function flowItems(steps: FlowStep[], path: string | null = null, depth = 0): FlowItem[] {
  return steps.flatMap((step, index): FlowItem[] => [
    { key: `step ${step.id}`, id: step.id, name: step.title, depth, step, place: { path, index }, after: step.paths?.length ? undefined : { path, index: index + 1 } },
    ...(step.paths ?? []).flatMap((p): FlowItem[] => [{ key: `path ${p.id}`, id: p.id, name: p.label, depth: depth + 1, path: p, branch: step, after: { path: p.id, index: 0 } }, ...flowItems(p.steps, p.id, depth + 1)]),
  ]);
}
const find = (steps: FlowStep[], id: string) => flowItems(steps).find((i) => i.step?.id === id) as Extract<FlowItem, { place: FlowPlace }> | undefined;

/** Drops repeated ids, and lets what stands after a branch go on in its first path */
export function readFlow(steps: FlowStep[], seen = new Set<string>()): FlowStep[] {
  const kept: FlowStep[] = [];
  for (const s of steps) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const paths = s.paths?.filter((p) => !seen.has(p.id) && seen.add(p.id));
    kept.push(paths?.length ? { ...s, paths: paths.map((p) => ({ ...p, steps: readFlow(p.steps, seen) })) } : s);
  }
  const fork = kept.findIndex((s) => s.paths?.length);
  return fork < 0 || fork === kept.length - 1 ? kept : join(kept.slice(0, fork + 1), kept.slice(fork + 1));
}

export const insertStep = (steps: FlowStep[], place: FlowPlace, step: FlowStep) => change(steps, place.path, (list) => join(join(list.slice(0, place.index), [step]), list.slice(place.index)));
/** The trigger only goes when nothing is left without it. A branch hands the steps of its first path back up */
export function removeStep(steps: FlowStep[], id: string): FlowStep[] {
  const at = find(steps, id)?.place;
  if (!at || (at.path === null && at.index === 0 && steps.length > 1)) return steps;
  return change(steps, at.path, (list) => join(list.slice(0, at.index), [...(list[at.index].paths?.[0].steps ?? []), ...list.slice(at.index + 1)]));
}
/** Whether a step may go there: not the trigger, not into itself, and not where it is already */
export function canMove(steps: FlowStep[], id: string, to: FlowPlace): boolean {
  const from = find(steps, id);
  if (!from || (from.place.path === null && from.place.index === 0) || (to.path === null && to.index === 0)) return false;
  if (to.path === from.place.path && (to.index === from.place.index || to.index === from.place.index + 1)) return false;
  return !flowItems([from.step]).some((i) => i.path?.id === to.path);
}
export function moveStep(steps: FlowStep[], id: string, to: FlowPlace): FlowStep[] {
  if (!canMove(steps, id, to)) return steps;
  const { step, place } = find(steps, id)!;
  const without = change(steps, place.path, (list) => list.filter((s) => s.id !== id));
  return insertStep(without, to.path === place.path && to.index > place.index ? { ...to, index: to.index - 1 } : to, step);
}
/** One up or down the way it is read. Past a branch it goes into its first path, and from there back out */
export function stepAway(steps: FlowStep[], id: string, by: 1 | -1): FlowPlace | null {
  const at = find(steps, id)?.place;
  if (!at) return null;
  const branch = flowItems(steps).find((i) => i.path?.id === at.path);
  const list = branch?.path?.steps ?? steps;
  const next = list[at.index + 1];
  const to = by > 0
    ? (next?.paths?.length ? { path: next.paths[0].id, index: 0 } : next ? { path: at.path, index: at.index + 2 } : null)
    : at.index > 0 ? { path: at.path, index: at.index - 1 } : branch && !branch.step ? find(steps, branch.branch.id)!.place : null;
  return to && canMove(steps, id, to) ? to : null;
}
/** Changes a step or a path without moving it */
export function editItem(steps: FlowStep[], id: string, patch: Partial<Omit<FlowStep, "id">> & Partial<Omit<FlowPath, "id" | "steps">>): FlowStep[] {
  return steps.map((s) => (s.id === id ? { ...s, ...patch } : s.paths ? { ...s, paths: s.paths.map((p) => (p.id === id ? { ...p, ...patch } : { ...p, steps: editItem(p.steps, id, patch) })) as FlowPath[] } : s));
}
export function freshId(steps: FlowStep[], base: string): string {
  const used = new Set(flowItems(steps).map((i) => i.id));
  let n = 1;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
/** A step from a template, with ids that are free */
export function fromTemplate(steps: FlowStep[], { paths, ...rest }: FlowTemplate): FlowStep {
  const id = freshId(steps, rest.kind);
  const names = rest.kind === "branch" ? (paths?.length ? paths : ["Yes", "No"]) : undefined;
  return { ...rest, id, ...(names && { paths: names.map((label, i) => ({ id: `${id}-path-${i + 1}`, label, steps: [] })) }) };
}
export const sentenceOf = (fields: FlowField[], when?: FlowCondition) => (when ? `${fields.find((f) => f.id === when.field)?.label ?? when.field} ${when.op} ${when.value}` : "");

/** The run on every step and path: once one path of a branch is taken, the others and all in them were skipped */
export function readRun(steps: FlowStep[], status: Record<string, FlowStatus> = {}, off = false, out = new Map<string, FlowStatus>()): Map<string, FlowStatus> {
  for (const s of steps) {
    out.set(s.id, off ? "skipped" : status[s.id] ?? "idle");
    const went = (p: FlowPath) => (status[p.id] && status[p.id] !== "idle" ? status[p.id] !== "skipped" : flowItems(p.steps).some((i) => ["running", "done", "failed"].includes(status[i.id])));
    const taken = s.paths?.some(went);
    for (const p of s.paths ?? []) {
      const skipped = off || status[p.id] === "skipped" || (!!taken && !went(p));
      out.set(p.id, skipped ? "skipped" : went(p) ? "done" : "idle");
      readRun(p.steps, status, skipped, out);
    }
  }
  return out;
}

/* ---------- Where everything goes ---------- */

const CARD = 62;
const PILL = 28;
const PLUS = 24;
const GAP = 40;
const pillWidth = (text: string) => Math.round(Math.min(NODE_WIDTH, Math.max(72, 26 + text.length * 6.6)));

/** Steps and paths from top to bottom, and at the end of each path a place for the last + */
export function placeSteps(steps: FlowStep[], words: (p: FlowPath) => string = (p) => p.label, ends = true): { boxes: Map<string, Box>; links: { from: string; to: string }[]; width: number; height: number } {
  const sizes = new Map<string, { width: number; height: number }>();
  const links: { from: string; to: string }[] = [];
  const chain = (list: FlowStep[], from: string): TreeInput<unknown>[] => {
    const [first, ...rest] = list;
    const id = first ? `step ${first.id}` : `end ${from}`;
    sizes.set(id, first ? { width: NODE_WIDTH, height: CARD } : { width: PLUS, height: PLUS });
    if (from) links.push({ from, to: id });
    if (!first) return [{ id }];
    if (!first.paths?.length) return [{ id, children: chain(rest, id) }];
    return [{ id, children: first.paths.map((p) => {
      const key = `path ${p.id}`;
      sizes.set(key, { width: pillWidth(words(p)), height: PILL });
      links.push({ from: id, to: key });
      return { id: key, children: chain(p.steps, key) };
    }) }];
  };
  if (!steps.length) return { boxes: new Map(), links, width: 0, height: 0 };
  const { nodes, width, height: full } = layoutTree(chain(steps, "")[0], { size: (id) => sizes.get(id)!, gapX: NODE_GAP, gapY: GAP });
  // Where nothing can be added, the room for the last + goes
  const height = ends ? full : Math.max(...nodes.filter((n) => !n.id.startsWith("end ")).map((n) => n.y + n.height));
  return { boxes: new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y, width: n.width, height: n.height }])), links, width, height };
}

/* ---------- Parts ---------- */

const ICONS = { webhook: WebhookIcon, schedule: Calendar03Icon, form: File01Icon, mail: Mail01Icon, message: Message01Icon, database: DatabaseIcon, web: GlobeIcon, wait: Clock01Icon, branch: GitBranchIcon, person: UserIcon, task: TaskDone01Icon, flash: FlashIcon };
const KIND: Record<FlowKind, FlowIcon> = { trigger: "flash", action: "task", agent: "flash", branch: "branch", wait: "wait" };
const small = (icon: typeof FlashIcon, size = 16) => <HugeiconsIcon icon={icon} size={size} strokeWidth={1.8} aria-hidden />;
const iconOf = (s: Pick<FlowStep, "kind" | "icon">) => small(ICONS[s.icon ?? KIND[s.kind]]);

export const FLOW_TEMPLATES: FlowTemplate[] = [
  { kind: "agent", title: "Ask an agent", detail: "Say what it should do" },
  { kind: "action", title: "Send an email", detail: "Pick who gets it", icon: "mail" },
  { kind: "action", title: "Ask a person", detail: "Goes on once they answer", icon: "person" },
  { kind: "wait", title: "Wait", detail: "1 day" },
  { kind: "branch", title: "If / else", detail: "Splits into paths", paths: ["Yes", "No"] },
];
export const FLOW_TRIGGERS: FlowTemplate[] = [
  { kind: "trigger", title: "A form is sent", icon: "form" },
  { kind: "trigger", title: "On a schedule", detail: "Every Monday at 9 AM", icon: "schedule" },
  { kind: "trigger", title: "A webhook is called", icon: "webhook" },
];

/** The name turns into a field in its place. Enter and leaving it save, Escape doesn't */
function Rename({ value, label, onDone }: { value: string; label: string; onDone: (next: string | null) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const over = useRef(false);
  useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  const end = (next: string | null) => {
    if (over.current) return;
    over.current = true;
    onDone(next?.trim() || null);
  };
  return (
    <TextField
      ref={field} size="sm" className="ds-flow__rename" aria-label={label} defaultValue={value} onBlur={(e) => end(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") end(e.currentTarget.value);
        if (e.key === "Escape") { e.preventDefault(); end(null); }
      }}
    />
  );
}

/** "If [Company size] [is over] [200]", each word a menu */
function Sentence({ fields, when, onChange }: { fields: FlowField[]; when?: FlowCondition; onChange: (when: FlowCondition | undefined) => void }) {
  if (!when) return (
    <div className="ds-flow__sentence">
      <p>Everything that fits no other path.</p>
      <Button size="sm" variant="secondary" onClick={() => onChange({ field: fields[0].id, op: fields[0].ops?.[0] ?? "is", value: fields[0].values[0] ?? "" })}>Add a condition</Button>
    </div>
  );
  const field = fields.find((f) => f.id === when.field);
  const word = (label: string, now: string, choices: { id: string; label: string }[], pick: (id: string) => void) => (
    <DropdownMenu
      aria-label={label} items={choices.map((c) => ({ label: c.label, checked: c.label === now, onSelect: () => pick(c.id) }))}
      trigger={({ triggerProps }) => <button {...triggerProps} type="button" className="ds-flow__word" aria-label={`${label}: ${now}`}>{now}</button>}
    />
  );
  const same = (list: string[]) => list.map((v) => ({ id: v, label: v }));
  return (
    <div className="ds-flow__sentence">
      <span>If</span>
      {word("What", field?.label ?? when.field, fields, (id) => { const f = fields.find((x) => x.id === id)!; if (id !== when.field) onChange({ field: id, op: f.ops?.[0] ?? "is", value: f.values[0] ?? "" }); })}
      {word("How", when.op, same(field?.ops ?? ["is", "is not"]), (op) => onChange({ ...when, op }))}
      {word("Value", when.value, same(field?.values ?? [when.value]), (value) => onChange({ ...when, value }))}
    </div>
  );
}

/** A mouse can take the whole card. A finger scrolls, and uses Move in the menu */
function Drag({ on, onStart, onMove, onEnd, style, className, children, ...rest }: { on: boolean; onStart: () => void; onMove: (s: { x: number; y: number; dx: number; dy: number }) => void; onEnd: (cancelled: boolean) => void; style?: CSSProperties; className: string; children: ReactNode; "data-glide"?: string; "data-held"?: boolean; "data-fresh"?: boolean; "data-menu"?: boolean }) {
  const { handle } = useDrag({ onStart, onMove, onEnd: (_, cancelled) => onEnd(cancelled) });
  return <div {...rest} className={className} style={style} data-drag={on || undefined} onPointerDown={(e) => { if (on && e.pointerType !== "touch" && !(e.target as Element).closest("input, [popover], .ds-flow__more")) handle.onPointerDown(e); }}>{children}</div>;
}

/* ---------- The builder ---------- */

const BONES: FlowStep[] = [{ id: "a", kind: "trigger", title: "" }, { id: "b", kind: "action", title: "" }, { id: "c", kind: "action", title: "" }];
const keyOf = (p: FlowPlace) => `${p.path ?? ""}|${p.index}`;
/** How far from a + a card can be dropped */
const REACH = 96;

export function FlowBuilder({ steps: stepsProp, defaultSteps = [], onStepsChange, templates = FLOW_TEMPLATES, triggers = FLOW_TRIGGERS, fields = [], status, errors, onRun, onStop, selected: selectedProp, defaultSelected = null, onSelectedChange, title = "Untitled flow", maxHeight = 720, loading, className }: FlowBuilderProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [raw, setSteps] = useControllable(stepsProp, defaultSteps, onStepsChange);
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const { busy, error, run: act } = useAction(root, heading);
  const [focused, setFocused] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  /** The step in hand and where it would go */
  const [held, setHeld] = useState<{ id: string; by: "pointer" | "keys"; to: string | null; dx: number; dy: number } | null>(null);

  const bones = !!loading && !raw.length;
  const steps = useMemo(() => (bones ? BONES : readFlow(raw)), [bones, raw]);
  const history = useUndo(raw, setSteps);
  const run = useMemo(() => readRun(steps, status), [steps, status]);
  const running = flowItems(steps).some((i) => run.get(i.id) === "running");
  const mine = stepsProp === undefined || !!onStepsChange;
  const editable = !bones && !running && mine;

  const items = useMemo(() => flowItems(steps), [steps]);
  const item = (id: string) => items.find((i) => i.id === id);
  const words = (p: FlowPath) => [p.label, sentenceOf(fields, p.when)].filter(Boolean).join("  ");
  const layout = useMemo(() => placeSteps(steps, words, mine && !bones), [steps, fields, mine, bones]); // eslint-disable-line react-hooks/exhaustive-deps
  const carried = held && item(held.id) ? held : null;
  useGlide(canvas, { enabled: carried?.by !== "pointer" });

  /* ---- The focus follows what a person did, once it is on the screen ---- */
  const want = useRef<string | null>(null);
  const focusOn = (el: HTMLElement | null | undefined) => {
    el?.focus({ preventScroll: true });
    // focus() alone leaves a card half outside when the flow scrolls
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  const at = (name: string, value: string) => canvas.current?.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(value)}"]`);
  /** Undo or Redo, when it was pressed: at the end of its list it can't keep the focus */
  const pressed = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (pressed.current?.disabled) root.current?.querySelector<HTMLElement>(".ds-flow__head button:not(:disabled)")?.focus();
    pressed.current = null;
    if (!want.current) return;
    const key = want.current;
    want.current = null;
    focusOn(at("node", key) ?? (steps.length ? heading.current : root.current?.querySelector<HTMLElement>(".ds-flow__first button")));
  });
  // Wider than its room: it opens on the trigger, which stands in the middle
  const centered = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!wide || !el || centered.current || !steps.length) return;
    centered.current = true;
    const box = layout.boxes.get(`step ${steps[0].id}`);
    if (box) el.scrollLeft = box.x + box.width / 2 - el.clientWidth / 2;
  }, [wide, layout, steps]);

  /* ---- Edits. Each one can be undone ---- */
  const commit = (next: FlowStep[], what: string, words: string, focus?: string) => {
    if (next === steps || !history.commit(next, what)) return false;
    setSaid(words);
    if (focus) want.current = focus;
    return true;
  };
  const whereOf = (p: FlowPlace) => {
    const before = items.find((i) => i.after && keyOf(i.after) === keyOf(p));
    return !before ? "" : before.path ? `at the start of ${before.name}` : `after ${before.name}`;
  };
  const insert = (p: FlowPlace, t: FlowTemplate) => {
    const step = fromTemplate(steps, t);
    setFresh(step.id);
    commit(insertStep(steps, p, step), `add ${t.title}`, `${t.title} added ${whereOf(p)}`, `step ${step.id}`);
  };
  const remove = (id: string) => {
    const here = item(id);
    if (!here?.step) return;
    const next = removeStep(steps, id);
    const gone = items.length && flowItems([here.step]).filter((i) => i.step).length - 1 - (here.step.paths?.[0] ? flowItems(here.step.paths[0].steps).filter((i) => i.step).length : 0);
    const i = items.indexOf(here);
    commit(next, `delete ${here.name}`, `${here.name} deleted${gone ? `, and ${plural(gone, "step")} in its other paths` : ""}`, next.length ? (items[i - 1] ?? items[0]).key : "none");
  };
  const drop = (id: string, to: FlowPlace) => commit(moveStep(steps, id, to), `move ${item(id)!.name}`, `${item(id)!.name} moved ${whereOf(to)}`, `step ${id}`);
  const shift = (id: string, by: 1 | -1) => { const to = stepAway(steps, id, by); if (to) drop(id, to); };
  const rename = (id: string, name: string | null) => {
    const here = item(id)!;
    setRenaming(null);
    want.current = here.key;
    if (name && name !== here.name) commit(editItem(steps, id, here.step ? { title: name } : { label: name }), `rename ${here.name}`, `Renamed to ${name}`, here.key);
  };
  const addPath = (branch: FlowStep) => {
    const id = freshId(steps, `${branch.id}-path`);
    // Before the one for everything else, which comes last
    const rest = branch.paths!.length > 1 && !branch.paths!.at(-1)!.when && branch.paths!.some((p) => p.when) ? 1 : 0;
    const list = [...branch.paths!];
    list.splice(list.length - rest, 0, { id, label: `Path ${list.length + 1}`, steps: [] });
    if (commit(editItem(steps, branch.id, { paths: list }), `add a path to ${branch.title}`, `Path added to ${branch.title}`)) setRenaming(id);
  };
  const removePath = (path: FlowPath, branch: FlowStep) => {
    setAsking(null);
    commit(editItem(steps, branch.id, { paths: branch.paths!.filter((p) => p.id !== path.id) }), `delete ${path.label}`, `${path.label} deleted${path.steps.length ? ` with ${plural(flowItems(path.steps).filter((i) => i.step).length, "step")}` : ""}`, `step ${branch.id}`);
  };
  const back = (which: "undo" | "redo") => {
    const what = history[which]?.();
    if (!what) return;
    setSaid(`${which === "undo" ? "Undone" : "Done again"}: ${what}`);
    // The card that had the focus may be gone now
    want.current = root.current?.contains(document.activeElement) && document.activeElement?.closest(".ds-flow__canvas") ? focused : null;
  };

  /* ---- Moving: every + is a place to drop ---- */
  const places = items.flatMap((i) => (i.after ? [{ key: keyOf(i.after), place: i.after }] : []));
  const targets = carried ? places.filter((p) => canMove(steps, carried.id, p.place)) : [];
  const pick = (id: string) => {
    const from = items.findIndex((i) => i.id === id);
    const open = places.filter((p) => canMove(steps, id, p.place));
    if (!open.length) return setSaid("There is no other place for it");
    // The next one down the way it is read, or else the last one before it
    const next = open.find((p) => items.findIndex((i) => i.after && keyOf(i.after) === p.key) > from) ?? open.at(-1)!;
    setHeld({ id, by: "keys", to: next.key, dx: 0, dy: 0 });
    setSaid(`${item(id)!.name} picked up. The arrow keys choose a place, Enter drops it, Escape puts it back.`);
  };
  useLayoutEffect(() => {
    if (carried?.by === "keys" && carried.to) focusOn(at("place", carried.to));
  }, [carried?.by, carried?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const letGo = () => { if (carried) want.current = `step ${carried.id}`; setHeld(null); };
  const land = (key: string | null) => {
    const to = targets.find((p) => p.key === key);
    const id = carried!.id;
    setHeld(null);
    if (to) drop(id, to.place);
    else want.current = `step ${id}`;
  };
  const drag = (id: string) => ({
    onStart: () => setHeld({ id, by: "pointer", to: null, dx: 0, dy: 0 }),
    onMove: ({ x, y, dx, dy }: { x: number; y: number; dx: number; dy: number }) => {
      let [best, least]: [string | null, number] = [null, REACH];
      for (const p of places.filter((q) => canMove(steps, id, q.place))) {
        const r = at("place", p.key)?.getBoundingClientRect();
        const far = r ? Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y) : Infinity;
        if (far < least) [best, least] = [p.key, far];
      }
      setHeld({ id, by: "pointer", to: best, dx, dy });
    },
    onEnd: (cancelled: boolean) => land(cancelled ? null : held?.to ?? null),
  });

  /* ---- What can be done with a step or a path ---- */
  const actionsOf = (id: string): DropdownMenuItem[] => {
    const here = item(id);
    if (!here || !editable) return [];
    if (here.path) return [
      { label: "Rename", icon: small(PencilEdit02Icon), shortcut: "F2", onSelect: () => setRenaming(id) },
      ...(here.branch.paths!.length > 2 ? [{ label: "Delete path", icon: small(Delete02Icon), danger: true, divider: true, onSelect: () => removePath(here.path, here.branch) }] : []),
    ];
    const first = here.place.path === null && here.place.index === 0;
    return [
      { label: "Rename", icon: small(PencilEdit02Icon), shortcut: "F2", onSelect: () => setRenaming(id) },
      ...(here.step.paths?.length ? [{ label: "Add a path", icon: small(GitBranchIcon), onSelect: () => addPath(here.step) }] : []),
      ...(first ? (triggers.length ? [{ label: "Change trigger", icon: small(FlashIcon), submenu: triggers.map((t) => ({ label: t.title, icon: iconOf(t), onSelect: () => void commit(editItem(steps, id, { icon: undefined, detail: undefined, note: undefined, ...t, paths: undefined }), `change the trigger`, `The trigger is now ${t.title}`, here.key) })) }] : []) : [
        { label: "Move up", icon: small(ArrowUp01Icon), shortcut: "⌥↑", disabled: !stepAway(steps, id, -1), onSelect: () => shift(id, -1) },
        { label: "Move down", icon: small(ArrowDown01Icon), shortcut: "⌥↓", disabled: !stepAway(steps, id, 1), onSelect: () => shift(id, 1) },
        { label: "Move to …", icon: small(MoveIcon), disabled: !places.some((p) => canMove(steps, id, p.place)), onSelect: () => pick(id) },
      ]),
      ...(!first || steps.length === 1 ? [{ label: "Delete", icon: small(Delete02Icon), shortcut: "⌫", danger: true, divider: true, onSelect: () => remove(id) }] : []),
    ];
  };

  /* ---- Keyboard: steps and paths are one stop, and Tab goes on to the menu and the + of the one that has it ---- */
  const stop = (focused && items.some((i) => i.key === focused) ? focused : undefined) ?? items.find((i) => i.id === selected)?.key ?? items[0]?.key;
  function onItemKey(e: KeyboardEvent, here: FlowItem) {
    const i = items.indexOf(here);
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      if (editable && here.step) shift(here.id, e.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (editable && e.key === "F2") { e.preventDefault(); setRenaming(here.id); return; }
    if (editable && here.step && (e.key === "Backspace" || e.key === "Delete")) { e.preventDefault(); if (!e.repeat) remove(here.id); return; }
    const to = { ArrowDown: items[i + 1]?.key, ArrowUp: items[i - 1]?.key, Home: items[0].key, End: items.at(-1)!.key }[e.key] ?? (wide && /^Arrow(Left|Right)$/.test(e.key) ? boxStep(e.key, here.key, items.map((x) => x.key), layout.boxes) : undefined);
    if (/^(Arrow|Home$|End$)/.test(e.key)) e.preventDefault();
    if (to) focusOn(at("node", to));
  }
  function onKeyDown(e: KeyboardEvent) {
    // A field in here undoes its own typing
    if ((e.target as Element).closest("input")) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (editable) back(e.shiftKey ? "redo" : "undo");
    } else if (e.key === "Escape" && !e.defaultPrevented) {
      if (carried) { e.preventDefault(); letGo(); } else if (selected !== null) setSelected(null);
    }
  }
  function onPlaceKey(e: KeyboardEvent) {
    if (carried?.by !== "keys" || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const i = targets.findIndex((p) => p.key === carried.to);
    const to = e.key === "Home" ? 0 : e.key === "End" ? targets.length - 1 : i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1);
    if (targets[to]) setHeld({ ...carried, to: targets[to].key });
  }

  /* ---- The run ---- */
  const [last, setLast] = useState({ run, begun: [] as string[], turn: 0 });
  if (last.run !== run) setLast({ run, begun: items.filter((i) => i.step && run.get(i.id) === "running" && last.run.get(i.id) !== "running").map((i) => i.key), turn: last.turn + 1 });
  const count = (s: FlowStatus) => items.filter((i) => i.step && run.get(i.id) === s).length;
  const wrong = items.filter((i) => i.step && run.get(i.id) === "failed");
  const total = items.filter((i) => i.step).length;
  const ran = count("done") + count("failed");
  const summary = bones || !steps.length ? "" : running ? `Running ${items.filter((i) => i.step && run.get(i.id) === "running").map((i) => i.name)[0]}` : wrong.length ? `Test failed at ${wrong[0].name}` : ran ? `Test passed, ${ran} of ${plural(total, "step")} ran` : plural(total, "step");
  const color = (key: string): Partial<WireLink> => {
    const s = run.get(key.slice(key.indexOf(" ") + 1));
    return key.startsWith("end ") ? {} : s === "skipped" ? { status: "skipped" } : s === "failed" ? { status: "failed" } : s === "running" || s === "done" ? { active: true } : {};
  };
  const parentOf = new Map(layout.links.map((l) => [l.to, l.from]));
  const links = layout.links.filter((l) => editable || !l.to.startsWith("end ")).map((l): WireLink => {
    const own = color(l.to);
    const end = l.to.startsWith("end ") && run.get(l.from.slice(l.from.indexOf(" ") + 1)) === "skipped";
    return { id: l.to, ...l, status: end ? "skipped" : "done", ...own };
  });

  const spot = (key: string): CSSProperties | undefined => {
    const b = wide ? layout.boxes.get(key) : undefined;
    return b && { left: b.x, top: b.y, width: b.width };
  };
  const plus = (i: FlowItem) => {
    if (!i.after || !editable) return i.after && !wide && running && mine ? <span className="ds-flow__place" data-last={layout.links.some((l) => l.from === i.key && l.to.startsWith("end ")) || undefined} style={{ marginInlineStart: i.depth * NODE_INDENT + 8 }} /> : null;
    const key = keyOf(i.after);
    const next = layout.links.find((l) => l.from === i.key)?.to;
    const [a, b] = [layout.boxes.get(i.key), next && layout.boxes.get(next)];
    const middle: CSSProperties | undefined = wide && a && b ? { left: a.x + a.width / 2 - PLUS / 2, top: next!.startsWith("end ") ? b.y : (a.y + a.height + b.y) / 2 - PLUS / 2 } : wide ? undefined : { marginInlineStart: i.depth * NODE_INDENT + 8 };
    const last = next?.startsWith("end ") || undefined;
    const legal = targets.some((t) => t.key === key);
    return (
      <span className="ds-flow__place" data-glide={`plus ${i.key}`} style={middle} data-last={last} data-off={(carried && !legal) || undefined}>
        {carried ? (
          <button type="button" className="ds-flow__plus" data-place={key} data-target={carried.to === key || undefined} data-open={legal || undefined} disabled={!legal} tabIndex={carried.to === key ? 0 : -1} aria-label={`Move ${item(carried.id)!.name} ${whereOf(i.after)}`} onClick={() => land(key)} onKeyDown={onPlaceKey}>{small(Add01Icon, 14)}</button>
        ) : (
          <DropdownMenu
            title="Add a step" align="start" items={templates.map((t) => ({ label: t.title, description: t.detail, icon: iconOf(t), onSelect: () => insert(i.after!, t) }))}
            trigger={({ triggerProps }) => <button {...triggerProps} type="button" className="ds-flow__plus" data-place={key} tabIndex={i.key === stop ? 0 : -1} aria-label={`Add a step ${whereOf(i.after!)}`} title="Add a step">{small(Add01Icon, 14)}</button>}
          />
        )}
      </span>
    );
  };

  return (
    <section className={cx("ds-flow", className)} ref={root} aria-label={title} aria-busy={loading || undefined} onKeyDown={onKeyDown}>
      <Style name="flow-builder">{css}</Style>
      <DiagramHead title={title} summary={carried?.by === "keys" ? `Pick a place for ${item(carried.id)!.name}` : summary} headingRef={heading}>
        {carried?.by === "keys" ? <Button size="sm" variant="secondary" onClick={letGo}>Cancel</Button> : (editable || running || onRun) && !bones && (
          <span className="ds-flow__head">
            {(history.undo || history.redo) && editable && (
              <>
                <IconButton size="sm" icon={ArrowTurnBackwardIcon} label={history.undoes ? `Undo: ${history.undoes}` : "Undo"} title={history.undoes ? `Undo: ${history.undoes} (⌘Z)` : undefined} disabled={!history.undo} onClick={(e) => { pressed.current = e.currentTarget; back("undo"); }} />
                <IconButton size="sm" icon={ArrowTurnForwardIcon} label={history.redoes ? `Redo: ${history.redoes}` : "Redo"} title={history.redoes ? `Redo: ${history.redoes} (⇧⌘Z)` : undefined} disabled={!history.redo} onClick={(e) => { pressed.current = e.currentTarget; back("redo"); }} />
              </>
            )}
            {running ? onStop && <Button size="sm" variant="secondary" icon={small(StopIcon, 14)} onClick={onStop}>Stop</Button>
              : onRun && steps.length > 1 && <Button size="sm" variant="secondary" icon={small(PlayIcon, 14)} loading={busy === "run"} onClick={() => void act("run", onRun, { fallback: "The test didn't start." })}>Run test</Button>}
          </span>
        )}
      </DiagramHead>
      {error && <p className="ds-flow__wrong" role="alert">{error.text}</p>}
      {!running && wrong.length > 0 && errors?.[wrong[0].id] && <p className="ds-flow__wrong">{errors[wrong[0].id]}</p>}
      {!steps.length ? (
        <div className="ds-flow__first">
          <p>{editable ? "Every flow begins with a trigger. What follows it comes after." : "Nothing here yet. The steps show up as soon as somebody adds a trigger."}</p>
          {editable && <DropdownMenu title="Begin when" align="start" items={triggers.map((t) => ({ label: t.title, description: t.detail, icon: iconOf(t), onSelect: () => { const step = fromTemplate([], t); setFresh(step.id); commit([step], `add ${t.title}`, `${t.title} added`, `step ${step.id}`); } }))} trigger={({ triggerProps }) => <Button {...triggerProps} size="sm" icon={small(Add01Icon, 14)}>Add a trigger</Button>} />}
        </div>
      ) : (
        <div className="ds-flow__scroll" ref={scroller} style={wide ? { maxHeight } : undefined}>
          <ContextMenu aria-label="Step" items={(el): ContextMenuItem[] => { const key = el.closest<HTMLElement>("[data-node]")?.dataset.node; return key && !carried ? (actionsOf(key.slice(5)) as ContextMenuItem[]) : []; }}>
            <div className="ds-flow__canvas" ref={canvas} data-wide={wide || undefined} data-carry={carried?.by} style={wide ? { width: layout.width, height: layout.height } : undefined}>
              {wide && <Wires boxes={layout.boxes} links={links} lights={last.begun.filter((k) => parentOf.has(k)).map((k) => ({ id: `${last.turn} ${k}`, through: [parentOf.get(k)!, k] }))} glide />}
              <ol aria-label="Steps">
                {items.map((i) => {
                  const open = asking === i.id;
                  const s = run.get(i.id)!;
                  const off = s === "skipped";
                  const common = { "data-item": i.id, tabIndex: i.key === stop ? 0 : -1, onKeyDown: (e: KeyboardEvent) => onItemKey(e, i), onFocus: () => setFocused(i.key) };
                  const place = spot(i.key) ?? { marginInlineStart: (i.path ? i.depth - 1 : i.depth) * NODE_INDENT };
                  if (bones) return <li key={i.key}><div className="ds-flow__spot" style={place}><NodeCard node={i.key} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />} line={<Skeleton line="20px" width={140} height={8} />} /></div></li>;
                  if (i.path) {
                    const says = sentenceOf(fields, i.path.when);
                    return (
                      <li key={i.key} data-off={off || undefined}>
                        <div className="ds-flow__spot" data-glide={i.key} style={place}>
                          <NodePill
                            {...common} node={i.key} open={open} quiet={off} className="ds-flow__path" aria-haspopup={editable ? "dialog" : undefined} aria-expanded={editable ? open : undefined}
                            aria-label={[`Path ${i.name}`, says && `if ${says}`, `of ${i.branch.title}`, off && "Skipped", s === "done" && "Taken"].filter(Boolean).join(", ")} title={says ? `${i.name}: if ${says}` : i.name}
                            name={<><b>{i.name}</b>{says && <em>{says}</em>}</>} onClick={() => editable && setAsking(open ? null : i.id)}
                          />
                          {renaming === i.id && <Rename value={i.name} label={`Name of path ${i.name}`} onDone={(v) => rename(i.id, v)} />}
                          <NodeDetails title={i.name} open={open} onClose={() => setAsking(null)}>
                            {fields.length > 0 ? <Sentence fields={fields} when={i.path.when} onChange={(when) => void commit(editItem(steps, i.id, { when }), `change when ${i.name} is taken`, when ? `${i.name} is taken if ${sentenceOf(fields, when)}` : "")} /> : <p className="ds-flow__sentence">{i.branch.detail}</p>}
                            <div className="ds-flow__does">
                              <Button size="sm" variant="secondary" onClick={() => { setAsking(null); setRenaming(i.id); }}>Rename</Button>
                              {i.branch.paths!.length > 2 && <Button size="sm" variant="ghost" onClick={() => removePath(i.path, i.branch)}>Delete path</Button>}
                            </div>
                          </NodeDetails>
                        </div>
                        {plus(i)}
                      </li>
                    );
                  }
                  const step = i.step;
                  const text = s === "failed" ? errors?.[i.id] ?? step.detail : s === "running" ? step.note ?? step.detail : step.detail;
                  const pulled = carried?.id === i.id && carried.by === "pointer";
                  return (
                    <li key={i.key} data-off={off || undefined}>
                      <Drag className="ds-flow__spot" on={editable && !(i.place.path === null && i.place.index === 0) && renaming !== i.id} {...drag(i.id)} data-glide={i.key} data-held={carried?.id === i.id || undefined} data-fresh={fresh === i.id || undefined} data-menu={editable || undefined} style={{ ...place, ...(pulled && { transform: `translate(${carried.dx}px, ${carried.dy}px)` }) }}>
                        <NodeCard
                          {...common} as="button" node={i.key} className="ds-flow__step" data-look={s} status={off ? "skipped" : undefined} near={selected === i.id} aria-pressed={selected === i.id}
                          aria-label={[i.name, step.kind === "trigger" ? "Trigger" : i.place.path !== null && `in ${items.find((x) => x.path?.id === i.place.path)!.name}`, s !== "idle" && WORD[s], text].filter(Boolean).join(", ")}
                          onClick={() => (carried ? letGo() : setSelected(selected === i.id ? null : i.id))}
                          lead={step.kind === "agent" ? <AgentMark id={step.agentId ?? step.id} working={s === "running"} /> : iconOf(step)} name={step.title}
                          line={<span className="ds-flow__line" data-wrong={s === "failed" || undefined}>{s !== "idle" && <StatusTag status={s as RunStatus} />}<span title={text}>{text}</span></span>}
                        />
                        {editable && !carried && (
                          <DropdownMenu className="ds-flow__more" align="end" aria-label={`Actions for ${i.name}`} items={actionsOf(i.id)} trigger={({ triggerProps }) => <button {...triggerProps} type="button" className="ds-flow__dots" tabIndex={i.key === stop ? 0 : -1} aria-label={`Actions for ${i.name}`}>{small(MoreHorizontalIcon)}</button>} />
                        )}
                        {renaming === i.id && <Rename value={i.name} label={`Name of ${i.name}`} onDone={(v) => rename(i.id, v)} />}
                      </Drag>
                      {plus(i)}
                    </li>
                  );
                })}
              </ol>
            </div>
          </ContextMenu>
        </div>
      )}
      <Announce wait={300}>{said}</Announce>
      <Announce>{running || ran ? summary : ""}</Announce>
    </section>
  );
}
const WORD: Record<FlowStatus, string> = { idle: "", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped" };

const css = `
.ds-flow { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-flow__head { display: flex; align-items: center; gap: 4px; align-self: center; }
.ds-flow__wrong { margin: -4px 0 12px; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-flow__first { display: grid; justify-items: center; gap: 12px; padding: 20px 24px 24px; text-align: center; }
.ds-flow__first p { margin: 0; color: var(--ds-muted); text-wrap: balance; }
.ds-flow__scroll { margin: -4px; padding: 4px; overflow: auto; }
.ds-flow__canvas { position: relative; }
.ds-flow__canvas[data-wide] { margin-inline: auto; direction: ltr; }
.ds-flow__canvas > ol { list-style: none; margin: 0; padding: 0; }
.ds-flow__spot { position: relative; min-width: 0; }
.ds-flow__canvas[data-wide] .ds-flow__spot, .ds-flow__canvas[data-wide] .ds-flow__place { position: absolute; }
.ds-flow__canvas:not([data-wide]) { max-width: 480px; }
.ds-flow .ds-flow__canvas:not([data-wide]) .ds-flow__path { width: fit-content; }
.ds-flow__spot[data-drag] { user-select: none; -webkit-user-select: none; }
.ds-flow__spot[data-held] { z-index: 3; }
.ds-flow__canvas[data-carry="pointer"] .ds-flow__spot[data-held] { pointer-events: none; }
.ds-flow__canvas[data-carry="pointer"] { cursor: grabbing; }
/* The place it would take shows through the card in hand */
.ds-flow__canvas[data-carry="pointer"] .ds-flow__spot[data-held] > .ds-node { opacity: 0.9; }
.ds-flow__canvas[data-carry="pointer"] .ds-flow__place:has([data-target]) { z-index: 4; pointer-events: none; }
.ds-flow .ds-flow__spot[data-held] > .ds-node { box-shadow: var(--ds-shadow-popover); }
.ds-flow__canvas[data-carry="keys"] .ds-flow__spot[data-held] > .ds-node { outline: 1px dashed var(--ds-wire-active); outline-offset: -1px; }
.ds-flow__spot[data-fresh] { animation: ds-flow-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-flow-in { from { opacity: 0; transform: translateY(4px); } }
.ds-flow .ds-node { height: ${CARD}px; transition: box-shadow var(--ds-dur-2) ease, opacity var(--ds-dur-3) ease; scroll-margin: 44px 16px; }
.ds-flow .ds-nodepill { scroll-margin: 44px 16px; }
.ds-flow [data-menu] .ds-node__who { padding-inline-end: 20px; }
.ds-flow .ds-node__line { display: block; }
.ds-flow__line { display: flex; align-items: center; gap: 6px; height: 20px; }
.ds-flow__line > span[title] { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-flow__line[data-wrong] > span[title] { color: var(--ds-danger); }
.ds-flow .ds-flow__step[data-look="failed"] { box-shadow: 0 0 0 1px var(--ds-red); }
.ds-flow [data-off] .ds-node, .ds-flow [data-off] .ds-nodepill { opacity: 0.6; }
.ds-flow [data-off] .ds-node__name, .ds-flow [data-off] .ds-flow__path b { text-decoration: line-through; }
.ds-flow .ds-flow__path { width: 100%; padding: 0 12px; justify-content: center; }
.ds-flow__path b { font-weight: 500; }
.ds-flow__path em { margin-inline-start: 6px; font-style: normal; color: var(--ds-muted); }
.ds-flow .ds-flow__more { position: absolute; top: 8px; inset-inline-end: 8px; }
.ds-flow__dots { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 24px; height: 24px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; opacity: 0; transition: opacity var(--ds-dur-1) ease; }
.ds-flow__spot:hover .ds-flow__dots, .ds-flow__spot:focus-within .ds-flow__dots, .ds-flow__dots[aria-expanded="true"] { opacity: 1; }
.ds-flow__dots:hover, .ds-flow__dots[aria-expanded="true"] { background: var(--ds-subtle-strong); color: var(--ds-ink); }
.ds-flow__dots:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-flow .ds-flow__rename { position: absolute; z-index: 2; top: 6px; inset-inline: 8px; }
.ds-flow .ds-flow__path ~ .ds-flow__rename { top: 0; inset-inline: 0; min-width: 140px; }
.ds-flow__place { display: block; width: ${PLUS}px; height: ${PLUS}px; }
.ds-flow__canvas:not([data-wide]) .ds-flow__place { position: relative; height: 36px; padding-block: 6px; box-sizing: border-box; }
.ds-flow__canvas:not([data-wide]) .ds-flow__place::before { content: ""; position: absolute; inset-block: 0; inset-inline-start: 11.5px; width: 1px; background: var(--ds-wire); }
.ds-flow__canvas:not([data-wide]) .ds-flow__place[data-last]::before { bottom: 50%; }
.ds-flow__canvas:not([data-wide]) .ds-flow__place[data-last]:empty::before { display: none; }
.ds-flow__canvas:not([data-wide]) li:not(:has(.ds-flow__place)) + li { margin-top: 8px; }
.ds-flow__place[data-off] { visibility: hidden; }
.ds-flow__plus { all: unset; box-sizing: border-box; position: relative; display: grid; place-items: center; width: ${PLUS}px; height: ${PLUS}px; border-radius: 50%; color: var(--ds-muted); cursor: pointer; }
/* 18px to see, 24px to hit */
.ds-flow__plus::before { content: ""; position: absolute; inset: 3px; border-radius: 50%; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); transition: transform var(--ds-dur-2) var(--ds-ease), background-color var(--ds-dur-1) ease; }
.ds-flow__plus > svg { position: relative; }
.ds-flow__plus:hover, .ds-flow__plus[aria-expanded="true"] { color: var(--ds-ink); }
.ds-flow__plus:hover::before, .ds-flow__plus[aria-expanded="true"]::before { transform: scale(1.2); }
.ds-flow__plus:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-flow__plus[data-open] { color: var(--ds-accent-ink); }
.ds-flow__plus[data-open]::before { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-flow__plus[data-target] { color: var(--ds-surface); }
.ds-flow__plus[data-target]::before { background: var(--ds-accent); transform: scale(1.35); }
.ds-flow__sentence { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; }
.ds-flow__sentence p { flex-basis: 100%; margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-flow__word { all: unset; box-sizing: border-box; min-height: 24px; padding: 2px 8px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); font-weight: 500; line-height: 20px; overflow-wrap: anywhere; cursor: pointer; }
.ds-flow__word:hover, .ds-flow__word[aria-expanded="true"] { background: var(--ds-subtle-strong-solid); }
.ds-flow__word:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-flow__does { display: flex; gap: 6px; margin-top: 12px; }
@media (pointer: coarse) { .ds-flow__dots { opacity: 1; width: 32px; height: 32px; } .ds-flow__more { top: 4px; inset-inline-end: 4px; } .ds-flow__plus::after { content: ""; position: absolute; inset: -6px; } }
@media (prefers-reduced-motion: reduce) { .ds-flow .ds-node, .ds-flow__plus::before, .ds-flow__dots { transition: none; } .ds-flow__spot[data-fresh] { animation: none; } }
`;
