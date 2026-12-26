"use client";

import { useEffect, useRef, useState } from "react";
import { useNow } from "./clock";
import { type Span } from "./model";
import { useControllable } from "./state";

/* A finished run, played again: the data as it stood at a moment, and the moment that moves */

/** The spans as they stood at `now`. What ended later was still going on, what began later wasn't there */
export function spansAt(spans: Span[], now: number): Span[] {
  return spans.flatMap((s) => {
    if (s.start > now || s.status === "queued" || s.status === "skipped") return [];
    if (s.end === undefined || s.end <= now) return [s];
    return [{ ...s, end: undefined, status: s.kind === "human" ? "waiting" as const : "running" as const, error: undefined, output: undefined }];
  });
}

/** A place in a recording that moves while it plays, and stops at the end. Time that nobody saw, such as in a hidden tab, is not played */
export function usePlayhead(length: number, { at: atProp, defaultAt = 0, onChange, speed = 1, autoPlay = false }: { at?: number; defaultAt?: number; onChange?: (at: number) => void; speed?: number; autoPlay?: boolean }) {
  const [at, setAt] = useControllable(atProp, defaultAt, onChange);
  const [on, setOn] = useState(autoPlay);
  const playing = on && at < length;
  const wall = useNow(playing, 100);
  const last = useRef<{ wall: number; ticks: number } | null>(null);
  const latest = useRef({ length, speed });
  latest.current = { length, speed };
  useEffect(() => {
    const before = last.current;
    last.current = playing ? { wall, ticks: (before?.ticks ?? 0) + 1 } : null;
    // The first value is an old one if nothing else on the page is counting, so the first step is left out
    if (playing && before && before.ticks > 1 && wall > before.wall) setAt((t) => Math.min(latest.current.length, t + Math.min(1000, wall - before.wall) * latest.current.speed));
  }, [wall, playing, setAt]);
  return {
    at: Math.min(at, length),
    playing,
    seek: (t: number) => setAt(Math.max(0, Math.min(length, t))),
    toggle: () => {
      if (!playing && at >= length) setAt(0);
      setOn(!playing);
    },
  };
}
