"use client";

import { Add01Icon, ArrowTurnBackwardIcon, ArrowTurnForwardIcon, Delete02Icon, FilterHorizontalIcon, LayoutListIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import {
  Announce, BoardCard, BoardColumn, BoardColumns, BoardGrip, BoardVoice, ChartError, countDays, cx, DiagramHead, errorText, findMatch, keysTaken, localDay, Marked, plural, shortDay, Style, useBoard, useControllable, useGlide, useNow,
  type Board, type BoardPlace, type Day,
} from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { DatePicker } from "@/components/ui/date-picker-clean";
import { AlertDialog, Dialog } from "@/components/ui/dialog-clean";
import { DropdownMenu } from "@/components/ui/dropdown-menu-clean";
import { IconButton } from "@/components/ui/icon-button-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Select } from "@/components/ui/select-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { TextArea } from "@/components/ui/text-area-clean";
import { TextField } from "@/components/ui/text-field-clean";
import { ToggleGroup } from "@/components/ui/toggle-group-clean";

/*
 * Task Board – tasks in columns, in an order that two people can change at once.
 * Built for this kit from specs/blocks/task-board.md, on the board of delegate-board.
 *
 * What was hard is the order. A task doesn't know its number, only a key between its two neighbors, so a move changes
 * that one task and nobody else's move can undo it. Undo works the same way: it puts back one task, and only while it
 * still is as this person left it. The board draws your tasks plus what is still on its way, and nothing of its own.
 */

export type TaskPriority = "urgent" | "high" | "medium" | "low";
export type TaskItem = {
  id: string;
  title: string;
  /** The id of its column */
  column: string;
  /** Where it stands in its column. Made by rankBetween, and by spreadRanks for tasks that never had one */
  rank: string;
  /** What people call it: "CHK-14" */
  key?: string;
  description?: string | null;
  priority?: TaskPriority | null;
  labels?: string[] | null;
  /** The id of a person or an agent */
  assignee?: string | null;
  due?: Day | null;
  /** Quiet, at the end of its line: "2 of 5 steps" */
  note?: string;
};
export type TaskPatch = Partial<Omit<TaskItem, "id" | "key" | "note">>;
export type TaskColumn = { id: string; title: string; /** More than this is shown as too many. Nothing is refused */ limit?: number; /** Nothing in it is ever late */ done?: boolean };
export type TaskLabel = { id: string; label: string; /** A token of the palette: "var(--ds-teal)" */ color?: string };
export type TaskPerson = { id: string; name: string; avatar?: string; kind?: "person" | "agent"; color?: string };
export type TaskFilter = { query: string; labels: string[] };
export type NewTask = Pick<TaskItem, "title" | "column" | "rank">;

export type TaskBoardProps = {
  columns: TaskColumn[];
  /** In any order. Column, then `rank`, then `id` decide where each one is */
  tasks: TaskItem[];
  labels?: TaskLabel[];
  people?: TaskPerson[];
  /** Moves and edits, one task at a time. Return a promise and the card waits in its new place; a rejection puts it back and shows why. Without it the board can only be read */
  onChange?: (id: string, patch: TaskPatch) => void | Promise<unknown>;
  /** Shows "Add task". Return a promise and it is on the board while you save it */
  onAdd?: (task: NewTask) => void | Promise<unknown>;
  onDelete?: (id: string) => void | Promise<unknown>;
  /** The task whose panel is open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  filter?: TaskFilter;
  defaultFilter?: TaskFilter;
  onFilterChange?: (filter: TaskFilter) => void;
  /** One line per card */
  compact?: boolean;
  defaultCompact?: boolean;
  onCompactChange?: (compact: boolean) => void;
  /** More about a task at the end of its panel: comments, a run, a pull request */
  renderDetail?: (task: TaskItem) => ReactNode;
  title?: string;
  /** The board gets no higher than this and its columns scroll: 560, or "70dvh" */
  height?: number | string;
  /** Cards per column before "more" */
  max?: number;
  /** Epoch ms, for what is late */
  now?: number;
  loading?: boolean;
  /** Why there are no tasks to show, as a sentence */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- The order. All of this is `kernel?`, for every board that has one ---------- */

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Three digits are looked at together, so adding to one end 46,000 times costs three letters and not a thousand */
const WIDTH = 3;
const BLOCK = 36 ** WIDTH;
const blockAt = (key: string, i: number) => { let n = 0; for (let k = i; k < i + WIDTH; k++) n = n * 36 + Math.max(0, k < key.length ? DIGITS.indexOf(key[k]) : 0); return n; };
const written = (n: number) => { let s = ""; for (let k = 0, m = n; k < WIDTH; k++, m = Math.floor(m / 36)) s = DIGITS[m % 36] + s; return s; };

/**
 * A key that sorts between two others, as plain text. "" is the start of a column, null its end. There is always
 * room for one more: when two keys touch, the new one gets longer.
 */
// kernel?
export function rankBetween(a: string, b: string | null): string {
  let out = "";
  let end = b;
  for (let i = 0; ; i += WIDTH) {
    // Two keys that are the same leave no room. After the first one is as near as it gets
    if (end !== null && i >= Math.max(a.length, end.length)) end = null;
    const low = blockAt(a, i);
    const high = end === null ? BLOCK : blockAt(end, i);
    if (high - low > 1) {
      const mid = !a && b !== null ? high - 1 : a && b === null ? low + 1 : (low + high) >> 1;
      return (out + written(mid)).replace(/0+$/, "");
    }
    out += written(low);
    if (high !== low) end = null;
  }
}

/** Keys for a list that never had any, with room around each */
// kernel?
export function spreadRanks(count: number): string[] {
  const step = Math.floor(BLOCK / (count + 1));
  if (step > 0) return Array.from({ length: count }, (_, i) => written((i + 1) * step).replace(/0+$/, ""));
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(rankBetween(out[i - 1] ?? "", null));
  return out;
}

type Ranked = Pick<TaskItem, "id" | "column" | "rank">;
/** Plain text order, the same in every browser and every language. Two with one key stand in the order of their ids, everywhere */
export const byRank = (a: Pick<Ranked, "id" | "rank">, b: Pick<Ranked, "id" | "rank">) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export type TaskSpot = { column: string; /** The card it goes in front of, null for the end */ before: string | null };
/**
 * What has to change so that a task stands there. Almost always only itself. Where two people dropped cards in the
 * same gap at the same moment they share a key, and to get between those the later ones move on as well.
 */
// kernel?
export function placeTask(tasks: readonly Ranked[], id: string, { column, before }: TaskSpot): { id: string; patch: { column?: string; rank: string } }[] {
  const list = tasks.filter((t) => t.column === column && t.id !== id).sort(byRank);
  const found = before === null ? -1 : list.findIndex((t) => t.id === before);
  const at = found < 0 ? list.length : found;
  let rank = list[at - 1]?.rank ?? "";
  let end = at;
  while (end < list.length && list[end].rank <= rank) end++;
  const next = list[end]?.rank ?? null;
  return [{ id, patch: { column, rank: (rank = rankBetween(rank, next)) } }, ...list.slice(at, end).map((t) => ({ id: t.id, patch: { rank: (rank = rankBetween(rank, next)) } }))];
}

/** The card an arrow key goes to: up and down in its column, sideways to the same height in the next one that has any */
export function stepCard(lists: readonly (readonly string[])[], id: string, key: string): string | null {
  const at = lists.findIndex((l) => l.includes(id));
  if (at < 0) return null;
  const list = lists[at];
  const i = list.indexOf(id);
  if (key === "Home") return list[0];
  if (key === "End") return list[list.length - 1];
  if (key === "ArrowUp" || key === "ArrowDown") return list[i + (key === "ArrowUp" ? -1 : 1)] ?? null;
  const by = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  for (let c = at + by; by && c >= 0 && c < lists.length; c += by) if (lists[c].length) return lists[c][Math.min(i, lists[c].length - 1)];
  return null;
}

/* ---------- Changes on their way, and back again ---------- */

type Change = { id: string; patch: TaskPatch };
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Whether a task still is as a change left it. If not, somebody else was there since */
const stands = (tasks: readonly TaskItem[], changes: Change[]) => changes.every((c) => { const t = tasks.find((x) => x.id === c.id); return !!t && Object.entries(c.patch).every(([k, v]) => same(t[k as keyof TaskItem], v)); });
/** What the same fields were before */
const inverse = (tasks: readonly TaskItem[], changes: Change[]): Change[] => changes.map((c) => { const t = tasks.find((x) => x.id === c.id)!; return { id: c.id, patch: Object.fromEntries(Object.keys(c.patch).map((k) => [k, t[k as keyof TaskItem] ?? null])) as TaskPatch }; });

type Entry = { what: string; undo: Change[]; redo: Change[] };
/**
 * Sends changes and shows them at once. Two for the same task are sent one after the other. Undo is per task and not
 * per board: useUndo of the kernel empties its list as soon as somebody else changes anything, here it stays.
 */
// kernel?
function useChanges(given: readonly TaskItem[], onChange?: TaskBoardProps["onChange"]) {
  const [sent, setSent] = useState<{ n: number; change: Change }[]>([]);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [lists, setLists] = useState<{ past: Entry[]; future: Entry[] }>({ past: [], future: [] });
  const count = useRef(0);
  const last = useRef(new Map<string, Promise<unknown>>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => void (alive.current = false); }, []);
  const tasks = useMemo(() => (sent.length ? given.map((t) => sent.reduce((x, s) => (s.change.id === t.id ? { ...x, ...s.change.patch } as TaskItem : x), t)) : given), [given, sent]);

  async function send(change: Change): Promise<boolean> {
    const n = count.current++;
    const before = last.current.get(change.id);
    try {
      const answer = before ? before.then(() => onChange!(change.id, change.patch)) : onChange!(change.id, change.patch);
      if (answer && typeof answer.then === "function") {
        const over = answer.then(() => {}, () => {});
        last.current.set(change.id, over);
        void over.then(() => { if (last.current.get(change.id) === over) last.current.delete(change.id); });
        setSent((s) => [...s, { n, change }]);
        await answer;
      }
      return true;
    } catch (e) {
      if (alive.current) setError({ id: change.id, text: errorText(e, "That didn't work. It is back as it was.") });
      return false;
    } finally {
      if (alive.current) setSent((s) => (s.some((x) => x.n === n) ? s.filter((x) => x.n !== n) : s));
    }
  }
  const sendAll = (changes: Change[], entry: Entry) => {
    setError(null);
    void Promise.all(changes.map(send)).then((ok) => {
      // There is nothing to take back of what never happened
      if (ok.includes(false) && alive.current) setLists((l) => ({ past: l.past.filter((x) => x !== entry), future: l.future.filter((x) => x !== entry) }));
    });
  };
  const go = (which: "undo" | "redo") => {
    const from = which === "undo" ? "past" : "future";
    const entry = lists[from].at(-1);
    if (!entry) return "";
    const holds = stands(tasks, which === "undo" ? entry.redo : entry.undo);
    setLists((l) => ({ past: l.past.filter((x) => x !== entry), future: l.future.filter((x) => x !== entry), ...(holds && (which === "undo" ? { future: [...l.future, entry] } : { past: [...l.past, entry] })) }));
    if (!holds) return `Can't take back: ${entry.what}. Somebody else has changed it since`;
    sendAll(entry[which], entry);
    return `${which === "undo" ? "Undone" : "Done again"}: ${entry.what}`;
  };
  return {
    tasks, error, clearError: () => setError(null),
    waiting: (id: string) => sent.some((s) => s.change.id === id),
    commit: (changes: Change[], what: string) => {
      const entry: Entry = { what, undo: inverse(tasks, changes), redo: changes };
      setLists((l) => ({ past: [...l.past, entry].slice(-100), future: [] }));
      sendAll(changes, entry);
    },
    undo: () => go("undo"), redo: () => go("redo"),
    undoes: lists.past.at(-1)?.what, redoes: lists.future.at(-1)?.what,
  };
}

/* ---------- useBoard, with a place in the column ---------- */

type Lift = { id: string; left: number; top: number; width: number; height: number };
const EDGE = 40;
/**
 * The kernel's board knows columns. This adds the gap between two cards: under the pointer, or chosen with the arrow
 * keys. The card in the air is taken out of its column, which scrolls and would cut it off, and leaves a hole there,
 * so nothing moves under the pointer.
 */
// kernel?
function useOrder({ root, columns, cards, lists, onPlace }: { root: RefObject<HTMLElement | null>; columns: BoardPlace[]; cards: { id: string; title: string; column: string }[]; /** The ids that are drawn, column by column */ lists: Map<string, string[]>; onPlace?: (id: string, spot: TaskSpot) => void }) {
  const base = useBoard({ root, columns, cards, onMove: onPlace && (() => {}), fallback: () => root.current?.closest("section")?.querySelector<HTMLElement>("h3") });
  const [spot, setSpot] = useState<TaskSpot | null>(null);
  const [lift, setLift] = useState<Lift | null>(null);
  const [said, setSaid] = useState("");
  const held = base.held;
  if (!held && (spot || lift)) { setSpot(null); setLift(null); }

  const others = (column: string, id: string) => (lists.get(column) ?? []).filter((x) => x !== id);
  const home = (id: string): TaskSpot => { const column = base.columnOf(id)!; const list = lists.get(column) ?? []; return { column, before: list[list.indexOf(id) + 1] ?? null }; };
  const stays = (id: string, s: TaskSpot) => { const h = home(id); return s.column === h.column && s.before === h.before; };
  const inWords = (id: string, s: TaskSpot) => { const list = others(s.column, id); return `${base.placeOf(s.column)}, ${s.before === null ? list.length + 1 : list.indexOf(s.before) + 1} of ${list.length + 1}`; };
  const cardAt = (id: string) => root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);

  const place = (id: string, s: TaskSpot) => {
    setSaid(`${base.titleOf(id)} moved to ${inWords(id, s)}`);
    onPlace?.(id, s);
  };
  const putBack = () => {
    if (held) setSaid(`${base.titleOf(held.id)} is back in ${base.placeOf(held.from)}`);
    base.putBack();
  };
  const board: Board = {
    ...base, said, putBack,
    pick(id, by) {
      base.pick(id, by);
      if (!base.movable) return;
      setSpot(by === "keys" ? home(id) : null);
      const box = by === "pointer" && cardAt(id)?.getBoundingClientRect();
      if (box) setLift({ id, left: box.left, top: box.top, width: box.width, height: box.height });
      if (by === "keys") setSaid(`${base.titleOf(id)} picked up in ${inWords(id, home(id))}. The arrow keys choose a place, Space drops it, Escape puts it back.`);
    },
    drag(id, at) {
      base.drag(id, at);
      const over = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>("[data-column]");
      if (!over || !root.current?.contains(over)) return setSpot(null);
      const column = over.dataset.column!;
      const cardsIn = [...over.querySelectorAll<HTMLElement>("[data-card]")].filter((el) => el.dataset.card !== id);
      const next = cardsIn.find((el) => { const r = el.getBoundingClientRect(); return at.y < r.top + r.height / 2; });
      setSpot({ column, before: next?.dataset.card ?? null });
      // At an edge it scrolls on, as long as the pointer moves
      const list = over.querySelector<HTMLElement>("[data-scroll]");
      const nudge = (from: number, to: number, x: number) => (x < from + EDGE ? -14 : x > to - EDGE ? 14 : 0);
      if (list) { const r = list.getBoundingClientRect(); list.scrollTop += nudge(r.top, r.bottom, at.y); }
      const wide = root.current.parentElement!;
      const r = wide.getBoundingClientRect();
      if (wide.scrollWidth > wide.clientWidth) wide.scrollLeft += nudge(r.left, r.right, at.x);
    },
    drop() {
      if (!held) return;
      if (!spot || stays(held.id, spot)) return putBack();
      base.putBack();
      place(held.id, spot);
    },
    // From the list of places on the grip: to its end
    move: async (id, column) => place(id, { column, before: null }),
  };

  /** Takes the arrow keys while a card is picked up. The board of the kernel would only go from column to column */
  const onKeyDownCapture = (e: KeyboardEvent) => {
    if (held?.by !== "keys" || !spot || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = others(spot.column, held.id);
    const at = spot.before === null ? list.length : list.indexOf(spot.before);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const up = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: list.length }[e.key];
    const side = { ArrowLeft: -rtl, ArrowRight: rtl }[e.key];
    if (up === undefined && side === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    let next = spot;
    if (up !== undefined) next = { column: spot.column, before: list[Math.max(0, up)] ?? null };
    else {
      const to = columns[columns.findIndex((c) => c.id === spot.column) + side!];
      if (to) next = { column: to.id, before: others(to.id, held.id)[at] ?? null };
    }
    setSpot(next);
    setSaid(`${inWords(held.id, next)}${stays(held.id, next) ? ", where it is now" : ""}`);
  };

  // Where the choice is has to be in sight, and a page with a transform around the board moves what is fixed in it
  useLayoutEffect(() => {
    if (held?.by === "keys" && spot) (spot.before ? cardAt(spot.before) : root.current?.querySelector(`[data-column="${CSS.escape(spot.column)}"] [data-end]`))?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [held?.by, spot?.column, spot?.before]);
  const lifted = lift?.id;
  useLayoutEffect(() => {
    const now = lifted !== undefined && cardAt(lifted)?.getBoundingClientRect();
    if (!now || !lift || !held) return;
    const [x, y] = [now.left - held.dx - lift.left, now.top - held.dy - lift.top];
    if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) setLift({ ...lift, left: lift.left - x, top: lift.top - y });
  }, [lifted]);

  const target = held && spot && !stays(held.id, spot) ? spot : null;
  return { board: { ...board, target: target && target.column !== held!.from ? target.column : null }, target, lift: held?.by === "pointer" ? lift : null, onKeyDownCapture };
}

/* ---------- The block ---------- */

const NOTHING: TaskFilter = { query: "", labels: [] };
const PRIORITY: Record<TaskPriority, { label: string; bars: number }> = { urgent: { label: "Urgent", bars: 4 }, high: { label: "High", bars: 3 }, medium: { label: "Medium", bars: 2 }, low: { label: "Low", bars: 1 } };
const icon = (i: typeof Add01Icon) => <HugeiconsIcon icon={i} size={14} strokeWidth={1.8} />;

/** Every word has to be somewhere: in its name, its key or who has it. Of the labels one is enough */
export function matchesTask(task: TaskItem, { query, labels }: TaskFilter, nameOf: (id: string) => string | undefined): boolean {
  const text = [task.title, task.key, task.assignee && nameOf(task.assignee)].filter(Boolean).join("\n");
  return (!labels.length || !!task.labels?.some((l) => labels.includes(l))) && query.trim().split(/\s+/).filter(Boolean).every((w) => findMatch(text, w));
}

/** "2 days late", "Due today", "Due Jan 4" */
export function dueInWords(due: Day, today: Day, done?: boolean): { text: string; late: boolean } {
  const days = due < today ? 1 - countDays({ start: due, end: today }) : countDays({ start: today, end: due }) - 1;
  if (days < 0 && !done) return { text: `${plural(-days, "day")} late`, late: true };
  return { text: days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due ${shortDay(due)}`, late: false };
}

export function TaskBoard({
  columns, tasks: given, labels = [], people = [], onChange, onAdd, onDelete, open: openProp, defaultOpen = null, onOpenChange, filter: filterProp, defaultFilter = NOTHING, onFilterChange, compact: compactProp, defaultCompact = false, onCompactChange,
  renderDetail, title = "Tasks", height = 560, max = 50, now: nowProp, loading, error, onRetry, className,
}: TaskBoardProps) {
  const section = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const today = localDay(useNow(true, 60_000, nowProp));
  const [open, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [filter, setFilter] = useControllable(filterProp, defaultFilter, onFilterChange);
  const [compact, setCompact] = useControllable(compactProp, defaultCompact, onCompactChange);
  const [all, setAll] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  /** The card that gets the focus once the question about deleting is gone */
  const next = useRef<string | null>(null);
  const [said, setSaid] = useState("");
  const changes = useChanges(given, onChange);
  const { tasks } = changes;

  const personOf = (id?: string | null) => people.find((p) => p.id === id);
  const filtered = !!filter.query.trim() || filter.labels.length > 0;
  const inColumn = useMemo(() => new Map(columns.map((c) => [c.id, tasks.filter((t) => t.column === c.id).sort(byRank)])), [columns, tasks]);
  const found = new Map(columns.map((c) => [c.id, inColumn.get(c.id)!.filter((t) => !filtered || matchesTask(t, filter, (id) => personOf(id)?.name))]));
  const shown = new Map(columns.map((c) => [c.id, found.get(c.id)!.slice(0, all[c.id] ?? max)]));
  const lists = new Map(columns.map((c) => [c.id, shown.get(c.id)!.map((t) => t.id)]));
  const hits = [...found.values()].reduce((n, l) => n + l.length, 0);
  const total = [...inColumn.values()].reduce((n, l) => n + l.length, 0);

  const { board, target, lift, onKeyDownCapture } = useOrder({
    root, columns, lists, cards: tasks.map((t) => ({ id: t.id, title: t.title, column: t.column })),
    onPlace: onChange && ((id, spot) => {
      // The end of what is shown isn't the end of the column when the filter or "more" hides some of it
      const full = inColumn.get(spot.column)!.filter((t) => t.id !== id);
      const last = shown.get(spot.column)!.filter((t) => t.id !== id).at(-1);
      const before = spot.before ?? (last ? full[full.findIndex((t) => t.id === last.id) + 1]?.id : full[0]?.id) ?? null;
      changes.commit(placeTask(tasks, id, { column: spot.column, before }), `move ${board.titleOf(id)}`);
    }),
  });
  const live: Board = { ...board, error: changes.error, clearError: changes.clearError, moving: changes.waiting };
  // useGlide remembers where cards were when the board was last drawn. A column that scrolled since would seem to have moved
  const scrolled = useRef(false);
  useGlide(root, { enabled: board.held?.by !== "pointer" && !scrolled.current });

  // One card is the tab stop, with its grip behind it. BoardGrip takes no tabIndex, so it is set on the button
  const ids = [...lists.values()];
  const here = current !== null && ids.some((l) => l.includes(current)) ? current : (ids.find((l) => l.length)?.[0] ?? null);
  useLayoutEffect(() => {
    scrolled.current = false;
    for (const el of root.current?.querySelectorAll<HTMLElement>('[data-part="grip"]') ?? []) el.tabIndex = el.closest<HTMLElement>("[data-card]")?.dataset.card === here ? 0 : -1;
  });
  const focusCard = (id: string | null) => {
    const el = id === null ? null : root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"] [data-part="open"]`);
    (el ?? heading.current)?.focus();
  };

  /** Undo or Redo at the end of its list is switched off and can't keep the focus */
  const pressed = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (pressed.current?.disabled) (section.current?.querySelector<HTMLElement>(".ds-tboard__back button:not(:disabled)") ?? heading.current)?.focus();
    pressed.current = null;
  });
  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || keysTaken(e.nativeEvent, section.current)) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      setSaid(e.shiftKey ? changes.redo() : changes.undo());
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "/") {
      e.preventDefault();
      section.current?.querySelector<HTMLElement>("input[type=search]")?.focus();
      return;
    }
    const at = (e.target as Element).closest<HTMLElement>('[data-part="open"]')?.closest<HTMLElement>("[data-card]")?.dataset.card;
    if (at === undefined) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const to = stepCard(ids, at, rtl ? ({ ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" }[e.key] ?? e.key) : e.key);
    if (/^(Arrow|Home|End)/.test(e.key)) e.preventDefault();
    if (to !== null) focusCard(to);
  }

  const opened = tasks.find((t) => t.id === open);
  // The panel fades out with what it showed
  const [last, setLast] = useState(opened);
  if (opened && opened !== last) setLast(opened);
  const about = opened ?? last;
  const edit = (id: string, patch: TaskPatch, what: string) => changes.commit([{ id, patch }], what);
  const toColumn = (id: string, column: string) => board.move(id, column);

  // On a phone one column and the edge of the next. The kernel's board would put them under each other
  const tracks = `repeat(${columns.length}, minmax(min(224px, 82cqw), 1fr))`;
  const summary = loading || error ? "" : filtered ? `${hits} of ${plural(total, "task")}` : total ? plural(total, "task") : "";
  const chosen = labels.filter((l) => filter.labels.includes(l.id));
  const setLabels = (next: string[]) => setFilter({ ...filter, labels: next });

  return (
    <section ref={section} className={cx("ds-tboard", className)} aria-label={title} aria-busy={loading || undefined} data-compact={compact || undefined} onKeyDownCapture={onKeyDownCapture} onKeyDown={onKeyDown} style={{ "--high": typeof height === "number" ? `${height}px` : height } as CSSProperties}>
      <Style name="task-board">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={summary}>
        {onChange && (
          <span className="ds-tboard__back">
            <IconButton size="sm" icon={ArrowTurnBackwardIcon} label={changes.undoes ? `Undo: ${changes.undoes}` : "Undo"} disabled={!changes.undoes} onClick={(e) => { pressed.current = e.currentTarget; setSaid(changes.undo()); }} />
            <IconButton size="sm" icon={ArrowTurnForwardIcon} label={changes.redoes ? `Redo: ${changes.redoes}` : "Redo"} disabled={!changes.redoes} onClick={(e) => { pressed.current = e.currentTarget; setSaid(changes.redo()); }} />
          </span>
        )}
        {(total > 0 || loading) && <IconButton size="sm" icon={LayoutListIcon} label="Compact cards" pressed={compact} onClick={() => setCompact(!compact)} />}
      </DiagramHead>
      {!error && (total > 0 || filtered || loading) && (
        <div className="ds-tboard__tools" role="search">
          <TextField size="sm" type="search" className="ds-tboard__search" aria-label="Search tasks" placeholder="Search" autoComplete="off" prefix={icon(Search01Icon)} value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape" && filter.query) { e.preventDefault(); setFilter({ ...filter, query: "" }); } }} />
          {labels.length > 0 && (
            <DropdownMenu
              title="Labels" align="end" items={labels.map((l) => ({ label: l.label, icon: <Dot color={l.color} />, type: "checkbox", checked: filter.labels.includes(l.id), keepOpen: true, onSelect: () => setLabels(filter.labels.includes(l.id) ? filter.labels.filter((x) => x !== l.id) : [...filter.labels, l.id]) }))}
              trigger={({ triggerProps }) => <Button {...triggerProps} size="sm" variant="secondary" icon={icon(FilterHorizontalIcon)} aria-label={chosen.length ? `Labels, ${chosen.map((l) => l.label).join(", ")}` : "Labels"}>{chosen.length ? (chosen.length > 1 ? `${chosen.length} labels` : chosen[0].label) : "Labels"}</Button>}
            />
          )}
          {filtered && <Button size="sm" variant="ghost" onClick={() => { setFilter(NOTHING); section.current?.querySelector<HTMLElement>("input[type=search]")?.focus(); }}>Show all</Button>}
        </div>
      )}
      {error ? <ChartError text={error} onRetry={onRetry} /> : (
        <BoardColumns ref={root} template={tracks} style={{ "--tracks": tracks } as CSSProperties}>
          {columns.map((c) => {
            const list = shown.get(c.id)!;
            const size = inColumn.get(c.id)!.length;
            const after = size + (board.target === c.id ? 1 : board.target !== null && board.held?.from === c.id ? -1 : 0);
            const over = !!c.limit && after > c.limit;
            const rest = found.get(c.id)!.length - list.length;
            const line = target?.column === c.id ? target.before : undefined;
            const end = list.filter((t) => t.id !== board.held?.id).at(-1)?.id;
            return (
              <BoardColumn
                key={c.id} board={board} id={c.id} title={c.title} className="ds-tboard__column"
                count={loading ? undefined : <span data-over={over || undefined} data-changes={after !== size || undefined} title={over ? `At most ${c.limit}` : undefined}>{c.limit ? `${after} of ${c.limit}${over ? ", too many" : ""}` : after}</span>}
              >
                {loading ? <Bones /> : (
                  <div className="ds-tboard__list" data-scroll="" role="list" aria-label={c.title} onScroll={() => { scrolled.current = true; }}>
                    {list.flatMap((t) => {
                      const up = lift?.id === t.id;
                      return [
                        up && <div key="hole" className="ds-tboard__hole" style={{ height: lift.height }} aria-hidden="true" />,
                        <BoardCard
                          key={t.id} board={live} id={t.id} role="listitem" className="ds-tboard__card" data-line={line === t.id ? "before" : line === null && t.id === end ? "after" : undefined} data-end={t.id === end ? "" : undefined}
                          style={up ? { position: "fixed", left: lift.left, top: lift.top, width: lift.width, zIndex: 6 } : undefined}
                        >
                          <Face task={t} compact={compact} board={live} query={filter.query} today={today} done={c.done} labels={labels} person={personOf(t.assignee)} stop={t.id === here} onOpen={() => { setCurrent(t.id); setOpen(t.id); }} onFocus={() => setCurrent(t.id)} />
                        </BoardCard>,
                      ];
                    })}
                    {!list.length && <p className="ds-tboard__none" data-end="" data-line={line === null || undefined}>{filtered && size ? `None of its ${plural(size, "task")}` : !total && c === columns[0] ? (onAdd ? "No tasks yet. Add the first one here." : "No tasks yet. They show up here.") : "Nothing here"}</p>}
                    {rest > 0 && <Button size="sm" variant="ghost" className="ds-tboard__more" onClick={() => setAll({ ...all, [c.id]: list.length + max })}>{rest} more</Button>}
                  </div>
                )}
                {onAdd && !loading && <QuickAdd column={c} tasks={tasks} onAdd={onAdd} hides={filtered ? (t) => !matchesTask({ id: "", ...t }, filter, () => undefined) : undefined} />}
              </BoardColumn>
            );
          })}
        </BoardColumns>
      )}
      <Dialog
        open={!!opened} onOpenChange={(o) => !o && setOpen(null)} size="md" className="ds-tboard__panel" title={onChange ? (about?.key ?? "Task") : (about?.title ?? "Task")} description={onChange ? undefined : about?.key}
        footer={onDelete && about && <Button size="sm" variant="ghost" icon={icon(Delete02Icon)} onClick={() => { next.current = about.id; setOpen(null); setAsking(about.id); }}>Delete</Button>}
      >
        {about && (
          <>
            <Gone then={() => { if (document.activeElement === document.body) focusCard(about.id); }} />
            {onChange ? <Panel key={about.id} task={about} columns={columns} labels={labels} people={people} today={today} onEdit={(patch, what) => edit(about.id, patch, what)} onColumn={(c) => void toColumn(about.id, c)} error={changes.error?.id === about.id ? changes.error.text : undefined} />
              : <Facts task={about} columns={columns} labels={labels} person={personOf(about.assignee)} today={today} />}
            {renderDetail?.(about)}
          </>
        )}
      </Dialog>
      <Remove task={tasks.find((t) => t.id === asking)} onClose={() => setAsking(null)} onGone={() => { if (document.activeElement === document.body) focusCard(next.current); }} onDelete={async (id) => {
        const list = ids.find((l) => l.includes(id)) ?? [];
        const name = board.titleOf(id);
        await onDelete!(id);
        next.current = list[list.indexOf(id) + 1] ?? list[list.indexOf(id) - 1] ?? null;
        setAsking(null);
        setSaid(`${name} is deleted`);
      }} />
      <BoardVoice board={board} />
      <Announce wait={300}>{said}</Announce>
      <Announce>{filtered ? `${plural(hits, "task")} found` : ""}</Announce>
    </section>
  );
}

const Dot = ({ color = "var(--ds-slate)" }: { color?: string }) => <i className="ds-tboard__dot" style={{ background: color }} />;

/** Bars like those of a signal. Four of them are urgent */
const Priority = ({ is }: { is: TaskPriority }) => (
  <svg className="ds-tboard__prio" data-urgent={is === "urgent" || undefined} width={14} height={14} viewBox="0 0 14 14" role="img" aria-label={`${PRIORITY[is].label} priority`}>
    <title>{`${PRIORITY[is].label} priority`}</title>
    {[0, 1, 2, 3].map((i) => <rect key={i} x={1 + i * 3.2} y={9 - i * 2.4} width={2.2} height={3 + i * 2.4} rx={0.8} opacity={i < PRIORITY[is].bars ? 1 : 0.25} />)}
  </svg>
);

function Face({ task: t, compact, board, query, today, done, labels, person, stop, onOpen, onFocus }: { task: TaskItem; compact: boolean; board: Board; query: string; today: Day; done?: boolean; labels: TaskLabel[]; person?: TaskPerson; stop: boolean; onOpen: () => void; onFocus: () => void }) {
  const due = t.due ? dueInWords(t.due, today, done) : null;
  const own = labels.filter((l) => t.labels?.includes(l.id));
  const who = person && <Avatar size={20} name={person.name} src={person.avatar} kind={person.kind} seed={person.id} color={person.color} title={person.name} />;
  return (
    <div className="ds-tboard__row" onFocus={onFocus}>
      <BoardGrip board={board} id={t.id} />
      <div className="ds-tboard__text">
        {/* Not a button element: the board lets the mouse drag a card by everything but its buttons */}
        <span role="button" tabIndex={stop ? 0 : -1} data-part="open" aria-haspopup="dialog" className="ds-tboard__name" title={t.title} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}><Marked text={t.title} query={query} /></span>
        {!compact && (t.key || due || t.note || t.priority) && (
          <span className="ds-tboard__line">
            {t.priority && <Priority is={t.priority} />}{t.key && <span>{t.key}</span>}{due && <span data-late={due.late || undefined}>{due.text}</span>}{t.note && <span>{t.note}</span>}
          </span>
        )}
        {!compact && own.length > 0 && <span className="ds-tboard__labels">{own.slice(0, 2).map((l) => <Badge key={l.id} icon={<Dot color={l.color} />} title={l.label}>{l.label}</Badge>)}{own.length > 2 && <Badge title={own.slice(2).map((l) => l.label).join(", ")}>+{own.length - 2}</Badge>}</span>}
      </div>
      {compact && t.priority && <Priority is={t.priority} />}
      {who}
    </div>
  );
}

