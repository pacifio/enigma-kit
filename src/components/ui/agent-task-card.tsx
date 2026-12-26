"use client";

import { MoreHorizontalIcon, RepeatIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  agentColor, AgentMark, Announce, Chevron, cx, Fold, formatDuration, Hidden, isLive, isOver, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useNow, useReducedMotion, around, Rail, RailDot,
  type Agent, type RunStatus,
} from "@/kernel";
import { DropdownMenu, type DropdownMenuItem } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Task Card – a task your agents work on: two lines that open into its subtasks.
 * Built for this kit from specs/components/agent-task-card.md.
 *
 * Shut, it answers who works, how long and how far. The hard part is the bar: a retry resets what an agent reports,
 * and a subtask added on the way makes every share smaller. Both would pull it back, so the card keeps the highest
 * value it has shown until the task starts over. The way there (a retry) is a count in the row, not another row.
 */

export type TaskStatus = "todo" | "in-progress" | "in-review" | "done";
export type TaskSubtask = {
  id: string;
  title: string;
  status: RunStatus;
  /** Who does it: an id from `agents` */
  agentId?: string;
  /** How far the running one is, 0–1 */
  progress?: number;
  /** What the agent does right now, short, oldest first. They take turns in one line under the row */
  activity?: string[];
  /** 1 for the first try */
  attempt?: number;
  /** Why the try before didn't work: "2 type errors" */
  retryReason?: string;
  error?: string;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
};

export type AgentTaskCardProps = {
  title: string;
  /** Todo reads "Queued" and in-review "Needs you": the kit has one set of words for both */
  status?: TaskStatus;
  /** All of them from the start, also those that haven't begun: the bar counts them */
  subtasks: TaskSubtask[];
  agents: Agent[];
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** Epoch ms. Without it the card keeps its own clock while something runs */
  now?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** What the ⋯ button offers. Without it there is no button */
  menu?: DropdownMenuItem[];
  /** Rows before the rest folds away around the running one */
  limit?: number;
  /** The task is known, its subtasks are still on their way */
  loading?: boolean;
  className?: string;
};

const STATE: Record<TaskStatus, RunStatus> = { todo: "queued", "in-progress": "running", "in-review": "waiting", done: "done" };

/** 0–1: finished subtasks plus the share of those that have begun */
export function taskProgress(subtasks: TaskSubtask[]): number {
  if (!subtasks.length) return 0;
  const share = (s: TaskSubtask) => (s.status === "done" || s.status === "skipped" ? 1 : s.status !== "queued" && Number.isFinite(s.progress) ? Math.min(1, Math.max(0, s.progress!)) : 0);
  return subtasks.reduce((sum, s) => sum + share(s), 0) / subtasks.length;
}

/** What the card says in one word: a subtask that stands still outweighs a task that is in progress */
export function taskState(status: TaskStatus, subtasks: TaskSubtask[]): RunStatus {
  if (status !== "in-progress") return STATE[status];
  const has = (s: RunStatus) => subtasks.some((t) => t.status === s);
  return has("waiting") ? "waiting" : has("running") ? "running" : has("failed") ? "failed" : has("paused") ? "paused" : "running";
}

