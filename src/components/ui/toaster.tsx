"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { cx, StatusGlyph, Style, useAction, useDrag, useNow, stackPlaces, type StackPlace } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Spinner } from "./spinner-clean";

/*
 * Toaster – short messages from anywhere: toast("Draft saved") is all it takes.
 * Built for this kit from specs/components/toaster.md; the first of the "Card decks" family.
 *
 * The toasts live in a list outside React, so a call works before the component is there and from code that has no
 * component. The component draws that list and keeps the time. What was hard is not to take anything away from someone
 * who is reading: the time stands still under a pointer, with the focus and in a hidden tab, and what arrives
 * meanwhile waits instead of moving the button they aim at.
 */

/* ---------- The stack, for any deck of cards ---------- */
/* ---------- The list, outside React ---------- */

export type ToastKind = "plain" | "success" | "error" | "info" | "loading";
export type ToastOptions = {
  /** An id that is on screen already changes that toast in place and starts its time over */
  id?: string;
  description?: string;
  /** Closes the toast, unless `event.preventDefault()` was called. Return a promise and it closes once that is through */
  action?: { label: string; onClick: (event: MouseEvent) => void | Promise<unknown> };
  /**
   * Ms on screen. Without it, errors, running work and toasts with an action stay until someone closes them. Give an
   * action a time only if it can also be found somewhere that lasts
   */
  duration?: number;
  /** Sends it to the Toaster with this `id` */
  toaster?: string;
  /** However it went away */
  onDismiss?: () => void;
};
type Toast = ToastOptions & { id: string; title: string; kind: ToastKind; /** Higher is newer */ seq: number; /** Counts up with every change in place */ version: number };
type Message<T> = string | { title: string; description?: string } | ((value: T) => string | { title: string; description?: string });

let all: readonly Toast[] = [];
let count = 0;
const listeners = new Set<() => void>();
const none: readonly Toast[] = [];
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
const commit = (next: readonly Toast[]) => {
  all = next;
  listeners.forEach((l) => l());
};

function show(kind: ToastKind, title: string, options: ToastOptions = {}): string {
  const id = options.id ?? `toast-${++count}`;
  const old = all.find((t) => t.id === id);
  // Newest first
  if (old) commit(all.map((t) => (t === old ? { ...options, id, title, kind, seq: old.seq, version: old.version + 1, toaster: options.toaster ?? old.toaster } : t)));
  else commit([{ ...options, id, title, kind, seq: ++count, version: 0 }, ...all]);
  return id;
}

function dismiss(id?: string) {
  const gone = all.filter((t) => id === undefined || t.id === id);
  if (!gone.length) return;
  commit(all.filter((t) => !gone.includes(t)));
  gone.forEach((t) => t.onDismiss?.());
}

/** One toast for a piece of work: running, then done or failed in the same place. Gives your promise back */
function promise<T>(work: Promise<T> | (() => Promise<T>), text: { loading: Message<void>; success: Message<T>; error: Message<unknown> }, options: ToastOptions = {}): Promise<T> {
  const read = <V,>(m: Message<V>, value: V) => {
    const r = typeof m === "function" ? m(value) : m;
    return typeof r === "string" ? { title: r } : r;
  };
  const { action, ...rest } = options;
  const first = read(text.loading, undefined);
  const id = show("loading", first.title, { ...rest, duration: undefined, description: first.description ?? rest.description });
  const end = (kind: "success" | "error", m: { title: string; description?: string }) => {
    // Closed while it ran: a success is no news then, a failure is
    if (kind === "success" && !all.some((t) => t.id === id)) return;
    show(kind, m.title, { ...rest, action: kind === "success" ? action : undefined, id, description: m.description, duration: kind === "error" ? undefined : rest.duration });
  };
  const running = typeof work === "function" ? work() : work;
  running.then((v) => end("success", read(text.success, v)), (e) => end("error", read(text.error, e)));
  return running;
}

export const toast = Object.assign((title: string, options?: ToastOptions) => show("plain", title, options), {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  loading: (title: string, options?: ToastOptions) => show("loading", title, options),
  promise,
  /** One toast, or all of them */
  dismiss,
});

