"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, formatAgo, formatDuration, isLive, plural, StatusGlyph, StatusTag, Style, useControllable, useGlide, useNow, useRoving, type Agent, type Run, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";
import { SegmentedControl } from "./segmented-control-clean";

/*
 * Agent Inbox – everything your agents are doing, with what needs you on top.
 * Built for this kit from specs/components/agent-inbox.md; the worked example for the "Row lists" family.
 *
 * The hard part is holding still. The list is sorted when it appears and when someone asks for it, never by itself:
 * a row that changes its state stays where it is and gets a dot, so nobody approves the wrong thing because the list
 * moved under the pointer.
 */

export type InboxStep = { id: string; label: string; status?: RunStatus };
export type InboxTask = {
  id: string;
  title: string;
  detail?: string;
  agent: Pick<Agent, "id" | "name" | "color">;
  status: RunStatus;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** Oldest first. The last three are shown */
  steps?: InboxStep[];
  error?: string;
};
export type InboxAction = "approve" | "reject" | "retry";
export type InboxView = "all" | "you" | "working" | "finished";

export type AgentInboxProps = {
  tasks: InboxTask[];
  /** The answer to a task that waits. Return a promise and the row waits for it; if it rejects, the row says why */
  onApprove?: (task: InboxTask) => void | Promise<unknown>;
  onReject?: (task: InboxTask) => void | Promise<unknown>;
  onRetry?: (task: InboxTask) => void | Promise<unknown>;
  onOpen?: (task: InboxTask) => void;
  /** Takes a decision back. With it, a row offers Undo after it was acted on */
  onUndo?: (task: InboxTask, action: InboxAction) => void | Promise<unknown>;
  view?: InboxView;
  defaultView?: InboxView;
  onViewChange?: (view: InboxView) => void;
  /** Epoch ms. Without it the list keeps its own clock */
  now?: number;
  /** Rows before "Show more" */
  limit?: number;
  title?: string;
  className?: string;
};

const RANK: Record<RunStatus, number> = { waiting: 0, failed: 1, running: 2, paused: 2, queued: 3, done: 4, stopped: 4, skipped: 4 };
const VIEWS: Record<InboxView, { label: string; has: (s: RunStatus) => boolean; empty: string }> = {
  all: { label: "All", has: () => true, empty: "Nothing here yet. A task shows up as soon as you hand one to an agent." },
  you: { label: "Needs you", has: (s) => s === "waiting", empty: "Nothing needs you. When an agent has to ask before it goes on, it lands here." },
  working: { label: "Working", has: (s) => RANK[s] === 2 || RANK[s] === 3, empty: "No agent is working right now." },
  finished: { label: "Finished", has: (s) => s === "failed" || RANK[s] === 4, empty: "Nothing has finished yet." },
};
const DID: Record<InboxAction, string> = { approve: "Approved", reject: "Rejected", retry: "Started again" };

/** What needs a person first, then failed, running, waiting in line, finished. Within a group the newest first */
export function sortTasks(tasks: InboxTask[]): string[] {
  const when = (t: InboxTask) => t.endedAt ?? t.startedAt ?? 0;
  return [...tasks].sort((a, b) => RANK[a.status] - RANK[b.status] || when(b) - when(a)).map((t) => t.id);
}

/** The order people see: as it was, without what is gone, and with new tasks at the end of their group */
export function keepOrder(before: string[], tasks: InboxTask[]): string[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = before.filter((id) => byId.has(id));
  const known = new Set(out);
  for (const id of sortTasks(tasks)) {
    if (known.has(id)) continue;
    const rank = RANK[byId.get(id)!.status];
    let at = out.length;
    while (at > 0 && RANK[byId.get(out[at - 1])!.status] > rank) at--;
    out.splice(at, 0, id);
    known.add(id);
  }
  return out;
}

/** A run as one line of the inbox */
export function taskFromRun(run: Run): InboxTask {
  const lead = run.agents.find((a) => !a.parentId) ?? run.agents[0] ?? { id: run.id, name: "Agent" };
  const ask = run.approvals?.find((a) => a.status === "pending");
  const steps = run.spans.filter((s) => s.kind !== "agent").sort((a, b) => a.start - b.start);
  return {
    id: run.id, title: run.title, detail: ask?.title ?? run.spans.find((s) => s.kind === "agent" && !s.parentId)?.detail, agent: lead, status: run.status,
    startedAt: run.startedAt, endedAt: run.endedAt, steps: steps.map((s) => ({ id: s.id, label: s.name, status: s.status })), error: run.status === "failed" ? steps.findLast((s) => s.error)?.error : undefined,
  };
}

