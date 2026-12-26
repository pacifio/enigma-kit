"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** What went wrong in the words of whoever threw it, or `fallback` when there are none */
export const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : typeof e === "string" && e ? e : fallback);

/**
 * Something a person sets off that may take time: Approve, Retry, Revoke. It can't be sent twice (also not by two
 * clicks in one frame), `busy` names the action while its promise is open, `error` says why it failed, and the focus
 * is not lost when its button is switched off or folded away meanwhile – it goes back to the button, or to `heading`
 * (give that a tabIndex of -1) when the button is gone. A focus the person moved elsewhere is left alone.
 */
export function useAction<K extends string = string>(root: RefObject<HTMLElement | null>, heading?: RefObject<HTMLElement | null>) {
  const [busy, setBusy] = useState<K | null>(null);
  const [error, setError] = useState<{ action: K; text: string } | null>(null);
  // A ref, not state: two clicks in the same frame must not both get through
  const locked = useRef(false);
  const came = useRef<HTMLElement | null>(null);
  const settled = useRef(false);
  const alive = useRef(true);
  const [, again] = useState(0);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  /** Resolves to whether it went through. `done` runs only then, and not after the component has gone */
  const run = useCallback(async (action: K, call: () => unknown, { done, fallback = "That didn't work. Nothing was changed." }: { done?: () => void; fallback?: string } = {}): Promise<boolean> => {
    if (locked.current) return false;
    locked.current = true;
    const at = document.activeElement;
    came.current = at instanceof HTMLElement && root.current?.contains(at) ? at : null;
    setError(null);
    let ok = false;
    try {
      const result = call();
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        setBusy(action);
        await result;
      }
      ok = true;
      if (alive.current) done?.();
    } catch (e) {
      if (alive.current) setError({ action, text: errorText(e, fallback) });
    } finally {
      locked.current = false;
      if (alive.current) {
        setBusy(null);
        settled.current = true;
        again((n) => n + 1);
      }
    }
    return ok;
  }, [root]);

  useLayoutEffect(() => {
    if (!settled.current) return;
    settled.current = false;
    const from = came.current;
    came.current = null;
    if (!from) return;
    const at = document.activeElement;
    const lost = !at || at === document.body || (!!root.current?.contains(at) && !!at.closest("[inert]"));
    if (!lost) return;
    const usable = from.isConnected && !from.closest("[inert]") && !from.matches(":disabled");
    (usable ? from : heading?.current)?.focus();
  });

  return { busy, error, run, clearError: useCallback(() => setError(null), []) };
}

/**
 * Like useAction, but one per row: several can be on their way at once, and an error stays with its row.
 * `run` can't be called twice for the same row while it is busy
 */
export function useRowActions() {
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, { action: string; text: string }>>({});
  const locked = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const run = useCallback(async (id: string, action: string, call: () => unknown, { done, fallback }: { done?: (result: unknown) => void; fallback: string }) => {
    if (locked.current.has(id)) return;
    locked.current.add(id);
    setErrors(({ [id]: _, ...rest }) => rest);
    try {
      let result = call();
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        setBusy((b) => ({ ...b, [id]: action }));
        result = await result;
      }
      if (alive.current) done?.(result);
    } catch (e) {
      if (alive.current) setErrors((all) => ({ ...all, [id]: { action, text: errorText(e, fallback) } }));
    } finally {
      locked.current.delete(id);
      if (alive.current) setBusy(({ [id]: _, ...rest }) => rest);
    }
  }, []);
  return { busy, errors, run };
}