/* ---------- The component ---------- */

export type ToasterProps = {
  position?: "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
  /** Inside the nearest positioned ancestor instead of the window */
  inline?: boolean;
  /** Shows only toasts sent with `{ toaster: id }`; without it, only those sent without one */
  id?: string;
  /** Ms on screen for toasts that go away by themselves */
  duration?: number;
  /** How many are on screen. Older ones wait, and their time waits with them */
  visible?: number;
  /** Always side by side, not only under the pointer and with the focus */
  expand?: boolean;
  /** Moves the focus to the newest toast: a KeyboardEvent.key. null for none */
  hotkey?: string | null;
  label?: string;
  className?: string;
};

const TICK = 200;
const TOP: Partial<Record<ToastKind, "alert">> = { error: "alert" };

export function Toaster({ position = "bottom-right", inline, id, duration = 4000, visible = 3, expand, hotkey = "F8", label = "Notifications", className }: ToasterProps) {
  const every = useSyncExternalStore(subscribe, () => all, () => none);
  const items = useMemo(() => every.filter((t) => t.toaster === id), [every, id]);
  const root = useRef<HTMLElement>(null);
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const measured = useCallback((key: string, height: number) => setHeights((h) => (h[key] === height ? h : { ...h, [key]: height })), []);

  // The newest toast that was there when someone came to read. null while nobody is
  const [held, setHeld] = useState<number | null>(null);
  const hold = () => setHeld((h) => h ?? items[0]?.seq ?? null);
  const settled = held === null ? items : items.filter((t) => t.seq <= held);
  const list = settled.length ? settled : items;
  const shown = list.slice(0, visible);
  const open = expand || (held !== null && settled.length > 0);
  const waiting = items.length - shown.length;
  useEffect(() => {
    // Nothing left to read: whatever came meanwhile is let in
    if (held !== null && !settled.length) setHeld(null);
  }, [held, settled.length]);

  // A toast that is gone stays as a picture of itself until it has faded
  const [seen, setSeen] = useState(shown);
  const [ghosts, setGhosts] = useState<readonly Toast[]>([]);
  if (seen.length !== shown.length || seen.some((t, i) => t !== shown[i])) {
    setSeen(shown);
    const gone = seen.filter((t) => !every.some((x) => x.id === t.id));
    if (gone.length || ghosts.some((g) => shown.some((t) => t.id === g.id))) setGhosts([...ghosts, ...gone].filter((g) => !shown.some((t) => t.id === g.id)).slice(-visible));
  }

  const { places, height } = stackPlaces(shown.map((t) => heights[t.id] ?? 0), { open, visible });
  const last = useRef(new Map<string, StackPlace>());
  shown.forEach((t, i) => last.current.set(t.id, places[i]));
  const cards = [...shown.map((t) => ({ t, gone: false })), ...ghosts.map((t) => ({ t, gone: true }))].sort((a, b) => b.t.seq - a.t.seq);
  const any = cards.length > 0;

  // The top layer, so no menu and no card's overflow covers it. Shown anew for a first toast, it is on top again
  useLayoutEffect(() => {
    const el = root.current;
    if (inline || !any || !el || !("showPopover" in el)) return;
    el.showPopover();
    return () => {
      if (el.isConnected) el.hidePopover();
    };
  }, [any, inline]);

  /* ---- Focus: in with the key, on to the next one, and back where it came from ---- */
  const origin = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const at = document.activeElement;
    const card = at instanceof HTMLElement && root.current?.contains(at) ? at.closest<HTMLElement>("[data-gone]") : null;
    if (!card) return;
    const left = [...root.current!.querySelectorAll<HTMLElement>(".ds-toast:not([data-gone])")];
    const next = left.find((el) => Number(el.dataset.seq) < Number(card.dataset.seq)) ?? left[left.length - 1];
    if (next) next.focus();
    else if (origin.current?.isConnected) origin.current.focus();
  });
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const front = root.current?.querySelector<HTMLElement>(".ds-toast:not([data-gone])");
      if (e.key !== hotkey || e.defaultPrevented || !front) return;
      e.preventDefault();
      front.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);
  useEffect(() => {
    if (held === null) return;
    // A finger has no "leave": a tap beside the stack closes it
    const onDown = (e: globalThis.PointerEvent) => e.target instanceof Node && !root.current?.contains(e.target) && setHeld(null);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [held]);
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const at = (e.target as HTMLElement).closest<HTMLElement>("[data-toast]")?.dataset.toast;
    if (!at) return;
    e.preventDefault();
    dismiss(at);
  }

  const [side] = position.split("-");
  // Live regions only speak about what changes in them, so toasts from before the first render are put in after it
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const say = (role: "status" | "alert") => (ready ? items.slice(0, 20).filter((t) => (TOP[t.kind] ?? "status") === role) : []).map((t) => <p key={`${t.id}:${t.version}`}>{t.title}{t.description ? `. ${t.description}` : ""}</p>);
  return (
    <>
      <Style name="toaster">{css}</Style>
      <section
        ref={root} className={cx("ds-toaster", className)} data-position={position} data-side={side} data-inline={inline || undefined} data-open={open || undefined} popover={inline ? undefined : "manual"}
        aria-label={hotkey ? `${label} (${hotkey})` : label} hidden={!any} style={{ "--stack": `${height}px` } as CSSProperties} onKeyDown={onKeyDown}
        onPointerEnter={hold} onPointerDown={hold} onPointerLeave={(e) => e.pointerType !== "touch" && !e.currentTarget.querySelector(":focus-visible") && setHeld(null)}
        onFocus={(e) => {
          const before = e.relatedTarget as HTMLElement | null;
          if (!before?.closest(".ds-toaster")) origin.current = before;
          // Only the keyboard's focus holds the stack. After a click it would keep it open with nobody there
          if (e.target.matches(":focus-visible")) hold();
        }}
        onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setHeld(null)}
      >
        <ol>
          {cards.map(({ t, gone }) => (
            <Card
              key={t.id} toast={t} gone={gone} place={last.current.get(t.id)!} open={open} up={side === "bottom"} onHeight={measured}
              onFaded={() => (setGhosts((g) => g.filter((x) => x.id !== t.id)), last.current.delete(t.id))}
            />
          ))}
        </ol>
        {waiting > 0 && <p className="ds-toaster__more">{waiting} more</p>}
      </section>
      <Clock toasts={shown} duration={duration} still={held !== null} />
      {/* Not Announce: that says only the last of several, and here each one has to be heard, once */}
      <div className="ds-toaster__say" role="status" aria-live="polite" aria-atomic="false">{say("status")}</div>
      <div className="ds-toaster__say" role="alert" aria-atomic="false">{say("alert")}</div>
    </>
  );
}