export function AgentTaskCard({
  title, status = "todo", subtasks, agents, startedAt, endedAt, now: nowProp, open: openProp, defaultOpen = false, onOpenChange, menu, limit = 8, loading, className,
}: AgentTaskCardProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [all, setAll] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const still = useReducedMotion();
  const state = taskState(status, subtasks);
  const now = useNow(isLive(state) && endedAt === undefined, 1000, nowProp);

  // The highest it has been. Only a task that starts over may begin again
  const top = useRef(0);
  top.current = status === "todo" ? 0 : status === "done" ? 1 : Math.max(top.current, taskProgress(subtasks));
  const done = subtasks.filter((s) => s.status === "done" || s.status === "skipped").length;

  const who = (id: string | undefined) => agents.find((a) => a.id === id);
  const color = (a: Agent) => a.color ?? agentColor(agents.indexOf(a));
  // Who is on it now; before and after, everyone with a part in it
  const assigned = agents.filter((a) => subtasks.some((s) => s.agentId === a.id));
  const working = assigned.filter((a) => subtasks.some((s) => s.agentId === a.id && isLive(s.status)));
  const crew = working.length ? working : assigned.length ? assigned : agents;

  const at = Math.max(0, [isLive, (s: RunStatus) => !isOver(s)].map((is) => subtasks.findIndex((s) => is(s.status))).find((i) => i >= 0) ?? subtasks.length - 1);
  const [from, to] = all ? [0, subtasks.length] : around(subtasks.length, at, limit);
  const rows = subtasks.slice(from, to);
  const live = !isOver(state) && state !== "queued";

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <section className={cx("ds-task", className)} data-open={open || undefined} data-quiet={(open && subtasks.some((s) => s.status === "running")) || undefined} aria-label={title} onKeyDown={onKeyDown}>
      <Style name="agent-task-card">{css}</Style>
      <div className="ds-task__head">
        <button type="button" ref={toggle} className="ds-task__toggle" aria-expanded={open} aria-controls={`${uid}-list`} onClick={() => setOpen(!open)}>
          <span className="ds-task__line">
            <StatusGlyph status={state} title={state === "waiting" || state === "failed" || state === "paused" ? undefined : STATUS[state].label} />
            <span className="ds-task__title" title={title}>{title}</span>
            {(state === "waiting" || state === "failed" || state === "paused") && <StatusTag status={state} />}
            <Chevron open={open} />
          </span>
          <span className="ds-task__line ds-task__who">
            {crew.length > 0 && <span className="ds-task__marks">{crew.slice(0, 3).map((a) => <AgentMark key={a.id} id={a.id} color={color(a)} />)}</span>}
            <span className="ds-task__names">{crew.map((a) => a.name).join(", ") || "No agent yet"}</span>
            {startedAt !== undefined && <span className="ds-task__time"><Hidden>Runtime </Hidden>{formatDuration((endedAt ?? now) - startedAt, endedAt === undefined)}</span>}
          </span>
        </button>
        {!!menu?.length && (
          <DropdownMenu
            className="ds-task__menu" align="end" items={menu} aria-label={`Actions for ${title}`}
            trigger={({ triggerProps }) => <IconButton size="sm" icon={MoreHorizontalIcon} label={`Actions for ${title}`} {...triggerProps} />}
          />
        )}
      </div>
      <div className="ds-task__bar" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(top.current * 100)} aria-valuetext={`${done} of ${plural(subtasks.length, "subtask")} done`} data-live={state === "running" || undefined}>
        <i style={{ transform: `scaleX(${top.current})` }} />
      </div>
      <Fold open={open} id={`${uid}-list`}>
        {loading && !subtasks.length ? (
          <Loading className="ds-task__wait" label="Loading subtasks">{[62, 78, 54].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
        ) : (
          <div className="ds-task__body">
            {from > 0 && <button type="button" className="ds-task__rest" onClick={() => setAll(true)}>{from} earlier</button>}
            <Rail links={rows.slice(1).map((s, i) => ({ from: rows[i].id, to: s.id, active: live && s.status !== "queued" }))}>
              <ol aria-label="Subtasks">
                {rows.map((s) => {
                  const agent = who(s.agentId);
                  const tries = (s.attempt ?? 1) - 1;
                  const running = isLive(s.status);
                  const lines = [...(tries > 0 && s.retryReason ? [`Trying again: ${s.retryReason}`] : []), ...(s.activity ?? [])];
                  // Turns come from the shared clock, so every card on the page changes its line at the same moment
                  const line = lines.length ? lines[still ? lines.length - 1 : Math.floor(now / 3000) % lines.length] : "";
                  return (
                    <li key={s.id} className="ds-rail__item" data-status={s.status} aria-current={running ? "step" : undefined}>
                      <RailDot id={s.id}><StatusGlyph status={s.status} title={STATUS[s.status].label} /></RailDot>
                      <div className="ds-rail__row">
                        <span className="ds-task__what">{s.title}</span>
                        {tries > 0 && (
                          <span className="ds-task__tries" title={s.retryReason}>
                            <HugeiconsIcon icon={RepeatIcon} size={12} strokeWidth={1.8} aria-hidden="true" />
                            <Hidden>Tried again </Hidden>{tries}<Hidden>{` ${tries === 1 ? "time" : "times"}${s.retryReason ? `: ${s.retryReason}` : ""}`}</Hidden>
                          </span>
                        )}
                        {agent && <span className="ds-task__agent"><AgentMark id={agent.id} color={color(agent)} /><span>{agent.name}</span></span>}
                        <span className="ds-task__took">{s.startedAt !== undefined && s.status !== "queued" && (s.endedAt !== undefined || running) ? formatDuration((s.endedAt ?? now) - s.startedAt, s.endedAt === undefined) : ""}</span>
                      </div>
                      <Fold open={s.status === "running" && lines.length > 0}>
                        <p className="ds-task__now" aria-hidden="true"><span key={line} title={line}>{line}</span></p>
                      </Fold>
                      {s.status === "failed" && s.error && <p className="ds-task__error">{s.error}</p>}
                    </li>
                  );
                })}
              </ol>
            </Rail>
            {!subtasks.length && <p className="ds-task__empty">No subtasks yet. They show up here once an agent has split up the work.</p>}
            {to < subtasks.length && <button type="button" className="ds-task__rest" onClick={() => setAll(true)}>{subtasks.length - to} more</button>}
            {all && subtasks.length > limit && <button type="button" className="ds-task__rest" onClick={() => setAll(false)}>Show fewer</button>}
          </div>
        )}
      </Fold>
      <Announce>{`${title}: ${state === "running" ? `${done} of ${plural(subtasks.length, "subtask")} done` : STATUS[state].label}`}</Announce>
    </section>
  );
}

