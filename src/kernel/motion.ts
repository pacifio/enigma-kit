"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
export const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
export const DUR = { press: 120, fade: 160, fold: 220, move: 320, list: 420 } as const;

const query = "(prefers-reduced-motion: reduce)";
export const prefersReducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.(query).matches;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", fn);
      return () => m.removeEventListener("change", fn);
    },
    prefersReducedMotion,
    () => false,
  );
}

/**
 * Calls `then` once something has been on the screen. Diagrams guess their sizes first and measure them before the
 * first picture: what moves until then shouldn't be seen moving. Returns how to call it off
 */
export function afterPaint(then: () => void): () => void {
  // The first frame still measures, the second one comes after it was shown
  let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(then); });
  return () => cancelAnimationFrame(frame);
}

/**
 * Everything with data-glide="id" inside the container glides to its new place whenever the layout changed: rows
 * that reorder, cards that make room, a highlight that moves. Runs after every render of the caller and can be
 * interrupted – a new move starts from where the element is right now, not from its old target.
 */
export function useGlide(container: RefObject<HTMLElement | null>, { duration = DUR.move, enabled = true }: { duration?: number; enabled?: boolean } = {}) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  const running = useRef(new Map<string, Animation>());
  const shown = useRef(false);
  useEffect(() => afterPaint(() => { shown.current = true; }), []);
  // A Fold that opens or closes moves what is below it without a render. Where that ended is where the next move starts
  useEffect(() => {
    const settled = (e: TransitionEvent) => {
      const root = container.current;
      if (e.propertyName !== "grid-template-rows" || !root?.contains(e.target as Node)) return;
      const box = root.getBoundingClientRect();
      for (const el of root.querySelectorAll<HTMLElement>("[data-glide]")) {
        const [id, rect] = [el.dataset.glide!, el.getBoundingClientRect()];
        if (!running.current.has(id)) places.current.set(id, { x: rect.left - box.left + root.scrollLeft, y: rect.top - box.top + root.scrollTop });
      }
    };
    document.addEventListener("transitionend", settled);
    return () => document.removeEventListener("transitionend", settled);
  }, [container]);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    const still = !enabled || !shown.current || prefersReducedMotion();
    // First everything is read, then everything is written. Taking turns would make the browser lay out the page again
    // for each element
    const place = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      return { x: rect.left - box.left + root.scrollLeft, y: rect.top - box.top + root.scrollTop };
    };
    const all = [...root.querySelectorAll<HTMLElement>("[data-glide]")];
    // Where it looks to be now (mid-animation), then where it belongs
    const seen = new Map<string, { x: number; y: number }>();
    for (const el of all) if (running.current.has(el.dataset.glide!)) seen.set(el.dataset.glide!, place(el));
    for (const id of seen.keys()) { running.current.get(id)!.cancel(); running.current.delete(id); }
    for (const el of all) next.set(el.dataset.glide!, place(el));
    for (const el of still ? [] : all) {
      const id = el.dataset.glide!;
      const to = next.get(id)!;
      const from = seen.get(id) ?? places.current.get(id);
      if (!from) continue;
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const anim = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration, easing: EASE });
      running.current.set(id, anim);
      anim.onfinish = () => {
        if (running.current.get(id) === anim) running.current.delete(id);
      };
    }
    places.current = next;
  });
}

/** A number that counts to its new value. Format it yourself; the final frame is always the exact value */
export function useRolling(value: number, duration = 600): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (!Number.isFinite(value) || prefersReducedMotion() || Object.is(from.current, value)) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = Number.isFinite(from.current) ? from.current : value;
    const t0 = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const v = p === 1 ? value : start + (value - start) * (1 - (1 - p) ** 4);
      from.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return shown;
}

/**
 * An element that changes its size glides there, whatever made it change: a pill that opens into a panel, a label
 * that gets longer. It rests at its natural size, so nothing has to be measured by hand, and it can be interrupted.
 * The first child keeps its final width on the way, or its text would wrap anew in every frame. Give the element
 * `overflow: clip`. Runs after every render of the caller; call it after useGlide.
 */
export function useMorph(ref: RefObject<HTMLElement | null>, { duration = DUR.move }: { duration?: number } = {}) {
  type Size = { width: number; height: number };
  const last = useRef<Size | null>(null);
  const run = useRef<{ from: Size; to: Size; anims: Animation[] } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = (): Size => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    };
    const near = (a: Size, b: Size) => Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
    const before = run.current;
    const seen = before ? size() : last.current;
    const time = before?.anims[0].currentTime ?? 0;
    before?.anims.forEach((a) => a.cancel());
    run.current = null;
    const to = size();
    last.current = to;
    // Another render on the way to the same size goes on where it was instead of starting over
    const same = before && near(before.to, to);
    const from = same ? before.from : seen;
    if (!from || near(from, to) || prefersReducedMotion()) return;
    const px = (s: Size) => ({ width: `${s.width}px`, height: `${s.height}px` });
    const how = { duration, easing: EASE };
    const anims = [el.animate([px(from), px(to)], how)];
    const inner = el.firstElementChild;
    if (inner) anims.push(inner.animate([{ width: `${to.width}px` }, { width: `${to.width}px` }], how));
    if (same) anims.forEach((a) => (a.currentTime = time));
    const mine = (run.current = { from, to, anims });
    anims[0].onfinish = () => {
      if (run.current === mine) run.current = null;
    };
  });
}
