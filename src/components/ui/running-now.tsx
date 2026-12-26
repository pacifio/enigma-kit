"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { Announce, cx, Fold, Hidden, isOver, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useGlide, useRoving, type RunStatus } from "@/kernel";
import { keepOrder, sortTasks, type InboxTask } from "./agent-inbox";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Popover } from "./popover-clean";

/*
 * Running Now – one quiet pill in a header that says how many agents work, and opens into the short list.
 * Built for this kit from specs/components/running-now.md. The smallest way into the inbox, with the inbox's tasks.
 *
 * A pill has room for one fact, so the most urgent one gets it: what needs you, then what failed, then what runs.
 * The list is sorted when it opens and holds still until it closes. Pausing changes the row's own button in place,
 * so the focus and the pointer stay on it and Resume is one more press away.
 */

export type RunningTask = InboxTask & {
  /** Steps in all, when more are planned than have started. Otherwise the steps that are there are counted */
  total?: number;
};

export type RunningNowProps = {
  tasks: RunningTask[];
  /** A click on a row, or Open on a task that needs you */
  onOpen: (task: RunningTask) => void;
  /** Shows Pause on running tasks. Return a promise and the button waits for it; if it rejects, the row says why */
  onPause?: (task: RunningTask) => void | Promise<unknown>;
  onResume?: (task: RunningTask) => void | Promise<unknown>;
  /** Shows "All tasks" under the list */
  onOpenAll?: () => void;
  /** With nothing running, waiting, paused or failed: a gray "Nothing running", or no pill at all */
  whenIdle?: "quiet" | "hide";
  loading?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The edge of the pill the list lines up with. "end" for the right side of a header */
  align?: "start" | "end";
  /** Rows before "Show more" */
  limit?: number;
  title?: string;
  className?: string;
};

/** Steps that are over, of all there are */
export function stepsOf(task: RunningTask): { done: number; total: number } {
  const done = (task.steps ?? []).filter((s) => isOver(s.status ?? "done")).length;
  return { done, total: Math.max(task.total ?? 0, task.steps?.length ?? 0) };
}

/** What the pill says. What needs a person wins, then what failed, then work */
export function pillOf(tasks: RunningTask[]): { status: RunStatus; count: number; label: string } | null {
  const of = (s: RunStatus) => tasks.filter((t) => t.status === s).length;
  const say: [RunStatus, (n: number) => string][] = [
    ["waiting", (n) => `${n} ${n === 1 ? "needs" : "need"} you`],
    ["failed", (n) => `${n} failed`],
    ["running", (n) => `${n} running`],
    ["queued", (n) => `${n} queued`],
    ["paused", (n) => `${n} paused`],
  ];
  for (const [status, label] of say) if (of(status)) return { status, count: of(status), label: label(of(status)) };
  return null;
}

