"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, Chevron, cx, Fold, formatDuration, isOver, STATUS, StatusGlyph, StatusTag, Style, useNow, useRoving, type Agent, type RunStatus, around, Rail, RailDot, type RailLink } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Trail – the steps one agent works through, as calmly as they can be shown.
 * Built for this kit from specs/components/agent-trail.md.
 *
 * The running step opens by itself and folds back when it is over. What a person opened or shut is remembered per
 * step and always wins over that. A step that will stop for an answer says so while it is still ahead: the same
 * ring as "Needs you", but dashed. The answer stays behind as one word in the row.
 */

export type TrailSubstep = {
  id: string;
  title: string;
  /** Left out: done */
  status?: RunStatus;
  /** A short fact at the end of the row: a file, a diff, a count */
  detail?: string;
};
export type TrailStep = {
  id: string;
  title: string;
  /** `queued` is still ahead. `stopped` on a step with a gate means a person said no */
  status: RunStatus;
  /** Stops for a person before it runs */
  gate?: boolean;
  /** What exactly is asked, shown above the two answers */
  ask?: string;
  /** One word for what it does right now: "Testing" */
  doing?: string;
  steps?: TrailSubstep[];
  error?: string;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
};

export type AgentTrailProps = {
  /** In the order the agent takes them, also those still ahead */
  steps: TrailStep[];
  /** What the run is for. Without it there is no header */
  title?: string;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** Ids of the steps that stand open. Left out: the running one, and whatever a person opened */
  open?: string[];
  /** Open from the start, as if a person had opened them */
  defaultOpen?: string[];
  onOpenChange?: (ids: string[]) => void;
  /**
   * The answer to a step that waits. Return a promise and the row waits for it; if it rejects, the reason is shown
   * and the question stays. Change the step's status in your data afterwards.
   */
  onApprove?: (step: TrailStep) => void | Promise<unknown>;
  onDecline?: (step: TrailStep) => void | Promise<unknown>;
  /** Epoch ms. Without it the trail keeps its own clock while a step runs */
  now?: number;
  /** Rows before the rest folds away around the current one: for steps, and for the sub-steps of each */
  limit?: number;
  subLimit?: number;
  loading?: boolean;
  className?: string;
};

/** What the last word in the row is, if any: the answer someone gave, or that one will be needed */
export function gateWord(step: TrailStep): string | null {
  if (!step.gate || step.status === "waiting" || step.status === "skipped") return null;
  return step.status === "queued" ? "Will ask you" : step.status === "stopped" ? "Declined" : "Approved";
}

