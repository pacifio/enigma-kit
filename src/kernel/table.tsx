"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ComponentPropsWithRef, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useRoving } from "./keys";
import { useSize } from "./measure";
import { Style } from "./ui";

/* What every table shares: row height, head, sort, the order that stands still, the window over long lists, two-line rows */

/** Px. A row on one line, a row on two lines, the head, and the width of the card from which on a row takes one line */
export const TABLE_ROW = 32;
export const TABLE_ROW_TALL = 48;
export const TABLE_HEAD = 28;
export const TABLE_FROM = 560;

/** `null` is the order the rows came in */
export type Sort = { id: string; down: boolean } | null;
export type SortValue = string | number | boolean | null | undefined;
export type HeadCell = { id: string; title: string; numeric?: boolean };

/** One column, one button: its usual direction, then the other one, then the order the rows came in. Numbers start with the largest */
export function nextSort(sort: Sort, id: string, largestFirst = false): Sort {
  if (sort?.id !== id) return { id, down: largestFirst };
  return sort.down === largestFirst ? { id, down: !largestFirst } : null;
}

const blank = (v: SortValue) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
/** Sorted for reading: 2 before 10 also in names, and what is empty at the end in both directions */
export function sortRows<T>(rows: T[], sort: Sort, valueOf: (row: T, id: string) => SortValue): T[] {
  if (!sort) return rows;
  return rows
    .map((row, i) => ({ row, i, v: valueOf(row, sort.id) }))
    .sort((a, b) => {
      if (blank(a.v) || blank(b.v)) return Number(blank(a.v)) - Number(blank(b.v)) || a.i - b.i;
      const by = typeof a.v === "string" || typeof b.v === "string" ? String(a.v).localeCompare(String(b.v), "en", { numeric: true, sensitivity: "base" }) : Number(a.v) - Number(b.v);
      return (sort.down ? -by : by) || a.i - b.i;
    })
    .map((x) => x.row);
}

/** Sorts when somebody asks for it. After that rows keep their place, whatever changes in them, and new ones go to the end. `stale` says that sorting `again` would move something */
export function useSteadyOrder<T extends { id: string }>(rows: T[], sort: Sort, valueOf: (row: T, id: string) => SortValue): { rows: T[]; stale: boolean; again: () => void } {
  const kept = useRef<{ sort: Sort; ids: string[] }>({ sort: null, ids: [] });
  const value = useRef(valueOf);
  value.current = valueOf;
  const [turn, setTurn] = useState(0);
  const done = useRef(0);
  const out = useMemo(() => {
    const sorted = sortRows(rows, sort, value.current);
    let now = sorted;
    if (sort && kept.current.sort === sort && done.current === turn) {
      const byId = new Map(sorted.map((r) => [r.id, r]));
      now = kept.current.ids.flatMap((id) => byId.get(id) ?? []);
      const had = new Set(kept.current.ids);
      if (now.length < sorted.length) now = [...now, ...rows.filter((r) => !had.has(r.id))];
    }
    kept.current = { sort, ids: now.map((r) => r.id) };
    done.current = turn;
    return { rows: now, stale: now.some((r, i) => r !== sorted[i]) };
  }, [rows, sort, turn]);
  return { ...out, again: () => setTurn((n) => n + 1) };
}

export type RowSlot = number | { from: number; rows: number };
/** The rows to draw and the gaps between them, top to bottom. `keep` stays drawn wherever the list is scrolled to: the row with the focus must not vanish */
export function rowSlots(count: number, from: number, to: number, keep: number[] = []): RowSlot[] {
  const want = new Set(keep.filter((i) => i >= 0 && i < count));
  for (let i = Math.max(0, from); i < Math.min(count, to); i++) want.add(i);
  const out: RowSlot[] = [];
  let next = 0;
  for (const i of [...want].sort((a, b) => a - b)) {
    if (i > next) out.push({ from: next, rows: i - next });
    out.push(i);
    next = i + 1;
  }
  if (next < count) out.push({ from: next, rows: count - next });
  return out;
}

