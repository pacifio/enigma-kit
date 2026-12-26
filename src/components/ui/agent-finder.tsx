"use client";

import { ArrowLeft01Icon, ArrowRight01Icon, GridViewIcon, LeftToRightListBulletIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, ChartError, Chevron, cx, foldText, formatClock, formatCost, formatCount, formatDuration, isNarrow, kindColor, nextSort, plural, runLength, RowGap, SortHead, STATUS, StatusGlyph, StatusTag, Style, TABLE_HEAD, TABLE_ROW, TABLE_ROW_TALL, TableStyle, toggled, unionLength, useControllable, useDrag, useGlide, useLanding, useNow, useRoving, useRowActions, useRowWindow, useSize, useSteadyOrder, Payload, payloadText, type Agent, type HeadCell, type Run, type RunStatus, type Sort, type SortValue, type Span } from "@/kernel";
import { Breadcrumb } from "./breadcrumb-clean";
import { Button } from "./button-clean";
import { ContextMenu, type ContextMenuItem } from "./context-menu-clean";
import { Dialog } from "./dialog-clean";
import { EmptyState } from "./empty-state-clean";
import { IconButton } from "./icon-button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Finder – a run to browse like files: every agent is a folder, everything it did is a document in it.
 * Built for this kit from specs/components/agent-finder.md.
 *
 * What makes it worth having is what hands already know: arrows, typing a name, Enter opens, Space looks inside, going
 * up lands on the folder you came from. So there is one selection and one table of keys, and icons and list are two
 * drawings of it. Icons have places in an order, not on a pixel: dragging one and pressing Option with an arrow do the
 * same thing, and nothing ends up outside a window that gets narrower.
 */

/* ---------- Agents and steps as folders and files ---------- */

type Common = {
  /** "agent/scout" or "step/s1". The two have ids of their own, which may be the same */
  id: string;
  name: string;
  status: RunStatus;
  /** Dollars and tokens. Of a folder with everything in it */
  cost: number;
  tokens: number;
  /** When it worked, in ms of the run. Without an end it still does */
  times: [number, number | undefined][];
  parent: FinderFolder | null;
};
export type FinderFolder = Common & { kind: "folder"; agent?: Agent; color?: string; task?: string; holds: FinderItem[]; /** Something further inside needs a person */ waits: boolean };
export type FinderFile = Common & { kind: "file"; span: Span; /** Which one of that name in its folder, from 1 */ nth: number };
export type FinderItem = FinderFolder | FinderFile;

/**
 * The run as one folder. Subagents come first, in the order they are listed, then the steps in the order they began, so
 * what is new comes in at the end. An agent whose parent isn't there, and a step of nobody we know, stand at the top.
 */
export function fileTree(run: Pick<Run, "agents" | "spans"> & { title?: string }): FinderFolder {
  const byId = new Map(run.agents.map((a) => [a.id, a]));
  const steps = new Map<string, Span[]>();
  for (const s of [...run.spans].sort((a, b) => a.start - b.start)) {
    const of = byId.has(s.agentId) ? s.agentId : "";
    if (!steps.has(of)) steps.set(of, []);
    steps.get(of)!.push(s);
  }
  const reachesTop = (a: Agent) => {
    const seen = new Set<string>();
    for (let up: Agent | undefined = a; up; up = byId.get(up.parentId)) {
      if (!up.parentId) return true;
      if (seen.has(up.id)) return false;
      seen.add(up.id);
    }
    return false;
  };
  const kids = new Map<string, Agent[]>();
  for (const a of run.agents) {
    const under = reachesTop(a) ? (a.parentId ?? "") : "";
    if (!kids.has(under)) kids.set(under, []);
    kids.get(under)!.push(a);
  }
  const place = new Map(run.agents.map((a, i) => [a.id, i]));
  const make = (agent: Agent | undefined, parent: FinderFolder | null): FinderFolder => {
    const mine = steps.get(agent?.id ?? "") ?? [];
    const jobs = mine.filter((s) => s.kind === "agent");
    const work = mine.filter((s) => s.kind !== "agent");
    const folder: FinderFolder = {
      kind: "folder", id: agent ? `agent/${agent.id}` : "", name: agent?.name ?? run.title ?? "Run", agent, color: agent && (agent.color ?? agentColor(place.get(agent.id)!)), task: jobs.at(-1)?.name, parent, holds: [], waits: false, cost: 0, tokens: 0,
      status: mine.some((s) => s.status === "waiting") ? "waiting" : ((jobs.at(-1) ?? work.at(-1))?.status ?? "queued"),
      times: (jobs.length ? jobs : work).map((s) => [s.start, s.end]),
    };
    // Tries of the same thing have the same name, and a name has to tell files apart
    const names = new Map<string, number>();
    const named = (name: string) => {
      const nth = (names.get(name) ?? 0) + 1;
      names.set(name, nth);
      return { nth, name: nth === 1 ? name : `${name} ${nth}` };
    };
    folder.holds = [
      ...(kids.get(agent?.id ?? "") ?? []).map((a) => make(a, folder)),
      ...work.map((span): FinderFile => ({ kind: "file", id: `step/${span.id}`, ...named(span.name), status: span.status, cost: span.cost ?? 0, tokens: (span.tokensIn ?? 0) + (span.tokensOut ?? 0), times: [[span.start, span.end]], parent: folder, span })),
    ];
    for (const x of [...jobs.map((s) => ({ cost: s.cost ?? 0, tokens: (s.tokensIn ?? 0) + (s.tokensOut ?? 0) })), ...folder.holds]) {
      folder.cost += x.cost;
      folder.tokens += x.tokens;
    }
    folder.waits = folder.holds.some((x) => x.status === "waiting" || (x.kind === "folder" && x.waits));
    return folder;
  };
  return make(undefined, null);
}

/** Everything inside, at any depth */
const everything = (folder: FinderFolder): FinderItem[] => folder.holds.flatMap((x) => (x.kind === "folder" ? [x, ...everything(x)] : [x]));

/** Puts them in the order somebody gave them. What came later goes to the end */
export function inOrder<T extends { id: string }>(items: T[], ids: readonly string[] | undefined): T[] {
  if (!ids?.length) return items;
  const at = new Map(ids.map((id, i) => [id, i]));
  return items.map((item, i) => ({ item, i, at: at.get(item.id) ?? Infinity })).sort((a, b) => (a.at === b.at ? a.i - b.i : a.at - b.at)).map((x) => x.item);
}