const Bones = () => <Loading className="ds-tboard__list" label="Loading the tasks">{[72, 54, 64].map((w) => <div key={w} className="ds-bcard ds-tboard__bone"><Skeleton width={`${w}%`} height={10} /><Skeleton width="38%" height={8} /></div>)}</Loading>;

/** Stays open for the next one. What is being saved is on the board already, and a title that wasn't comes back */
function QuickAdd({ column, tasks, onAdd, hides }: { column: TaskColumn; tasks: readonly TaskItem[]; onAdd: NonNullable<TaskBoardProps["onAdd"]>; /** Whether the filter would hide it */ hides?: (task: NewTask) => boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [saving, setSaving] = useState<(NewTask & { n: number })[]>([]);
  const count = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wants = useRef<"field" | "button" | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => void (alive.current = false); }, []);
  useLayoutEffect(() => {
    if (wants.current === "field") field.current?.focus();
    if (wants.current === "button") button.current?.focus();
    wants.current = null;
  });
  // Whoever adds one after the other sees where they went
  const size = tasks.filter((t) => t.column === column.id).length;
  const was = useRef(size);
  useLayoutEffect(() => {
    const list = size > was.current && open ? field.current?.closest("[data-column]")?.querySelector("[data-scroll]") : null;
    if (list) list.scrollTop = list.scrollHeight;
    was.current = size;
  }, [size, open]);
  const close = () => { wants.current = "button"; setOpen(false); setDraft(""); setError(""); setHint(""); };
  async function add() {
    const title = draft.trim();
    if (!title) return;
    const here = [...tasks.filter((t) => t.column === column.id), ...saving.map((s) => ({ ...s, id: `new ${s.n}` }))].sort(byRank);
    const task: NewTask = { title, column: column.id, rank: rankBetween(here.at(-1)?.rank ?? "", null) };
    const n = count.current++;
    setDraft("");
    setError("");
    setHint(hides?.(task) ? `“${title}” is added. The filter hides it.` : "");
    try {
      const answer = onAdd(task);
      if (!answer || typeof answer.then !== "function") return;
      setSaving((s) => [...s, { ...task, n }]);
      await answer;
    } catch (e) {
      if (!alive.current) return;
      setHint("");
      setDraft((d) => d || title);
      setError(`“${title}” wasn't added. ${errorText(e, "Try again.")}`);
      setOpen(true);
    } finally {
      if (alive.current) setSaving((s) => s.filter((x) => x.n !== n));
    }
  }
  return (
    <div className="ds-tboard__add">
      {saving.map((s) => <div key={s.n} className="ds-bcard ds-tboard__soon" title={s.title}><span>{s.title}</span><span>Adding</span></div>)}
      {open ? (
        <TextField
          ref={field} size="sm" aria-label={`New task in ${column.title}`} placeholder="What needs doing?" autoComplete="off" enterKeyHint="enter" value={draft} error={error || undefined} hint={hint || undefined}
          onChange={(e) => { setDraft(e.target.value); setError(""); }} onBlur={() => { if (!draft.trim() && !error) setOpen(false); }}
          onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Enter") { e.preventDefault(); void add(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}
        />
      ) : <Button ref={button} size="sm" variant="ghost" icon={icon(Add01Icon)} aria-label={`Add task to ${column.title}`} onClick={() => { wants.current = "field"; setOpen(true); }}>Add task</Button>}
    </div>
  );
}