export function RunningNow({ tasks, onOpen, onPause, onResume, onOpenAll, whenIdle = "quiet", loading, open: openProp, defaultOpen = false, onOpenChange, align = "end", limit = 8, title = "Background tasks", className }: RunningNowProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const locked = useRef(new Set<string>());
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Sorted while closed, kept while open
  const order = useRef<string[]>([]);
  order.current = open && order.current.length ? keepOrder(order.current, tasks) : sortTasks(tasks);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const all = order.current.map((id) => byId.get(id)!);
  const rows = more ? all : all.slice(0, limit);
  const keys = useRoving(rows.length);
  useGlide(list);

  // Opening with a key or a click moves the focus in; being open from the start doesn't
  const goTo = useRef<"first" | "last" | null>(null);
  useEffect(() => {
    if (open && goTo.current && rows.length) keys.focus(goTo.current === "first" ? 0 : rows.length - 1);
    goTo.current = null;
    if (!open) setMore(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // A task that finishes takes its Pause button along. The focus goes to its row, or the nearest one, not to the page
  const inside = useRef(false);
  useLayoutEffect(() => {
    if (open && inside.current && document.activeElement === document.body && rows.length) keys.focus(keys.current);
  });
  const openAt = (at: "first" | "last") => {
    goTo.current = at;
    setOpen(true);
  };
  function onTriggerKey(e: KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const at = e.key === "ArrowDown" ? "first" : "last";
    if (open) keys.focus(at === "first" ? 0 : rows.length - 1);
    else openAt(at);
  }

  async function act(task: RunningTask, call: (t: RunningTask) => void | Promise<unknown>) {
    if (locked.current.has(task.id)) return;
    locked.current.add(task.id);
    setError(null);
    try {
      const result = call(task);
      if (result instanceof Promise) {
        setBusy(task.id);
        await result;
      }
    } catch (e) {
      setError({ id: task.id, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed." });
    } finally {
      locked.current.delete(task.id);
      setBusy(null);
    }
  }

  const pill = pillOf(tasks);
  if (!pill && whenIdle === "hide" && !open) return null;
  const count = (s: RunStatus) => tasks.filter((t) => t.status === s).length;
  const summary = [count("waiting") && `${count("waiting")} ${count("waiting") === 1 ? "needs" : "need"} you`, count("failed") && `${count("failed")} failed`, count("running") && `${count("running")} running`, count("queued") && `${count("queued")} queued`, count("paused") && `${count("paused")} paused`].filter(Boolean).join(", ") || "Nothing running";
  return (
    <div className={cx("ds-now", className)}>
      <Style name="running-now">{css}</Style>
      <button
        ref={trigger} type="button" className="ds-now__pill" data-status={pill?.status} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${uid}-list` : undefined}
        aria-label={loading ? `${title}: loading` : `${title}: ${summary}`} onClick={() => (open ? setOpen(false) : openAt("first"))} onKeyDown={onTriggerKey}
      >
        <StatusGlyph status={pill?.status ?? "skipped"} size={14} />
        <span>{loading ? "Loading" : (pill?.label ?? "Nothing running")}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align} focusOnOpen={!rows.length} width={360} unstyled className="ds-now__pop" id={`${uid}-list`} aria-label={title} onFocus={() => (inside.current = true)} onBlur={() => (inside.current = false)}>
        {!!rows.length && (
          <ul ref={list}>
            {rows.map((t, i) => {
              const { done, total } = stepsOf(t);
              const step = t.status === "failed" ? t.error : t.status === "waiting" ? (t.detail ?? t.steps?.at(-1)?.label) : t.status === "done" ? t.detail : (t.steps?.findLast((s) => !isOver(s.status ?? "done"))?.label ?? t.steps?.at(-1)?.label ?? t.detail);
              const roving = keys.item(i);
              // The row's button belongs to the row's tab stop: arrows work from it too, and it is skipped for the other rows
              const beside = { tabIndex: i === keys.current ? 0 : -1, onKeyDown: roving.onKeyDown, onFocus: roving.onFocus };
              const toggle = t.status === "running" ? onPause && { label: "Pause", icon: PauseIcon, call: onPause } : t.status === "paused" ? onResume && { label: "Resume", icon: PlayIcon, call: onResume } : undefined;
              return (
                <li key={t.id} data-glide={t.id}>
                  <div className="ds-now__row">
                    <button type="button" className="ds-now__main" onClick={() => { setOpen(false); onOpen(t); }} {...roving}>
                      <Ring status={t.status} done={done} total={total} />
                      <span className="ds-now__text">
                        <span className="ds-now__title">{t.title}</span>
                        <span className="ds-now__sub">{step ?? t.agent.name}</span>
                      </span>
                      {t.status === "done" ? <span className="ds-now__did">Done</span> : t.status === "running" ? <Hidden>{STATUS.running.label}</Hidden> : <StatusTag status={t.status} />}
                      {total > 0 && t.status !== "done" && <Hidden>{`${done} of ${plural(total, "step")}`}</Hidden>}
                    </button>
                    {t.status === "waiting" && <Button size="sm" variant="secondary" aria-label={`Open: ${t.title}`} onClick={() => { setOpen(false); onOpen(t); }} {...beside}>Open</Button>}
                    {toggle && <IconButton size="sm" icon={toggle.icon} label={`${toggle.label}: ${t.title}`} title={toggle.label} aria-busy={busy === t.id || undefined} aria-disabled={busy === t.id || undefined} onClick={() => act(t, toggle.call)} {...beside} />}
                  </div>
                  <Fold open={error?.id === t.id}>{error?.id === t.id && <p className="ds-now__error" role="alert">{error.text}</p>}</Fold>
                </li>
              );
            })}
          </ul>
        )}
        {!rows.length && <p className="ds-now__empty">{loading ? "Loading your tasks" : "Nothing here. A task shows up as soon as you hand one to an agent."}</p>}
        {(all.length > rows.length || onOpenAll) && (
          <div className="ds-now__foot">
            {all.length > rows.length && <Button size="sm" variant="ghost" onClick={() => { setMore(true); keys.focus(0); }}>{`Show ${all.length - rows.length} more`}</Button>}
            {onOpenAll && <Button size="sm" variant="ghost" className="ds-now__all" onClick={() => { setOpen(false); onOpenAll(); }}>All tasks</Button>}
          </div>
        )}
      </Popover>
      <Announce>{summary}</Announce>
    </div>
  );
}

/** The share of steps that are over, in the status's color. Once a task is over, or without steps, the plain glyph says more */
function Ring({ status, done, total }: { status: RunStatus; done: number; total: number }) {
  if (!total || isOver(status) || status === "queued") return <StatusGlyph status={status} />;
  return (
    <svg className="ds-now__ring" width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} style={{ color: STATUS[status].color }} aria-hidden="true">
      <circle cx="8" cy="8" r="6" opacity={0.22} />
      <circle cx="8" cy="8" r="6" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - Math.min(1, done / total)} strokeLinecap={done ? "round" : "butt"} transform="rotate(-90 8 8)" />
      {status === "paused" && <path d="M6.6 6v4M9.4 6v4" strokeWidth={1.25} />}
    </svg>
  );
}

const css = `
.ds-now { position: relative; display: inline-flex; max-width: 100%; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-now__pill { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; min-width: 0; height: 28px; padding: 0 12px 0 9px; border-radius: 14px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; }
.ds-now__pill:not([data-status]) { font-weight: 400; color: var(--ds-muted); }
.ds-now__pill:hover, .ds-now__pill[aria-expanded="true"] { background: var(--ds-subtle-solid); }
.ds-now__pill:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-now__pop { display: flex; flex-direction: column; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-now__pop ul { position: relative; list-style: none; margin: 0; padding: 4px; max-height: 268px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.ds-now__row { display: flex; align-items: center; height: 48px; padding-inline-end: 12px; border-radius: var(--ds-radius); }
.ds-now__row:hover { background: var(--ds-subtle); }
.ds-now__main { all: unset; box-sizing: border-box; flex: 1; min-width: 0; display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr); grid-template-rows: 20px 18px; align-items: center; align-content: center; height: 100%; padding: 0 10px 0 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-now__main:last-child { padding-inline-end: 0; }
.ds-now__main:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* The list is always narrow, so it uses the row lists' narrow layout: the state in front of the second line */
.ds-now__main > :first-child { grid-area: 1 / 1 / 3 / 2; }
.ds-now__text { display: contents; }
.ds-now__title { grid-area: 1 / 3 / 2 / 5; }
.ds-now__sub { grid-area: 2 / 4; }
.ds-now__text + :not([style]) { grid-area: 2 / 3; margin-inline-end: 6px; }
.ds-now__title, .ds-now__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-now__sub, .ds-now__did { color: var(--ds-muted); font-size: 12px; line-height: 18px; }
.ds-now .ds-now__did { margin-inline-end: 3px; }
.ds-now__did::after { content: ":"; }
.ds-now__ring { flex: none; display: block; }
.ds-now__ring circle { transition: stroke-dashoffset var(--ds-dur-4) var(--ds-ease); }
.ds-now__row [aria-busy="true"] { opacity: 0.5; }
.ds-now__error { margin: 0; padding: 0 12px 10px 38px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-now__empty { margin: 0; padding: 28px 24px 32px; text-align: center; color: var(--ds-muted); }
.ds-now__foot { display: flex; padding: 6px 8px; border-top: 0.5px solid var(--ds-border); }
.ds-now__foot .ds-now__all { margin-inline-start: auto; }
@media (pointer: coarse) { .ds-now__pill { height: 36px; border-radius: 18px; } .ds-now__row { height: 56px; } }
@media (prefers-reduced-motion: reduce) { .ds-now__ring circle { transition: none; } }
`;
