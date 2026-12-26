"use client";

import { Delete02Icon, DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Announce, cx, DUR, EASE, formatDuration, isOver, plural, prefersReducedMotion, STATUS, StatusGlyph, StatusTag, Style, useControllable, useDrag, useGlide, useNow, useRoving, type RunStatus, Rail, RailDot } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Agent Plan – the steps an agent proposes, to change before it starts and to watch while it works.
 * Built for this kit from specs/components/agent-plan.md.
 *
 * It is one list with two lives, and pressing Run must not move a single row. So nothing is taken out or put in:
 * the number and the status glyph share one place, the handles share theirs with the time, and the two footers lie
 * on top of each other. One of each pair is always see-through and out of reach.
 */

export type PlanStep = {
  id: string;
  /** Before: "Send the invoices" */
  title: string;
  /** While it runs: "Sending the invoices" */
  doing?: string;
  detail?: string;
  /** What it works with, as a small tag */
  tool?: string;
  /** Left out: queued */
  status?: RunStatus;
  error?: string;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
};
export type PlanStatus = "draft" | "running" | "done";

export type AgentPlanProps = {
  /** What the plan is for */
  title: string;
  steps?: PlanStep[];
  /** For a plan that keeps its edits to itself */
  defaultSteps?: PlanStep[];
  /** Every edit: renamed, moved, removed, brought back, added. With `steps` and without this, the plan is read only */
  onStepsChange?: (steps: PlanStep[]) => void;
  /** Only a draft can be edited */
  status?: PlanStatus;
  /** "About 2 minutes". Shown before it runs, then the real time takes its place */
  estimate?: string;
  /** Run these, not the ones you proposed. Set `status` to running then. Also offers "Run again" once it is done */
  onRun?: (steps: PlanStep[]) => void | Promise<unknown>;
  onCancel?: () => void;
  /** Runs a failed step again and everything after it. Return a promise and the button waits for it */
  onRetry?: (stepId: string) => void | Promise<unknown>;
  /** Epoch ms. Without it the plan keeps its own clock while a step runs */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** The list with one step moved to another place */
export function moveStep<T extends { id: string }>(steps: T[], id: string, to: number): T[] {
  const from = steps.findIndex((s) => s.id === id);
  const at = Math.min(steps.length - 1, Math.max(0, to));
  if (from < 0 || from === at) return steps;
  const out = steps.filter((s) => s.id !== id);
  out.splice(at, 0, steps[from]);
  return out;
}

/** Where a dragged step belongs: behind every other step whose middle it has passed */
export function dropIndex(rows: { id: string; top: number; height: number }[], id: string, middle: number): number {
  return rows.filter((r) => r.id !== id && r.top + r.height / 2 < middle).length;
}

/** What a retry means for the steps after it, said before it is pressed */
export function retryNote(steps: PlanStep[], id: string): string {
  const later = steps.slice(steps.findIndex((s) => s.id === id) + 1);
  const again = later.filter((s) => s.status && s.status !== "queued");
  if (again.length) return `${again.length <= 2 ? again.map((s) => `“${s.title}”`).join(" and ") : plural(again.length, "later step")} will run again too`;
  return later.length ? `Then it goes on with the ${later.length === 1 ? "last step" : `${later.length} steps after it`}` : "";
}

export function AgentPlan({ title, steps: stepsProp, defaultSteps = [], onStepsChange, status = "draft", estimate, onRun, onCancel, onRetry, now: nowProp, loading, className }: AgentPlanProps) {
  const uid = useId();
  const [steps, setSteps] = useControllable(stepsProp, defaultSteps, onStepsChange);
  const draft = status === "draft";
  const canEdit = draft && (stepsProp === undefined || !!onStepsChange);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [removed, setRemoved] = useState<{ step: PlanStep; at: number } | null>(null);
  const [adding, setAdding] = useState("");
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ at: string; text: string } | null>(null);
  const [said, setSaid] = useState("");
  const locked = useRef(false);
  const added = useRef(0);
  const rail = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const focusNext = useRef<string | null>(null);

  const rows = drag ? drag.order.map((id) => steps.find((s) => s.id === id)).filter((s): s is PlanStep => !!s) : steps;
  const keys = useRoving(rows.length);
  useGlide(rail, { enabled: draft });

  const li = (id: string) => [...(list.current?.children ?? [])].find((el): el is HTMLElement => (el as HTMLElement).dataset.step === id);

  /* ---- Dragging: the row follows the pointer, the others make room ---- */
  const held = useRef<{ id: string; start: number; top: number } | null>(null);
  const grab = useDrag({
    onStart: () => {
      const el = held.current && li(held.current.id);
      if (!el) return;
      held.current!.start = held.current!.top = el.offsetTop;
      setDrag({ id: held.current!.id, order: steps.map((s) => s.id) });
    },
    onMove: ({ dy }) => {
      const h = held.current;
      const el = h && li(h.id);
      if (!el || !list.current) return;
      h.top = h.start + dy;
      el.style.transform = `translateY(${h.top - el.offsetTop}px)`;
      const boxes = [...list.current.children].map((x) => ({ id: (x as HTMLElement).dataset.step!, top: (x as HTMLElement).offsetTop, height: (x as HTMLElement).offsetHeight }));
      const to = dropIndex(boxes, h.id, h.top + el.offsetHeight / 2);
      setDrag((d) => {
        const order = d && moveStep(d.order.map((id) => ({ id })), h.id, to).map((x) => x.id);
        return d && order && order.join() !== d.order.join() ? { ...d, order } : d;
      });
    },
    onEnd: (_, cancelled) => {
      if (drag && !cancelled) move(drag.id, drag.order.indexOf(drag.id));
      setDrag(null);
    },
  });
  // The row's own place changes under it when the others make room: measure again, so it stays at the pointer
  useLayoutEffect(() => {
    const h = held.current;
    const el = h && li(h.id);
    if (!h || !el) return;
    if (drag) {
      el.style.transform = `translateY(${h.top - el.offsetTop}px)`;
      return;
    }
    if (!el.style.transform) return;
    el.style.transform = "";
    held.current = null;
    if (!prefersReducedMotion()) el.animate([{ transform: `translateY(${h.top - el.offsetTop}px)` }, { transform: "none" }], { duration: DUR.fold, easing: EASE });
  });

  /* ---- Edits ---- */
  function change(next: PlanStep[], words: string) {
    setSteps(next);
    setSaid(words);
  }
  function move(id: string, to: number) {
    const next = moveStep(steps, id, to);
    if (next === steps) return;
    change(next, `Moved “${steps.find((s) => s.id === id)!.title}” to position ${next.findIndex((s) => s.id === id) + 1} of ${steps.length}`);
  }
  function remove(step: PlanStep) {
    const at = steps.indexOf(step);
    focusNext.current = steps[at + 1]?.id ?? steps[at - 1]?.id ?? "+";
    setRemoved({ step, at });
    change(steps.filter((s) => s !== step), `Removed “${step.title}”. Undo is at the top of the plan`);
  }
  function undo() {
    if (!removed) return;
    const next = [...steps];
    next.splice(Math.min(removed.at, next.length), 0, removed.step);
    focusNext.current = removed.step.id;
    setRemoved(null);
    change(next, `“${removed.step.title}” is back at position ${removed.at + 1}`);
  }
  function rename(save: boolean) {
    if (!editing) return;
    const text = editing.text.trim();
    const step = steps.find((s) => s.id === editing.id);
    setEditing(null);
    if (save && step && text && text !== step.title) change(steps.map((s) => (s === step ? { ...s, title: text } : s)), `Renamed to “${text}”`);
  }
  function add() {
    const text = adding.trim();
    if (!text) return;
    let id: string;
    do id = `${uid}new-${++added.current}`;
    while (steps.some((s) => s.id === id));
    setAdding("");
    change([...steps, { id, title: text }], `Added “${text}” as step ${steps.length + 1}`);
  }
  async function act(at: string, call: () => void | Promise<unknown>) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    // The button that was pressed goes away with the draft. The list stays, so the focus goes there
    if (at === "run") focusNext.current = draft ? "list" : null;
    try {
      const result = call();
      if (result instanceof Promise) {
        setBusy(at);
        await result;
      }
      setRemoved(null);
    } catch (e) {
      setError({ at, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was started." });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  // A row that moved, came back or lost its neighbor gets the focus once it is drawn
  useEffect(() => {
    const to = focusNext.current;
    if (!to || (to === "list" && draft)) return;
    focusNext.current = null;
    if (to === "list") list.current?.focus();
    else if (to === "+") document.getElementById(`${uid}add`)?.focus();
    else li(to)?.focus();
  });

  function onKeyDown(e: KeyboardEvent<HTMLElement>, step: PlanStep, i: number, roving: (e: KeyboardEvent) => void) {
    if (canEdit && removed && e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey && editing === null) {
      e.preventDefault();
      return undo();
    }
    if (e.target !== e.currentTarget) return;
    if (canEdit && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      focusNext.current = step.id;
      move(step.id, i + (e.key === "ArrowUp" ? -1 : 1));
    } else if (canEdit && (e.key === "Enter" || e.key === "F2")) {
      e.preventDefault();
      setEditing({ id: step.id, text: step.title });
    } else if (canEdit && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      remove(step);
    } else roving(e);
  }

  /* ---- Running ---- */
  const running = steps.find((s) => s.status === "running");
  const failed = steps.findLast((s) => s.status === "failed");
  const waiting = steps.find((s) => s.status === "waiting");
  const now = useNow(!!running && !draft, 1000, nowProp);
  const starts = steps.map((s) => s.startedAt).filter((x): x is number => x !== undefined);
  const ends = steps.map((s) => (s.status === "running" ? now : s.endedAt)).filter((x): x is number => x !== undefined);
  const took = !draft && starts.length && ends.length ? Math.max(...ends) - Math.min(...starts) : null;
  const finished = steps.filter((s) => s.status && isOver(s.status) && s.status !== "failed").length;
  const state: RunStatus = waiting ? "waiting" : running ? "running" : failed ? "failed" : status === "done" ? "done" : "running";
  const words = draft ? said : waiting ? `Needs you: ${waiting.title}` : running ? `Now: ${running.doing ?? running.title}` : failed ? `Failed: ${failed.title}` : status === "done" ? "The plan is done" : "The plan has started";

  // In a long plan the current step may be below the edge of the list. Only the list scrolls, never the page
  const scroller = useRef<HTMLDivElement>(null);
  const runningId = draft ? undefined : running?.id;
  useEffect(() => {
    const box = scroller.current;
    const el = runningId === undefined ? undefined : li(runningId);
    if (!box || !el || box.matches(":hover")) return;
    if (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop - box.clientHeight / 2;
  }, [runningId]);

  return (
    <section className={cx("ds-plan", className)} data-status={status} aria-label={title}>
      <Style name="agent-plan">{css}</Style>
      <header>
        <h3 title={title}>{title}</h3>
        {canEdit && removed && <Button size="sm" variant="ghost" onClick={undo}>Undo remove</Button>}
        <span className="ds-plan__sum">{draft ? estimate : took !== null && formatDuration(took, !!running)}</span>
      </header>
      {loading && !steps.length ? (
        <Loading className="ds-plan__wait" label="Loading the plan">{[64, 48, 72, 56].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
      ) : (
        <div className="ds-plan__scroll" ref={scroller}>
          <Rail box={rail} links={rows.slice(1).map((s, i) => ({ from: rows[i].id, to: s.id, active: !draft && !!(running || waiting) && !!s.status && s.status !== "queued" }))}>
            <ol ref={list} tabIndex={-1} aria-label="Steps" aria-describedby={canEdit ? `${uid}keys` : undefined}>
              {rows.map((s, i) => {
                const st = s.status ?? "queued";
                const { onKeyDown: roving, ...item } = keys.item(i);
                const time = s.startedAt === undefined || draft ? "" : st === "running" ? formatDuration(now - s.startedAt, true) : s.endedAt !== undefined ? formatDuration(s.endedAt - s.startedAt) : "";
                const note = st === "failed" && !draft ? retryNote(steps, s.id) : "";
                return (
                  <li
                    key={s.id} className="ds-rail__item" data-step={s.id} data-glide={drag?.id === s.id ? undefined : s.id} data-drag={drag?.id === s.id || undefined} data-status={draft ? undefined : st}
                    aria-label={draft ? `Step ${i + 1}: ${s.title}` : undefined} aria-current={!draft && (st === "running" || st === "waiting") ? "step" : undefined} aria-keyshortcuts={canEdit ? "Alt+ArrowUp Alt+ArrowDown Enter Delete" : undefined}
                    {...item} onKeyDown={(e) => onKeyDown(e, s, i, roving)}
                  >
                    <RailDot id={s.id}>{draft ? <span className="ds-plan__no" key="no">{i + 1}</span> : <span className="ds-plan__glyph" key="glyph"><StatusGlyph status={st} title={STATUS[st].label} /></span>}</RailDot>
                    <div className="ds-rail__row">
                      <div className="ds-plan__what">
                        {editing?.id === s.id ? (
                          <span className="ds-plan__edit">
                            {/* The same text underneath gives the field its height, so renaming moves nothing either */}
                            <span aria-hidden="true">{`${editing.text} `}</span>
                            <textarea
                              autoFocus rows={1} aria-label={`Rename step ${i + 1}`} value={editing.text} onChange={(e) => setEditing({ id: s.id, text: e.target.value.replace(/\n/g, " ") })}
                              onFocus={(e) => e.currentTarget.select()} onBlur={() => rename(true)}
                              onKeyDown={(e) => {
                                if ((e.key !== "Enter" && e.key !== "Escape") || e.nativeEvent.isComposing) return;
                                e.preventDefault();
                                e.stopPropagation();
                                focusNext.current = s.id;
                                rename(e.key === "Enter");
                              }}
                            />
                          </span>
                        ) : canEdit ? (
                          <button type="button" className="ds-plan__title" tabIndex={-1} title="Rename" onClick={() => setEditing({ id: s.id, text: s.title })}>{s.title}</button>
                        ) : (
                          <span className="ds-plan__title">{st === "running" && s.doing ? s.doing : s.title}</span>
                        )}
                        {s.detail && <p>{s.detail}</p>}
                      </div>
                      {s.tool && <Badge>{s.tool}</Badge>}
                      <span className="ds-plan__end">
                        <span className="ds-plan__hands" inert={!canEdit} data-on={canEdit || undefined}>
                          <IconButton size="sm" tabIndex={-1} icon={Delete02Icon} label={`Remove “${s.title}”`} onClick={() => remove(s)} />
                          {/* Pointer only. The same move is Alt and an arrow key on the row */}
                          <span className="ds-plan__grip" aria-hidden="true" {...grab.handle} onPointerDown={(e) => { held.current = { id: s.id, start: 0, top: 0 }; grab.handle.onPointerDown(e); }}><HugeiconsIcon icon={DragDropVerticalIcon} size={16} strokeWidth={1.8} /></span>
                        </span>
                        <span className="ds-plan__time">{time}</span>
                      </span>
                    </div>
                    {st === "failed" && !draft && (
                      <div className="ds-plan__fail">
                        {s.error && <p className="ds-plan__error">{s.error}</p>}
                        {error?.at === s.id && <p className="ds-plan__error" role="alert">{error.text}</p>}
                        {onRetry && !running && (
                          <div><Button size="sm" variant="secondary" loading={busy === s.id} aria-describedby={note ? `${uid}note-${i}` : undefined} onClick={() => act(s.id, () => onRetry(s.id))}>Retry from here</Button>{note && <span id={`${uid}note-${i}`}>{note}</span>}</div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {!steps.length && <p className="ds-plan__empty">{canEdit ? "No steps yet. Add the first one below." : "No steps yet. They show up here once the agent has made a plan."}</p>}
          </Rail>
          {canEdit && <p id={`${uid}keys`} hidden>Enter renames a step, Alt with an arrow key moves it, Delete removes it.</p>}
        </div>
      )}
      {error?.at === "run" && <p className="ds-plan__error ds-plan__error--run" role="alert">{error.text}</p>}
      {(canEdit || onRun || onCancel || !draft) && (
        <footer>
          <div className="ds-plan__foot" data-on={draft || undefined} inert={!draft}>
            {/* Kept while it runs, only out of sight: the footer must not change its height */}
            {(stepsProp === undefined || onStepsChange) && (
              <form className="ds-plan__add" onSubmit={(e) => { e.preventDefault(); add(); }}>
                <TextField id={`${uid}add`} size="sm" aria-label="Add a step" placeholder="Add a step" value={adding} onChange={(e) => setAdding(e.target.value)} autoComplete="off" />
              </form>
            )}
            {onCancel && <Button variant="ghost" onClick={onCancel} disabled={busy === "run"}>Cancel</Button>}
            {onRun && <Button loading={busy === "run"} disabled={!steps.length} onClick={() => act("run", () => onRun(steps))}>Run plan</Button>}
          </div>
          <div className="ds-plan__foot" data-on={!draft || undefined} inert={draft}>
            {!draft && (
              <>
                <StatusTag status={state} />
                {state !== "done" && <span className="ds-plan__count">{finished} of {plural(steps.length, "step")} done</span>}
                {state === "done" && onRun && <Button className="ds-plan__again" size="sm" variant="secondary" loading={busy === "run"} onClick={() => act("run", () => onRun(steps))}>Run again</Button>}
              </>
            )}
          </div>
        </footer>
      )}
      <Announce wait={300}>{words}</Announce>
    </section>
  );
}

const css = `
.ds-plan { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-plan header { display: flex; align-items: center; gap: 8px; min-height: 24px; padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-plan h3 { flex: 1; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-plan__sum { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* A long plan scrolls in its card, so Run and the current state stay in sight */
.ds-plan__scroll { max-height: 440px; overflow: hidden auto; scrollbar-width: thin; }
.ds-plan ol { outline: none; }
.ds-plan ol:focus-visible { border-radius: var(--ds-radius); outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-plan li { outline: none; }
.ds-plan li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-plan li[data-drag] { z-index: 3; background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); }
.ds-plan:not(:has([data-drag])) li:hover > .ds-rail__row { background: var(--ds-subtle); }
.ds-plan__no { box-sizing: border-box; display: grid; place-items: center; width: 16px; height: 16px; border: 1px solid var(--ds-border-strong); border-radius: 50%; color: var(--ds-muted); font-size: 10px; line-height: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-plan__glyph { display: block; animation: ds-plan-in var(--ds-dur-3) ease; }
.ds-plan__what { flex: 1; min-width: 0; }
.ds-plan__what p { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-plan__title { appearance: none; display: block; margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: start; overflow-wrap: anywhere; }
.ds-plan button.ds-plan__title { cursor: text; }
.ds-plan button.ds-plan__title:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-plan li[data-status="running"] .ds-plan__title { font-weight: 500; }
.ds-plan li:is([data-status="queued"], [data-status="skipped"], [data-status="stopped"]) .ds-plan__title { color: var(--ds-muted); }
.ds-plan__edit { display: grid; margin: -2px -5px; padding: 2px 5px; border-radius: var(--ds-radius-sm); background: var(--ds-surface); box-shadow: 0 0 0 1px var(--ds-border-strong); }
.ds-plan__edit > * { grid-area: 1 / 1; min-width: 0; margin: 0; padding: 0; border: 0; font: inherit; color: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-plan__edit > span { visibility: hidden; }
.ds-plan__edit > textarea { background: none; resize: none; overflow: hidden; outline: none; }
.ds-plan__edit > textarea:focus-visible { outline: none; }
/* Two things in one place: what you do with a step before it runs, and how long it took after */
.ds-plan__end { flex: none; display: grid; width: 56px; height: 20px; }
.ds-plan__end > * { grid-area: 1 / 1; }
.ds-plan__hands { display: flex; height: 20px; align-items: center; justify-content: flex-end; gap: 6px; opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-plan__hands button { opacity: 0; transition: opacity var(--ds-dur-1) ease; }
.ds-plan li:is(:hover, :focus, :focus-within) .ds-plan__hands button { opacity: 1; }
.ds-plan__hands[data-on] { opacity: 1; }
.ds-plan__grip { display: grid; place-items: center; width: 20px; height: 24px; margin-inline-end: -2px; color: var(--ds-muted); cursor: grab; }
.ds-plan li[data-drag] .ds-plan__grip { cursor: grabbing; }
.ds-plan__time { text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.ds-plan__fail { padding: 0 8px 8px; padding-inline-start: var(--rail-text, 28px); }
.ds-plan__error { margin: -4px 0 8px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-plan__error--run { margin: 0; padding: 0 16px 10px; }
.ds-plan__fail > div { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; color: var(--ds-muted); }
.ds-plan__empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--ds-muted); }
.ds-plan footer { display: grid; padding: 10px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-plan__foot { grid-area: 1 / 1; min-width: 0; display: flex; align-items: center; justify-content: flex-end; gap: 6px; opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-plan__foot[data-on] { opacity: 1; }
.ds-plan__foot + .ds-plan__foot { justify-content: flex-start; padding-inline: 4px 0; gap: 10px; }
.ds-plan__add { flex: 1; min-width: 0; }
.ds-plan__count { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-plan__again { margin-inline-start: auto; }
.ds-plan__wait { display: block; margin: 6px 12px; }
.ds-plan__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
@keyframes ds-plan-in { from { opacity: 0; } }
@media (pointer: coarse) { .ds-plan__hands button { opacity: 1; } .ds-plan__end { width: 64px; } }
@container (max-width: 380px) { .ds-plan__foot:first-child { flex-wrap: wrap; } .ds-plan__add { flex-basis: 100%; } }
@media (prefers-reduced-motion: reduce) { .ds-plan__glyph { animation: none; } .ds-plan__hands, .ds-plan__foot { transition: none; } }
`;
