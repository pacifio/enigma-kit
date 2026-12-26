"use client";

import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, cx, errorText, StatusGlyph, Style, useControllable, useMorph, usePassed } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { Checkbox } from "./checkbox-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Project Card – a project in two lines that opens into its subtasks, over whatever is below it.
 * Built for this kit from specs/components/project-card.md.
 *
 * The card takes the room of its two lines and never more, so a list of them doesn't jump while the mouse goes over
 * it. What was hard is that three hands open it differently. A mouse that rests on it opens it and one that leaves
 * closes it, but only as long as nobody has clicked or tabbed into it: then it is held open until Escape or a press
 * outside. A finger has no hover, so it always holds. The people and the status are the same elements in both sizes;
 * shut, they are part of the one button.
 */

export type ProjectTask = {
  id: string;
  label: string;
  done?: boolean;
  /** An id from `members` */
  assignee?: string;
};
export type ProjectMember = {
  id: string;
  name: string;
  avatar?: string;
  /** An agent shows its pixel mark in its color */
  kind?: "person" | "agent";
  color?: string;
};
export type ProjectOption = { id: string; label: string };

export type ProjectCardProps = {
  title: string;
  /** One segment of the ring and one row each */
  tasks: ProjectTask[];
  /** Return a promise and the tick shows at once, and goes back with the reason if it fails. Without it the tasks can only be read */
  onTaskChange?: (id: string, done: boolean) => void | Promise<unknown>;
  /** An id from `statuses` */
  status?: string;
  statuses?: ProjectOption[];
  /** As with onTaskChange. Without it the status is only shown */
  onStatusChange?: (id: string) => void | Promise<unknown>;
  /** Ready to show: "Oct 24" */
  due?: string;
  members?: ProjectMember[];
  /** A button in the last row */
  action?: { label: string; onClick: () => void };
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The project is known, its subtasks are still on their way */
  loading?: boolean;
  className?: string;
};

const STATUSES: ProjectOption[] = [{ id: "todo", label: "To do" }, { id: "in-progress", label: "In progress" }, { id: "in-review", label: "In review" }, { id: "done", label: "Done" }];
const FACES = 3;

// kernel? What a person has just set shows at once, and goes back if it fails. Unlike useAction several can be on their way
function useSent<V>() {
  const [sent, setSent] = useState<Readonly<Record<string, V>>>({});
  const [error, setError] = useState<string | null>(null);
  const turn = useRef<Record<string, number>>({});
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  async function send(id: string, value: V, call: () => unknown, fallback: string) {
    const mine = (turn.current[id] = (turn.current[id] ?? 0) + 1);
    setError(null);
    try {
      const answer = call();
      if (answer && typeof (answer as PromiseLike<unknown>).then === "function") {
        setSent((s) => ({ ...s, [id]: value }));
        await answer;
      }
    } catch (e) {
      if (alive.current) setError(errorText(e, fallback));
    }
    // A later answer to an earlier click must not undo the later click
    if (alive.current && turn.current[id] === mine) setSent(({ [id]: _, ...rest }) => rest);
  }
  return { sent, error, send };
}

