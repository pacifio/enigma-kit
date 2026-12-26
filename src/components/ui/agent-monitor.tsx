"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, cx, Fold, formatClock, formatCost, formatDuration, Hidden, isLive, isOver, needsYou, plural, STATUS, StatusGlyph, StatusTag, Style, useGlide, useNow, type Approval, type Run, type RunStatus, type Span, inWords } from "@/kernel";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Monitor – one agent at work, as a card: what it does right now, for how long, for how much, and what it did.
 * Built for this kit from specs/components/agent-monitor.md.
 *
 * People keep this card in the corner of an eye, so it never changes its size: well, list and foot have the same
 * height in every state, and only their content changes. Asking for an OK puts the exact command where the step was.
 * Enter and Escape answer it, but only while the card itself has the focus. It never takes the focus on its own.
 */

export type AgentMonitorProps = {
  /** Spans are the steps, `end` and all. Agent spans only group them and aren't listed. Each span's cost is its own */
  run: Pick<Run, "title" | "status" | "startedAt" | "endedAt" | "agents" | "spans" | "approvals">;
  /** What will run if the person says yes, word for word. Shown while the run waits; without it the approval's detail is */
  command?: string;
  /** One line once it is done: "Version 2.4 is out". Otherwise the run's title */
  outcome?: string;
  /** Ms of finished pauses, left out of the clock */
  pausedFor?: number;
  /** Epoch ms when the current pause began. The clock stands still there */
  pausedSince?: number;
  /** The answer. Return a promise and the buttons wait for it; if it rejects, the card says why */
  onAllow?: (approval: Approval | undefined) => void | Promise<unknown>;
  onDecline?: (approval: Approval | undefined) => void | Promise<unknown>;
  onPause?: () => void | Promise<unknown>;
  onResume?: () => void | Promise<unknown>;
  onStop?: () => void | Promise<unknown>;
  onRetry?: () => void | Promise<unknown>;
  onOpenLog?: () => void;
  /** Epoch ms. Without it the card keeps its own clock while the run is live */
  now?: number;
  loading?: boolean;
  className?: string;
};

type Action = "allow" | "decline" | "pause" | "resume" | "stop" | "retry";

/** Time at work: from the start to the end, or to the pause, or to now, without the pauses */
export function workedFor(run: Pick<Run, "startedAt" | "endedAt" | "status">, now: number, pausedFor = 0, pausedSince?: number): number {
  if (run.status === "queued") return 0;
  const until = run.endedAt ?? (run.status === "paused" && pausedSince !== undefined ? pausedSince : now);
  return Math.max(0, until - run.startedAt - pausedFor);
}