const lasts = (t: Toast, fallback: number) => t.duration ?? (t.kind === "error" || t.kind === "loading" || t.action ? Infinity : fallback);

/** Counts the time each toast has been on screen. On its own, so that a tick doesn't draw the stack again */
function Clock({ toasts, duration, still }: { toasts: readonly Toast[]; duration: number; still: boolean }) {
  const now = useNow(!still && toasts.some((t) => Number.isFinite(lasts(t, duration))), TICK);
  const before = useRef(now);
  const spent = useRef(new Map<string, number>());
  const latest = useRef({ toasts, duration, still });
  latest.current = { toasts, duration, still };
  useEffect(() => {
    // A leap is not reading time: after a hidden tab or a pause the clock is far ahead
    const passed = now - before.current;
    const step = passed > 0 && passed <= TICK * 2 ? passed : 0;
    before.current = now;
    const { toasts, duration, still } = latest.current;
    if (still || document.hidden) return;
    const next = new Map<string, number>();
    const over: string[] = [];
    for (const t of all) {
      const key = `${t.id}:${t.version}`;
      const had = spent.current.get(key) ?? 0;
      const shown = toasts.includes(t);
      const has = shown ? had + step : had;
      if (has) next.set(key, has);
      if (shown && has >= lasts(t, duration)) over.push(t.id);
    }
    spent.current = next;
    over.forEach(dismiss);
  }, [now]);
  return null;
}