export function ProjectCard({ title, tasks: given, onTaskChange, status = "todo", statuses = STATUSES, onStatusChange, due, members = [], action, open: openProp, defaultOpen = false, onOpenChange, loading, className }: ProjectCardProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [menu, setMenu] = useState(false);
  const [mouse, setMouse] = useState<"over" | "gone" | null>(null);
  const held = useRef(defaultOpen);
  const [task, setTask] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const ticks = useSent<boolean>();
  const picked = useSent<string>();
  useMorph(shell);

  // Long enough that a mouse on its way to something else opens nothing
  const rested = usePassed(mouse, 50, 50);
  useEffect(() => {
    if (!rested || menu) return;
    if (mouse === "over") {
      held.current = false;
      setOpen(true);
    } else if (!held.current) setOpen(false);
    // Only the mouse decides here, and only once. Opening and closing by hand must not call it up again
  }, [rested, mouse, menu]); // eslint-disable-line react-hooks/exhaustive-deps

  const inside = useRef(false);
  useLayoutEffect(() => {
    if (open) return;
    setTask(null);
    setNear(null);
    if (inside.current) toggle.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, setOpen]);

  function press() {
    // Opened by the mouse alone: the click holds it
    if (open && !held.current) return void (held.current = true);
    held.current = !open;
    setOpen(!open);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    toggle.current?.focus();
    setOpen(false);
  }

  const tasks = given.map((t) => (t.id in ticks.sent ? { ...t, done: ticks.sent[t.id] } : t));
  const now = picked.sent.status ?? status;
  const word = statuses.find((s) => s.id === now)?.label ?? now;
  const count = (list: ProjectTask[]) => `${list.filter((t) => t.done).length} of ${list.length} done`;
  const total = tasks.length ? count(tasks) : loading ? "Loading subtasks" : "No subtasks yet";
  // Shut, the ring speaks for the whole project again. The filter is still there when it opens
  const only = open ? members.find((m) => m.id === (near ?? kept)) : undefined;
  const theirs = (m: ProjectMember) => tasks.filter((t) => t.assignee === m.id);
  const share = (m: ProjectMember) => (theirs(m).length ? count(theirs(m)) : "nothing to do");
  const dim = (t: ProjectTask) => (only && t.assignee !== only.id) || undefined;
  const error = picked.error ?? ticks.error;
  const rest = members.slice(FACES);
  const face = (m: ProjectMember) => <Avatar size={20} name={m.name} src={m.avatar} kind={m.kind} seed={m.id} color={m.color} aria-hidden="true" />;

  return (
    <div
      ref={root} className={cx("ds-project", className)} data-open={open || undefined} role="group" aria-label={title} onKeyDown={onKeyDown}
      onPointerEnter={(e) => e.pointerType === "mouse" && setMouse("over")} onPointerLeave={(e) => e.pointerType === "mouse" && setMouse("gone")}
      onFocus={(e) => {
        inside.current = true;
        if ((e.target as Element) !== toggle.current && e.target.matches(":focus-visible")) held.current = true;
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        inside.current = false;
        // Tabbed on to something the open card might cover
        if (e.relatedTarget) setOpen(false);
      }}
    >
      <Style name="project-card">{css}</Style>
      <div ref={shell} className="ds-project__shell">
        <div>
          <div className="ds-project__head">
            <button ref={toggle} type="button" className="ds-project__toggle" aria-expanded={open} aria-controls={`${uid}-list`} aria-label={[title, total, word, due && `due ${due}`].filter(Boolean).join(", ")} onClick={press} />
            <Ring tasks={tasks} dim={dim} strong={task} />
            <span className="ds-project__text">
              <span className="ds-project__title" title={title}>{title}</span>
              <span className="ds-project__line">
                {due && <span className="ds-project__due">Due {due}</span>}
                <span inert={!open || !onStatusChange} className="ds-project__status">
                  <DropdownMenu
                    open={menu} onOpenChange={setMenu} title="Status"
                    items={statuses.map((s) => ({ label: s.label, checked: s.id === now, onSelect: () => s.id !== now && void picked.send("status", s.id, () => onStatusChange?.(s.id), "The status didn't change. Try again.") }))}
                    trigger={({ triggerProps }) => <button {...triggerProps} type="button" aria-label={`Status: ${word}`}><span>{word}</span>{open && onStatusChange && <HugeiconsIcon icon={ArrowDown01Icon} size={12} strokeWidth={1.8} aria-hidden="true" />}</button>}
                  />
                </span>
              </span>
            </span>
            {members.length > 0 && (
              <span className="ds-project__people" inert={!open} role="group" aria-label="Show only the subtasks of">
                {members.slice(0, FACES).map((m) => (
                  <button
                    key={m.id} type="button" title={m.name} aria-pressed={kept === m.id} aria-label={`${m.name}, ${share(m)}`} data-dim={(only && only.id !== m.id) || undefined}
                    onClick={() => setKept(kept === m.id ? null : m.id)} onPointerEnter={(e) => e.pointerType === "mouse" && setNear(m.id)} onPointerLeave={() => setNear(null)}
                  >{face(m)}</button>
                ))}
                {rest.length > 0 && (
                  <DropdownMenu
                    align="end" aria-label="More people" onOpenChange={setMenu}
                    items={rest.map((m) => ({ label: m.name, description: theirs(m).length ? count(theirs(m)) : "Nothing to do", checked: kept === m.id, onSelect: () => setKept(kept === m.id ? null : m.id) }))}
                    trigger={({ triggerProps }) => { const one = rest.find((m) => m.id === kept); return <button {...triggerProps} type="button" className="ds-project__more" aria-label={one ? `Only ${one.name}. More people` : `${rest.length} more people`}>{one ? face(one) : `+${Math.min(99, rest.length)}`}</button>; }}
                  />
                )}
              </span>
            )}
          </div>
          {open && (
            <div id={`${uid}-list`} className="ds-project__panel">
              {tasks.length ? (
                <ScrollArea maxHeight={252} aria-label={`Subtasks of ${title}`}>
                  <ul>
                    {tasks.map((t) => {
                      const who = members.find((m) => m.id === t.assignee);
                      return (
                        <li key={t.id} data-done={t.done || undefined} data-dim={dim(t)} onPointerEnter={() => setTask(t.id)} onPointerLeave={() => setTask(null)} onFocus={() => setTask(t.id)} onBlur={() => setTask(null)}>
                          {onTaskChange
                            ? <Checkbox className="ds-project__check" label={t.label} checked={!!t.done} onChange={(e) => void ticks.send(t.id, e.target.checked, () => onTaskChange(t.id, !t.done), `“${t.label}” didn't change. Try again.`)} />
                            : <span className="ds-project__check"><StatusGlyph status={t.done ? "done" : "queued"} title={t.done ? "Done" : "Open"} /><span>{t.label}</span></span>}
                          {who && <Avatar size={20} name={who.name} src={who.avatar} kind={who.kind} seed={who.id} color={who.color} title={who.name} />}
                        </li>
                      );
                    })}
                  </ul>
                </ScrollArea>
              ) : loading ? (
                <Loading className="ds-project__wait" label="Loading subtasks">{[58, 74, 46].map((w) => <span key={w}><Skeleton width={16} height={16} radius={4} /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
              ) : <p>No subtasks yet. Each one gets its own piece of the ring.</p>}
              {(tasks.length > 0 || action || error) && (
                <div className="ds-project__foot">
                  {error ? <span role="alert">{error}</span> : <span>{!tasks.length ? "" : only ? `${only.name}: ${share(only)}` : total}</span>}
                  {action && <Button size="sm" variant="secondary" onClick={action.onClick}>{action.label}</Button>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <Announce>{open ? `${title}: ${word}, ${only ? `${only.name} ${share(only)}` : total}` : `${title}: ${word}, ${total}`}</Announce>
    </div>
  );
}

/** Segments one can still count. With more of them the ring is one arc per state */
const COUNTABLE = 24;
function Ring({ tasks, dim, strong }: { tasks: ProjectTask[]; dim: (t: ProjectTask) => boolean | undefined; strong: string | null }): ReactNode {
  const n = tasks.length;
  const R = 11;
  const gap = n > 1 ? (2.5 * n) / (2 * Math.PI * R) : 0;
  const done = tasks.filter((t) => t.done).length;
  return (
    <svg className="ds-project__ring" width={28} height={28} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <g transform="rotate(-90 14 14)">
        {n > COUNTABLE || !n ? (
          <>
            <circle cx={14} cy={14} r={R} strokeDasharray={n ? undefined : "2 3"} />
            {done > 0 && <circle cx={14} cy={14} r={R} pathLength={n} strokeDasharray={`${done} ${n}`} data-done />}
          </>
        ) : tasks.map((t, i) => <circle key={t.id} cx={14} cy={14} r={R} pathLength={n} strokeDasharray={`${1 - gap} ${n}`} strokeDashoffset={-i - gap / 2} data-done={t.done || undefined} data-dim={dim(t)} data-strong={strong === t.id || undefined} />)}
      </g>
    </svg>
  );
}

const css = `
/* It takes the room of its two lines, whatever it opens into */
.ds-project { position: relative; z-index: 0; box-sizing: border-box; width: 100%; max-width: 360px; height: 56px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); transition: z-index 0s linear var(--ds-dur-4); }
.ds-project[data-open] { z-index: 4; transition: none; }
.ds-project__shell { position: absolute; inset: 0 0 auto; overflow: clip; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: box-shadow var(--ds-dur-3) ease; }
.ds-project[data-open] .ds-project__shell { background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); }
.ds-project__head { position: relative; display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 12px; }
.ds-project__toggle { all: unset; position: absolute; inset: 0; border-radius: var(--ds-radius-lg); cursor: pointer; }
.ds-project__toggle:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* All of the head opens it, except what has a use of its own */
.ds-project__head > :not(.ds-project__toggle) { position: relative; pointer-events: none; }
.ds-project[data-open] .ds-project__head :is(.ds-project__status, .ds-project__people):not([inert]) { pointer-events: auto; }
.ds-project__ring { flex: none; stroke: var(--ds-border-strong); stroke-width: 3; }
.ds-project__ring circle { transition: opacity var(--ds-dur-1) ease, stroke var(--ds-dur-3) ease, stroke-width var(--ds-dur-1) ease; }
.ds-project__ring [data-done] { stroke: var(--ds-accent); }
.ds-project__ring [data-dim] { opacity: 0.3; }
.ds-project__ring [data-strong] { stroke-width: 6; }
.ds-project__text { flex: 1; min-width: 0; display: grid; }
.ds-project__title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-project__line { display: flex; align-items: center; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-project__due { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-project__due::after { content: "·"; padding-inline: 5px; }
.ds-project__status { min-width: 0; }
.ds-project__status button { all: unset; box-sizing: border-box; position: relative; display: flex; align-items: center; gap: 2px; max-width: 100%; height: 16px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-project__status button > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-project__status button::after { content: ""; position: absolute; inset: -4px; }
.ds-project__status button:hover, .ds-project__status button[aria-expanded="true"] { color: var(--ds-ink); }
.ds-project__people { flex: none; display: flex; align-items: center; }
.ds-project__people button { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 24px; height: 24px; margin-inline-start: -4px; border-radius: 50%; background: var(--ds-surface); cursor: pointer; transition: opacity var(--ds-dur-1) ease; }
.ds-project[data-open] .ds-project__people button { margin-inline-start: 0; background: none; }
.ds-project__people button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--ds-accent); }
.ds-project__people button[data-dim] { opacity: 0.4; }
.ds-project__people .ds-project__more { background: none; color: var(--ds-muted); font: 500 10px/20px var(--ds-font); }
.ds-project[data-open] .ds-project__more:hover { background: var(--ds-subtle-strong); }
.ds-project__head button:not(.ds-project__toggle):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }

.ds-project__panel { border-top: 0.5px solid var(--ds-border); animation: ds-project-in var(--ds-dur-4) ease; }
.ds-project__panel p { margin: 0; padding: 12px 14px; color: var(--ds-muted); }
.ds-project__panel ul { margin: 0; padding: 6px 0; list-style: none; }
.ds-project__panel li { display: flex; align-items: flex-start; gap: 10px; padding: 4px 14px; transition: opacity var(--ds-dur-1) ease; }
.ds-project__panel li:hover { background: var(--ds-subtle); }
.ds-project__panel li[data-dim] { opacity: 0.4; }
.ds-project__panel li[data-done] { color: var(--ds-muted); }
.ds-project__check { flex: 1; min-width: 0; overflow-wrap: anywhere; }
span.ds-project__check { display: flex; align-items: flex-start; gap: 8px; }
span.ds-project__check > :first-child { flex: none; margin-top: 2px; }
.ds-project__panel li[data-done] .ds-project__check :is(.ui-chkc__label, [title] + span) { color: var(--ds-muted); }
.ds-project__wait { display: grid; gap: 12px; padding: 12px 14px; }
.ds-project__wait > span { display: flex; align-items: center; gap: 10px; }
.ds-project__foot { display: flex; align-items: center; gap: 8px; min-height: 40px; box-sizing: border-box; padding: 8px 8px 8px 14px; border-top: 0.5px solid var(--ds-border); }
.ds-project__foot > span { flex: 1; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-project__foot > [role="alert"] { color: var(--ds-danger); }
@keyframes ds-project-in { from { opacity: 0; } }
@media (pointer: coarse) {
  .ds-project__panel li { padding-block: 10px; }
  .ds-project__status button::after { inset: -10px -8px; }
  .ds-project[data-open] .ds-project__people button { width: 32px; height: 40px; }
}
@media (prefers-reduced-motion: reduce) {
  .ds-project, .ds-project__shell, .ds-project__ring circle, .ds-project__people button, .ds-project__panel li { transition: none; }
  .ds-project__panel { animation: none; }
}
`;