const css = `
.ds-task { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-task__head { position: relative; }
.ds-task__toggle { all: unset; box-sizing: border-box; display: grid; gap: 4px; width: 100%; padding: 12px 16px 10px 12px; border-radius: var(--ds-radius-lg); cursor: pointer; }
.ds-task__toggle:hover .ds-task__title { text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
.ds-task__toggle:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-task__line { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 20px; }
.ds-task__line > svg:last-child { color: var(--ds-muted); }
.ds-task__title { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-task__who { padding-inline-start: 24px; color: var(--ds-muted); }
.ds-task__marks { flex: none; display: flex; gap: 2px; }
.ds-task__names { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-task__time, .ds-task__took { font-variant-numeric: tabular-nums; white-space: nowrap; }
/* The menu sits over the end of the first line, which keeps a place free for it */
.ds-task__menu { position: absolute !important; inset-block-start: 10px; inset-inline-end: 10px; }
.ds-task__head:has(.ds-task__menu) .ds-task__line:first-child { padding-inline-end: 24px; }
.ds-task__bar { height: 3px; margin: 0 16px 14px 14px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); transition: margin var(--ds-dur-3) var(--ds-ease); }
.ds-task[data-open] .ds-task__bar { margin-block-end: 4px; }
.ds-task__bar i { display: block; height: 100%; border-radius: 2px; background: var(--ds-muted); transform-origin: left; transition: transform var(--ds-dur-5) var(--ds-ease), background-color var(--ds-dur-3) ease; }
.ds-task__bar[data-live] i { background: var(--ds-accent); }
.ds-task:dir(rtl) .ds-task__bar i { transform-origin: right; }
/* Open, the running row shows the movement; two spinners would say the same thing twice */
.ds-task[data-quiet] .ds-task__toggle .ds-glyph[data-spin] { animation: none; }
.ds-task__body { padding-bottom: 2px; }
.ds-task__what { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-task li[data-status="queued"] .ds-task__what, .ds-task li[data-status="skipped"] .ds-task__what, .ds-task li[data-status="stopped"] .ds-task__what { color: var(--ds-muted); }
.ds-task__tries { flex: none; display: flex; align-items: center; gap: 3px; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-task__agent { flex: none; display: flex; align-items: center; gap: 6px; width: 72px; height: 20px; color: var(--ds-muted); }
.ds-task__agent > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-task__took { flex: none; min-width: 48px; text-align: end; color: var(--ds-muted); }
/* One line, always the same height: what the agent does changes, the rows below don't move */
.ds-task__now { margin: -4px 0 6px; padding-inline: var(--rail-text, 28px) 8px; height: 20px; color: var(--ds-muted); overflow: hidden; }
.ds-task__now > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; animation: ds-task-in var(--ds-dur-4) var(--ds-ease); }
.ds-task__error { margin: -4px 0 6px; padding-inline: var(--rail-text, 28px) 8px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-task__rest { all: unset; box-sizing: border-box; display: block; margin: 2px 8px 2px 32px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-task__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-task__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-task__empty { margin: 0; padding: 12px 16px 20px; text-align: center; color: var(--ds-muted); }
.ds-task__wait { display: block; margin: 6px 12px 8px; }
.ds-task__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
@keyframes ds-task-in { from { opacity: 0; transform: translateY(4px); } }
@container (max-width: 380px) { .ds-task__agent { width: auto; } .ds-task__agent > span { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-task__now > span { animation: none; } .ds-task__bar, .ds-task__bar i { transition: none; } }
`;
