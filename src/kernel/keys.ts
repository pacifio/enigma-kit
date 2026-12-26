"use client";

import { useRef, useState, type KeyboardEvent } from "react";

/**
 * One tab stop for a set of items, arrow keys inside it – lists, bars on a timeline, cells, nodes. Give `columns` for
 * a grid. Spread item(i) on each item.
 */
export function useRoving(
  count: number,
  { orientation = "vertical", columns, loop = false, onActivate }: { orientation?: "vertical" | "horizontal" | "both"; columns?: number; loop?: boolean; onActivate?: (index: number) => void } = {},
) {
  const [at, setAt] = useState(0);
  const els = useRef(new Map<number, HTMLElement>());
  const current = count ? Math.min(at, count - 1) : 0;
  const go = (i: number) => {
    const next = loop ? ((i % count) + count) % count : Math.min(count - 1, Math.max(0, i));
    setAt(next);
    els.current.get(next)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // In a right-to-left page the left arrow means "next"
    const rtl = getComputedStyle(e.currentTarget as Element).direction === "rtl" ? -1 : 1;
    const v = orientation !== "horizontal";
    const h = orientation !== "vertical" || !!columns;
    const moves: Record<string, number | undefined> = {
      ArrowDown: v ? i + (columns ?? 1) : undefined,
      ArrowUp: v ? i - (columns ?? 1) : undefined,
      ArrowRight: h ? i + rtl : undefined,
      ArrowLeft: h ? i - rtl : undefined,
      Home: 0,
      End: count - 1,
    };
    const to = moves[e.key];
    if (to !== undefined) {
      e.preventDefault();
      // In a grid, a step down from the last row stays put instead of jumping sideways
      if (columns && (e.key === "ArrowDown" || e.key === "ArrowUp") && (to < 0 || to >= count)) return;
      go(to);
    } else if ((e.key === "Enter" || e.key === " ") && onActivate && e.target === e.currentTarget) {
      e.preventDefault();
      onActivate(i);
    }
  };
  return {
    current,
    focus: go,
    item: (i: number) => ({
      tabIndex: i === current ? 0 : -1,
      ref: (el: HTMLElement | SVGElement | null) => {
        if (el) els.current.set(i, el as HTMLElement);
        else els.current.delete(i);
      },
      onKeyDown: (e: KeyboardEvent) => onKeyDown(e, i),
      onFocus: () => setAt(i),
    }),
  };
}

/**
 * For shortcuts that listen to the whole page: true when the key belongs to somebody else, because a person is typing
 * or is inside a widget with keys of its own. `own` is the component that listens; a widget around it doesn't count.
 */
export function keysTaken(e: Event, own?: HTMLElement | null): boolean {
  // The composed path sees into web components, where e.target would only be their shell
  const at = e.composedPath()[0];
  if (!(at instanceof Element)) return false;
  if (at.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='searchbox'], [role='combobox']")) return true;
  const widget = at.closest("dialog, [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [role='tree'], [role='grid'], [role='treegrid'], [role='slider']");
  return !!widget && !(own && widget.contains(own));
}