function Card({ toast: t, gone, place, open, up, onHeight, onFaded }: { toast: Toast; gone: boolean; place: StackPlace; open: boolean; up: boolean; onHeight: (id: string, height: number) => void; onFaded: () => void }) {
  const card = useRef<HTMLLIElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction(card, card);
  // Decided once: one that comes back from waiting appears where it stands
  const [enter] = useState(place.depth ? "behind" : "edge");
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const back = up ? 1 : -1;
  const { dragging, handle } = useDrag({
    // Sideways or back to the edge it came from; the other way it only gives a little
    onMove: ({ dx, dy }) => setDrag(Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy * back > 0 ? dy : dy / 6 }),
    onEnd: ({ dx, dy }, cancelled) => {
      if (!cancelled && (Math.abs(dx) > 72 || (dy * back > 40 && Math.abs(dy) > Math.abs(dx)))) dismiss(t.id);
      else setDrag(null);
    },
  });
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => {
      onHeight(t.id, el.offsetHeight);
      // Only a message that has to scroll takes the vertical swipe away from the toast
      const text = el.querySelector(".ds-toast__text");
      text?.toggleAttribute("data-long", text.scrollHeight > text.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [t.id, t.version, onHeight]);

  const covered = !open && place.depth > 0;
  const { action } = t;
  return (
    <li
      ref={card} className="ds-toast" tabIndex={gone || covered ? -1 : 0} inert={gone || covered} aria-hidden={gone || undefined}
      data-toast={t.id} data-seq={t.seq} data-kind={t.kind} data-gone={gone || undefined} data-covered={covered || undefined} data-enter={enter} data-drag={dragging || undefined}
      style={{
        zIndex: 4 - Math.min(place.depth, 3), height: place.height || undefined, opacity: place.hidden ? 0 : undefined,
        transform: `translateY(${place.y * -back}px) scale(${place.scale})`, translate: drag ? `${drag.x}px ${drag.y}px` : undefined,
        "--out": drag?.x ? `${Math.sign(drag.x) * 120}% 0` : `0 ${back * (drag?.y ? 120 : 8)}${drag?.y ? "%" : "px"}`,
      } as CSSProperties}
      onAnimationEnd={(e) => gone && e.target === e.currentTarget && e.animationName === "ds-toast-out" && onFaded()}
      // With a mouse, dragging marks text: people copy error messages. The close button is right there
      onPointerDown={(e: PointerEvent) => e.pointerType !== "mouse" && handle.onPointerDown(e)}
    >
      <div className="ds-toast__in" ref={inner}>
        {t.kind !== "plain" && <span className="ds-toast__glyph" key={t.kind}>{t.kind === "loading" ? <Spinner size={16} /> : t.kind === "info" ? <Info /> : <StatusGlyph status={t.kind === "error" ? "failed" : "done"} />}</span>}
        <div className="ds-toast__text" key={t.version}>
          <p>{t.title}</p>
          {t.description && <p>{t.description}</p>}
          {error && <p className="ds-toast__error" role="alert">{error.text}</p>}
        </div>
        {action && (
          <Button size="sm" variant="secondary" loading={!!busy} onClick={(e) => run("action", () => action.onClick(e), { done: () => e.defaultPrevented || dismiss(t.id) })}>{action.label}</Button>
        )}
        <IconButton size="sm" icon={Cancel01Icon} label={`Close “${t.title}”`} onClick={() => dismiss(t.id)} />
      </div>
    </li>
  );
}

const Info = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="5.75" /><path d="M8 7.6V11M8 5.1V5" /></svg>
);

