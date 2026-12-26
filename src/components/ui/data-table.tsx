"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Announce, ChartError, cx, plural, Style, toggled, useControllable, useDrag, useRoving, useSize, RowGap, TABLE_HEAD, isNarrow, nextSort, TABLE_ROW, TABLE_ROW_TALL, SortHead, TableStyle, useLanding, useRowWindow, useSteadyOrder, type Sort, formatNumber } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { Checkbox } from "./checkbox-clean";
import { ContextMenu, type ContextMenuItem } from "./context-menu-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Data Table – rows and columns that people read, sort, select and edit like a spreadsheet.
 * Built for this kit from specs/components/data-table.md. Rows, head and narrow layout are those of every table here.
 *
 * Three things are kept apart: the rows, the range somebody marked, and the one cell being edited. Every change to the
 * rows is a value of its own with an inverse, so undo is the same code as doing it, whatever it was. The range holds
 * ids and no places, because sorting and new rows move the places under it.
 */

export type CellValue = string | number | null;
export type DataRow = { id: string; [column: string]: CellValue | undefined };

export type DataColumn = {
  /** The key in the rows */
  id: string;
  title: string;
  /** text by default. The first column names the row and stays in sight */
  kind?: "text" | "number" | "tag" | "link";
  /** Px, the least it takes. The columns share what is left */
  width?: number;
  /** What a tag can be. With it, editing offers these and pasting takes nothing else */
  options?: string[];
  /** The color of a tag. Gray without one */
  tones?: Record<string, BadgeTone>;
  /** Numbers only: how it is written. Copying takes the number itself */
  format?: (n: number) => string;
  readOnly?: boolean;
  /** Draws the cell instead. Sorting, copying and editing still use the value */
  render?: (row: DataRow) => ReactNode;
};

/** One step that can be undone. All of it happens or nothing */
export type RowChange = {
  what: "edit" | "paste" | "clear" | "cut" | "add" | "delete";
  cells: { row: string; column: string; from: CellValue; to: CellValue }[];
  /** `at` is the place among all rows, after the change for added ones and before it for removed ones. Ascending */
  added: { row: DataRow; at: number }[];
  removed: { row: DataRow; at: number }[];
};

export type DataTableProps = {
  title: string;
  columns: DataColumn[];
  /** With `rows` and no `onRowsChange` the table is for reading */
  rows?: DataRow[];
  /** Lets the table keep the rows itself. They can be edited then */
  defaultRows?: DataRow[];
  /** After every change, undo and redo included: all rows, and what was different */
  onRowsChange?: (rows: DataRow[], change: RowChange) => void;
  /** Shows only the rows it says yes to. The others keep their values and their check mark. Give it the same function as long as it means the same */
  filter?: (row: DataRow) => boolean;
  /** Ids of the checked rows */
  selected?: string[];
  defaultSelected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  /** Buttons for the checked rows, next to their number */
  selectionActions?: (ids: string[]) => ReactNode;
  /** Opens a row: double click or Enter where nothing can be edited, and always in the menu of the row */
  onOpen?: (row: DataRow) => void;
  /** A new row for "Add row". Without it, an empty one with an id of its own */
  createRow?: () => DataRow;
  /** Rows before the table scrolls */
  visibleRows?: number;
  loading?: boolean;
  /** What failed, as a sentence: loading, or saving a change. The rows stay */
  error?: string;
  /** "Try again" next to `error` */
  onReload?: () => void;
  emptyText?: string;
  className?: string;
};

/* ---------- Changes ---------- */

export function applyChange(rows: DataRow[], change: RowChange): DataRow[] {
  const cells = new Map<string, DataRow>();
  for (const c of change.cells) cells.set(c.row, { ...(cells.get(c.row) ?? { id: c.row }), [c.column]: c.to });
  const gone = new Set(change.removed.map((r) => r.row.id));
  const out = rows.filter((r) => !gone.has(r.id)).map((r) => (cells.has(r.id) ? { ...r, ...cells.get(r.id)! } : r));
  for (const { row, at } of change.added) out.splice(Math.min(at, out.length), 0, row);
  return out;
}

/** The change that takes this one back */
export const invertChange = (c: RowChange): RowChange => ({ what: c.what, cells: c.cells.map((x) => ({ ...x, from: x.to, to: x.from })), added: c.removed, removed: c.added });

/* ---------- Clipboard ---------- */

/** Tab-separated text, as Excel, Numbers and Google Sheets write it: a cell with a tab, a line break or a quote is in quotes */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let i = 0;
  const cell = (s: string) => rows[rows.length - 1].push(s);
  while (i <= text.length) {
    let value = "";
    if (text[i] === '"') {
      let j = i + 1;
      while (j < text.length && !(text[j] === '"' && text[j + 1] !== '"')) {
        value += text[j];
        j += text[j] === '"' ? 2 : 1;
      }
      // A quote that never ends, or goes on after its end, was just a quote
      if (j < text.length && /^(\t|\r?\n|$)/.test(text.slice(j + 1, j + 3))) i = j + 1;
      else value = "";
    }
    const end = text.slice(i).search(/[\t\n]/);
    const to = end < 0 ? text.length : i + end;
    if (!value) value = text.slice(i, to).replace(/\r$/, "");
    cell(value);
    if (end < 0) break;
    if (text[to] === "\n") {
      // The line break at the very end doesn't start another row
      if (to === text.length - 1) break;
      rows.push([]);
    }
    i = to + 1;
  }
  return rows;
}

