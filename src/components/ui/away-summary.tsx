"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, Hidden, StatusTag, Style, useControllable, useGlide, formatRough, type RunStatus } from "@/kernel";
import { keepOrder, type InboxTask } from "./agent-inbox";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Away Summary – the "While you were away" card in a chat thread: what needs you, what failed, what is done.
 * Built for this kit from specs/components/away-summary.md. It takes the inbox's tasks and sorts them the same way.
 *
 * The hard part is time, not looks. An absence has two ends and doesn't grow while the card is read, so both come in
 * as props and wasAway() is the one place that says what counts. What the card shows is settled with its first
 * complete picture: an answered task stays in its place and changes its word, and what happens later isn't added.
 * Dismissing turns the card's first line into a divider at the same spot, so nothing above it moves.
 */

/** Ten minutes. A coffee is not an absence */
export const MIN_AWAY = 10 * 60_000;

export type AwaySummaryProps = {
  /** The inbox's tasks, all of them. The card picks what belongs to the absence */
  tasks: InboxTask[];
  /** When the person left, and when they came back. Epoch ms */
  since: number;
  until: number;
  /** Shorter absences show nothing at all. In ms */
  minAway?: number;
  /** Tasks are still on their way. Leave it on until the list is complete: the first complete list decides what is shown */
  loading?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  /** false means the person has seen it: store that, and pass defaultOpen={false} next time */
  onOpenChange?: (open: boolean) => void;
  /** Shows Review on a task that waits. Without it the row offers Open */
  onReview?: (task: InboxTask) => void | Promise<unknown>;
  /** Shows Retry on a failed task. Return a promise and the button waits for it; if it rejects, the row says why */
  onRetry?: (task: InboxTask) => void | Promise<unknown>;
  onOpen?: (task: InboxTask) => void | Promise<unknown>;
  /** Rows before "Show more" */
  limit?: number;
  className?: string;
};

/** The one place that decides whether someone was away */
export const wasAway = (since: number, until: number, minAway = MIN_AWAY) => until - since >= minAway;

/** What waits for a person, plus what ended between leaving and coming back. A task without an end time isn't claimed */
export function whatHappened(tasks: InboxTask[], since: number, until: number): InboxTask[] {
  return tasks.filter((t) => t.status === "waiting" || ((t.status === "failed" || t.status === "done") && t.endedAt !== undefined && t.endedAt >= since && t.endedAt <= until));
}

