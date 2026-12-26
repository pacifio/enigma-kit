"use client";

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/**
 * The element's own content size, kept current. 0 × 0 before the first layout and while the element isn't there –
 * render nothing size-dependent then. It may show up later, as a chart does once there is data
 */
export function useSize<T extends HTMLElement>(ref: RefObject<T | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const watched = useRef<{ el: T | null; stop: () => void }>({ el: null, stop: () => {} });
  // After every render, because a ref says nothing when its element comes, goes or is replaced
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === watched.current.el) return;
    watched.current.stop();
    const read = () => {
      const width = el?.clientWidth ?? 0;
      const height = el?.clientHeight ?? 0;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    read();
    const ro = new ResizeObserver(read);
    if (el) ro.observe(el);
    watched.current = { el, stop: () => ro.disconnect() };
  });
  useLayoutEffect(
    () => () => {
      watched.current.stop();
      watched.current = { el: null, stop: () => {} };
    },
    [],
  );
  return size;
}

/**
 * Which ends of a scrolling element have more behind them, for fades and lines that show only then. Renders again only
 * when an answer changes, not on every scroll. Both are false while nothing overflows or the element isn't there
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>, orientation: "vertical" | "horizontal" = "vertical"): { start: boolean; end: boolean } {
  const [edges, setEdges] = useState({ start: false, end: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const down = orientation === "vertical";
      // In a right-to-left page scrollLeft counts from 0 downwards
      const at = Math.abs(down ? el.scrollTop : el.scrollLeft);
      const room = down ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
      const start = room > 1 && at > 1;
      const end = room > 1 && room - at > 1;
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    read();
    // The element says when it changes, its children say when what is inside grows or folds
    const ro = new ResizeObserver(read);
    const watch = () => { ro.disconnect(); ro.observe(el); for (const c of el.children) ro.observe(c); read(); };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    el.addEventListener("scroll", read, { passive: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      el.removeEventListener("scroll", read);
    };
  }, [ref, orientation]);
  return edges;
}

export type Box = { x: number; y: number; width: number; height: number };

/**
 * Where every [data-node="id"] sits inside the container, in the container's own untransformed pixels – so connectors
 * stay attached when a card grows, text wraps, or the whole diagram is scaled. Call the returned function after a
 * change ResizeObserver can't see, such as a card that only moved.
 *
 * `scrolled` is for columns inside the container that scroll by themselves: the boxes are where the cards show, not
 * where they would be with nothing scrolled. Call the returned function in the column's onScroll then.
 *
 * `inStep` draws in the same frame. Without it lines trail their dots by one while something unfolds. Only where nothing
 * but lines depends on the boxes: a card that changes its size with them makes the browser report a ResizeObserver loop.
 */
export function useNodeBoxes(container: RefObject<HTMLElement | null>, key: unknown, { scrolled = false, inStep = false }: { scrolled?: boolean; inStep?: boolean } = {}): [Map<string, Box>, () => void] {
  const [boxes, setBoxes] = useState<Map<string, Box>>(() => new Map());
  const last = useRef(boxes);
  const read = useCallback(() => {
    const root = container.current;
    if (!root) return;
    const next = new Map<string, Box>();
    for (const el of root.querySelectorAll<HTMLElement>("[data-node]")) {
      let x = 0;
      let y = 0;
      let cur: HTMLElement | null = el;
      while (cur && cur !== root) {
        x += cur.offsetLeft;
        y += cur.offsetTop;
        cur = cur.offsetParent as HTMLElement | null;
      }
      for (let up = scrolled ? el.parentElement : null; up && up !== root; up = up.parentElement) {
        x -= up.scrollLeft;
        y -= up.scrollTop;
      }
      next.set(el.dataset.node!, { x, y, width: el.offsetWidth, height: el.offsetHeight });
    }
    const prev = last.current;
    const same =
      prev.size === next.size &&
      [...next].every(([id, b]) => {
        const a = prev.get(id);
        return a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
      });
    if (!same) {
      last.current = next;
      setBoxes(next);
    }
  }, [container, scrolled]);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    read();
    const ro = new ResizeObserver(inStep ? () => flushSync(read) : read);
    ro.observe(root);
    root.querySelectorAll("[data-node]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [container, read, key, inStep]);
  return [boxes, read];
}