export function AgentTrail({ steps, title, agent, open: openProp, defaultOpen = [], onOpenChange, onApprove, onDecline, now: nowProp, limit = 12, subLimit = 5, loading, className }: AgentTrailProps) {
  // Only what a person decided. Everything else follows from the status
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => Object.fromEntries(defaultOpen.map((id) => [id, true])));
  const [whole, setWhole] = useState<string[]>([]);
  const [busy, setBusy] = useState<{ id: string; answer: "approve" | "decline" } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const locked = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const answerNext = useRef<string | null>(null);

  const now = useNow(steps.some((s) => s.status === "running"), 1000, nowProp);
  const canAnswer = !!(onApprove || onDecline);
  const opens = (s: TrailStep) => !!s.steps?.length || (s.status === "waiting" && (canAnswer || !!s.ask));
  const isOpen = (s: TrailStep) => opens(s) && (openProp ? openProp.includes(s.id) : (chosen[s.id] ?? (s.status === "running" || s.status === "waiting")));

  const at = steps.findIndex((s) => !isOver(s.status));
  const [from, to] = whole.includes("*") ? [0, steps.length] : around(steps.length, at < 0 ? steps.length - 1 : at, limit);
  const rows = steps.slice(from, to);
  const buttons = rows.filter(opens);
  const keys = useRoving(buttons.length);
  // One lane more as soon as any step has sub-steps, folded or not: text must not shift when one opens
  const lanes = steps.some((s) => s.steps?.length) ? 2 : 1;
  const live = at >= 0;

  // Someone asked to answer: the first button gets the focus once it can be reached
  useEffect(() => {
    if (!answerNext.current) return;
    const row = [...(list.current?.querySelectorAll<HTMLElement>("[data-step]") ?? [])].find((el) => el.dataset.step === answerNext.current);
    answerNext.current = null;
    row?.querySelector<HTMLElement>(".ds-trail__ask button")?.focus();
  });

  function toggle(s: TrailStep) {
    const next = !isOpen(s);
    if (next && s.status === "waiting") answerNext.current = s.id;
    setChosen((c) => ({ ...c, [s.id]: next }));
    onOpenChange?.(steps.filter((x) => (x.id === s.id ? next : isOpen(x))).map((x) => x.id));
  }
  async function answer(s: TrailStep, which: "approve" | "decline", row: HTMLElement | null) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    try {
      const result = (which === "approve" ? onApprove : onDecline)?.(s);
      if (result instanceof Promise) {
        setBusy({ id: s.id, answer: which });
        await result;
      }
      // The button is about to fold away. Its row stays, so the focus goes there
      if (row?.contains(document.activeElement)) row.focus();
    } catch (e) {
      setError({ id: s.id, text: e instanceof Error && e.message ? e.message : "That didn't work. The step still waits for you." });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>, s: TrailStep) {
    if (e.key !== "Escape" || !isOpen(s) || busy) return;
    e.preventDefault();
    e.stopPropagation();
    toggle(s);
    e.currentTarget.querySelector<HTMLElement>(".ds-rail__row")?.focus();
  }

  const windowOf = (s: TrailStep): [number, number] => {
    const subs = s.steps ?? [];
    const cur = subs.findIndex((x) => x.status && !isOver(x.status));
    return whole.includes(s.id) ? [0, subs.length] : around(subs.length, cur < 0 ? subs.length - 1 : cur, subLimit);
  };
  const links: RailLink[] = [];
  rows.forEach((s, i) => {
    if (i) links.push({ from: rows[i - 1].id, to: s.id, active: live && s.status !== "queued" });
    if (!s.steps?.length || !isOpen(s)) return;
    const [a, b] = windowOf(s);
    let before = s.id;
    for (const sub of s.steps.slice(a, b)) {
      links.push({ from: before, to: `${s.id}/${sub.id}`, active: !isOver(s.status) && sub.status !== "queued", late: true });
      before = `${s.id}/${sub.id}`;
    }
  });

  const waiting = steps.find((s) => s.status === "waiting");
  const running = steps.find((s) => s.status === "running");
  const failed = steps.findLast((s) => s.status === "failed");
  const said = waiting ? `Needs you: ${waiting.title}` : running ? `Now: ${running.title}` : failed ? `Failed: ${failed.title}` : steps.length && !live ? "All steps are done" : "";

  return (
    <section className={cx("ds-trail", className)} aria-label={title ?? "Steps"}>
      <Style name="agent-trail">{css}</Style>
      {title && (
        <header>
          <h3 title={title}>{title}</h3>
          {agent && <span className="ds-trail__agent"><AgentMark id={agent.id} color={agent.color} />{agent.name}</span>}
        </header>
      )}
      {loading && !steps.length ? (
        <Loading className="ds-trail__wait" label="Loading steps">{[58, 72, 44].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
      ) : (
        <Rail links={links} lanes={lanes} box={list}>
          {from > 0 && <button type="button" className="ds-trail__rest" onClick={() => setWhole([...whole, "*"])}>{from} earlier</button>}
          <ol>
            {rows.map((s) => {
              const word = gateWord(s);
              const shown = isOpen(s);
              const [a, b] = windowOf(s);
              const time = s.startedAt === undefined ? "" : s.status === "running" ? formatDuration(now - s.startedAt, true) : s.endedAt !== undefined ? formatDuration(s.endedAt - s.startedAt) : "";
              const row = (
                <>
                  <span className="ds-trail__title"><span>{s.title}</span>{opens(s) && <Chevron open={shown} />}</span>
                  {s.status === "waiting" ? <StatusTag status="waiting" /> : (word || (s.status === "running" && s.doing)) && <span className="ds-trail__word">{s.status === "running" && s.doing ? s.doing : word}</span>}
                  {time && <span className="ds-trail__time">{time}</span>}
                </>
              );
              return (
                <li key={s.id} className="ds-rail__item" data-step={s.id} data-status={s.status} data-gate={(s.gate && s.status === "queued") || undefined} aria-current={s.status === "running" || s.status === "waiting" ? "step" : undefined} tabIndex={-1} onKeyDown={(e) => onKeyDown(e, s)}>
                  <RailDot id={s.id}><StatusGlyph status={s.gate && s.status === "queued" ? "waiting" : s.status} title={s.status === "waiting" || word ? undefined : STATUS[s.status].label} /></RailDot>
                  {opens(s) ? <button type="button" className="ds-rail__row" aria-expanded={shown} onClick={() => toggle(s)} {...keys.item(buttons.indexOf(s))}>{row}</button> : <div className="ds-rail__row">{row}</div>}
                  {s.status === "failed" && s.error && <p className="ds-trail__error">{s.error}</p>}
                  {!!s.steps?.length && (
                    <Fold open={shown}>
                      <ol className="ds-trail__subs" aria-label={`Inside ${s.title}`}>
                        {a > 0 && <li><button type="button" className="ds-trail__rest" onClick={() => setWhole([...whole, s.id])}>{a} earlier</button></li>}
                        {s.steps.slice(a, b).map((sub) => (
                          <li key={sub.id} className="ds-rail__item" data-status={sub.status ?? "done"} aria-current={sub.status === "running" ? "step" : undefined}>
                            <RailDot id={`${s.id}/${sub.id}`} lane={1}><StatusGlyph status={sub.status ?? "done"} title={STATUS[sub.status ?? "done"].label} /></RailDot>
                            <div className="ds-rail__row"><span className="ds-trail__title">{sub.title}</span>{sub.detail && <span className="ds-trail__detail" dir="auto" title={sub.detail}>{sub.detail}</span>}</div>
                          </li>
                        ))}
                        {b < s.steps.length && <li><button type="button" className="ds-trail__rest" onClick={() => setWhole([...whole, s.id])}>{s.steps.length - b} more</button></li>}
                        {whole.includes(s.id) && <li><button type="button" className="ds-trail__rest" onClick={() => setWhole(whole.filter((x) => x !== s.id))}>Show fewer</button></li>}
                      </ol>
                    </Fold>
                  )}
                  {(s.gate || s.status === "waiting") && (
                    <Fold open={shown && s.status === "waiting"}>
                      <div className="ds-trail__ask">
                        {s.ask && <p>{s.ask}</p>}
                        {error?.id === s.id && <p className="ds-trail__error" role="alert">{error.text}</p>}
                        {canAnswer && (
                          <div>
                            {onApprove && <Button size="sm" loading={busy?.id === s.id && busy.answer === "approve"} disabled={busy !== null && busy.answer === "decline"} onClick={(e) => answer(s, "approve", e.currentTarget.closest("li"))}>Approve</Button>}
                            {onDecline && <Button size="sm" variant="ghost" loading={busy?.id === s.id && busy.answer === "decline"} disabled={busy !== null && busy.answer === "approve"} onClick={(e) => answer(s, "decline", e.currentTarget.closest("li"))}>Decline</Button>}
                          </div>
                        )}
                      </div>
                    </Fold>
                  )}
                </li>
              );
            })}
          </ol>
          {to < steps.length && <button type="button" className="ds-trail__rest" onClick={() => setWhole([...whole, "*"])}>{steps.length - to} more</button>}
          {!steps.length && <p className="ds-trail__empty">No steps yet. They show up here as the agent works.</p>}
        </Rail>
      )}
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-trail { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-trail header { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-trail h3 { flex: 1; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-trail__agent { flex: none; display: flex; align-items: center; gap: 6px; color: var(--ds-muted); }
.ds-trail li { outline: none; }
.ds-trail li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-trail__title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-trail li:is([data-status="running"], [data-status="waiting"]) > .ds-rail__row > .ds-trail__title { font-weight: 500; }
.ds-trail li:is([data-status="queued"], [data-status="stopped"], [data-status="skipped"]) > .ds-rail__row > .ds-trail__title { color: var(--ds-muted); }
/* The chevron follows the title, so the times keep one right edge whether a row opens or not */
.ds-trail button > .ds-trail__title { display: flex; gap: 6px; }
.ds-trail button > .ds-trail__title > span { min-width: 0; }
.ds-trail button > .ds-trail__title > svg { margin-top: 4px; color: var(--ds-muted); }
.ds-trail__word, .ds-trail__time { flex: none; color: var(--ds-muted); white-space: nowrap; }
.ds-trail__time { min-width: 40px; text-align: end; font-variant-numeric: tabular-nums; }
/* Dashed: it will ask, but not yet */
.ds-trail li[data-gate] > .ds-rail__dot circle { stroke-dasharray: 2.2 2.3; }
/* The sub-step shows the movement while it can be seen */
@media (prefers-reduced-motion: no-preference) { .ds-trail li:has(> .ds-fold[data-open] [data-status="running"]) > .ds-rail__dot .ds-glyph[data-spin] { animation: none; } }
.ds-trail .ds-trail__subs { padding-bottom: 6px; }
.ds-trail .ds-trail__subs .ds-rail__row { padding-block: 3px; }
.ds-trail .ds-trail__subs .ds-rail__dot { top: 5px; }
.ds-trail .ds-trail__subs li[data-status="done"] .ds-trail__title { color: var(--ds-muted); }
.ds-trail .ds-trail__subs li[data-status="running"] .ds-trail__title { font-weight: 400; }
.ds-trail__detail { flex: none; max-width: 45%; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-trail__ask { padding: 0 8px 10px; padding-inline-start: var(--rail-text, 28px); }
.ds-trail__ask p { margin: 0 0 8px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-trail__ask > div { display: flex; gap: 6px; }
.ds-trail .ds-trail__error { margin: -4px 0 6px; padding-inline: var(--rail-text, 28px) 8px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-trail .ds-trail__ask .ds-trail__error { margin: 0 0 8px; padding: 0; }
.ds-trail__rest { all: unset; box-sizing: border-box; display: block; margin-block: 1px; margin-inline-start: calc(var(--rail-text, 28px) - 4px); padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-trail__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-trail__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-trail__empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--ds-muted); }
.ds-trail__wait { display: block; margin: 6px 12px; }
.ds-trail__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
`;