export function AwaySummary({ tasks, since, until, minAway, loading, open: openProp, defaultOpen = true, onOpenChange, onReview, onRetry, onOpen, limit = 4, className }: AwaySummaryProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [retried, setRetried] = useState<string[]>([]);
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const locked = useRef(new Set<string>());

  // The rows of this absence, in the order they were first shown
  const shown = useRef<{ since: number; ids: string[]; settled: boolean }>({ since, ids: [], settled: false });
  if (shown.current.since !== since) shown.current = { since, ids: [], settled: false };
  const known = new Set(shown.current.ids);
  const fresh = new Set(whatHappened(tasks, since, until).map((t) => t.id));
  const mine = tasks.filter((t) => known.has(t.id) || (fresh.has(t.id) && !(shown.current.settled && t.status === "waiting")));
  if (!loading) shown.current = { since, ids: keepOrder(shown.current.ids, mine), settled: true };
  const byId = new Map(mine.map((t) => [t.id, t]));
  const all = loading ? [] : shown.current.ids.map((id) => byId.get(id)!);
  const rows = more ? all : all.slice(0, limit);
  useGlide(list);

  /* ---- Focus: from the card to the divider and back to where it was left ---- */
  const lastAction = useRef<string | null>(null);
  const inside = useRef(false);
  const wants = useRef<"line" | "action" | null>(null);
  const actions = () => [...(list.current?.querySelectorAll<HTMLElement>("[data-action]") ?? [])];
  const toAction = (id: string | null) => (actions().find((b) => b.dataset.action === id) ?? actions()[0] ?? root.current?.querySelector<HTMLElement>(".ds-away__foot button"))?.focus();
  useLayoutEffect(() => {
    const active = document.activeElement;
    const lost = inside.current && (!active || active === document.body);
    // Folded from outside while someone was in it
    const left = !open && !!active && !!root.current?.querySelector(".ds-fold")?.contains(active);
    if (wants.current === "line" || left || (lost && !open)) root.current?.querySelector<HTMLElement>(".ds-away__line")?.focus({ preventScroll: true });
    else if (wants.current === "action" || lost) toAction(lastAction.current);
    wants.current = null;
  });
  const toggle = (next: boolean) => {
    wants.current = next ? "action" : "line";
    setOpen(next);
  };
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    toggle(false);
  }

  async function act(task: InboxTask, call: (t: InboxTask) => void | Promise<unknown>, retry: boolean) {
    if (locked.current.has(task.id)) return;
    locked.current.add(task.id);
    setError(null);
    try {
      const result = call(task);
      if (result instanceof Promise) {
        setBusy(task.id);
        await result;
      }
      if (retry) setRetried((ids) => [...ids, task.id]);
    } catch (e) {
      setError({ id: task.id, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed." });
    } finally {
      locked.current.delete(task.id);
      setBusy(null);
    }
  }

  if (!wasAway(since, until, minAway)) return null;
  const gone = formatRough(until - since);
  const count = (s: RunStatus) => all.filter((t) => t.status === s).length;
  const waiting = count("waiting");
  const said = [waiting && `${waiting} ${waiting === 1 ? "needs" : "need"} you`, count("failed") && `${count("failed")} failed`, count("running") && `${count("running")} running`, count("done") && `${count("done")} done`].filter(Boolean).join(", ");
  return (
    <section
      ref={root} className={cx("ds-away", className)} data-open={open || undefined} aria-label="While you were away" aria-busy={loading || undefined} onKeyDown={onKeyDown}
      onFocus={(e) => { inside.current = true; const id = (e.target as HTMLElement).dataset.action; if (id) lastAction.current = id; }} onBlur={() => (inside.current = false)}
    >
      <Style name="away-summary">{css}</Style>
      <div className="ds-away__top">
        {open ? (
          <h3>While you were away <span>{gone}</span></h3>
        ) : (
          <button type="button" className="ds-away__line" aria-expanded={false} aria-controls={`${uid}-rows`} onClick={() => toggle(true)}>
            <span>You were away for {gone}</span>
            {waiting > 0 && <StatusTag status="waiting" label={`${waiting} ${waiting === 1 ? "needs" : "need"} you`} />}
          </button>
        )}
      </div>
      <Fold open={open} id={`${uid}-rows`}>
        <ul ref={list}>
          {loading && [148, 204, 120].map((w) => (
            <li key={w} className="ds-away__row"><Skeleton width={16} height={16} radius={4} /><span className="ds-away__text"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.7} height={8} /></span></li>
          ))}
          {rows.map((t) => {
            const again = retried.includes(t.id) && (t.status === "failed" || t.status === "queued" || t.status === "running");
            const fit = t.status === "waiting" ? onReview && { label: "Review", call: onReview } : t.status === "failed" && !again ? onRetry && { label: "Retry", call: onRetry } : undefined;
            const action = fit ?? (onOpen && { label: "Open", call: onOpen });
            const detail = t.status === "failed" ? (t.error ?? t.detail) : t.detail;
            return (
              <li key={t.id} data-glide={t.id}>
                <div className="ds-away__row">
                  <AgentMark id={t.agent.id} color={t.agent.color} working={t.status === "running"} />
                  <span className="ds-away__text">
                    <span className="ds-away__title" title={t.title}>{t.title}</span>
                    <span className="ds-away__sub" title={detail}>{detail ?? t.agent.name}</span>
                  </span>
                  {again || t.status === "done" ? <span className="ds-away__did">{again ? "Started again" : "Done"}</span> : <StatusTag status={t.status} />}
                  {action && <Button size="sm" variant="secondary" data-action={t.id} aria-label={`${action.label}: ${t.title}`} loading={busy === t.id} onClick={() => act(t, action.call, action.label === "Retry")}>{action.label}</Button>}
                </div>
                <Fold open={error?.id === t.id}>{error?.id === t.id && <p className="ds-away__error" role="alert">{error.text}</p>}</Fold>
              </li>
            );
          })}
        </ul>
        {loading && <Hidden>Loading what happened</Hidden>}
        {!loading && !all.length && <p className="ds-away__empty">Nothing finished, and nothing needs you.</p>}
        {!loading && <div className="ds-away__foot">
          {all.length > rows.length && (
            <Button size="sm" variant="ghost" onClick={() => { lastAction.current = all[rows.length].id; wants.current = "action"; setMore(true); }}>
              Show {all.length - rows.length} more
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ds-away__ok" aria-expanded={open} aria-controls={`${uid}-rows`} onClick={() => toggle(false)}>Got it</Button>
        </div>}
      </Fold>
      <Announce>{said || "Nothing needs you"}</Announce>
    </section>
  );
}

const css = `
.ds-away { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: var(--ds-radius-lg); transition: background-color var(--ds-dur-3) ease, box-shadow var(--ds-dur-3) ease; }
.ds-away[data-open] { background: var(--ds-surface); box-shadow: var(--ds-shadow-card); }
.ds-away__top { display: flex; align-items: center; height: 40px; }
.ds-away h3 { flex: 1; min-width: 0; margin: 0; padding: 2px 16px 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-away h3 span { margin-inline-start: 6px; font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-away__line { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; cursor: pointer; animation: ds-away-in var(--ds-dur-3) ease; }
.ds-away__line::before, .ds-away__line::after { content: ""; flex: 1; height: 1px; background: var(--ds-border); }
.ds-away__line:hover { color: var(--ds-ink); }
.ds-away__line:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-away ul { position: relative; list-style: none; margin: 0; padding: 0 4px; }
.ds-away__row { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 12px; }
.ds-away__text { flex: 1; min-width: 0; display: grid; }
.ds-away__title, .ds-away__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-away__sub, .ds-away__did { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-away__did { flex: none; }
.ds-away__error { margin: 0; padding: 0 12px 10px 38px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-away__empty { margin: 0; padding: 4px 16px; color: var(--ds-muted); }
.ds-away__foot { display: flex; padding: 0 8px 8px; }
.ds-away .ds-away__ok { margin-inline-start: auto; }
@keyframes ds-away-in { from { opacity: 0; } }
/* Narrow: the state moves in front of the second line, so the title keeps the room */
@container (max-width: 380px) {
  .ds-away li > .ds-away__row { display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr) auto; grid-template-rows: 20px 18px; align-content: center; gap: 0; }
  .ds-away li > .ds-away__row > .ds-away__text { display: contents; }
  .ds-away__row > :first-child { grid-area: 1 / 1 / 3 / 2; }
  .ds-away__title { grid-area: 1 / 3 / 2 / 5; }
  .ds-away__sub { grid-area: 2 / 4; line-height: 18px; }
  .ds-away__text + * { grid-area: 2 / 3; margin-inline-end: 6px; }
  .ds-away__did { line-height: 18px; }
  .ds-away .ds-away__did { margin-inline-end: 3px; }
  .ds-away__did::after { content: ":"; }
  .ds-away__row > [data-action] { grid-area: 1 / 5 / 3 / 6; margin-inline-start: 10px; }
}
@media (prefers-reduced-motion: reduce) { .ds-away, .ds-away__line { transition: none; animation: none; } }
`;
