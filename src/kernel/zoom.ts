"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { formatClock } from "./format";
import { DUR, EASE, prefersReducedMotion } from "./motion";
import { timeTicks } from "./scale";

/* A time axis that shows a part of itself */

/** Round times inside a zoomed stretch, with as many digits as tell them apart */
export function zoomTicks([from, to]: [number, number], px: number): { ticks: number[]; label: (t: number) => string } {
  const step = timeTicks(to - from, px)[1] ?? to - from;
  const first = Math.ceil(from / step);
  const ticks = step > 0 ? Array.from({ length: Math.max(0, Math.floor(to / step) - first + 1) }, (_, i) => (first + i) * step) : [];
  const digits = step >= 1000 ? 0 : step % 100 ? 2 : 1;
  return { ticks, label: (t) => (digits ? `${(t / 1000).toFixed(digits)}s` : formatClock(t)) };
}

/**
 * Bars that take a new place when `turn` changes glide there, all together, also the ones that were not drawn before:
 * `place` says where any bar belongs, and the one from before the change where it came from. Time that passes doesn't
 * change `turn`, so nothing eases after a clock. Put data-block="id" on the bars.
 */
export function useZoomGlide(box: RefObject<HTMLElement | null>, turn: string, place: (id: string) => { start: number; width: number; row: number } | undefined, row: number, most = 1500) {
  const before = useRef({ turn, place });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { turn, place };
    if (was.turn === turn || prefersReducedMotion()) return;
    const bars = [...(box.current?.querySelectorAll<HTMLElement>("[data-block]") ?? [])];
    if (bars.length > most || !bars[0]?.animate) return;
    // Asked once for all of them: every single question would make the browser work out the styles again
    const active = new Map((box.current!.getAnimations?.({ subtree: true }) ?? []).filter((a) => a.id === "zoom").map((a) => [(a.effect as KeyframeEffect).target, a]));
    // Where the ones still on their way look to be now. All reads first, then all writes
    const now = bars.map((el) => {
      if (!active.has(el)) return null;
      const { insetInlineStart, width, top } = getComputedStyle(el);
      return { insetInlineStart, width, top };
    });
    active.forEach((a) => a.cancel());
    bars.forEach((el, i) => {
      const id = el.dataset.block!;
      const [a, b] = [was.place(id), place(id)];
      if (!a || !b) return;
      const at = (p: { start: number; width: number; row: number }) => ({ insetInlineStart: `${p.start}%`, width: `${p.width}%`, top: `${p.row * row}px` });
      el.animate([now[i] ?? at(a), at(b)], { id: "zoom", duration: DUR.move, easing: EASE });
    });
  });
}
