"use client";

import { useCallback, useRef, useSyncExternalStore, useState } from "react";
import { formatRough, waitInWords } from "./format";

/*
 * One timer per interval for the whole page. Fifty running rows tick together on one setInterval instead of drifting
 * apart on fifty, and nothing ticks while the tab is hidden or nobody is listening.
 */

type Store = { now: number; listeners: Set<() => void>; timer: ReturnType<typeof setInterval> | null };
const stores = new Map<number, Store>();

function storeFor(every: number): Store {
  let s = stores.get(every);
  if (!s) stores.set(every, (s = { now: Date.now(), listeners: new Set(), timer: null }));
  return s;
}

function tick(s: Store) {
  s.now = Date.now();
  s.listeners.forEach((l) => l());
}

function sync(every: number, s: Store) {
  const run = s.listeners.size > 0 && (typeof document === "undefined" || !document.hidden);
  if (run && !s.timer) s.timer = setInterval(() => tick(s), every);
  if (!run && s.timer) {
    clearInterval(s.timer);
    s.timer = null;
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    for (const [every, s] of stores) {
      if (!document.hidden && s.listeners.size) tick(s);
      sync(every, s);
    }
  });
}

/**
 * The current time in epoch ms, ticking only while `active`. Pass `controlled` to drive a component from your own
 * clock (a replay, a test, a screenshot).
 */
export function useNow(active: boolean, every = 1000, controlled?: number): number {
  const s = storeFor(every);
  const listen = active && controlled === undefined;
  const subscribe = useCallback(
    (fn: () => void) => {
      if (!listen) return () => {};
      if (!s.listeners.size) s.now = Date.now();
      s.listeners.add(fn);
      sync(every, s);
      return () => {
        s.listeners.delete(fn);
        sync(every, s);
      };
    },
    [listen, every, s],
  );
  const live = useSyncExternalStore(subscribe, () => s.now, () => 0);
  // Once inactive, stay on the last value seen instead of following ticks other components caused
  const last = useRef(live);
  if (listen) last.current = live;
  return controlled ?? last.current;
}

/** Ms between start and end – counting while there is no end */
export function useElapsed(startedAt: number | undefined, endedAt?: number, every = 1000): number {
  const now = useNow(startedAt !== undefined && endedAt === undefined, every);
  return startedAt === undefined ? 0 : Math.max(0, (endedAt ?? now) - startedAt);
}

/**
 * Whether `ms` have passed since `key` became what it is; null is off. It counts ticks of the shared clock instead of
 * reading the time, so it is never early: at most one tick late
 */
export function usePassed(key: string | number | null, ms: number, every = 100): boolean {
  const need = Math.ceil(ms / every) + 1;
  const [at, setAt] = useState({ key, now: 0, ticks: 0 });
  const passed = at.key === key && at.ticks > need;
  const now = useNow(key !== null && !passed, every);
  if (at.key !== key) setAt({ key, now, ticks: 0 });
  else if (key !== null && !passed && at.now !== now) setAt({ key, now, ticks: at.ticks + 1 });
  return key !== null && passed;
}

/**
 * The latest value, but each one for at least `gap` ms: what comes faster is skipped, and the last one always shows.
 * `id` says when it is another one, and a new `urgent` doesn't wait
 */
export function useCalm<T>(value: T, id: string, urgent: string, gap = 400): T {
  const [shown, setShown] = useState({ id, urgent, turn: 0 });
  const held = useRef(value);
  const passed = usePassed(shown.turn || null, gap);
  const same = shown.id === id && shown.urgent === urgent;
  if (!same && (!shown.turn || passed || shown.urgent !== urgent)) setShown({ id, urgent, turn: shown.turn + 1 });
  // A ref and not state: a value may be a new object in every render
  if (same) held.current = value;
  return held.current;
}

/**
 * Whether an estimate is so far from the printed one that it is worth another number: a tenth less, or a quarter more.
 * Time runs down by itself. More of it is news, and wobbling isn't
 */
export function differs(printed: number | undefined, eta: number | undefined): boolean {
  if (printed === undefined || eta === undefined) return printed !== eta;
  return eta < printed * 0.9 || eta > printed * 1.25;
}

/** "about 4 minutes left" */
export function timeLeft(eta: number): string {
  if (eta < 45_000) return "less than a minute left";
  return `about ${eta < 3_570_000 ? waitInWords(Math.max(1, Math.round(eta / 60_000)) * 60_000) : formatRough(eta)} left`;
}

/** The last estimate worth printing. For everything live that says how long it still takes. A new `urgent` shows at once */
export function useSteady(eta: number | undefined, urgent: string): number | undefined {
  const real = eta !== undefined && Number.isFinite(eta) ? Math.max(0, eta) : undefined;
  const [printed, setPrinted] = useState(real);
  if (differs(printed, real)) setPrinted(real);
  return useCalm(printed, String(printed), urgent, 2000);
}
