"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { agentColor, AgentMark, Announce, Chevron, cx, Fold, formatCost, formatDuration, formatPercent, Hidden, isLive, isOver, plural, STATUS, StatusTag, Style, useAction, useControllable, useGlide, useNow, useRoving, type Agent, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Parallel Attempts – the same task tried several ways at once, and one of them is used.
 * Built for this kit from specs/components/parallel-attempts.md.
 *
 * A race tempts to sort. These rows never move: the best is marked where it stands. Nothing is picked while others
 * still run, or the button below would change its meaning under the pointer. Once all are over the best one is picked,
 * a click on another row overrides that, and only "Use this one" makes it final. The bill counts the losers too.
 */

export type Attempt = {
  id: string;
  /** What this one tries: "Retry with a growing pause" */
  title: string;
  /** Who tries it */
  agent?: Pick<Agent, "id" | "name" | "color">;
  model?: string;
  status: RunStatus;
  /** 0 to 1. A failed one keeps the value where it stopped */
  progress?: number;
  /** What it does right now */
  step?: string;
  /** 0 to 100 once it is done. Yours to define: tests passed, a judge. Only the order counts */
  score?: number;
  /** The outcome in one line */
  note?: string;
  error?: string;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** US dollars so far. Leave it out if you don't know it */
  cost?: number;
};