/** Calls once its dialog has left the page. That is when the browser has given the focus back, or lost it with a card that moved */
function Gone({ then }: { then: () => void }) {
  const latest = useRef(then);
  latest.current = then;
  useEffect(() => () => latest.current(), []);
  return null;
}

/** A text that is saved when the field is left, or its panel closed. Somebody else's change shows while nobody types */
function useDraft(value: string, save: (text: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef({ draft, value, save });
  latest.current = { draft, value, save };
  const done = () => {
    const { draft: d, value: v, save: s } = latest.current;
    if (d === null) return;
    latest.current.draft = null;
    setDraft(null);
    if (d.trim() !== v) s(d.trim());
  };
  useEffect(() => () => { const { draft: d, value: v, save: s } = latest.current; if (d !== null && d.trim() !== v) s(d.trim()); }, []);
  return { value: draft ?? value, onChange: (e: { target: { value: string } }) => setDraft(e.target.value), onBlur: done, done };
}

function Panel({ task: t, columns, labels, people, today, onEdit, onColumn, error }: { task: TaskItem; columns: TaskColumn[]; labels: TaskLabel[]; people: TaskPerson[]; today: Day; onEdit: (patch: TaskPatch, what: string) => void; onColumn: (id: string) => void; error?: string }) {
  // An empty title is no title: the old one comes back
  const name = useDraft(t.title, (title) => title && onEdit({ title }, `rename ${t.title}`));
  const text = useDraft(t.description ?? "", (description) => onEdit({ description: description || null }, `edit the description of ${t.title}`));
  const due = t.due ? dueInWords(t.due, today, columns.find((c) => c.id === t.column)?.done) : null;
  const date = (d: Day) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)));
  return (
    <div className="ds-tboard__form">
      <TextField label="Title" value={name.value} onChange={name.onChange} onBlur={name.onBlur} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); name.done(); } }} />
      <TextArea label="Description" minRows={2} maxRows={8} value={text.value} onChange={text.onChange} onBlur={text.onBlur} />
      {columns.length > 4 ? <Select label="Status" value={t.column} options={columns.map((c) => ({ value: c.id, label: c.title }))} onChange={onColumn} />
        : <Part label="Status"><SegmentedControl aria-label="Status" value={t.column} options={columns.map((c) => ({ value: c.id, label: c.title }))} onChange={onColumn} /></Part>}
      <Part label="Priority"><SegmentedControl<TaskPriority | "none"> aria-label="Priority" value={t.priority ?? "none"} options={[{ value: "none", label: "None" }, ...(["low", "medium", "high", "urgent"] as const).map((p) => ({ value: p, label: PRIORITY[p].label }))]} onChange={(p) => onEdit({ priority: p === "none" ? null : p }, `change the priority of ${t.title}`)} /></Part>
      {labels.length > 0 && <Part label="Labels"><ToggleGroup aria-label="Labels" items={labels.map((l) => ({ value: l.id, label: l.label, icon: <Dot color={l.color} /> }))} value={t.labels ?? []} onChange={(next) => onEdit({ labels: next }, `change the labels of ${t.title}`)} /></Part>}
      <div className="ds-tboard__pair">
        {people.length > 0 && <Select label="Who" value={t.assignee ?? ""} options={[{ value: "", label: "Nobody" }, ...people.map((p) => ({ value: p.id, label: p.name, icon: <Avatar size={20} name={p.name} src={p.avatar} kind={p.kind} seed={p.id} color={p.color} /> }))]} onChange={(id) => onEdit({ assignee: id || null }, `change who has ${t.title}`)} />}
        <div>
          <DatePicker label="Due" placeholder="No date" locale="en-US" value={t.due ? date(t.due) : null} today={date(today)} hint={due?.late ? due.text : undefined} onChange={(d) => onEdit({ due: localDay(d.getTime()) }, `change the date of ${t.title}`)} />
          {t.due && <Button size="sm" variant="ghost" className="ds-tboard__nodate" onClick={(e) => { (e.currentTarget.parentElement?.querySelector("button") as HTMLElement | null)?.focus(); onEdit({ due: null }, `remove the date of ${t.title}`); }}>Remove the date</Button>}
        </div>
      </div>
      {error && <p className="ds-tboard__error" role="alert">{error}</p>}
    </div>
  );
}
const Part = ({ label, children }: { label: string; children: ReactNode }) => <div className="ds-tboard__part"><span aria-hidden="true">{label}</span>{children}</div>;