export function AgentInbox({ tasks, onApprove, onReject, onRetry, onOpen, onUndo, view: viewProp, defaultView = "all", onViewChange, now: nowProp, limit = 20, title = "Agent inbox", className }: AgentInboxProps) {
  const [view, setView] = useControllable(viewProp, defaultView, onViewChange);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: InboxAction | "undo" } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [acted, setActed] = useState<Record<string, { did: InboxAction; from: RunStatus; left?: boolean }>>({});
  const [more, setMore] = useState(false);
  const locked = useRef(new Set<string>());
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<string | null>(null);
  if (open) last.current = open;

  // Sorted once, then kept. `seen` remembers how things stood, so a change can be marked instead of moved
  const order = useRef<string[]>([]);
  const seen = useRef(new Map<string, RunStatus>());
  const sorted = useMemo(() => sortTasks(tasks), [tasks]);
  order.current = order.current.length ? keepOrder(order.current, tasks) : sorted;
  for (const t of tasks) if (!seen.current.has(t.id)) seen.current.set(t.id, t.status);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const moved = order.current.some((id, i) => sorted[i] !== id) && order.current.some((id) => seen.current.get(id) !== byId.get(id)!.status);
  const [, redraw] = useState(0);
  const sortAgain = () => {
    order.current = sorted;
    seen.current = new Map(tasks.map((t) => [t.id, t.status]));
    setActed({});
    redraw((n) => n + 1);
  };

  // An answer counts until the task has moved on and comes back with a new question
  const settled = Object.entries(acted).flatMap(([id, a]) => {
    const status = byId.get(id)?.status;
    if (status === undefined || (status === a.from) === !a.left) return [[id, a] as const];
    return a.left ? [] : [[id, { ...a, left: true }] as const];
  });
  if (settled.length !== Object.keys(acted).length || settled.some(([id, a]) => acted[id] !== a)) setActed(Object.fromEntries(settled));

  const live = tasks.some((t) => isLive(t.status));
  const clock = useNow(nowProp === undefined && tasks.length > 0, live ? 1000 : 30_000);
  const now = nowProp ?? clock;
  const count = (v: InboxView) => tasks.filter((t) => VIEWS[v].has(t.status)).length;
  // A task that was just acted on stays in the tab it was in
  const inView = order.current.map((id) => byId.get(id)!).filter((t) => VIEWS[view].has(t.status) || VIEWS[view].has(seen.current.get(t.id)!));
  const rows = more ? inView : inView.slice(0, limit);
  const keys = useRoving(rows.length);
  useGlide(list);

  async function act(task: InboxTask, action: InboxAction | "undo", call: ((t: InboxTask) => void | Promise<unknown>) | undefined) {
    if (!call || locked.current.has(task.id)) return;
    locked.current.add(task.id);
    setError(null);
    try {
      const result = call(task);
      if (result instanceof Promise) {
        setBusy({ id: task.id, action });
        await result;
      }
      setActed(({ [task.id]: _, ...rest }) => (action === "undo" ? rest : { ...rest, [task.id]: { did: action, from: task.status } }));
    } catch (e) {
      setError({ id: task.id, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed." });
    } finally {
      locked.current.delete(task.id);
      setBusy(null);
    }
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    setOpen(null);
    e.currentTarget.querySelector<HTMLElement>(".ds-inbox__row")?.focus();
  }

  const waiting = count("you");
  const failed = tasks.filter((t) => t.status === "failed").length;
  return (
    <section className={cx("ds-inbox", className)} aria-label={title}>
      <Style name="agent-inbox">{css}</Style>
      <header>
        <h3>{title}</h3>
        {moved && <Button size="sm" variant="ghost" onClick={sortAgain}>Sort again</Button>}
      </header>
      <div className="ds-inbox__views">
        <SegmentedControl aria-label="Show" size="sm" value={view} onChange={(v) => { setView(v as InboxView); setOpen(null); setMore(false); }} options={(Object.keys(VIEWS) as InboxView[]).map((v) => ({ value: v, label: count(v) ? `${VIEWS[v].label} ${count(v)}` : VIEWS[v].label }))} />
      </div>
      <ul ref={list}>
        {rows.map((t, i) => {
          const isOpen = open === t.id;
          const did = acted[t.id]?.did;
          const mine = busy?.id === t.id ? busy.action : null;
          const time = isLive(t.status) && t.startedAt ? formatDuration(now - t.startedAt, true) : t.endedAt ? formatAgo(t.endedAt, now) : "";
          return (
            <li key={t.id} data-glide={t.id} onKeyDown={onKeyDown}>
              <button type="button" className="ds-inbox__row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)} {...keys.item(i)}>
                <AgentMark id={t.agent.id} color={t.agent.color} working={t.status === "running"} />
                <span className="ds-inbox__title">{t.title}</span>
                {seen.current.get(t.id) !== t.status && !did && <i className="ds-inbox__new" role="img" aria-label="Changed since the list was sorted" />}
                {did ? <span className="ds-inbox__did">{DID[did]}</span> : t.status !== "done" && <StatusTag status={t.status} />}
                <time>{time}</time>
              </button>
              <Fold open={isOpen}>
                {last.current === t.id && (
                  <div className="ds-inbox__more">
                    <p>{t.agent.name}{t.detail ? `: ${t.detail}` : ""}</p>
                    {!!t.steps?.length && <ol>{t.steps.slice(-3).map((s) => <li key={s.id}><StatusGlyph status={s.status ?? "done"} size={14} />{s.label}</li>)}</ol>}
                    {t.error && <p className="ds-inbox__error">{t.error}</p>}
                    {error?.id === t.id && <p className="ds-inbox__error" role="alert">{error.text}</p>}
                    <div>
                      {did ? onUndo && <Button size="sm" variant="secondary" loading={mine === "undo"} onClick={() => act(t, "undo", (x) => onUndo(x, did))}>Undo</Button> : (
                        <>
                          {t.status === "waiting" && onApprove && <Button size="sm" loading={mine === "approve"} disabled={mine === "reject"} onClick={() => act(t, "approve", onApprove)}>Approve</Button>}
                          {t.status === "waiting" && onReject && <Button size="sm" variant="secondary" loading={mine === "reject"} disabled={mine === "approve"} onClick={() => act(t, "reject", onReject)}>Reject</Button>}
                          {(t.status === "failed" || t.status === "stopped") && onRetry && <Button size="sm" loading={mine === "retry"} onClick={() => act(t, "retry", onRetry)}>Retry</Button>}
                        </>
                      )}
                      {onOpen && <Button size="sm" variant="ghost" onClick={() => onOpen(t)}>Open</Button>}
                    </div>
                  </div>
                )}
              </Fold>
            </li>
          );
        })}
      </ul>
      {!rows.length && <p className="ds-inbox__empty">{VIEWS[view].empty}</p>}
      {inView.length > rows.length && <div className="ds-inbox__rest"><Button size="sm" variant="ghost" onClick={() => setMore(true)}>Show {inView.length - rows.length} more</Button></div>}
      <Announce>{[waiting && `${plural(waiting, "task")} ${waiting === 1 ? "needs" : "need"} you`, failed && `${failed} failed`].filter(Boolean).join(", ") || "Nothing needs you"}</Announce>
    </section>
  );
}

const css = `
.ds-inbox { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-inbox header { display: flex; align-items: center; justify-content: space-between; min-height: 28px; padding: 10px 12px 0 16px; }
.ds-inbox h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-inbox__views { padding: 6px 12px 10px; overflow-x: auto; scrollbar-width: none; border-bottom: 0.5px solid var(--ds-border); }
.ds-inbox > ul { position: relative; list-style: none; margin: 0; padding: 4px; }
.ds-inbox__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; padding: 0 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-inbox__row:hover { background: var(--ds-subtle); }
.ds-inbox__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-inbox__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-inbox__row[aria-expanded="true"] .ds-inbox__title { font-weight: 500; }
.ds-inbox__new { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--ds-accent); }
.ds-inbox__did { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-inbox time { flex: none; min-width: 48px; white-space: nowrap; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-inbox__more { display: grid; gap: 8px; padding: 2px 12px 12px 38px; }
.ds-inbox__more p { margin: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-inbox__more ol { list-style: none; display: grid; gap: 4px; margin: 0; padding: 0; }
.ds-inbox__more ol > li { display: flex; align-items: center; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.ds-inbox__more .ds-inbox__error { color: var(--ds-danger); }
.ds-inbox__more > div { display: flex; flex-wrap: wrap; gap: 6px; }
.ds-inbox__empty { margin: 0; padding: 28px 24px 32px; text-align: center; color: var(--ds-muted); }
.ds-inbox__rest { padding: 0 8px 8px; }
@container (max-width: 380px) { .ds-inbox__views { padding-inline: 8px; } .ds-inbox__more { padding-inline-start: 12px; } .ds-inbox__row { gap: 8px; } }
`;