export type ParallelAttemptsProps = {
  /** All of them, every time. Shown in this order */
  attempts: Attempt[];
  /** What all of them try to do. The heading */
  task: string;
  /** The one that would be used. Without a choice it is the best one, as soon as all are over */
  picked?: string | null;
  defaultPicked?: string | null;
  onPickedChange?: (id: string | null) => void;
  /** Shows "Use this one". Return a promise and the button waits for it; if it rejects, the card says why */
  onUse?: (attempt: Attempt) => void | Promise<unknown>;
  /** The one that is in use. From then on the pick is fixed */
  used?: string | null;
  defaultUsed?: string | null;
  onUsedChange?: (id: string | null) => void;
  /** Rows before "Show more" */
  limit?: number;
  /** Epoch ms. Without it the card keeps its own clock while something runs */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** The highest score. Of two equals the cheaper one, then the first. Without any scores only a lone finisher counts */
export function bestOf(attempts: Attempt[]): Attempt | null {
  const done = attempts.filter((a) => a.status === "done");
  const scored = done.filter((a) => Number.isFinite(a.score));
  if (!scored.length) return done.length === 1 ? done[0] : null;
  const price = (a: Attempt) => a.cost ?? Infinity;
  return scored.reduce((best, a) => (a.score! > best.score! || (a.score === best.score && price(a) < price(best)) ? a : best));
}

/** What all of them cost, also the ones that lost, and for how many that isn't known */
export function billOf(attempts: Attempt[]): { cost: number; unknown: number } {
  const known = attempts.filter((a) => Number.isFinite(a.cost));
  return { cost: known.reduce((n, a) => n + a.cost!, 0), unknown: attempts.filter((a) => a.status !== "queued" && a.status !== "skipped" && !Number.isFinite(a.cost)).length };
}

export function ParallelAttempts({ attempts, task, picked: pickedProp, defaultPicked = null, onPickedChange, onUse, used: usedProp, defaultUsed = null, onUsedChange, limit = 6, now: nowProp, loading, className }: ParallelAttemptsProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [choice, setChoice] = useControllable<string | null>(pickedProp, defaultPicked, onPickedChange);
  const [used, setUsed] = useControllable<string | null>(usedProp, defaultUsed, onUsedChange);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const { busy, error, run, clearError } = useAction<"use">(root, heading);
  const last = useRef<string | null>(null);
  if (open) last.current = open;

  const racing = attempts.some((a) => !isOver(a.status));
  const clock = useNow(nowProp === undefined && attempts.some((a) => isLive(a.status)), 1000);
  const now = nowProp ?? clock;
  const best = bestOf(attempts);
  const usable = (a?: Attempt | null) => (a?.status === "done" ? a : null);
  const inUse = attempts.find((a) => a.id === used) ?? null;
  const pick = inUse ?? usable(attempts.find((a) => a.id === choice)) ?? (racing ? null : best);
  const canPick = !inUse && !!(onUse || onPickedChange);

  // Nobody uses what they didn't see: the pick and the final best have a row however many there are
  const must = attempts.filter((a, i) => i >= limit && (a === pick || (!racing && a === best)));
  const rows = more ? attempts : [...attempts.slice(0, must.length ? Math.max(0, limit - must.length) : limit), ...must];
  const hidden = attempts.length - rows.length;
  // Rows a person can do something with: pick a finished one, read why another failed
  const acts = rows.filter((a) => (a.status === "done" && canPick) || (a.status === "failed" && a.error));
  const keys = useRoving(acts.length);
  useGlide(list);
  // The button that brought more rows is gone. The focus goes to the first of them that can do something
  const grown = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (grown.current === null) return;
    const next = acts.findIndex((a) => attempts.indexOf(a) >= grown.current!);
    grown.current = null;
    if (next < 0) heading.current?.focus();
    else keys.focus(next);
  });

  const { cost, unknown } = billOf(attempts);
  const over = attempts.filter((a) => isOver(a.status)).length;
  const none = !racing && attempts.length > 0 && !attempts.some((a) => a.status === "done");
  return (
    <section ref={root} className={cx("ds-tries", className)} aria-label={task} aria-busy={loading || undefined}>
      <Style name="parallel-attempts">{css}</Style>
      <header><h3 ref={heading} tabIndex={-1} title={task}>{task}</h3></header>
      <ul ref={list} aria-label="Attempts">
        {loading && !attempts.length && [164, 212, 140].map((w) => <li key={w}><div className="ds-tries__row"><Skeleton width={16} height={16} radius={4} /><span className="ds-tries__text"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.6} height={8} /></span></div></li>)}
        {rows.map((a) => {
          const at = acts.indexOf(a);
          const failed = a.status === "failed";
          const isPick = pick?.id === a.id;
          const who = a.model ?? a.agent?.name;
          const what = failed ? (a.error ?? "Ended without saying why") : a.status === "done" ? a.note : (a.step ?? (a.status === "running" ? "At work" : undefined));
          const share = Math.min(1, Math.max(0, a.progress ?? 0));
          const bar = a.status !== "done" && a.status !== "queued" && a.progress !== undefined;
          const took = a.startedAt === undefined ? null : formatDuration((a.endedAt ?? now) - a.startedAt, !isOver(a.status));
          const inner = (
            <>
              <AgentMark id={a.agent?.id ?? a.id} color={a.agent?.color ?? agentColor(attempts.indexOf(a))} working={a.status === "running"} />
              <span className="ds-tries__text">
                <span className="ds-tries__title" title={a.title}>{a.title}</span>
                <span className="ds-tries__sub" title={[who, what].filter(Boolean).join(": ")}>{who && <span className={what ? "ds-tries__who" : undefined}>{who}{what && ": "}</span>}{what}</span>
              </span>
              {inUse?.id === a.id ? <Badge tone="success">In use</Badge> : best?.id === a.id && attempts.length > 1 ? <Badge>{racing ? "Best so far" : "Best"}</Badge> : a.status === "running" ? <Hidden>{STATUS.running.label}</Hidden> : a.status !== "done" ? <StatusTag status={a.status} /> : <Hidden>{STATUS.done.label}</Hidden>}
              <span className="ds-tries__side">
                <span className="ds-tries__value">
                  {bar && <><span className="ds-tries__bar" data-status={a.status} aria-hidden="true"><i style={{ transform: `scaleX(${share})` }} /></span><span>{formatPercent(share)}</span></>}
                  {a.status === "done" && a.score !== undefined && <><span className="ds-tries__word">Score</span><b>{Math.round(a.score * 10) / 10}</b></>}
                </span>
                <span className="ds-tries__spent">{took && <span><Hidden>Time</Hidden>{took}</span>}{a.cost !== undefined && <span className="ds-tries__cost"><Hidden>Cost</Hidden>{formatCost(a.cost)}</span>}</span>
              </span>
              <span className="ds-tries__end">
                {a.status === "done" && canPick && <Dot on={isPick} />}
                {failed && a.error && <Chevron open={open === a.id} />}
              </span>
            </>
          );
          return (
            <li key={a.id}>
              {isPick && <span className="ds-tries__wash" data-glide="pick" />}
              {at < 0 ? <div className="ds-tries__row">{inner}</div>
                : failed ? <button type="button" className="ds-tries__row" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)} {...keys.item(at)}>{inner}</button>
                : <button type="button" className="ds-tries__row" aria-pressed={isPick} disabled={!!busy} onClick={() => { clearError(); setChoice(a.id); }} {...keys.item(at)}>{inner}</button>}
              {failed && a.error && <Fold open={open === a.id}>{last.current === a.id && <p className="ds-tries__why">{a.error}</p>}</Fold>}
            </li>
          );
        })}
      </ul>
      {!loading && !attempts.length && <p className="ds-tries__empty">No attempt has started yet. Each one gets a row here, and the best is marked when they are over.</p>}
      {loading && !attempts.length && <Hidden>Loading the attempts</Hidden>}
      {hidden > 0 && <div className="ds-tries__rest"><Button size="sm" variant="ghost" onClick={() => { grown.current = limit - must.length; setMore(true); }}>{`Show ${hidden} more`}</Button></div>}
      <Fold open={!!error}>{error && <p className="ds-tries__error" role="alert">{error.text}</p>}</Fold>
      {attempts.length > 0 && (
        <footer>
          <p>
            {none && <span>{attempts.length > 1 ? "None of them worked. " : "It didn't work. "}</span>}
            {`${formatCost(cost)}${attempts.length > 1 ? ` for all ${attempts.length}` : ""}${racing ? " so far" : ""}`}
            {unknown > 0 && `, unknown for ${unknown}`}
          </p>
          {onUse && pick && !inUse && <Button size="sm" loading={busy === "use"} aria-label={`Use this one: ${pick.title}`} onClick={() => run("use", () => onUse(pick), { done: () => setUsed(pick.id), fallback: "That didn't work. None of them is in use." })}>Use this one</Button>}
        </footer>
      )}
      <Announce>{inUse ? `In use: ${inUse.title}` : none ? "None of the attempts worked" : `${over} of ${plural(attempts.length, "attempt")} over${best ? `. Best${racing ? " so far" : ""}: ${best.title}` : ""}`}</Announce>
    </section>
  );
}