/** The same, only to read */
function Facts({ task: t, columns, labels, person, today }: { task: TaskItem; columns: TaskColumn[]; labels: TaskLabel[]; person?: TaskPerson; today: Day }) {
  const column = columns.find((c) => c.id === t.column);
  const rows: [string, ReactNode][] = [
    ["Status", column?.title], ["Priority", t.priority && PRIORITY[t.priority].label], ["Labels", labels.filter((l) => t.labels?.includes(l.id)).map((l) => l.label).join(", ")],
    ["Who", person?.name ?? "Nobody"], ["Date", t.due && dueInWords(t.due, today, column?.done).text],
  ];
  return <div className="ds-tboard__form">{t.description && <p>{t.description}</p>}<dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>;
}

function Remove({ task, onClose, onGone, onDelete }: { task?: TaskItem; onClose: () => void; onGone: () => void; onDelete: (id: string) => Promise<void> }) {
  const [error, setError] = useState("");
  const [last, setLast] = useState(task);
  if (task && task !== last) setLast(task);
  return (
    <AlertDialog
      open={!!task} onOpenChange={(o) => { if (!o) { setError(""); onClose(); } }} title="Delete this task?" description={`“${last?.title ?? ""}” is gone for everybody. It can't be taken back.`} confirmLabel="Delete" cancelLabel="Keep it" danger
      onConfirm={() => { setError(""); return onDelete(task!.id).catch((e) => { setError(errorText(e, "It wasn't deleted. Try again.")); throw e; }); }}
    >
      <Gone then={onGone} />
      {error && <p className="ds-tboard__error" role="alert">{error}</p>}
    </AlertDialog>
  );
}

