"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export type DragState = { dx: number; dy: number; x: number; y: number };

/**
 * Pointer dragging for thresholds, time windows, cards and splitters. Starts after a few pixels, so a click stays a
 * click; Escape cancels. Every drag in this kit also needs a keyboard way to do the same thing – this hook is only
 * the pointer half. On touch the handle blocks scrolling (touch-action), so put it on a grip, not on a whole card in
 * a list people scroll.
 */
export function useDrag({ onStart, onMove, onEnd, threshold = 4 }: { onStart?: () => void; onMove: (s: DragState) => void; onEnd: (s: DragState, cancelled: boolean) => void; threshold?: number }) {
  const [dragging, setDragging] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const handlers = useRef({ onStart, onMove, onEnd });
  handlers.current = { onStart, onMove, onEnd };
  useEffect(() => () => stop.current?.(), []);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const from = { x: e.clientX, y: e.clientY };
    let moved = false;
    const at = (ev: PointerEvent): DragState => ({ dx: ev.clientX - from.x, dy: ev.clientY - from.y, x: ev.clientX, y: ev.clientY });
    let last: DragState = { dx: 0, dy: 0, ...from };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      last = at(ev);
      if (!moved) {
        if (Math.hypot(last.dx, last.dy) < threshold) return;
        moved = true;
        setDragging(true);
        handlers.current.onStart?.();
      }
      ev.preventDefault();
      handlers.current.onMove(last);
    };
    const finish = (cancelled: boolean) => {
      off();
      if (moved) {
        setDragging(false);
        handlers.current.onEnd(last, cancelled);
      }
    };
    const up = (ev: PointerEvent) => ev.pointerId === e.pointerId && finish(false);
    const cancel = (ev: PointerEvent) => ev.pointerId === e.pointerId && finish(true);
    const key = (ev: globalThis.KeyboardEvent) => ev.key === "Escape" && finish(true);
    // The click that follows a drag must not activate what was dragged
    const click = (ev: MouseEvent) => {
      if (moved) {
        ev.stopPropagation();
        ev.preventDefault();
      }
    };
    const off = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      setTimeout(() => window.removeEventListener("click", click, true));
      stop.current = null;
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    window.addEventListener("click", click, true);
    stop.current = off;
  };
  // Without user-select a mouse drag marks the text it passes over
  return { dragging, handle: { onPointerDown, style: { touchAction: "none", userSelect: "none", WebkitUserSelect: "none" } as const } };
}