export function AgentMonitor({ run, command, outcome, pausedFor, pausedSince, onAllow, onDecline, onPause, onResume, onStop, onRetry, onOpenLog, now: nowProp, loading, className }: AgentMonitorProps) {
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answered, setAnswered] = useState<{ to: string; how: "Allowed" | "Declined" } | null>(null);
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const locked = useRef(false);
  const inside = useRef(false);

  const { status } = run;
  const clock = useNow(nowProp === undefined && isLive(status), 1000);
  const now = nowProp ?? clock;
  const agent = run.agents.find((a) => !a.parentId) ?? run.agents[0] ?? { id: "agent", name: "Agent" };
  const steps = run.spans.filter((s) => s.kind !== "agent");
  const finished = steps.filter((s) => isOver(s.status)).sort((a, b) => (b.end ?? b.start) - (a.end ?? a.start));
  const open = steps.filter((s) => !isOver(s.status) && s.status !== "queued").sort((a, b) => b.start - a.start);
  const ask = needsYou(run as Run)[0];
  const askId = ask?.id ?? "ask";
  const waiting = status === "waiting";
  const priced = run.spans.filter((s) => Number.isFinite(s.cost));
  const cost = priced.reduce((sum, s) => sum + s.cost!, 0);
  useGlide(list);

  // Whoever answered by keyboard stays on the card when the buttons change
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) root.current?.focus();
  });

  async function act(action: Action, call: (() => void | Promise<unknown>) | undefined) {
    if (!call || locked.current) return;
    locked.current = true;
    setError(null);
    try {
      const result = call();
      if (result instanceof Promise) {
        setBusy(action);
        await result;
      }
      if (action === "allow" || action === "decline") setAnswered({ to: askId, how: action === "allow" ? "Allowed" : "Declined" });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed.");
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  const done = waiting && answered?.to === askId ? answered.how : null;
  const allow = onAllow && !done ? () => onAllow(ask) : undefined;
  const decline = onDecline && !done ? () => onDecline(ask) : undefined;
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (!waiting || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    // Enter on a button inside is that button's own
    if (e.key === "Enter" && e.target === e.currentTarget && allow) {
      e.preventDefault();
      act("allow", allow);
    } else if (e.key === "Escape" && decline) {
      e.preventDefault();
      act("decline", decline);
    }
  }

  // The step that broke the run stands in the well, so the list leaves it out
  const listed = status === "failed" ? finished.filter((s) => s !== finished.find((f) => f.status === "failed")) : finished;
  const { head, body, wrong } = well({ status, title: run.title, current: open[0], more: open.length - 1, finished, ask, outcome });
  const button = (action: Action, label: string, call: (() => void | Promise<unknown>) | undefined, variant: "primary" | "secondary" = "secondary", keys?: string) =>
    call && <Button key={action} size="sm" variant={variant} loading={busy === action} disabled={!!busy && busy !== action} aria-keyshortcuts={keys} onClick={() => act(action, call)}>{label}</Button>;
  return (
    <section
      ref={root} className={cx("ds-mon", className)} aria-label={`${agent.name}: ${STATUS[status].label}`} aria-busy={loading || undefined} tabIndex={waiting && (allow || decline) ? 0 : -1} onKeyDown={onKeyDown}
      onFocus={() => (inside.current = true)} onBlur={() => (inside.current = false)}
    >
      <Style name="agent-monitor">{css}</Style>
      <header>
        <AgentMark id={agent.id} color={agent.color ?? agentColor(run.agents.indexOf(agent))} working={status === "running" && !loading} />
        <h3>{agent.name}{agent.role && <span>{agent.role}</span>}</h3>
        {!loading && <StatusTag status={status} />}
      </header>

      <div className="ds-mon__well">
        {loading ? <><Skeleton line="20px" width="58%" height={10} /><Skeleton line="20px" width="82%" height={8} /></> : (
          <>
            <p className="ds-mon__head"><span title={head}>{head}</span><span className="ds-mon__clock"><Hidden>Time at work</Hidden>{formatClock(workedFor(run, now, pausedFor, pausedSince))}</span></p>
            {waiting && command ? <ScrollArea className="ds-mon__code" aria-label="What will run" type="always" fade><code>{command.split(/(\s+)/).map((part, i) => (/\S/.test(part) ? <span key={i}>{part}</span> : part))}</code></ScrollArea> : <p className="ds-mon__body" data-wrong={wrong || undefined} title={typeof body === "string" ? body : undefined}>{body}</p>}
          </>
        )}
      </div>

      <ScrollArea className="ds-mon__steps" aria-label="Finished steps" fade>
        <ul ref={list}>
          {loading && [120, 168, 96].map((w) => <li key={w} className="ds-mon__step"><Skeleton width={16} height={16} radius={8} /><Skeleton line="20px" width={w} height={10} /></li>)}
          {!loading && listed.map((s) => (
            <li key={s.id} className="ds-mon__step" data-glide={s.id} title={s.error}>
              <StatusGlyph status={s.status} title={s.status === "done" ? undefined : STATUS[s.status].label} />
              <span>{s.name}</span>
              {s.end !== undefined && <time>{formatDuration(s.end - s.start)}</time>}
            </li>
          ))}
        </ul>
        {!loading && !listed.length && <p className="ds-mon__none">Finished steps show up here.</p>}
      </ScrollArea>

      <Fold open={!!error}>{error && <p className="ds-mon__error" role="alert">{error}</p>}</Fold>
      <footer>
        <span className="ds-mon__cost">{!loading && priced.length > 0 && <><Hidden>Cost</Hidden>{formatCost(cost)}{!isOver(status) && " so far"}</>}</span>
        {onOpenLog && <Button size="sm" variant="ghost" onClick={onOpenLog}>Log</Button>}
        {!loading && waiting && (done ? <span className="ds-mon__did">{done}</span> : [button("decline", "Decline", decline, "secondary", "Escape"), button("allow", "Allow", allow, "primary", "Enter")])}
        {!loading && (status === "running" || status === "paused") && button("stop", "Stop", onStop)}
        {!loading && status === "running" && button("pause", "Pause", onPause)}
        {!loading && status === "paused" && button("resume", "Resume", onResume, "primary")}
        {!loading && (status === "failed" || status === "stopped") && button("retry", "Retry", onRetry, "primary")}
      </footer>
      <Announce>{`${agent.name}: ${STATUS[status].label}${isOver(status) || waiting ? `. ${head}` : ""}`}</Announce>
    </section>
  );
}

/** The two lines of the well for every state */
function well({ status, title, current, more, finished, ask, outcome }: { status: RunStatus; title: string; current?: Span; more: number; finished: Span[]; ask?: Approval; outcome?: string }): { head: string; body: ReactNode; wrong?: boolean } {
  const failed = finished.filter((s) => s.status === "failed");
  switch (status) {
    case "queued":
      return { head: title, body: "Hasn't started yet." };
    case "waiting":
      return { head: ask?.title ?? current?.name ?? title, body: ask?.detail ?? "It goes on when you answer." };
    case "paused":
      return { head: current?.name ?? title, body: "Goes on from here when you resume it." };
    case "done":
      return { head: outcome ?? title, body: `${plural(finished.length, "step")}${failed.length ? `, ${failed.length} failed on the way` : ""}` };
    case "failed":
      return { head: failed[0]?.name ?? title, body: failed[0]?.error ?? "It ended without saying why. The log may know more.", wrong: true };
    case "stopped":
    case "skipped":
      return { head: title, body: status === "stopped" ? `Stopped after ${plural(finished.length, "step")}.` : "It turned out not to be needed." };
    default:
      return { head: current?.name ?? "Deciding what to do next", body: [current?.detail ?? inWords(current?.input), more > 0 && `${plural(more, "other step")} at the same time`].filter(Boolean).join(". ") };
  }
}

const css = `
.ds-mon { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-mon:focus { outline: none; }
.ds-mon:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mon p { margin: 0; }
.ds-mon header { display: flex; align-items: center; gap: 10px; height: 40px; padding: 2px 16px 0; }
.ds-mon h3 { flex: 1; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mon h3 span { margin-inline-start: 6px; font-weight: 400; color: var(--ds-muted); }
/* Well, list and foot keep these heights in every state */
.ds-mon__well { box-sizing: border-box; height: 88px; margin: 4px 8px 0; padding: 8px 8px 0; border-radius: var(--ds-radius); background: var(--ds-subtle); overflow: hidden; }
.ds-mon__head { display: flex; gap: 12px; margin: 0; }
.ds-mon__head > :first-child { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mon__clock { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-mon__body { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-mon__body[data-wrong] { color: var(--ds-danger); }
/* Two and a half lines: a longer command shows that it goes on */
.ds-mon__code { height: 52px; margin-top: 4px; }
.ds-mon__code code { display: block; padding-bottom: 8px; font: 400 12px/20px var(--ds-font-mono); white-space: pre-wrap; }
/* A flag stays whole: --subject doesn't break after its first hyphen */
.ds-mon__code code span { display: inline-block; max-width: 100%; overflow-wrap: anywhere; }
.ds-mon__steps { height: 116px; }
.ds-mon__steps ul { position: relative; list-style: none; margin: 0; padding: 4px; }
.ds-mon__step { display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px; }
.ds-mon__step > :nth-child(2) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mon__step time { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-mon__none { padding: 12px 16px; color: var(--ds-muted); }
.ds-mon footer { display: flex; align-items: center; gap: 6px; box-sizing: border-box; height: 41px; padding: 0 16px; border-top: 0.5px solid var(--ds-border); }
.ds-mon__cost { flex: 1; min-width: 0; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-mon__did { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-mon__error { padding: 4px 16px 10px; color: var(--ds-danger); overflow-wrap: anywhere; }
`;