const Dot = ({ on }: { on: boolean }) => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-on={on || undefined}>
    {on ? <><circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" /><path d="M5.2 8.2 7.1 10.1 10.9 6" stroke="var(--ds-surface)" /></> : <circle cx="8" cy="8" r="5.75" />}
  </svg>
);

const css = `
.ds-tries { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-tries header { display: flex; align-items: center; height: 40px; padding: 2px 16px 0; }
.ds-tries h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: var(--ds-radius-sm); outline: none; }
.ds-tries h3:focus-visible { box-shadow: inset 0 0 0 2px var(--ds-focus); }
.ds-tries ul { position: relative; list-style: none; margin: 0; padding: 0 4px 4px; }
.ds-tries li { position: relative; }
/* One wash that glides to whatever is picked */
.ds-tries__wash { position: absolute; inset: 0 0 auto; height: 48px; border-radius: var(--ds-radius); background: var(--ds-subtle-strong); }
.ds-tries__row { all: unset; position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-tries button.ds-tries__row { cursor: pointer; }
.ds-tries button.ds-tries__row:not([aria-pressed="true"]):hover { background: var(--ds-subtle); }
.ds-tries button.ds-tries__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-tries__text { flex: 1; min-width: 0; display: grid; }
.ds-tries__title, .ds-tries__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-tries__sub, .ds-tries__spent { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-tries__side { flex: none; display: grid; width: 104px; font-variant-numeric: tabular-nums; }
.ds-tries__value { display: flex; align-items: center; justify-content: flex-end; gap: 8px; height: 20px; color: var(--ds-muted); }
.ds-tries__value > span:last-child { min-width: 32px; text-align: end; }
.ds-tries__value b { font-weight: 500; color: var(--ds-ink); }
.ds-tries__spent { display: flex; justify-content: flex-end; gap: 8px; min-height: 16px; white-space: nowrap; }
.ds-tries__bar { flex: 1; height: 4px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-tries__bar i { display: block; height: 100%; border-radius: 2px; background: var(--ds-muted); transform-origin: left; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-tries:dir(rtl) .ds-tries__bar i { transform-origin: right; }
.ds-tries__bar[data-status="running"] i { background: var(--ds-accent); }
.ds-tries__bar[data-status="failed"] i { background: var(--ds-red); }
.ds-tries__end { flex: none; display: grid; place-items: center; width: 16px; color: var(--ds-muted); }
.ds-tries__end svg { display: block; }
.ds-tries__end [data-on] { color: var(--ds-ink); }
.ds-tries__why { margin: 0; padding: 2px 38px 12px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-tries__empty { margin: 0; padding: 20px 24px 32px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-tries__rest { padding: 0 8px 8px; }
.ds-tries__error { margin: 0; padding: 4px 16px 10px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-tries footer { display: flex; align-items: center; gap: 10px; box-sizing: border-box; min-height: 41px; padding: 8px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-tries footer p { flex: 1; min-width: 0; margin: 0; text-wrap: balance; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tries footer p span { color: var(--ds-ink); }
/* Narrow: the mark for the best moves in front of the second line, and a row's cost is left to the total */
@container (max-width: 400px) {
  .ds-tries__row:has(> .ds-tries__side) { display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr) auto auto; grid-template-rows: 20px 18px; align-content: center; gap: 0; }
  .ds-tries__row:has(> .ds-tries__side) > .ds-tries__text { display: contents; }
  .ds-tries__row:has(> .ds-tries__side) > :first-child { grid-area: 1 / 1 / 3 / 2; align-self: center; }
  .ds-tries__title { grid-area: 1 / 3 / 2 / 5; }
  .ds-tries__sub { grid-area: 2 / 4; line-height: 18px; }
  .ds-tries__text + :not([style]) { grid-area: 2 / 3; margin-inline-end: 6px; }
  .ds-tries__row > .ds-tries__side { grid-area: 1 / 5 / 3 / 6; width: 68px; margin-inline-start: 8px; }
  .ds-tries__row > .ds-tries__end { grid-area: 1 / 6 / 3 / 7; align-self: center; margin-inline-start: 8px; }
  .ds-tries__value { gap: 6px; }
  .ds-tries__cost, .ds-tries__who { display: none; }
  .ds-tries__word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
@media (prefers-reduced-motion: reduce) { .ds-tries__bar i { transition: none; } }
`;