export const writeTsv = (block: (CellValue | undefined)[][]): string =>
  block.map((r) => r.map((v) => (v === null || v === undefined ? "" : /[\t\n\r"]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))).join("\t")).join("\n");

/** What somebody means by a number: 1,204.50 and $1,204.50 and 1.204,50 € and −3. null when it isn't one */
export function readNumber(text: string): number | null {
  let t = text.trim().replace(/[\s\u00a0\u202f'’]|\p{Sc}|%/gu, "").replace("\u2212", "-");
  if (/^\(.+\)$/.test(t)) t = `-${t.slice(1, -1)}`;
  if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$|^[-+]?\d+,\d{1,2}$|^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replaceAll(".", "").replace(",", ".");
  else if (/^[-+]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)) t = t.replaceAll(",", "");
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : null;
}

/** Text into the value of a column. `why` says what is wrong with it */
export function readValue(text: string, column: DataColumn): { value: CellValue; why?: undefined } | { why: string } {
  if (!text.trim()) return { value: null };
  if (column.kind === "number") {
    const n = readNumber(text);
    return n === null ? { why: "not a number" } : { value: n };
  }
  if (column.kind === "tag" && column.options) {
    const hit = column.options.find((o) => o.toLowerCase() === text.trim().toLowerCase());
    return hit === undefined ? { why: "not one of the choices" } : { value: hit };
  }
  return { value: text };
}

type Place = { row: string; column: string };
type Range = { from: Place; to: Place };

/** Puts a block of texts over the table, from `top`, `left`. What doesn't belong in a column stays out and is counted, by reason */
export function planPaste(block: string[][], { rows, columns, top, left, height = 1, width = 1, end, create }: { rows: DataRow[]; columns: DataColumn[]; top: number; left: number; height?: number; width?: number; end: number; create?: () => DataRow }): { change: RowChange; range: Range | null; left: Map<string, number> } {
  // One value fills everything that is marked
  const fill = block.length === 1 && block[0].length === 1;
  const [h, w] = fill ? [height, width] : [block.length, Math.max(...block.map((r) => r.length))];
  const change: RowChange = { what: "paste", cells: [], added: [], removed: [] };
  const out = new Map<string, number>();
  const skip = (why: string) => out.set(why, (out.get(why) ?? 0) + 1);
  let last = rows[top];
  for (let i = 0; i < h; i++) {
    let row = rows[top + i];
    let fresh: DataRow | null = null;
    if (!row) {
      if (!create) { for (let k = 0; k < w; k++) skip("below the last row"); continue; }
      row = fresh = create();
      change.added.push({ row: fresh, at: end + change.added.length });
    }
    last = row;
    for (let k = 0; k < w; k++) {
      const text = fill ? block[0][0] : block[i][k];
      const column = columns[left + k];
      if (text === undefined) continue;
      if (!column) { skip("beyond the last column"); continue; }
      if (column.readOnly) { skip(`${column.title} can't be changed`); continue; }
      const read = readValue(text, column);
      if (read.why !== undefined) { skip(`${read.why} (${column.title})`); continue; }
      const from = row[column.id] ?? null;
      if (from === read.value) continue;
      if (fresh) fresh[column.id] = read.value;
      else change.cells.push({ row: row.id, column: column.id, from, to: read.value });
    }
  }
  const right = columns[Math.min(columns.length, left + w) - 1];
  const head = rows[top] ?? change.added[0]?.row;
  return { change, left: out, range: head ? { from: { row: head.id, column: columns[left].id }, to: { row: last.id, column: right.id } } : null };
}

/** Name and state, then the two values that matter: the columns of the two-line layout. Numbers matter most, because they are what rows are compared by */
export function shortColumns(columns: DataColumn[]): DataColumn[] {
  const [name, ...rest] = columns;
  const state = rest.find((c) => c.kind === "tag") ?? rest[0];
  const left = rest.filter((c) => c !== state);
  const two = [...left.filter((c) => c.kind === "number"), ...left.filter((c) => c.kind !== "number")].slice(0, 2);
  return [name, state, ...left.filter((c) => two.includes(c))].filter(Boolean);
}

const LEAST: Record<NonNullable<DataColumn["kind"]>, number> = { text: 140, number: 92, tag: 116, link: 160 };
const widthOf = (c: DataColumn, i: number) => c.width ?? (i === 0 ? 180 : LEAST[c.kind ?? "text"]);
/** Empty rows, each with an id nobody has */
function emptyRows(taken: DataRow[]): () => DataRow {
  const ids = new Set(taken.map((r) => r.id));
  let n = taken.length;
  return () => {
    do n++; while (ids.has(`row-${n}`));
    return { id: `row-${n}` };
  };
}
/** Only addresses a browser may open. A name without http in front gets it */
const address = (v: string) => (/^(https?:\/\/|mailto:)/i.test(v) ? v : /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(v) ? `https://${v}` : undefined);
const numberText = (n: number) => formatNumber(n, 6).replace("-", "\u2212");
const valueOf = (row: DataRow, id: string) => row[id];

export function DataTable({
  title, columns, rows: rowsProp, defaultRows, onRowsChange, filter, selected: selectedProp, defaultSelected = [], onSelectedChange, selectionActions, onOpen, createRow, visibleRows = 12, loading, error, onReload, emptyText = "Nothing here yet.", className,
}: DataTableProps) {
  const uid = useId();
  const canEdit = rowsProp === undefined ? !!defaultRows : !!onRowsChange;
  const lastChange = useRef<RowChange | null>(null);
  const [rows, setRows] = useControllable<DataRow[]>(rowsProp, defaultRows ?? [], (next) => onRowsChange?.(next, lastChange.current!));
  const [selected, setSelected] = useControllable(selectedProp, defaultSelected, onSelectedChange);
  const [sort, setSort] = useState<Sort>(null);
  const [mark, setMark] = useState<Range | null>(null);
  const [open, setEdit] = useState<(Place & { text: string }) | null>(null);
  const [past, setPast] = useState<RowChange[]>([]);
  const [future, setFuture] = useState<RowChange[]>([]);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [said, setSaid] = useState("");
  const [everything, setEverything] = useState(false);
  const [asking, setAsking] = useState(false);

  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { width } = useSize(root);
  const small = isNarrow(width);
  const narrow = small && !everything;
  const shownColumns = useMemo(() => (narrow ? shortColumns(columns) : columns), [narrow, columns]);

  // A row stays in sight after it was changed here, also when the filter would hide it now
  const touched = useRef({ filter, ids: new Set<string>() });
  if (touched.current.filter !== filter) touched.current = { filter, ids: new Set() };
  const order = useSteadyOrder(rows, sort, valueOf);
  const shown = useMemo(() => (filter ? order.rows.filter((r) => filter(r) || touched.current.ids.has(r.id)) : order.rows), [order.rows, filter]);
  const byId = useMemo(() => new Map(shown.map((r, i) => [r.id, i])), [shown]);
  const canSelect = canEdit || !!onSelectedChange || !!selectionActions || selectedProp !== undefined;
  const existing = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const chosen = selected.filter((id) => existing.has(id));
  const hidden = chosen.filter((id) => !byId.has(id)).length;

  // Whoever holds the rows may not have taken the new one
  const edit = open && byId.has(open.row) ? open : null;

  // Ids into places. Where a row is gone, the one that took its place
  const lastRow = useRef(0);
  const at = (p: Place | undefined) => ({ r: p && byId.has(p.row) ? byId.get(p.row)! : Math.max(0, Math.min(lastRow.current, shown.length - 1)), c: Math.max(0, shownColumns.findIndex((c) => c.id === p?.column)) });
  const [start, here] = [at(mark?.from), at(mark?.to)];
  lastRow.current = here.r;
  const area = { top: Math.min(start.r, here.r), bottom: Math.max(start.r, here.r), left: Math.min(start.c, here.c), right: Math.max(start.c, here.c) };
  const many = area.top !== area.bottom || area.left !== area.right;
  const areaRows = shown.slice(area.top, area.bottom + 1);
  const areaColumns = shownColumns.slice(area.left, area.right + 1);

  const list = useRowWindow(box, shown.length, narrow ? TABLE_ROW_TALL : TABLE_ROW, [here.r]);
  const land = useLanding(() => box.current?.querySelector<HTMLElement>("[data-at]") ?? (box.current?.tabIndex === 0 ? box.current : heading.current));
  const heads = useRoving(shownColumns.length + (canSelect ? 1 : 0), { orientation: "horizontal" });

  const place = (r: number, c: number): Place => ({ row: shown[r]?.id ?? "", column: shownColumns[c]?.id ?? "" });
  function go(r: number, c: number, extend = false) {
    if (!shown.length) return;
    const to = place(Math.max(0, Math.min(shown.length - 1, r)), Math.max(0, Math.min(shownColumns.length - 1, c)));
    setMark({ from: extend ? place(start.r, start.c) : to, to });
    list.show(byId.get(to.row)!);
    sideways(shownColumns.findIndex((k) => k.id === to.column));
    land();
  }
  /** Out from under the first column, which stays where it is */
  function sideways(c: number) {
    const el = box.current;
    const cell = el?.querySelector<HTMLElement>(`thead [data-c="${c}"]`);
    if (!el || !cell || narrow || c === 0) return;
    const [seen, target, lead] = [el.getBoundingClientRect(), cell.getBoundingClientRect(), el.querySelector<HTMLElement>('thead [data-c="0"]')!.offsetWidth];
    const rtl = getComputedStyle(el).direction === "rtl";
    const [near, far] = rtl ? [seen.right - lead - target.right, target.left - seen.left] : [target.left - seen.left - lead, seen.right - target.right];
    if (near < 0) el.scrollLeft += rtl ? -near : near;
    else if (far < 0) el.scrollLeft += rtl ? far : -far;
  }

  /* ---------- Changing the rows ---------- */

  const isEmpty = (c: RowChange) => !c.cells.length && !c.added.length && !c.removed.length;
  function put(change: RowChange) {
    for (const c of change.cells) touched.current.ids.add(c.row);
    for (const a of change.added) touched.current.ids.add(a.row.id);
    lastChange.current = change;
    setRows((now) => applyChange(now, change));
  }
  function make(change: RowChange, tell: string) {
    if (isEmpty(change)) return;
    put(change);
    setPast((p) => [...p.slice(-99), change]);
    setFuture([]);
    setSaid(tell);
  }
  function step(back: boolean) {
    const [from, to] = back ? [past, setFuture] as const : [future, setPast] as const;
    const change = from[from.length - 1];
    if (!change) return;
    const now = back ? invertChange(change) : change;
    put(now);
    (back ? setPast : setFuture)(from.slice(0, -1));
    to((l) => [...l, change]);
    setNote(null);
    setSaid(`${back ? "Undone" : "Redone"}: ${change.what}`);
    // To where it happened, so nobody has to look for it
    const cells = now.cells;
    if (cells.length) setMark({ from: { row: cells[0].row, column: cells[0].column }, to: { row: cells[cells.length - 1].row, column: cells[cells.length - 1].column } });
    else if (now.added.length) setMark((m) => { const p = { row: now.added[0].row.id, column: m?.to.column ?? shownColumns[0].id }; return { from: p, to: p }; });
  }

  const canWrite = (c: DataColumn | undefined) => canEdit && !!c && !c.readOnly;
  function begin(r = here.r, c = here.c, text?: string) {
    const [row, column] = [shown[r], shownColumns[c]];
    if (!row || !canWrite(column)) return;
    setNote(null);
    setMark({ from: place(r, c), to: place(r, c) });
    const now = row[column.id];
    setEdit({ row: row.id, column: column.id, text: text ?? (now === null || now === undefined ? "" : String(now)) });
  }
  /** Saves the open cell. false when what was typed doesn't belong there */
  function save(text: string, leaving = false): boolean {
    if (!edit) return true;
    const column = columns.find((c) => c.id === edit.column)!;
    const read = readValue(text, column);
    if (read.why !== undefined) {
      setNote({ bad: true, text: `“${text.trim()}” is ${read.why}.${leaving ? ` ${column.title} stayed as it was.` : ""}` });
      if (leaving) setEdit(null);
      return false;
    }
    const from = rows.find((r) => r.id === edit.row)?.[edit.column] ?? null;
    setEdit(null);
    setNote(null);
    if (from !== read.value) make({ what: "edit", cells: [{ row: edit.row, column: edit.column, from, to: read.value }], added: [], removed: [] }, `${column.title}: ${read.value ?? "empty"}`);
    return true;
  }
  const cancel = () => { setEdit(null); setNote(null); land(); };

  function clear(what: "clear" | "cut") {
    const cells = areaRows.flatMap((r) => areaColumns.filter((c) => canWrite(c) && (r[c.id] ?? null) !== null).map((c) => ({ row: r.id, column: c.id, from: r[c.id]!, to: null })));
    setNote(null);
    make({ what, cells, added: [], removed: [] }, `${what === "cut" ? "Cut" : "Cleared"} ${plural(cells.length, "cell")}`);
  }
  function add(where = rows.length) {
    const row = (createRow ?? emptyRows(rows))();
    make({ what: "add", cells: [], added: [{ row, at: where }], removed: [] }, "Row added");
    const c = shownColumns.find(canWrite) ?? shownColumns[0];
    const p = { row: row.id, column: c.id };
    setMark({ from: p, to: p });
    if (canWrite(c)) setEdit({ ...p, text: row[c.id] == null ? "" : String(row[c.id]) });
    else land();
  }
  function remove(ids: string[]) {
    const gone = new Set(ids);
    const removed = rows.flatMap((row, i) => (gone.has(row.id) ? [{ row, at: i }] : []));
    make({ what: "delete", cells: [], added: [], removed }, `${plural(removed.length, "row")} deleted`);
    setSelected((s) => s.filter((id) => !gone.has(id)));
    setNote(null);
    land();
  }

  /* ---------- Clipboard ---------- */

  const copied = () => writeTsv(areaRows.map((r) => areaColumns.map((c) => r[c.id])));
  const cells = plural(areaRows.length * areaColumns.length, "cell");
  function onCopy(e: ClipboardEvent, cut = false) {
    if (edit || !shown.length) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copied());
    if (cut && canEdit) clear("cut");
    else setSaid(`Copied ${cells}`);
  }
  function onPaste(e: ClipboardEvent) {
    if (edit || !canEdit) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    const fresh = createRow ?? emptyRows(rows);
    const plan = planPaste(parseTsv(text), { rows: shown, columns: shownColumns, top: area.top, left: area.left, height: Math.max(1, areaRows.length), width: areaColumns.length, end: rows.length, create: () => ({ ...fresh() }) });
    const count = plan.change.cells.length + plan.change.added.reduce((n, a) => n + Object.keys(a.row).length - 1, 0);
    make(plan.change, `Pasted ${plural(count, "cell")}${plan.change.added.length ? `, ${plural(plan.change.added.length, "new row")}` : ""}`);
    if (plan.range) setMark(plan.range);
    const out = [...plan.left.values()].reduce((a, b) => a + b, 0);
    setNote(out ? { bad: true, text: `${plural(out, "value")} left out: ${[...plan.left.keys()].join(", ")}.` } : null);
    land();
  }

  /* ---------- Keyboard and pointer ---------- */

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (edit || (e.target as HTMLElement).dataset.c === undefined || !shown.length) return;
    const mod = e.metaKey || e.ctrlKey;
    const { r, c } = here;
    const [lastR, lastC] = [shown.length - 1, shownColumns.length - 1];
    // In a right-to-left page the left arrow means "next"
    const next = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const side = (d: number) => () => go(r, mod ? (d > 0 ? lastC : 0) : c + d, e.shiftKey);
    const keys: Record<string, (() => void) | false> = {
      ArrowDown: () => go(mod ? lastR : r + 1, c, e.shiftKey),
      ArrowUp: () => go(mod ? 0 : r - 1, c, e.shiftKey),
      ArrowRight: side(next),
      ArrowLeft: side(-next),
      Home: () => go(mod ? 0 : r, 0, e.shiftKey),
      End: () => go(mod ? lastR : r, lastC, e.shiftKey),
      PageDown: () => go(r + list.page, c, e.shiftKey),
      PageUp: () => go(r - list.page, c, e.shiftKey),
      Enter: () => { const link = box.current?.querySelector<HTMLElement>("[data-at] a"); if (mod && link) link.click(); else if (!mod && canWrite(shownColumns[c])) begin(); else onOpen?.(shown[r]); },
      F2: () => begin(),
      Escape: many && (() => go(r, c)),
      Delete: canEdit && (() => clear("clear")),
      Backspace: canEdit && (() => clear("clear")),
    };
    let act = e.altKey ? undefined : keys[e.key];
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "a") act = () => { setMark({ from: place(0, 0), to: place(lastR, lastC) }); setSaid("Everything marked"); };
      if (k === "z" && canEdit) act = () => { step(!e.shiftKey); land(); };
      if (k === "y" && canEdit) act = () => { step(false); land(); };
    } else if (e.key === " " && e.shiftKey && canSelect) act = () => setSelected(toggled(selected, shown[r].id));
    else if (!act && e.key.length === 1 && !e.altKey && canWrite(shownColumns[c])) act = () => begin(r, c, e.key === " " ? "" : e.key);
    if (!act) return;
    e.preventDefault();
    act();
  }

  const cellAt = (el: Element | null | undefined) => {
    const cell = el?.closest<HTMLElement>("tbody [data-c]");
    return cell && box.current?.contains(cell) ? { r: Number(cell.parentElement!.dataset.index), c: Number(cell.dataset.c) } : null;
  };
  const drag = useDrag({
    onMove: ({ x, y }) => {
      const el = box.current;
      if (!el) return;
      const seen = el.getBoundingClientRect();
      // Past the edge it goes on
      if (y > seen.bottom - 16) el.scrollTop += TABLE_ROW; else if (y < seen.top + TABLE_HEAD) el.scrollTop -= TABLE_ROW;
      const hit = cellAt(document.elementFromPoint?.(x, y));
      if (hit) setMark((m) => ({ from: m?.from ?? place(hit.r, hit.c), to: place(hit.r, hit.c) }));
    },
    onEnd: (_, cancelled) => { if (cancelled) setMark((m) => m && { from: m.from, to: m.from }); land(); },
  });
  const again = useRef(false);
  function onPointerDown(e: PointerEvent<HTMLElement>) {
    const target = e.target as Element;
    const hit = cellAt(target);
    if (!hit || e.button !== 0 || target.closest(".ui-chkc, a, [data-edit]")) return;
    // With a finger, a second tap on the same cell edits it
    again.current = e.pointerType === "touch" && !many && hit.r === here.r && hit.c === here.c && !!mark;
    setNote(null);
    setMark({ from: e.shiftKey ? place(start.r, start.c) : place(hit.r, hit.c), to: place(hit.r, hit.c) });
    if (e.shiftKey) { e.preventDefault(); land(); }
    if (e.pointerType === "mouse") drag.handle.onPointerDown(e);
  }
  function onDoubleClick(e: { target: EventTarget }) {
    const hit = (e.target as Element).closest(".ui-chkc, a, [data-edit]") ? null : cellAt(e.target as Element);
    if (!hit) return;
    if (canWrite(shownColumns[hit.c])) begin(hit.r, hit.c);
    else onOpen?.(shown[hit.r]);
  }

  function menu(target: HTMLElement): ContextMenuItem[] {
    const hit = cellAt(target);
    if (!hit) return [];
    const inside = hit.r >= area.top && hit.r <= area.bottom && hit.c >= area.left && hit.c <= area.right;
    const row = shown[hit.r];
    const ids = inside ? areaRows.map((r) => r.id) : [row.id];
    const link = target.closest("[data-c]")?.querySelector("a");
    const items: (ContextMenuItem | false)[] = [
      !!onOpen && { label: "Open", onSelect: () => onOpen(row) },
      !!link && { label: "Open link", onSelect: () => link.click() },
      typeof navigator !== "undefined" && !!navigator.clipboard && { label: many && inside ? `Copy ${cells}` : "Copy", onSelect: () => { void navigator.clipboard.writeText(inside ? copied() : String(row[shownColumns[hit.c].id] ?? "")).then(() => setSaid("Copied"), () => setNote({ bad: true, text: "The browser didn't allow copying. Use the keyboard." })); } },
      canEdit && { label: many && inside ? `Clear ${cells}` : "Clear", onSelect: () => clear("clear") },
      canEdit && !sort && !filter && { label: "Insert row above", divider: true, onSelect: () => add(rows.indexOf(row)) },
      canEdit && !sort && !filter && { label: "Insert row below", onSelect: () => add(rows.indexOf(row) + 1) },
      canEdit && { label: ids.length > 1 ? `Delete ${plural(ids.length, "row")}` : "Delete row", danger: true, divider: true, onSelect: () => remove(ids) },
    ];
    return items.filter((i): i is ContextMenuItem => !!i);
  }

  const first = loading && !rows.length;
  const min = narrow ? undefined : shownColumns.reduce((n, c, i) => n + widthOf(c, i), 0);
  const wide = !!min && width > 0 && min > width;
  const cols = narrow ? undefined : shownColumns.map((c, i) => `minmax(${small && i === 0 ? Math.min(150, widthOf(c, i)) : widthOf(c, i)}px, ${i === 0 ? 1.5 : 1}fr)`).join(" ");
  const height = narrow ? TABLE_ROW_TALL : TABLE_ROW;
  const px = Math.max(1, Math.floor((Math.min(visibleRows, shown.length || (first ? 4 : 3)) * TABLE_ROW) / height), narrow ? Math.min(shown.length, 4) : 0) * height;
  const all = shown.length > 0 && shown.every((r) => selected.includes(r.id));
  const undo = past[past.length - 1];
  const redo = future[future.length - 1];

  return (
    <section ref={root} className={cx("ds-data", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="data-table">{css}</Style>
      <TableStyle />
      <header>
        <h3 id={uid} ref={heading} tabIndex={-1} title={title} data-away={chosen.length > 0 || undefined}>{title}</h3>
        {chosen.length > 0 && (
          <div className="ds-data__chosen">
            <IconButton size="sm" icon={<Cross />} label="Clear the selection" onClick={() => { setSelected([]); land(); }} />
            <span>{formatNumber(chosen.length)} selected{hidden > 0 && <>, <span>{formatNumber(hidden)} hidden</span></>}</span>
            {selectionActions?.(chosen)}
            {canEdit && <Button size="sm" variant="destructive" onClick={() => remove(chosen)}>Delete</Button>}
          </div>
        )}
        <div className="ds-data__tools" data-away={chosen.length > 0 || undefined}>
          {small && columns.length > 4 && !chosen.length && <Button size="sm" variant="ghost" aria-pressed={everything} onClick={() => setEverything(!everything)}>{everything ? "Short rows" : "All columns"}</Button>}
          {canEdit && <IconButton size="sm" icon={<Turn />} label={undo ? `Undo ${undo.what}` : "Undo"} disabled={!undo} onClick={() => step(true)} />}
          {canEdit && <IconButton size="sm" icon={<Turn forward />} label={redo ? `Redo ${redo.what}` : "Redo"} disabled={!redo} onClick={() => step(false)} />}
        </div>
      </header>
      <ChartError text={error} onRetry={onReload} />
      <div className="ds-data__body" hidden={!!error && !rows.length && !loading} style={{ height: TABLE_HEAD + px }}>
        <ContextMenu aria-label="Actions for the marked cells" items={menu} onOpenChange={(open, target) => {
          setAsking(open);
          const hit = open && target ? cellAt(target) : null;
          if (hit && !(hit.r >= area.top && hit.r <= area.bottom && hit.c >= area.left && hit.c <= area.right)) setMark({ from: place(hit.r, hit.c), to: place(hit.r, hit.c) });
        }}>
          <div className="ds-table" data-narrow={narrow || undefined} data-wide={wide || undefined} data-check={canSelect || undefined} ref={box} onScroll={list.onScroll} onPaste={onPaste} {...(canEdit && !shown.length && !first && { tabIndex: 0, role: "group", "aria-label": `${title}, no rows. Paste some here` })} style={{ "--cols": cols } as CSSProperties}>
            <div className="ds-table__in" style={{ minWidth: min }}>
              <table role="grid" aria-labelledby={uid} aria-rowcount={shown.length + 1} aria-colcount={shownColumns.length} aria-multiselectable="true" aria-readonly={!canEdit || undefined}>
                <thead role="rowgroup">
                  <tr role="row" aria-rowindex={1}>
                    {shownColumns.map((c, i) => {
                      const keys = heads.item(i + (canSelect ? 1 : 0));
                      if (i > 0 || !canSelect) return <SortHead key={c.id} id={c.id} title={c.title} numeric={c.kind === "number"} sort={sort} onSort={(id, numeric) => setSort(nextSort(sort, id, numeric))} keys={keys} data-c={i} data-lead={i === 0 || undefined} />;
                      const { ref, ...tick } = heads.item(0);
                      return (
                        <SortHead
                          key={c.id} id={c.id} title={c.title} sort={sort} onSort={(id) => setSort(nextSort(sort, id))} keys={keys} data-c={0} data-lead=""
                          before={<Checkbox {...tick} ref={ref} aria-label="Select all rows" checked={all} indeterminate={!all && shown.some((r) => selected.includes(r.id))} disabled={!shown.length} onChange={() => setSelected((s) => (all ? s.filter((id) => !byId.has(id)) : [...new Set([...s, ...shown.map((r) => r.id)])]))} />}
                        />
                      );
                    })}
                  </tr>
                </thead>
                <tbody role="rowgroup" onKeyDown={onKeyDown} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} onClickCapture={(e) => { if (again.current) { again.current = false; onDoubleClick(e); } }} onCopy={onCopy} onCut={(e) => onCopy(e, true)}>
                  {list.slots.map((slot) => {
                    if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * height} />;
                    const row = shown[slot];
                    const on = selected.includes(row.id);
                    const across = many && slot >= area.top && slot <= area.bottom;
                    return (
                      <tr key={row.id} role="row" aria-rowindex={slot + 2} data-index={slot} data-on={on || undefined}>
                        {shownColumns.map((c, i) => {
                          const is = slot === here.r && i === here.c;
                          const inside = across && i >= area.left && i <= area.right;
                          const editing = edit?.row === row.id && edit.column === c.id;
                          const Cell = i === 0 ? "th" : "td";
                          const value = row[c.id] ?? null;
                          return (
                            <Cell
                              key={c.id} role={i === 0 ? "rowheader" : "gridcell"} scope={i === 0 ? "row" : undefined} aria-colindex={i + 1} aria-selected={inside || (is && !!mark)} aria-readonly={(canEdit && c.readOnly) || undefined}
                              tabIndex={is ? 0 : -1} data-c={i} data-lead={i === 0 ? "" : undefined} data-numeric={c.kind === "number" ? "" : undefined} data-at={is || undefined} data-menu={(is && asking) || undefined} data-edit={editing || undefined}
                              data-in={inside ? [slot === area.top && "t", slot === area.bottom && "b", i === area.left && "l", i === area.right && "r"].filter(Boolean).join(" ") : undefined}
                              title={typeof value === "string" && value.length > 12 && !editing ? value : undefined} onFocus={(e) => { if ((!mark || !is) && e.target === e.currentTarget) setMark({ from: place(slot, i), to: place(slot, i) }); }}
                            >
                              {i === 0 && canSelect && <Checkbox tabIndex={-1} aria-label={`Select ${value ?? "row without a name"}`} checked={on} onChange={() => { setSelected((s) => toggled(s, row.id)); const p = place(slot, 0); setMark({ from: p, to: p }); land(); }} />}
                              {editing && c.kind === "tag" && c.options ? (
                                <Choice column={c} value={value} typed={edit.text} onDone={(next) => { if (next === undefined) cancel(); else { save(next ?? ""); land(); } }} />
                              ) : editing ? (
                                <CellInput
                                  label={`${c.title}${i > 0 ? ` of ${row[columns[0].id] ?? "row without a name"}` : ""}`} text={edit.text} numeric={c.kind === "number"} bad={!!note?.bad} onCancel={cancel} onLeave={(text) => save(text, true)}
                                  onSave={(text, dr, dc) => { if (save(text)) go(slot + dr, i + dc); }}
                                />
                              ) : <>{narrow && i > 0 && (c.kind === "number" || value === null) && <span className="ds-data__what">{c.title}</span>}<CellView column={c} row={row} value={value} canEdit={canEdit} /></>}
                            </Cell>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {first && <div className="ds-table__wait">{[62, 48, 70, 40].map((w) => <Skeleton key={w} line={TABLE_ROW} width={`${w}%`} height={10} />)}</div>}
              {!shown.length && !first && <p className="ds-table__empty">{rows.length ? "No row fits the filter." : emptyText}</p>}
            </div>
          </div>
        </ContextMenu>
      </div>
      {(rows.length > 0 || (canEdit && !first && !error)) && (
        <footer className="ds-table__foot">
          {canEdit && <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => add()}>Add row</Button>}
          {note ? <p className="ds-data__note" role="alert" data-bad={note.bad || undefined}>{note.text}</p> : rows.length > 0 && <p>{rows.length === shown.length ? plural(rows.length, "row") : `${formatNumber(shown.length)} of ${plural(rows.length, "row")}`}</p>}
          {order.stale && <Button size="sm" variant="ghost" onClick={order.again}>Sort again</Button>}
        </footer>
      )}
      <Announce>{many ? `${plural(areaRows.length, "row")} by ${plural(areaColumns.length, "column")} marked` : said}</Announce>
    </section>
  );
}

function CellView({ column: c, row, value, canEdit }: { column: DataColumn; row: DataRow; value: CellValue; canEdit: boolean }) {
  if (c.render) return <>{c.render(row)}</>;
  // An empty cell that can be filled is empty. In a table for reading the value is unknown
  if (value === null) return canEdit ? null : <span className="ds-table__quiet">–</span>;
  if (typeof value === "number") return <span>{c.format ? c.format(value) : numberText(value)}</span>;
  if (c.kind === "tag") return <Badge tone={c.tones?.[value]}>{value}</Badge>;
  const href = c.kind === "link" ? address(value) : undefined;
  return href ? <a href={href} target="_blank" rel="noreferrer" tabIndex={-1}>{value.replace(/^https?:\/\/(www\.)?/, "")}</a> : <span>{value}</span>;
}

/** Enter saves and goes down, Tab saves and goes on, Escape brings the old value back, leaving it saves */
function CellInput({ label, text, numeric, bad, onSave, onLeave, onCancel }: { label: string; text: string; numeric: boolean; bad: boolean; onSave: (text: string, down: number, right: number) => void; onLeave: (text: string) => void; onCancel: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(text);
  // Enter and Escape take the field away, and the browser may still report that it lost the focus
  const over = useRef(false);
  useLayoutEffect(() => {
    const el = field.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    e.stopPropagation();
    // An IME uses Enter for itself
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") { over.current = true; onCancel(); }
    else if (e.key === "Enter") onSave(now, e.shiftKey ? -1 : 1, 0);
    else if (e.key === "Tab") onSave(now, 0, e.shiftKey ? -1 : 1);
    else return;
    e.preventDefault();
  }
  return <input ref={field} className="ds-data__input" aria-label={label} aria-invalid={bad || undefined} inputMode={numeric ? "decimal" : undefined} value={now} onChange={(e) => setNow(e.target.value)} onKeyDown={onKeyDown} onBlur={() => { if (!over.current) onLeave(now); }} />;
}

/** The choices of a tag, open at once. undefined: nothing was picked, null: emptied */
function Choice({ column: c, value, typed, onDone }: { column: DataColumn; value: CellValue; typed: string; onDone: (next: string | null | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const picked = useRef<string | null | undefined>(undefined);
  // It takes the focus only when it opens after it was there. A typed letter puts its choices first
  useLayoutEffect(() => setOpen(true), []);
  const letter = typed !== value && typed.length === 1 ? typed.toLowerCase() : "";
  const options = [...c.options!].sort((a, b) => Number(!!letter && b.toLowerCase().startsWith(letter)) - Number(!!letter && a.toLowerCase().startsWith(letter)));
  return (
    <DropdownMenu
      aria-label={c.title} open={open} onOpenChange={(next) => { if (!next) onDone(picked.current); }}
      items={[...options.map((o) => ({ label: o, checked: !letter && o === value ? true : letter ? undefined : false, onSelect: () => { picked.current = o; } })), ...(value === null ? [] : [{ label: "None", divider: true, onSelect: () => { picked.current = null; } }])]}
      trigger={({ triggerProps }) => <button type="button" className="ds-data__choice" tabIndex={-1} aria-label={`${c.title}: ${value ?? "none"}`} {...triggerProps}>{value === null ? <span className="ds-table__quiet">Choose</span> : <Badge tone={c.tones?.[String(value)]}>{value}</Badge>}</button>}
    />
  );
}

const Turn = ({ forward }: { forward?: boolean }) => <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={forward ? { transform: "scaleX(-1)" } : undefined}><path d="M5.5 3 2.5 6l3 3M2.5 6h7a4 4 0 0 1 0 8H7" /></svg>;
const Cross = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true"><path d="m3.5 3.5 7 7M10.5 3.5l-7 7" /></svg>;
const Plus = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg>;

const css = `
.ds-data { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: clip; }
.ds-data p { margin: 0; }
.ds-data header { display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 44px; padding: 8px 8px 8px 16px; }
.ds-data h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-data h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-data__chosen { display: flex; align-items: center; gap: 6px; min-width: 0; height: 28px; overflow-x: auto; scrollbar-width: none; padding-inline: 2px; }
.ds-data__chosen > * { flex: none; }
.ds-data__chosen span { white-space: nowrap; }
.ds-data__chosen > span { margin-inline-end: 4px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-data__tools { display: flex; flex: none; align-items: center; gap: 2px; margin-inline-start: auto; }
.ds-data > .ds-cherr { margin: 0 12px 12px; }
.ds-data > .ds-cherr + .ds-data__body { margin-top: 0; }
.ds-data .ds-table[role="group"]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-data__body { border-top: 0.5px solid var(--ds-border); }

/* The first column stays in sight and is opaque, so it carries the color of its row */
.ds-data tbody tr { --row: var(--ds-surface); }
.ds-data tbody tr:hover { --row: var(--ds-subtle-solid); }
.ds-data tbody tr[data-on] { --row: var(--ds-subtle-strong-solid); }
.ds-data .ds-table tbody tr:not(.ds-table__gap) { background: var(--row); }
.ds-data [data-lead] { position: sticky; z-index: 2; inset-inline-start: 0; gap: 10px; background: var(--row, var(--ds-subtle-solid)); }
.ds-data [data-wide] [data-lead] { box-shadow: inset -0.5px 0 0 var(--ds-border); }
.ds-data [data-wide] [data-lead]:dir(rtl) { box-shadow: inset 0.5px 0 0 var(--ds-border); }
.ds-data [data-c] > :is(span, a) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-data [data-c] > .ui-bdgc { flex: 0 1 auto; }
.ds-data .ui-chkc { flex: none; }
.ds-data tbody [data-c] { position: relative; outline: none; cursor: default; user-select: none; -webkit-user-select: none; }
.ds-data tbody [data-lead] { position: sticky; }
.ds-data tbody a { color: inherit; text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
.ds-data tbody a:hover { text-decoration-color: currentColor; }

/* What is marked: a wash with one line around all of it, and a ring on the cell the keys start from */
.ds-data tbody td[data-in] { z-index: 1; }
.ds-data tbody [data-in] { background: linear-gradient(var(--ds-accent-soft), var(--ds-accent-soft)), var(--row); }
.ds-data tbody [data-in]::after { content: ""; position: absolute; z-index: 1; inset: -0.5px 0 0; border: 0 solid var(--ds-accent); pointer-events: none; }
.ds-data tbody [data-in~="t"]::after { border-block-start-width: 1px; }
.ds-data tbody [data-in~="b"]::after { border-block-end-width: 1px; }
.ds-data tbody [data-in~="l"]::after { border-inline-start-width: 1px; }
.ds-data tbody [data-in~="r"]::after { border-inline-end-width: 1px; }
.ds-data tbody [data-at]:is(:focus, :focus-visible, [data-edit], [data-menu]) { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: 3px; }
.ds-data [data-at][data-edit]:has([aria-invalid]) { outline-color: var(--ds-danger); }

.ds-data__input { all: unset; box-sizing: border-box; flex: 1 1 0; min-width: 0; height: 100%; font: inherit; color: var(--ds-ink); cursor: text; user-select: text; -webkit-user-select: text; }
.ds-data__input:focus-visible { outline: none; }
.ds-data [data-numeric] .ds-data__input { text-align: end; }
.ds-data__choice { all: unset; display: flex; align-items: center; min-width: 0; cursor: pointer; }
.ds-data__choice:focus-visible { outline: none; }
.ds-data .ds-table__foot { padding-inline-start: 8px; }
.ds-data .ds-table__foot > p:first-child { padding-inline-start: 8px; }
.ds-data .ds-table__foot > p { margin-inline-end: auto; }
.ds-data__note { padding-block: 6px; overflow-wrap: anywhere; }
.ds-data__note[data-bad] { color: var(--ds-danger); }

/* Two lines: name and state, then the two values that matter */
.ds-data .ds-table[data-narrow] { --cols: minmax(0, 1fr) fit-content(55%); }
.ds-data [data-narrow] tbody tr[data-index] > * { justify-self: start; max-width: 100%; }
.ds-data [data-narrow] tbody tr[data-index] > :nth-child(even) { justify-self: end; }
.ds-data [data-narrow] [data-lead] { position: relative; box-shadow: none; }
.ds-data__what { flex: none; margin-inline-end: 5px; }
.ds-data [data-narrow] tbody [data-in] { border-radius: 3px; }
.ds-data [data-narrow] tbody [data-in]::after { display: none; }
.ds-data [data-narrow] tbody tr[data-index] > :nth-child(n + 3) { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-data [data-narrow][data-check] tbody tr[data-index] > :nth-child(3) { margin-inline-start: 26px; }
.ds-data [data-narrow] tbody [data-at]:is(:focus, :focus-visible, [data-edit]) { outline-offset: 1px; }
.ds-data [data-narrow] tbody [data-edit] { min-width: min(100%, 120px); }
@container (max-width: 560px) {
  /* The title makes room for what can be done with the checked rows */
  .ds-data h3[data-away] { position: absolute; clip-path: inset(50%); }
  .ds-data__tools[data-away] { display: none; }
  .ds-data__chosen > span { font-size: 12px; line-height: 14px; }
  .ds-data__chosen > span > span { display: block; }
  .ds-data header:has(h3[data-away]) { padding-inline: 8px; }
}
@media (pointer: coarse) { .ds-data__input { font-size: 16px; } }
`;