/** Takes one out and puts it in at `to`. The others make room */
export function movedTo(ids: readonly string[], id: string, to: number): string[] {
  const rest = ids.filter((x) => x !== id);
  return [...rest.slice(0, to), id, ...rest.slice(to)];
}

/** Which name was typed. One letter again and again goes through all that start with it, more letters stay where they fit */
export function typedName(names: string[], typed: string, from: number): number {
  const letters = [...foldText(typed)];
  const same = letters.every((c) => c === letters[0]);
  const want = same ? letters[0] : letters.join("");
  for (let i = same ? 1 : 0; i <= names.length; i++) {
    const at = (Math.max(from, same ? -1 : 0) + i) % names.length;
    if (want && foldText(names[at] ?? "").startsWith(want)) return at;
  }
  return -1;
}

const lasted = (x: FinderItem, now: number) => unionLength(x.times.map(([a, b]) => [a, b ?? Math.max(a, now)]));
const goesOn = (x: FinderItem) => x.times.some(([, end]) => end === undefined);
const KIND: Record<Span["kind"], string> = { agent: "Agent", llm: "Model call", tool: "Tool call", human: "Question to a person" };
const kindOf = (x: FinderItem) => (x.kind === "folder" ? "Agent" : KIND[x.span.kind]);
/** "2 agents, 5 files" */
function holdsWords(f: FinderFolder): string {
  const folders = f.holds.filter((x) => x.kind === "folder").length;
  return [folders && plural(folders, "agent"), (f.holds.length > folders || !folders) && plural(f.holds.length - folders, "file")].filter(Boolean).join(", ");
}
/** A folder hides what is in it, so it says when something in there needs a person */
const shownStatus = (x: FinderItem): RunStatus => (x.kind === "folder" && x.waits ? "waiting" : x.status);
const statusWords = (x: FinderItem) => (x.kind === "folder" && x.waits && x.status !== "waiting" ? "Needs you inside" : STATUS[x.status].label);

/* ---------- The window ---------- */

export type FinderView = "icons" | "list";

export type AgentFinderProps = {
  run: Pick<Run, "title" | "agents" | "spans" | "startedAt">;
  /** Ms since the run started. Without it the component keeps its own clock while something runs */
  now?: number;
  /** Id of the agent whose folder is open. null is the run itself */
  folder?: string | null;
  defaultFolder?: string | null;
  onFolderChange?: (agentId: string | null) => void;
  view?: FinderView;
  defaultView?: FinderView;
  onViewChange?: (view: FinderView) => void;
  /** "agent/" or "step/" and the id */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  /** In the list: ids of the agents whose folder is unfolded in place */
  unfolded?: string[];
  defaultUnfolded?: string[];
  onUnfoldedChange?: (agentIds: string[]) => void;
  /** Whether what is selected lies open on top, with what was sent and what came back */
  looking?: boolean;
  defaultLooking?: boolean;
  onLookingChange?: (looking: boolean) => void;
  /** Where icons were put: per folder ("" is the run) the ids in their new order. Save it and hand it in again */
  arranged?: Record<string, string[]>;
  defaultArranged?: Record<string, string[]>;
  onArrangedChange?: (arranged: Record<string, string[]>) => void;
  /** For a step that failed. Return a promise, and the window waits for it and says why it didn't work */
  onRetry?: (spanId: string) => unknown;
  onPause?: (agentId: string) => unknown;
  onResume?: (agentId: string) => unknown;
  onStop?: (agentId: string) => unknown;
  /** Px of the part that scrolls */
  height?: number;
  loading?: boolean;
  /** The run couldn't be loaded, in a sentence */
  error?: string;
  onReload?: () => void;
  className?: string;
};

/** Px. The least width of an icon with its name, and its height: 48 for the icon, two lines of name, one line about it */
const CELL = 96;
const TALL = 124;
const NOTHING: Record<string, string[]> = {};
const NONE: string[] = [];
const RANK: Record<RunStatus, number> = { waiting: 0, failed: 1, running: 2, paused: 3, queued: 4, done: 5, stopped: 6, skipped: 7 };
const HEADS: HeadCell[] = [{ id: "name", title: "Name" }, { id: "status", title: "Status" }, { id: "time", title: "Time", numeric: true }, { id: "tokens", title: "Tokens", numeric: true }, { id: "cost", title: "Cost", numeric: true }];
const DOES: Record<string, string> = { retry: "Trying again", pause: "Pausing", resume: "Resuming", stop: "Stopping" };

