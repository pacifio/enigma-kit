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

/** A place in a recording that moves while it plays, and stops at the end. With `loop` it rests there for so many ms and starts over. Time that nobody saw, such as in a hidden tab, is not played */
export function usePlayhead(length: number, { at: atProp, defaultAt = 0, onChange, speed = 1, autoPlay = false, loop }: { at?: number; defaultAt?: number; onChange?: (at: number) => void; speed?: number; autoPlay?: boolean; loop?: number }) {
  const [at, setAt] = useControllable(atProp, defaultAt, onChange);
  const [on, setOn] = useState(autoPlay);
  const playing = on && length > 0 && (at < length || loop !== undefined);
  const wall = useNow(playing, 100);
  const last = useRef<{ wall: number; ticks: number } | null>(null);
  const [rested, setRested] = useState(0);
  const latest = useRef({ length, speed, at, loop, rested });
  latest.current = { length, speed, at, loop, rested };
  useEffect(() => {
    const before = last.current;
    last.current = playing ? { wall, ticks: (before?.ticks ?? 0) + 1 } : null;
    // The first value is an old one if nothing else on the page is counting, so the first step is left out
    if (!playing || !before || before.ticks < 2 || wall <= before.wall) return;
    const passed = Math.min(1000, wall - before.wall);
    const { at: here, length: end, loop: rest, rested: sofar } = latest.current;
    if (here < end) {
      setAt((t) => Math.min(latest.current.length, t + passed * latest.current.speed));
    } else if (rest !== undefined && sofar + passed < rest) setRested(sofar + passed);
    else if (rest !== undefined) {
      setRested(0);
      setAt(0);
    }
  }, [wall, playing, setAt]);
  return {
    at: Math.min(at, length),
    playing,
    /** Ms it has rested at the end, with `loop` */
    rested,
    seek: (t: number) => {
      setRested(0);
      setAt(Math.max(0, Math.min(length, t)));
    },
    toggle: () => {
      if (!playing && at >= length) {
        setRested(0);
        setAt(0);
      }
      setOn(!playing);
    },
  };
}