/** Up to here every row is drawn, so the browser's own search finds all of them */
const DRAW_ALL = 200;
/** Which rows of a long table to draw. All rows are `height` px high; `box` is the .ds-table and has to be there from the first render. For lists that aren't tables: the height of what stays on `top`, from how many rows on some are left out, and how many `spare` ones are drawn above what shows (twice as many below) */
export function useRowWindow(box: RefObject<HTMLElement | null>, count: number, height: number, keep: number[] = [], { top: head = TABLE_HEAD, all: upTo = DRAW_ALL, spare = 8 }: { top?: number; all?: number; spare?: number } = {}) {
  const { height: tall } = useSize(box);
  const [first, setFirst] = useState(0);
  const page = Math.max(1, Math.floor(((tall || 12 * height + head) - head) / height) - 1);
  const all = count <= upTo;
  // In steps of four rows, so scrolling draws once in a while and not on every pixel
  const read = () => { if (box.current) setFirst(Math.floor(box.current.scrollTop / height / 4) * 4); };
  useLayoutEffect(read, [all, height, count]); // eslint-disable-line react-hooks/exhaustive-deps
  // The steps and two half rows at the edges take five. With fewer than three spare ones a gap would show at the bottom
  const more = Math.max(3, spare);
  const from = Math.max(0, Math.min(first, count - page) - more);
  return {
    slots: all ? rowSlots(count, 0, count) : rowSlots(count, from, from + page + 3 * more, keep),
    // At once, in the frame of the scroll. Otherwise a quick one shows empty rows for a moment
    onScroll: () => { if (!all) flushSync(read); },
    /** For Page Up and Page Down */
    page,
    /** Scrolls a row into sight, out from under the head */
    show(i: number) {
      const el = box.current;
      if (!el) return;
      const [top, view] = [i * height, el.clientHeight - head];
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + height > el.scrollTop + view) el.scrollTop = top + height - view;
      if (!all) read();
    },
  };
}

/** Focus for something the next render brings: call it next to the state change, and the focus is there before anybody sees the page */
export function useLanding(find: () => HTMLElement | null | undefined): () => void {
  const [turn, setTurn] = useState(0);
  const latest = useRef(find);
  latest.current = find;
  useLayoutEffect(() => { if (turn) latest.current()?.focus({ preventScroll: true }); }, [turn]);
  return () => setTurn((n) => n + 1);
}

/** Whether the card is too narrow for one line per row. In script, not @container: the window needs the row height, and both must agree. 0 is the width before the first layout */
export const isNarrow = (width: number) => width > 0 && width < TABLE_FROM;

/** Room for the rows that are not drawn */
export const RowGap = ({ height }: { height: number }) => <tr role="presentation" className="ds-table__gap" style={{ height }} />;

/** A column's head: its name is the button that sorts. Give `keys` from a horizontal useRoving, the heads are one tab stop. `before` is for a checkbox */
export function SortHead({ id, title, numeric, sort, onSort, keys, before, children, ...rest }: HeadCell & { before?: ReactNode; sort: Sort; onSort: (id: string, numeric?: boolean) => void; keys?: Omit<ReturnType<ReturnType<typeof useRoving>["item"]>, "ref"> & { ref: (el: HTMLElement | null) => void } } & Omit<ComponentPropsWithRef<"th">, "id" | "title">) {
  const mine = sort?.id === id;
  return (
    <th role="columnheader" scope="col" data-numeric={numeric ? "" : undefined} aria-sort={!mine ? "none" : sort.down ? "descending" : "ascending"} {...rest}>
      {before}
      <button type="button" className="ds-table__sort" title={title} {...keys} onClick={() => onSort(id, numeric)}>
        <span>{title}</span>
        <svg width={10} height={10} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-down={(mine && sort.down) || undefined}><path d="M5 8.2V1.8M2.4 4.4 5 1.8l2.6 2.6" /></svg>
      </button>
      {children}
    </th>
  );
}

export const TableStyle = () => <Style name="table">{tableCss}</Style>;

/*
 * .ds-table is the box that scrolls. It holds a real <table> with its roles written out, because every row is a CSS
 * grid with the same --cols: that keeps columns in line when only some rows are drawn, and lets a row take two lines.
 */