const css = `
.ds-toaster {
  position: fixed; inset: auto; z-index: 6; box-sizing: border-box; width: min(356px, 100vw - 24px); height: var(--stack); margin: 0; padding: 0; border: 0; overflow: visible; background: none;
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); outline: none; pointer-events: none;
}
.ds-toaster[data-inline] { position: absolute; width: min(356px, 100% - 24px); }
/* Open, the gaps belong to it as well, or it would shut on the way from one toast to the next */
.ds-toaster[data-open] { pointer-events: auto; }
.ds-toaster[data-side="bottom"] { bottom: max(24px, env(safe-area-inset-bottom)); }
.ds-toaster[data-side="top"] { top: max(24px, env(safe-area-inset-top)); }
.ds-toaster[data-position$="left"] { left: 24px; }
.ds-toaster[data-position$="right"] { right: 24px; }
.ds-toaster[data-position$="center"] { left: 0; right: 0; margin-inline: auto; }
.ds-toaster ol { list-style: none; margin: 0; padding: 0; }
.ds-toast {
  position: absolute; inset-inline: 0; overflow: hidden; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); pointer-events: auto; touch-action: none;
  transition: transform var(--ds-dur-4) var(--ds-ease), translate var(--ds-dur-3) var(--ds-ease), height var(--ds-dur-4) var(--ds-ease), opacity var(--ds-dur-3) ease;
}
/* Smaller from the edge that peeks out */
.ds-toaster[data-side="bottom"] .ds-toast { bottom: 0; transform-origin: 50% 0; --from: 0 24px; }
.ds-toaster[data-side="top"] .ds-toast { top: 0; transform-origin: 50% 100%; --from: 0 -24px; }
.ds-toast[data-enter="edge"] { animation: ds-toast-in var(--ds-dur-4) var(--ds-ease); }
.ds-toast[data-enter="behind"] { animation: ds-toast-fade var(--ds-dur-3) ease; }
.ds-toast[data-drag] { transition: none; }
.ds-toast[data-gone] { pointer-events: none; animation: ds-toast-out var(--ds-dur-3) ease forwards; }
.ds-toast:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-toast__in { display: flex; align-items: flex-start; gap: 10px; box-sizing: border-box; padding: 12px 10px 12px 14px; transition: opacity var(--ds-dur-3) ease; }
.ds-toast[data-covered] .ds-toast__in { opacity: 0; }
.ds-toast__glyph { flex: none; display: grid; place-items: center; width: 16px; height: 20px; color: var(--ds-muted); animation: ds-toast-pop var(--ds-dur-3) var(--ds-spring); }
.ds-toast[data-kind="info"] .ds-toast__glyph { color: var(--ds-blue); }
.ds-toast__text { flex: 1; min-width: 0; max-height: 200px; overflow: auto; touch-action: none; overflow-wrap: anywhere; animation: ds-toast-fade var(--ds-dur-3) ease; }
.ds-toast__text[data-long] { touch-action: pan-y; }
.ds-toast p { margin: 0; }
.ds-toast__text > p:first-child { font-weight: 500; }
.ds-toast__text > p + p { color: var(--ds-muted); font-size: 12px; line-height: 16px; padding-top: 2px; }
.ds-toast__text > p.ds-toast__error { color: var(--ds-danger); }
.ds-toast__in > button { flex: none; margin-block: -2px; }
.ds-toaster__more { position: absolute; inset-inline: 0; width: fit-content; margin: 0 auto; padding: 2px 8px; border-radius: 10px; background: var(--ds-overlay); box-shadow: var(--ds-shadow-card); color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-toaster[data-side="bottom"] .ds-toaster__more { bottom: calc(100% + 8px); }
.ds-toaster[data-side="top"] .ds-toaster__more { top: calc(100% + 8px); }
.ds-toaster__say { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); }
@keyframes ds-toast-in { from { opacity: 0; translate: var(--from); } }
@keyframes ds-toast-fade { from { opacity: 0; } }
@keyframes ds-toast-pop { from { opacity: 0; transform: scale(0.86); } }
@keyframes ds-toast-out { to { opacity: 0; translate: var(--out); } }
@media (max-width: 599px) {
  .ds-toaster:not([data-inline]) { left: 12px; right: 12px; width: auto; }
  .ds-toaster:not([data-inline])[data-side="bottom"] { bottom: max(12px, env(safe-area-inset-bottom)); }
  .ds-toaster:not([data-inline])[data-side="top"] { top: max(12px, env(safe-area-inset-top)); }
}
@media (prefers-reduced-motion: reduce) {
  .ds-toast { transition: none; }
  .ds-toast[data-enter], .ds-toast__glyph { animation: none; }
  /* Not none: its end is what takes the toast away */
  .ds-toast[data-gone] { --out: 0 0; animation: ds-toast-out 1ms forwards; }
}
`;