const css = `
.ds-tboard { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-tboard .ds-diagram__end { align-self: center; gap: 4px; }
.ds-tboard__back { display: flex; gap: 2px; }
.ds-tboard__tools { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.ds-tboard .ds-tboard__search { flex: 0 1 220px; min-width: 0; }
.ds-tboard__dot { flex: none; display: block; width: 8px; height: 8px; margin: auto; border-radius: 50%; }
/* The board scrolls sideways and its columns up and down, the page does neither. The room around it is for light and shadows */
.ds-tboard .ds-columns { margin: -6px; padding: 6px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin; }
.ds-tboard .ds-columns__in { grid-template-columns: var(--tracks); gap: 16px; }
.ds-tboard__column { display: flex; flex-direction: column; scroll-snap-align: start; scroll-margin: 6px; }
.ds-tboard .ds-column__count > span { font-size: 12px; line-height: 16px; }
.ds-tboard .ds-column__count [data-changes] { color: var(--ds-accent-ink); font-weight: 500; }
.ds-tboard .ds-column__count [data-over] { color: var(--ds-warning); font-weight: 500; }
.ds-tboard__list { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 8px; min-height: 0; max-height: calc(var(--high) - 72px); margin: -6px; padding: 6px; overflow: auto; overscroll-behavior-y: contain; scrollbar-width: thin; }
/* On its way to the server */
.ds-tboard__card[data-moving] { opacity: 0.72; }
.ds-tboard__hole { box-sizing: border-box; border: 1px dashed var(--ds-border-strong); border-radius: var(--ds-radius-lg); }
/* Where it lands. Drawn over the gap, so the cards stand still */
.ds-tboard__card[data-line]::after, .ds-tboard__none[data-line]::after { content: ""; position: absolute; inset-inline: 2px; top: -5px; height: 2px; border-radius: 1px; background: var(--ds-accent); }
.ds-tboard__card[data-line="after"]::after { top: auto; bottom: -5px; }
.ds-tboard__row { display: flex; align-items: flex-start; gap: 4px; padding: 8px 10px 8px 4px; }
.ds-tboard__row > .ds-bgrip__menu { margin: -2px 0; }
.ds-tboard__text { flex: 1; min-width: 0; display: grid; gap: 2px; }
.ds-tboard__text:first-child { padding-inline-start: 8px; }
.ds-tboard__name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-tboard__name:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-tboard__line { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; min-width: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-tboard__line > [data-late] { color: var(--ds-warning); }
.ds-tboard__prio { flex: none; display: block; fill: var(--ds-muted); }
.ds-tboard__prio[data-urgent] { fill: var(--ds-ink); }
.ds-tboard__labels { display: flex; gap: 4px; min-width: 0; margin-top: 4px; }
.ds-tboard__labels > * { flex: 0 1 auto; min-width: 0; }
.ds-tboard__labels > :nth-child(3) { flex: none; }
.ds-tboard__labels .ds-tboard__dot { width: 6px; height: 6px; }
.ds-tboard[data-compact] .ds-tboard__list { gap: 6px; }
.ds-tboard[data-compact] .ds-tboard__row { align-items: center; padding-block: 5px; gap: 6px; }
.ds-tboard[data-compact] .ds-tboard__name { display: block; text-overflow: ellipsis; white-space: nowrap; }
.ds-tboard__none { position: relative; margin: 0; padding: 6px 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); text-wrap: balance; }
.ds-tboard .ds-tboard__more { justify-self: start; }
.ds-tboard__bone { display: grid; gap: 10px; padding: 13px 12px; }
.ds-tboard__add { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 8px; padding-top: 10px; }
.ds-tboard__add > :not(button) { width: 100%; }
.ds-tboard__soon { display: flex; justify-content: space-between; gap: 8px; padding: 8px 12px; color: var(--ds-muted); }
.ds-tboard__soon > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-tboard__form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-tboard__form :is(p, dl, dd) { margin: 0; overflow-wrap: anywhere; }
.ds-tboard__form dl { display: grid; gap: 6px; }
.ds-tboard__form dl > div { display: grid; grid-template-columns: 88px minmax(0, 1fr); }
.ds-tboard__form dt { color: var(--ds-muted); }
.ds-tboard__part { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 6px; }
.ds-tboard__part > span:first-child { font-weight: 500; }
.ds-tboard__pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; align-items: start; }
.ds-tboard .ds-tboard__nodate { margin-top: 4px; }
.ds-tboard .ds-tboard__error { margin: 0; color: var(--ds-danger); overflow-wrap: anywhere; }
@container (max-width: 559px) {
  .ds-tboard .ds-columns { scroll-snap-type: x proximity; }
  .ds-tboard .ds-columns__in { gap: 12px; }
  .ds-tboard .ds-tboard__search { flex: 1; }
}
`;