const tableCss = `
.ds-table { position: relative; box-sizing: border-box; height: 100%; overflow: auto; overscroll-behavior: contain; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
/* A table wider than its card sets a min-width here and scrolls sideways in its own box */
.ds-table__in { position: relative; }
.ds-table :is(table, thead, tbody) { display: block; width: auto; border-spacing: 0; }
.ds-table tr { position: relative; display: grid; grid-template-columns: var(--cols); align-items: center; box-sizing: border-box; }
.ds-table tbody tr { height: 32px; border-bottom: 0.5px solid var(--ds-border); }
.ds-table tbody tr:last-child { border-bottom: 0; }
.ds-table tr.ds-table__gap { display: block; border: 0; }
.ds-table :is(th, td) { display: flex; align-items: center; box-sizing: border-box; min-width: 0; height: 100%; padding: 0 8px; overflow: hidden; white-space: nowrap; text-align: start; font-weight: 400; }
.ds-table :is(th, td):first-child { padding-inline-start: 16px; }
.ds-table :is(th, td):last-child { padding-inline-end: 16px; }
.ds-table [data-numeric] { justify-content: flex-end; font-variant-numeric: tabular-nums; }
/* Opaque, because rows scroll under it */
.ds-table thead { position: sticky; z-index: 3; top: 0; background: var(--ds-subtle-solid); }
.ds-table thead tr { height: 28px; border-bottom: 0.5px solid var(--ds-border); }
.ds-table thead th { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-table__sort { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 4px; min-width: 0; height: 24px; margin-inline: -4px; padding-inline: 4px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-table [data-numeric] > .ds-table__sort { flex-direction: row-reverse; }
.ds-table__sort > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-table__sort > svg { flex: none; opacity: 0; transition: transform var(--ds-dur-2) var(--ds-ease), opacity var(--ds-dur-1) ease; }
.ds-table__sort > svg[data-down] { transform: rotate(180deg); }
.ds-table__sort:is(:hover, :focus-visible) > svg { opacity: 0.5; }
.ds-table th:not([aria-sort="none"]) > .ds-table__sort { color: var(--ds-ink); }
.ds-table th:not([aria-sort="none"]) > .ds-table__sort > svg { opacity: 1; }
.ds-table__sort:hover { color: var(--ds-ink); }
.ds-table__sort:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-table tbody tr:hover:not(.ds-table__gap) { background: var(--ds-subtle); }
.ds-table tbody tr[data-on]:not(.ds-table__gap) { background: var(--ds-subtle-strong); }
.ds-table__quiet { color: var(--ds-muted); }
/* A row that opens: the button in its first cell reaches over all of it. A role on the row would take it out of the table */
.ds-table__open { all: unset; display: flex; align-items: center; gap: 6px; flex: 1 1 0; min-width: 0; cursor: pointer; }
.ds-table__open::after { content: ""; position: absolute; z-index: 1; inset: 0; }
.ds-table tbody .ds-table__open:focus-visible { outline: none; }
/* On the row and not on the button: a table that scrolls sideways would cut the button's ring off at its first cell */
.ds-table tbody tr:has(.ds-table__open:focus-visible)::after { content: ""; position: absolute; z-index: 4; inset: 0; border-radius: var(--ds-radius-sm); outline: 2px solid var(--ds-focus); outline-offset: -2px; pointer-events: none; }
.ds-table__open > :is(span, em) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-table__open > em { font-style: normal; font-size: 12px; line-height: 20px; color: var(--ds-muted); }
/* Under the box, over the line of the last row in sight, so there is one line and not two */
.ds-table__foot { position: relative; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 4px 16px; box-sizing: border-box; min-height: 36px; margin-top: -1px; padding: 0 12px 0 16px; border-top: 0.5px solid var(--ds-border); background: var(--ds-surface); font: 400 12px/16px var(--ds-font); color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-table__empty { margin: 0; padding: 28px 24px 32px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-table__wait { display: grid; padding: 0 16px; }
/* Below 560px: two lines a row, name and state, then the two values that matter. The heads become one line of sort buttons */
.ds-table[data-narrow] tbody tr[data-index] { height: 48px; grid-template-rows: 20px 16px; align-content: center; column-gap: 8px; padding-inline: 16px; }
.ds-table[data-narrow] tbody tr[data-index] > * { height: auto; padding: 0; }
.ds-table[data-narrow] tbody [data-numeric] { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-table[data-narrow] thead tr { display: flex; gap: 12px; padding-inline: 16px; overflow-x: auto; scrollbar-width: none; }
.ds-table[data-narrow] thead th { flex: none; width: auto; padding: 0; overflow: visible; }
.ds-table[data-narrow] .ds-table__sort { flex-direction: row; }
@media (prefers-reduced-motion: reduce) { .ds-table__sort > svg { transition: none; } }
`;
