"use client";

import { useCallback, useRef, useState } from "react";

/** Controlled when `value` is given, otherwise its own state – every open / selected / mode prop in the kit uses this */
export function useControllable<T>(value: T | undefined, initial: T, onChange?: (next: T) => void): [T, (next: T | ((prev: T) => T)) => void] {
  const [own, setOwn] = useState(initial);
  const current = value === undefined ? own : value;
  const latest = useRef({ current, onChange, controlled: value !== undefined });
  latest.current = { current, onChange, controlled: value !== undefined };
  const set = useCallback((next: T | ((prev: T) => T)) => {
    const { current: prev, onChange: report, controlled } = latest.current;
    const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
    if (Object.is(resolved, prev)) return;
    if (!controlled) setOwn(resolved);
    latest.current.current = resolved;
    report?.(resolved);
  }, []);
  return [current, set];
}

/** Adds or removes one id – for folded branches, selections, pinned items */
export const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

type Past<T> = { value: T; what: string }[];
/**
 * Undo and redo around a value that may be controlled. A change from outside empties the list, because going back
 * would undo somebody else's work; the same value sent back by a server doesn't.
 */
export function useUndo<T>(value: T, set: (next: T) => void) {
  const [{ past, future }, setLists] = useState<{ past: Past<T>; future: Past<T> }>({ past: [], future: [] });
  const [seen, setSeen] = useState(value);
  const mine = useRef(value);
  if (seen !== value) {
    setSeen(value);
    if (value !== mine.current && JSON.stringify(value) !== JSON.stringify(mine.current)) setLists({ past: [], future: [] });
  }
  const go = (next: T) => { mine.current = next; set(next); };
  const back = past.at(-1);
  const forth = future.at(-1);
  return {
    commit: (next: T, what: string) => {
      if (next === value) return false;
      setLists({ past: [...past, { value, what }].slice(-100), future: [] });
      go(next);
      return true;
    },
    undo: back && (() => { setLists({ past: past.slice(0, -1), future: [...future, { value, what: back.what }] }); go(back.value); return back.what; }),
    redo: forth && (() => { setLists({ past: [...past, { value, what: forth.what }], future: future.slice(0, -1) }); go(forth.value); return forth.what; }),
    undoes: back?.what,
    redoes: forth?.what,
  };
}

/** The newest value that was there, for as long as the next one isn't. */
export function useLastKnown<T>(value: T | undefined): { shown: T | undefined; old: boolean } {
  const last = useRef(value);
  if (value !== undefined) last.current = value;
  return { shown: last.current, old: value === undefined && last.current !== undefined };
}