export function AgentFinder({
  run, now: nowProp, folder: folderProp, defaultFolder = null, onFolderChange, view: viewProp, defaultView = "icons", onViewChange, selected: selectedProp, defaultSelected = null, onSelectedChange, unfolded: unfoldedProp, defaultUnfolded = NONE, onUnfoldedChange, looking: lookingProp, defaultLooking = false, onLookingChange,
  arranged: arrangedProp, defaultArranged = NOTHING, onArrangedChange, onRetry, onPause, onResume, onStop, height = 372, loading, error, onReload, className,
}: AgentFinderProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLElement | null>(null);
  const [folderId, setFolderId] = useControllable(folderProp, defaultFolder, onFolderChange);
  const [view, setView] = useControllable<FinderView>(viewProp, defaultView, onViewChange);
  const [selected, setSelected] = useControllable(selectedProp, defaultSelected, onSelectedChange);
  const [looking, setLooking] = useControllable(lookingProp, defaultLooking, onLookingChange);
  const [arranged, setArranged] = useControllable(arrangedProp, defaultArranged, onArrangedChange);
  const [unfolded, setUnfolded] = useControllable(unfoldedProp, defaultUnfolded, onUnfoldedChange);
  const [sort, setSort] = useState<Sort>(null);
  const [past, setPast] = useState<(string | null)[]>([]);
  const [future, setFuture] = useState<(string | null)[]>([]);
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);

  const live = run.spans.some((s) => s.end === undefined);
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? (live ? wall - run.startedAt : runLength(run.spans, 0));
  const clock = useRef(now);
  clock.current = now;

  /* ---------- What is in the folder, and in which order ---------- */

  const root = useMemo(() => fileTree(run), [run.agents, run.spans, run.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => everything(root), [root]);
  const folder = (folderId !== null && all.find((x): x is FinderFolder => x.id === `agent/${folderId}`)) || root;
  const path: FinderFolder[] = [];
  for (let up: FinderFolder | null = folder; up; up = up.parent) path.unshift(up);

  const inside = useMemo(() => everything(folder), [folder]);
  const order = useSteadyOrder(inside, sort, (x, id): SortValue => {
    if (id === "status") return RANK[shownStatus(x)];
    if (id === "time") return x.times.length ? lasted(x, clock.current) : null;
    if (id === "tokens") return x.tokens || null;
    if (id === "cost") return x.cost || null;
    return x.name;
  });
  const rows = useMemo(() => {
    const rank = sort && order.rows.map((x) => x.id);
    const out: { item: FinderItem; depth: number; open: boolean }[] = [];
    const add = (f: FinderFolder, depth: number) => {
      for (const item of inOrder(f.holds, rank || arranged[f.agent?.id ?? ""])) {
        const open = view === "list" && item.kind === "folder" && unfolded.includes(item.agent!.id);
        out.push({ item, depth, open });
        if (open) add(item, depth + 1);
      }
    };
    add(folder, 0);
    return out;
  }, [folder, view, unfolded, arranged, sort, order.rows]);
  const at = rows.findIndex((r) => r.item.id === selected);
  const chosen = rows[at]?.item;

  /* ---------- Room ---------- */

  const { width } = useSize(box);
  const icons = view === "icons";
  const narrow = isNarrow(width);
  const columns = width ? Math.max(1, Math.floor((width - 16) / CELL)) : 6;
  const tall = icons ? TALL : narrow ? TABLE_ROW_TALL : TABLE_ROW;
  const lines = icons ? Math.ceil(rows.length / columns) : rows.length;
  const lineOf = (i: number) => (icons ? Math.floor(i / columns) : i);
  const list = useRowWindow(box, lines, tall, at < 0 ? [] : [lineOf(at)], { top: icons ? 0 : TABLE_HEAD, all: icons ? 12 : 60, spare: icons ? 3 : 8 });
  const land = useLanding(() => (selected && surface.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(selected)}"]`)) || surface.current);
  // A folder opens at its top, and one you come back to where you were in it
  useLayoutEffect(() => {
    if (!box.current) return;
    box.current.scrollTop = 0;
    if (at >= 0) list.show(lineOf(at));
  }, [folder.id, view]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Going places ---------- */

  function choose(i: number) {
    const row = rows[Math.min(rows.length - 1, Math.max(0, i))];
    if (!row) return;
    setSaid(null);
    setSelected(row.item.id);
    list.show(lineOf(rows.indexOf(row)));
  }
  /** `kept` leaves the focus on the button that was pressed */
  function visit(to: string | null, kept = false) {
    if (to === (folder.agent?.id ?? null)) return;
    setSaid(null);
    setFolderId(to);
    // On the way up you come out next to the folder you were in
    const from = path.findIndex((f) => (f.agent?.id ?? null) === to);
    setSelected(from >= 0 ? path[from + 1].id : null);
    if (!kept) land();
  }
  function open(to: string | null) {
    setPast((p) => [...p, folder.agent?.id ?? null]);
    setFuture([]);
    visit(to);
  }
  function step(back: boolean, button = false) {
    const [from, setFrom, setOther] = back ? ([past, setPast, setFuture] as const) : ([future, setFuture, setPast] as const);
    if (!from.length) return;
    setFrom(from.slice(0, -1));
    setOther((o) => [...o, folder.agent?.id ?? null]);
    visit(from[from.length - 1], button && from.length > 1);
  }
  const up = folder.parent && (() => open(folder.parent!.agent?.id ?? null));
  function activate(x: FinderItem) {
    if (x.kind === "folder") return open(x.agent!.id);
    setSelected(x.id);
    setLooking(true);
  }
  /** The other view has other elements, so the focus has to be taken along */
  function turn(to: FinderView) {
    if (to === view) return;
    setView(to);
    land();
  }
  const fold = (f: FinderFolder) => setUnfolded(toggled(unfolded, f.agent!.id));
  function stopLooking() {
    setLooking(false);
    land();
  }

  /* ---------- Putting icons somewhere ---------- */

  const ids = rows.map((r) => r.item.id);
  function put(id: string, to: number) {
    if (to < 0 || to >= rows.length || ids[to] === id) return;
    const next = movedTo(ids, id, to);
    // From here on they stand as they were put, not as they were sorted
    setArranged((a) => ({ ...a, [folder.agent?.id ?? ""]: next }));
    setSort(null);
    setSelected(id);
    setSaid({ text: `${rows[ids.indexOf(id)].item.name} is number ${to + 1} of ${rows.length}` });
    list.show(lineOf(to));
    land();
  }
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; to: number } | null>(null);
  const held = useRef<string | null>(null);
  const spotAt = (x: number, y: number) => {
    const r = surface.current!.getBoundingClientRect();
    const rtl = getComputedStyle(surface.current!).direction === "rtl";
    const col = Math.min(columns - 1, Math.max(0, Math.floor(((rtl ? r.right - x : x - r.left) / r.width) * columns)));
    return Math.min(rows.length - 1, Math.max(0, Math.floor((y - r.top) / TALL)) * columns + col);
  };
  const { handle, dragging } = useDrag({
    onMove: (s) => held.current && setDrag({ id: held.current, dx: s.dx, dy: s.dy, to: spotAt(s.x, s.y) }),
    onEnd: (s, cancelled) => {
      setDrag(null);
      if (!cancelled && held.current) put(held.current, spotAt(s.x, s.y));
    },
  });
  useGlide(box, { enabled: icons && !dragging });

  /* ---------- What can be done with it ---------- */

  const { busy, errors, run: act } = useRowActions();
  const [last, setLast] = useState<{ id: string; name: string } | null>(null);
  function does(x: FinderItem, action: string, call: () => unknown) {
    setSaid(null);
    setLast(x);
    void act(x.id, action, call, { fallback: "That didn't work. Try again." });
  }
  const retry = (x: FinderItem) => (x.kind === "file" && x.status === "failed" && onRetry ? () => does(x, "retry", () => onRetry(x.span.id)) : undefined);
  const copy = useCallback((x: FinderFile, what: "input" | "output") => {
    const text = payloadText(what === "output" ? (x.span.output ?? x.span.error) : x.span.input).text;
    const no = () => setSaid({ text: "The browser didn't allow copying. Open it and copy from there.", bad: true });
    if (!navigator.clipboard) return no();
    navigator.clipboard.writeText(text).then(() => setSaid({ text: `Copied what ${what === "input" ? "was sent" : "came back"}` }), no);
  }, []);
  const cameBack = (x?: FinderItem): x is FinderFile => x?.kind === "file" && (x.span.output !== undefined || !!x.span.error);

  /** What a key is called on this machine */
  const key = (k: string, mac = "⌘", other = "Ctrl ") => `${/Mac|iP(hone|ad|od)/.test(navigator.platform) ? mac : other}${k}`;
  const alt = (k: string) => key(k, "⌥", "Alt ");
  function menu(target: HTMLElement): ContextMenuItem[] {
    const x = rows.find((r) => r.item.id === target.closest<HTMLElement>("[data-key]")?.dataset.key)?.item;
    const i = x ? ids.indexOf(x.id) : -1;
    const sortBy = (id: string | null, label: string): ContextMenuItem => ({ label, checked: (sort?.id ?? null) === id, onSelect: () => setSort(id ? { id, down: id !== "name" && id !== "status" } : null) });
    const mine = arranged[folder.agent?.id ?? ""];
    const looks: ContextMenuItem[] = [
      { label: "As icons", checked: icons, shortcut: alt("1"), onSelect: () => turn("icons") },
      { label: "As a list", checked: !icons, shortcut: alt("2"), onSelect: () => turn("list") },
      { ...sortBy(null, mine ? "As you put them" : "As they came"), divider: true },
      ...HEADS.map((h) => sortBy(h.id, `By ${h.title.toLowerCase()}`)),
      ...(mine ? [{ label: "Back to how they came", divider: true, onSelect: () => { setSort(null); setArranged(({ [folder.agent?.id ?? ""]: _, ...rest }) => rest); } }] : []),
    ];
    const ways: ContextMenuItem[] = [
      { label: "Back", shortcut: key("["), disabled: !past.length, onSelect: () => step(true) },
      { label: "Forward", shortcut: key("]"), disabled: !future.length, onSelect: () => step(false) },
      { label: folder.parent ? `Up to ${folder.parent.name}` : "Up", shortcut: key("↑"), disabled: !up, onSelect: () => up?.() },
    ];
    if (!x) return [...ways, ...looks.map((l, n) => (n ? l : { ...l, divider: true }))];
    const id = x.kind === "folder" ? x.agent!.id : undefined;
    const off = !!busy[x.id];
    const over = x.status === "done" || x.status === "stopped" || x.status === "skipped" || x.status === "failed";
    const again = retry(x);
    return [
      ...(x.kind === "folder" ? [{ label: "Open", shortcut: "↵", onSelect: () => activate(x) }] : []),
      { label: "Look inside", shortcut: x.kind === "file" ? "Space or ↵" : "Space", onSelect: () => setLooking(true) },
      ...(x.kind === "file" && x.span.input !== undefined ? [{ label: "Copy what was sent", onSelect: () => copy(x, "input") }] : []),
      ...(cameBack(x) ? [{ label: "Copy what came back", shortcut: key("C"), onSelect: () => copy(x, "output") }] : []),
      ...(again ? [{ label: "Try again", divider: true, disabled: off, onSelect: again }] : []),
      ...(id && onPause && (x.status === "running" || x.status === "waiting") ? [{ label: "Pause", divider: true, disabled: off, onSelect: () => does(x, "pause", () => onPause(id)) }] : []),
      ...(id && onResume && x.status === "paused" ? [{ label: "Resume", divider: true, disabled: off, onSelect: () => does(x, "resume", () => onResume(id)) }] : []),
      ...(id && onStop && !over ? [{ label: "Stop", danger: true, disabled: off, onSelect: () => does(x, "stop", () => onStop(id)) }] : []),
      ...(icons && rows.length > 1 ? [{
        label: "Move", divider: true, submenu: [
          { label: "Earlier", shortcut: alt("←"), disabled: i < 1, onSelect: () => put(x.id, i - 1) },
          { label: "Later", shortcut: alt("→"), disabled: i > rows.length - 2, onSelect: () => put(x.id, i + 1) },
          { label: "Up a row", shortcut: alt("↑"), disabled: i < columns, onSelect: () => put(x.id, i - columns) },
          { label: "Down a row", shortcut: alt("↓"), disabled: i + columns >= rows.length, onSelect: () => put(x.id, i + columns) },
        ],
      }] : []),
      { label: "Go", divider: !(icons && rows.length > 1), submenu: ways },
      { label: "View", submenu: looks },
    ];
  }

  /* ---------- Keys: one table for both views ---------- */

  const typed = useRef({ text: "", at: -Infinity });
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if ((e.target as Element).closest("thead") || e.nativeEvent.isComposing) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const mod = e.metaKey || e.ctrlKey;
    const arrow = e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    const down = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const row = rows[at];
    let go: (() => void) | undefined;
    if (mod && !e.altKey) {
      if (e.key === "[") go = () => step(true);
      else if (e.key === "]") go = () => step(false);
      else if (down < 0) go = () => up?.();
      else if (down > 0 && row) go = () => activate(row.item);
      // What somebody marked with the pointer is theirs to copy
      else if (e.key.toLowerCase() === "c" && cameBack(row?.item) && document.getSelection()?.isCollapsed !== false) go = () => copy(row.item as FinderFile, "output");
    } else if (e.altKey && !mod) {
      if (e.code === "Digit1") go = () => turn("icons");
      else if (e.code === "Digit2") go = () => turn("list");
      else if (icons && row && (arrow || down)) go = () => put(row.item.id, at + arrow + down * columns);
    } else if (!mod) {
      // A space in the middle of a name is part of it
      const more = e.timeStamp - typed.current.at < 700;
      if (e.key.length === 1 && (e.key !== " " || (more && typed.current.text))) {
        go = () => {
          typed.current = { text: (more ? typed.current.text : "") + e.key, at: e.timeStamp };
          const hit = typedName(rows.map((r) => r.item.name), typed.current.text, at);
          if (hit >= 0) pick(hit);
        };
      } else if (e.key === " ") go = () => row && setLooking(true);
      else if (e.key === "Enter") go = () => row && activate(row.item);
      else if (e.key === "Backspace") go = () => up?.();
      else if (e.key === "Home") go = () => pick(0);
      else if (e.key === "End") go = () => pick(rows.length - 1);
      else if (e.key === "PageDown" || e.key === "PageUp") go = () => pick(Math.max(0, at) + (e.key === "PageDown" ? 1 : -1) * list.page * (icons ? columns : 1));
      else if (at < 0 && (arrow || down)) go = () => pick(arrow + down > 0 ? 0 : rows.length - 1);
      else if (icons && arrow) go = () => pick(at + arrow);
      else if (icons && down) {
        go = () => {
          const to = at + down * columns;
          // Under the last full row, the last one is the nearest
          if (to >= 0) pick(lineOf(at) === lines - 1 && down > 0 ? at : to);
        };
      } else if (down) go = () => pick(at + down);
      else if (arrow > 0) go = () => { if (row.item.kind !== "folder") return; if (!row.open) fold(row.item); else if (row.item.holds.length) pick(at + 1); };
      else if (arrow < 0) go = () => { if (row.open) fold(row.item as FinderFolder); else if (row.depth) pick(rows.findIndex((r) => r.item === row.item.parent)); };
    }
    if (!go) return;
    e.preventDefault();
    go();
  }
  function pick(i: number) {
    choose(i);
    land();
  }
  const itemAt = (e: { target: EventTarget }) => rows.findIndex((r) => r.item.id === (e.target as Element).closest<HTMLElement>("[data-key]")?.dataset.key);
  const label = `${folder.name}, ${holdsWords(folder)}`;
  const shared = {
    // The folder itself has the tab stop until something in it is chosen
    ref: (el: HTMLElement | null) => void (surface.current = el), tabIndex: chosen ? -1 : 0, "aria-label": label, onKeyDown,
    onClick: (e: MouseEvent) => {
      if ((e.target as Element).closest("thead, button")) return;
      const i = itemAt(e);
      if (i < 0) return setSelected(null);
      choose(i);
      // There is no double click for a finger
      if ((e.nativeEvent as globalThis.PointerEvent).pointerType === "touch") activate(rows[i].item);
    },
    onDoubleClick: (e: MouseEvent) => {
      const i = itemAt(e);
      if (i >= 0 && !(e.target as Element).closest("button")) activate(rows[i].item);
    },
  };
  const lookKeys = (e: KeyboardEvent) => {
    if (!looking || !chosen || !(e.target as Element).closest("dialog") || (e.target as Element).closest("button, [role=region]") || e.metaKey || e.ctrlKey || e.altKey) return;
    const to = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (to) choose(at + to);
    else if (e.key === " ") stopLooking();
    else return;
    e.preventDefault();
  };

  const heads = useRoving(HEADS.length, { orientation: "horizontal" });
  const slots = list.slots.flatMap((s) => (typeof s === "number" ? (icons ? rows.slice(s * columns, (s + 1) * columns).map((_, i) => s * columns + i) : [s]) : []));
  const wrong = last && errors[last.id];
  const working = last && busy[last.id];
  const count = (s: RunStatus) => run.agents.length && all.filter((x) => x.kind === "folder" && x.status === s).length;
  const sentence = (["running", "waiting", "failed", "paused"] as const).flatMap((s) => (count(s) ? [`${count(s)} ${s === "waiting" ? (count(s) === 1 ? "needs you" : "need you") : STATUS[s].label.toLowerCase()}`] : [])).join(", ") || (run.agents.length ? "Nothing runs any more" : "");

  /* ---------- Drawing it ---------- */

  const frame = (children: ReactNode) => (
    <section className={cx("ds-finder", className)} aria-labelledby={`${uid}-t`} onKeyDown={lookKeys}>
      <Style name="agent-finder">{css}</Style>
      <TableStyle />
      {children}
    </section>
  );
  if (error || loading) {
    return frame(
      <>
        <header><h3 id={`${uid}-t`}>{run.title}</h3></header>
        {error ? <div className="ds-finder__broken"><ChartError text={error} onRetry={onReload} /></div> : (
          <Loading className="ds-finder__ghosts" style={{ height }} label={`Loading ${run.title}`}>
            {[52, 64, 44, 58, 48].map((w) => <div key={w}><Skeleton width={46} height={38} radius={7} /><Skeleton line={16} height={9} width={w} /></div>)}
          </Loading>
        )}
      </>,
    );
  }
  return frame(
    <>
      <header>
        <span className="ds-finder__ways">
          <IconButton size="sm" icon={ArrowLeft01Icon} label="Back" disabled={!past.length} onClick={() => step(true, true)} />
          <IconButton size="sm" icon={ArrowRight01Icon} label="Forward" disabled={!future.length} onClick={() => step(false, true)} />
        </span>
        <h3 id={`${uid}-t`} hidden>{run.title}</h3>
        <Breadcrumb className="ds-finder__path" separator="chevron" aria-label="Folders" items={path.map((f) => ({ label: f.name, onClick: f === folder ? undefined : () => open(f.agent?.id ?? null) }))} />
        <SegmentedControl<FinderView>
          size="sm" variant="tray" aria-label="Show as" value={view} onChange={setView}
          options={[{ value: "icons", icon: <HugeiconsIcon icon={GridViewIcon} size={14} strokeWidth={1.5} />, ariaLabel: "Icons" }, { value: "list", icon: <HugeiconsIcon icon={LeftToRightListBulletIcon} size={14} strokeWidth={1.5} />, ariaLabel: "List" }]}
        />
      </header>
      <div className="ds-finder__body" style={{ height }}>
        <ContextMenu items={menu} aria-label="What to do" onOpenChange={(isOpen, target) => { const i = isOpen && target ? itemAt({ target }) : -1; if (i >= 0) choose(i); }}>
          <div ref={box} className={icons ? "ds-finder__icons" : "ds-table"} data-narrow={(!icons && narrow) || undefined} onScroll={list.onScroll}>
            {!rows.length ? (
              <div {...shared} className="ds-finder__none" role="group">
                <EmptyState bare icon={null} title={folder === root ? "No agents yet" : "Nothing in here yet"} text={folder === root ? "Each one shows up here as a folder when the run starts." : `What ${folder.name} does shows up here, one file per step.`} />
              </div>
            ) : icons ? (
              <div {...shared} className="ds-finder__grid" role="listbox" style={{ height: lines * TALL }} onPointerDown={(e: PointerEvent) => {
                const i = itemAt(e);
                if (i < 0 || rows.length < 2 || e.pointerType === "touch") return;
                held.current = rows[i].item.id;
                handle.onPointerDown(e);
              }}>
                {drag && <i className="ds-finder__spot" style={{ top: Math.floor(drag.to / columns) * TALL, insetInlineStart: `${((drag.to % columns) / columns) * 100}%`, width: `${100 / columns}%` }} />}
                {slots.map((i) => {
                  const { item } = rows[i];
                  const mine = drag?.id === item.id ? drag : null;
                  return <Icon key={item.id} item={item} index={i} count={rows.length} top={Math.floor(i / columns) * TALL} column={i % columns} columns={columns} chosen={item === chosen} dx={mine?.dx} dy={mine?.dy} />;
                })}
              </div>
            ) : (
              <div className="ds-table__in">
                <table {...shared} role="treegrid" aria-rowcount={rows.length + 1}>
                  <thead role="rowgroup"><tr role="row" aria-rowindex={1}>{HEADS.map((h, i) => <SortHead key={h.id} {...h} sort={sort} onSort={(id, numeric) => setSort(nextSort(sort, id, numeric))} keys={heads.item(i)} data-col={h.id} />)}</tr></thead>
                  <tbody role="rowgroup">
                    {list.slots.map((slot) => {
                      if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * tall} />;
                      const { item: x, depth, open: isOpen } = rows[slot];
                      const status = shownStatus(x);
                      return (
                        <tr
                          key={x.id} role="row" data-key={x.id} data-index={slot} data-on={x === chosen || undefined} data-quiet={x.status === "queued" || undefined} tabIndex={x === chosen ? 0 : -1} aria-rowindex={slot + 2} aria-level={depth + 1}
                          style={{ "--in": `${Math.min(depth, 6) * 16}px` } as CSSProperties} aria-selected={x === chosen} aria-expanded={x.kind === "folder" ? isOpen : undefined}
                        >
                          <th role="rowheader" scope="row" data-col="name">
                            {x.kind === "folder" ? <button type="button" tabIndex={-1} aria-label={`${isOpen ? "Close" : "Unfold"} ${x.name}`} onClick={() => { fold(x); choose(slot); }}><Chevron open={isOpen} /></button> : <i />}
                            {x.kind === "folder" ? <AgentMark id={x.agent!.id} color={x.color} working={x.status === "running"} /> : <Sheet small span={x.span} />}
                            <span data-name="" data-tool={(x.kind === "file" && x.span.kind === "tool") || undefined} title={x.name}>{x.name}</span>
                          </th>
                          <td role="gridcell" data-col="status">{status === "done" ? <span className="ds-table__quiet">Done</span> : <StatusTag status={status} label={statusWords(x)} />}</td>
                          <td role="gridcell" data-col="time" data-numeric="">{x.times.length ? formatDuration(lasted(x, now), goesOn(x)) : <span className="ds-table__quiet">–</span>}</td>
                          <td role="gridcell" data-col="tokens" data-numeric="">{x.tokens ? formatCount(x.tokens) : <span className="ds-table__quiet">–</span>}</td>
                          <td role="gridcell" data-col="cost" data-numeric="">{x.cost ? formatCost(x.cost) : <span className="ds-table__quiet">–</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ContextMenu>
      </div>
      {(rows.length > 0 || said || last) && <footer className="ds-table__foot">
        {wrong ? <p data-bad="" role="alert">{last.name}: {wrong.text}</p> : <p data-bad={said?.bad || undefined}>{working ? `${DOES[working]} ${last.name}` : (said?.text ?? holdsWords(folder))}</p>}
        {folder.tokens > 0 && <span>{formatCount(folder.tokens)} tokens{folder.cost > 0 && <span>{formatCost(folder.cost)}</span>}</span>}
        {order.stale && <Button size="sm" variant="ghost" onClick={order.again}>Sort again</Button>}
      </footer>}
      <Look item={looking ? chosen : undefined} now={now} place={at + 1} count={rows.length} onClose={stopLooking} onStep={(d) => choose(at + d)} onOpen={activate} onRetry={chosen && retry(chosen)} busy={!!chosen && busy[chosen.id] === "retry"} error={chosen && errors[chosen.id]?.text} />
      <Announce>{sentence}</Announce>
      <Announce wait={300}>{said?.text ?? (looking && chosen ? `${chosen.name}, ${statusWords(chosen)}` : "")}</Announce>
    </>,
  );
}

/* ---------- An icon ---------- */

// A long name is cut in front of its number, because the number is what tells the tries apart
const Icon = memo(function Icon({ item: x, index, count, top, column, columns, chosen, dx, dy }: { item: FinderItem; index: number; count: number; top: number; column: number; columns: number; chosen: boolean; dx?: number; dy?: number }) {
  const status = shownStatus(x);
  const about = status !== "done" ? statusWords(x) : x.kind === "folder" ? plural(x.holds.length, "item") : formatDuration(lasted(x, 0));
  return (
    <div
      className="ds-finder__icon" role="option" data-key={x.id} data-glide={x.id} data-status={status} data-held={dx !== undefined || undefined} tabIndex={chosen ? 0 : -1} aria-selected={chosen} aria-posinset={index + 1} aria-setsize={count}
      aria-label={[x.name, kindOf(x), statusWords(x), x.kind === "folder" && holdsWords(x)].filter(Boolean).join(", ")} title={x.name}
      style={{ top, insetInlineStart: `${(column / columns) * 100}%`, width: `${100 / columns}%`, transform: dx !== undefined ? `translate(${dx}px, ${dy}px)` : undefined }}
    >
      <span className="ds-finder__pic">
        {x.kind === "folder" ? <><Folder /><AgentMark id={x.agent!.id} color={x.color} working={x.status === "running"} /></> : <Sheet span={x.span} />}
        {/* A working agent's mark already moves */}
        {status !== "done" && !(x.kind === "folder" && status === "running") && <span className="ds-finder__state"><StatusGlyph status={status} size={14} /></span>}
      </span>
      <span className="ds-finder__name"><span>{x.kind === "file" && x.nth > 1 && x.name.length > 22 ? `${x.span.name.slice(0, 17).trimEnd()}… ${x.nth}` : x.name}</span></span>
      <span className="ds-finder__about">{about}</span>
    </div>
  );
});

const Folder = () => (
  <svg width={56} height={46} viewBox="0 0 56 46" aria-hidden="true">
    <path className="ds-finder__back" d="M5 8.5A4.5 4.5 0 0 1 9.5 4h10.2a4.5 4.5 0 0 1 3.3 1.45l1.7 1.85A3 3 0 0 0 26.9 8.25H46.5A4.5 4.5 0 0 1 51 12.75V20H5Z" />
    <path className="ds-finder__front" d="M5 17a4.5 4.5 0 0 1 4.5-4.5h37A4.5 4.5 0 0 1 51 17v20.5a4.5 4.5 0 0 1-4.5 4.5h-37A4.5 4.5 0 0 1 5 37.5Z" />
  </svg>
);

/** A sheet of paper. What is on it says what kind of step it was: braces for a tool, lines for a model, a mark for a person */
function Sheet({ span, small }: { span: Span; small?: boolean }) {
  const color = kindColor[span.kind];
  if (small) {
    return (
      <svg className="ds-finder__leaf" width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" style={{ color }} aria-hidden="true">
        <path d="M9.5 1.75h-4A2 2 0 0 0 3.5 3.75v8.5a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2v-7.5Zm0 0v2a1 1 0 0 0 1 1h2" />
      </svg>
    );
  }
  return (
    <>
      <svg width={40} height={46} viewBox="0 0 40 46" aria-hidden="true">
        <path className="ds-finder__sheet" d="M3 7a4.5 4.5 0 0 1 4.5-4.5h17.7a4.5 4.5 0 0 1 3.2 1.3l7.3 7.3a4.5 4.5 0 0 1 1.3 3.2V39a4.5 4.5 0 0 1-4.5 4.5h-25A4.5 4.5 0 0 1 3 39Z" />
        <path className="ds-finder__ear" d="M26 3v7.5A3.5 3.5 0 0 0 29.5 14H37" />
        {span.kind === "llm" && <path d="M11 22h18M11 27.5h18M11 33h11" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />}
        {span.kind === "tool" && <path d="M17 20.5c-2.5 0-3 1-3 2.7v1.6c0 1.5-.7 2.7-2.3 2.7 1.6 0 2.3 1.2 2.3 2.7v1.6c0 1.7.5 2.7 3 2.7M23 20.5c2.5 0 3 1 3 2.7v1.6c0 1.5.7 2.7 2.3 2.7-1.6 0-2.3 1.2-2.3 2.7v1.6c0 1.7-.5 2.7-3 2.7" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
      </svg>
      {span.kind === "human" && <AgentMark id="person" person />}
    </>
  );
}

/* ---------- Looking inside ---------- */

function Look({ item, now, place, count, onClose, onStep, onOpen, onRetry, busy, error }: { item?: FinderItem; now: number; place: number; count: number; onClose: () => void; onStep: (by: number) => void; onOpen: (x: FinderItem) => void; onRetry?: () => void; busy: boolean; error?: string }) {
  const kept = useRef(item);
  // Open from the start, the browser would put the focus into it and scroll the page there. Not before somebody is here
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  // Still there while it goes away
  if (item) kept.current = item;
  const x = kept.current;
  if (!x) return null;
  const facts: [string, string | false | undefined][] = [
    ["Kind", kindOf(x)], ["Role", x.kind === "folder" && x.agent?.role], ["Model", x.kind === "folder" ? x.agent?.model : x.span.model], ["Started", !!x.times.length && formatClock(x.times[0][0])],
    ["Took", !!x.times.length && !goesOn(x) && formatDuration(lasted(x, now))], ["Tokens", !!x.tokens && formatCount(x.tokens)], ["Cost", !!x.cost && formatCost(x.cost)], ["Holds", x.kind === "folder" && holdsWords(x)],
  ];
  return (
    <div className="ds-finder__over" inert={!here}><Dialog
      className="ds-finder__look" contained size="lg" open={!!item} onOpenChange={(o) => !o && onClose()} title={<span className="ds-finder__title">{x.name}{x.status !== "done" && <StatusTag status={x.status} />}</span>}
      footer={
        <>
          <span className="ds-finder__steps">
            <IconButton size="sm" icon={ArrowLeft01Icon} label="The one before" disabled={place <= 1} onClick={() => onStep(-1)} />
            <span>{place} of {count}</span>
            <IconButton size="sm" icon={ArrowRight01Icon} label="The next one" disabled={place >= count} onClick={() => onStep(1)} />
          </span>
          {x.kind === "folder" && <Button size="sm" onClick={() => { onClose(); onOpen(x); }}>Open</Button>}
          {onRetry && <Button size="sm" variant="secondary" loading={busy} onClick={onRetry}>Try again</Button>}
        </>
      }
    >
      <div className="ds-finder__inside" tabIndex={-1} data-autofocus="" role="group" aria-label={`Inside ${x.name}`}>
        {error && <p className="ds-finder__error" role="alert">{error}</p>}
        {x.kind === "folder" && x.task && <p>{x.task}</p>}
        {x.kind === "file" && x.span.error && <p className="ds-finder__error">{x.span.error}</p>}
        <dl>{facts.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {x.kind === "file" && (
          <>
            {x.span.detail && <p>{x.span.detail}</p>}
            {x.span.input !== undefined && <Payload wrap key={`${x.id}-in`} name="Sent" value={x.span.input} />}
            {x.span.output !== undefined && <Payload wrap key={`${x.id}-out`} name="Came back" value={x.span.output} />}
            {x.span.output === undefined && !x.span.error && <p className="ds-table__quiet">{goesOn(x) ? "Nothing has come back yet." : x.span.input === undefined ? "Nothing was recorded for this step." : "What came back wasn't recorded."}</p>}
          </>
        )}
      </div>
    </Dialog></div>
  );
}

const css = `
.ds-finder { position: relative; isolation: isolate; container-type: inline-size; min-width: 0; overflow: hidden; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-finder :is(h3, p, dl, dd) { margin: 0; }
.ds-finder > header { display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 40px; padding: 0 8px; border-bottom: 0.5px solid var(--ds-border); }
.ds-finder > header > h3:not([hidden]) { min-width: 0; padding-inline-start: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-finder__ways { display: flex; flex: none; }
.ds-finder .ds-finder__path { flex: 1; min-width: 0; }
.ds-finder__body { position: relative; }
.ds-finder__icons { position: relative; box-sizing: border-box; height: 100%; padding: 8px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-finder__grid { position: relative; min-height: 100%; border-radius: var(--ds-radius); outline: none; }
.ds-finder :is(.ds-finder__grid, .ds-finder__none, table):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-finder__icon { position: absolute; display: grid; grid-template-rows: 48px auto 16px; justify-items: center; align-content: start; row-gap: 3px; box-sizing: border-box; max-height: 120px; padding: 6px 4px; border-radius: var(--ds-radius); text-align: center; cursor: default; user-select: none; -webkit-user-select: none; outline: none; }
@media (hover: hover) { .ds-finder__icon:not([aria-selected="true"]):hover { background: var(--ds-subtle); } }
.ds-finder__icon[aria-selected="true"] { background: var(--ds-subtle-strong); }
.ds-finder__icon:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-finder .ds-finder__icon[data-held][aria-selected] { z-index: 2; background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); cursor: grabbing; }
.ds-finder__spot { position: absolute; box-sizing: border-box; height: 120px; border: 1px dashed var(--ds-wire); border-radius: var(--ds-radius); }
.ds-finder__pic { position: relative; display: grid; place-items: center; width: 56px; height: 48px; }
.ds-finder__pic > :not(.ds-finder__state) { grid-area: 1 / 1; }
.ds-finder__pic > .ds-mark { margin-top: 8px; }
.ds-finder__back { fill: var(--ds-subtle-strong); stroke: var(--ds-border-strong); }
.ds-finder__front, .ds-finder__sheet { fill: var(--ds-surface); stroke: var(--ds-wire); }
.ds-finder__ear { fill: none; stroke: var(--ds-wire); }
.ds-finder__state { position: absolute; bottom: -1px; inset-inline-end: -1px; padding: 1px; border-radius: 50%; background: var(--ds-surface); }
.ds-finder__name { display: grid; align-items: start; max-width: 100%; font-size: 12px; line-height: 16px; }
.ds-finder__name > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.ds-finder__about { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-finder__icon[data-status="failed"] > .ds-finder__about { color: var(--ds-danger); }
.ds-finder__icon[data-status="waiting"] > .ds-finder__about { color: var(--ds-warning); }
.ds-finder__icon[data-status="queued"] > .ds-finder__name { color: var(--ds-muted); }
.ds-finder__none { display: grid; place-content: center; height: 100%; min-height: 160px; outline: none; }
.ds-finder .ds-table { --cols: minmax(0, 1fr) 124px 72px 72px 76px; }
.ds-finder .ds-table__in { display: flex; flex-direction: column; min-height: 100%; }
.ds-finder .ds-table__in > table { flex: 1; outline: none; }
.ds-finder .ds-table tbody tr { cursor: default; user-select: none; -webkit-user-select: none; outline: none; }
.ds-finder .ds-table tbody tr:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-sm); }
.ds-finder .ds-table tr[data-quiet] { color: var(--ds-muted); }
.ds-finder tbody th[data-col="name"] { gap: 6px; padding-inline-start: calc(8px + var(--in)); }
.ds-finder tbody th[data-col="name"] > :is(button, i) { all: unset; flex: none; display: grid; place-items: center; width: 16px; height: 20px; border-radius: 4px; color: var(--ds-muted); cursor: pointer; }
.ds-finder tbody th[data-col="name"] > i { cursor: default; }
@media (hover: hover) { .ds-finder tbody th[data-col="name"] > button:hover { color: var(--ds-ink); background: var(--ds-subtle-strong); } }
.ds-finder__leaf { flex: none; }
.ds-finder [data-name] { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-finder [data-name][data-tool] { font: 400 12px/20px var(--ds-font-mono); }
.ds-finder .ds-table[data-narrow] { --cols: minmax(0, 1fr) auto auto; }
.ds-finder .ds-table[data-narrow] tr[data-index] { padding-inline: 8px 16px; }
.ds-finder .ds-table[data-narrow] tr[data-index] > [data-col="name"] { grid-area: 1 / 1 / 2 / 3; padding-inline-start: var(--in); }
.ds-finder .ds-table[data-narrow] tr[data-index] > [data-col="status"] { grid-area: 1 / 3; justify-content: flex-end; }
.ds-finder .ds-table[data-narrow] tr[data-index] > [data-col="time"] { grid-area: 2 / 1; justify-content: flex-start; padding-inline-start: calc(var(--in) + 44px); }
.ds-finder .ds-table[data-narrow] tr[data-index] > [data-col="tokens"] { display: none; }
.ds-finder .ds-table[data-narrow] tr[data-index] > [data-col="cost"] { grid-area: 2 / 2 / 3 / 4; }
.ds-finder .ds-table[data-narrow] [data-col="cost"] > .ds-table__quiet { display: none; }
.ds-finder .ds-table__foot { margin-top: 0; }
.ds-finder .ds-table__foot > p { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-finder .ds-table__foot > p[data-bad] { color: var(--ds-danger); }
.ds-finder .ds-table__foot > span { flex: none; white-space: nowrap; }
.ds-finder .ds-table__foot > span > span { margin-inline-start: 12px; }
.ds-finder__broken { padding: 12px; }
.ds-finder__ghosts { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); align-content: start; box-sizing: border-box; padding: 16px 8px; overflow: hidden; }
.ds-finder__ghosts > div { display: grid; justify-items: center; gap: 10px; height: 124px; align-content: start; }
.ds-finder__over { display: contents; }
.ds-finder__title { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
/* No ring: the window that has just opened over everything is where the focus is */
.ds-finder__inside { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; outline: none; }
.ds-finder__inside > p { overflow-wrap: anywhere; }
.ds-finder__inside > button { justify-self: start; }
.ds-finder__inside > .ds-finder__error { padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); font: 400 12px/18px var(--ds-font-mono); }
.ds-finder__inside > dl { display: flex; flex-wrap: wrap; gap: 4px 20px; }
.ds-finder__inside dl > div { display: flex; gap: 6px; min-width: 0; }
.ds-finder__inside dt { flex: none; color: var(--ds-muted); }
.ds-finder__inside dd { min-width: 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-finder__steps { display: flex; align-items: center; gap: 4px; margin-inline-end: auto; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
@container (max-width: 480px) { .ds-finder__path li:not([data-current]) [data-label] { max-width: 64px; } }
@media (forced-colors: active) { .ds-finder__icon[aria-selected="true"], .ds-finder tr[data-on] { outline: 1px solid Highlight; outline-offset: -1px; } }
`;
