"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, cx, Hidden, plural, Rolling, StatusGlyph, StatusTag, Style, type Agent, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Self-Review Loop – an agent writes, another one finds what is wrong, and it goes round until it is good enough.
 * Built for this kit from specs/components/self-review-loop.md.
 *
 * The list is the component: what was written, what was wrong with it, and the score next to the mark it has to reach.
 * The spiral shows the same at a glance, one turn per round, and is hidden from everybody who can't see it. Running
 * out of rounds is an end of its own: it says so, and how close the best round came.
 */

export type ReviewRound = {
  id: string;
  /** What the writer did: "Cut it to 96 words". May still be missing while it writes */
  draft?: string;
  /** What the critic found. There once the round is done */
  critique?: string;
  /** 0 to 100 */
  score?: number;
  /** done, if left out */
  phase?: "writing" | "reviewing" | "done";
};
type Who = Pick<Agent, "id" | "name" | "color">;

export type SelfReviewLoopProps = {
  /** Oldest first */
  rounds: ReviewRound[];
  writer?: Who;
  critic?: Who;
  /** The score it needs, 0 to 100 */
  threshold?: number;
  /** After this many it stops, whatever the score */
  maxRounds?: number;
  title?: string;
  loading?: boolean;
  /** Under the list, for what comes after the loop: a button that takes the best round */
  children?: ReactNode;
  className?: string;
};

export type LoopState = {
  status: RunStatus;
  /** Index of the round that passed */
  passed?: number;
  /** Index of the best round so far. The later one of two that are equal */
  best?: number;
  /** Who is at it right now */
  phase?: "writing" | "reviewing";
};
const overWith = (r: ReviewRound) => !r.phase || r.phase === "done";

/** Where the loop stands. A round without a score has not passed */
export function reviewState(rounds: ReviewRound[], threshold: number, maxRounds: number): LoopState {
  let best: number | undefined;
  let passed: number | undefined;
  rounds.forEach((r, i) => {
    if (!overWith(r) || r.score === undefined) return;
    if (best === undefined || r.score >= rounds[best].score!) best = i;
    if (passed === undefined && r.score >= threshold) passed = i;
  });
  if (passed !== undefined) return { status: "done", passed, best };
  const last = rounds.at(-1);
  if (!last) return { status: "queued" };
  if (!overWith(last)) return { status: "running", best, phase: last.phase as LoopState["phase"] };
  return { status: rounds.length >= maxRounds ? "failed" : "running", best };
}

/** The loop in one sentence. The same words are read out */
export function reviewInWords(rounds: ReviewRound[], state: LoopState, { threshold, maxRounds, writer, critic }: { threshold: number; maxRounds: number; writer: string; critic: string }): string {
  const n = rounds.length;
  if (!n) return "";
  if (state.passed !== undefined) return `Passed in round ${state.passed + 1} with ${rounds[state.passed].score}`;
  const best = state.best === undefined ? undefined : rounds[state.best];
  if (state.status === "failed") {
    return `Stopped after ${plural(n, "round")} without passing. ${!best ? "No round got a score" : `${n === 1 ? "It got" : `The best was round ${state.best! + 1} with`} ${best.score} of the ${threshold} it needs`}`;
  }
  const of = `round ${n} of ${Math.max(n, maxRounds)}`;
  if (state.phase === "writing") return `${writer} is writing ${of}`;
  if (state.phase === "reviewing") return `${critic} is reading ${of}`;
  return `Round ${n} didn't pass. Round ${n + 1} of ${maxRounds} is next`;
}

/* ---------- The spiral ---------- */

const SIZE = 184;
const MID = SIZE / 2;
/** Where it starts, and the room for the score it winds around */
const OUTER = MID - 6;
const INNER = 40;
/** Few turns stay this close, or one round alone would not look like one */
const PITCH = 11;
/** More turns than this are a gray disc. The newest ones are drawn */
const TURNS = 12;
const px = (v: number) => Math.round(v * 100) / 100;

/**
 * The two halves of every turn, the writer's down the right side and the critic's up the left one. Half circles whose
 * middles all lie on one line meet without a bend, so the spiral needs no points in between
 */
export function spiral(turns: number): { write: string; review: string; end: number }[] {
  const at = (turn: number) => OUTER - Math.min(PITCH, (OUTER - INNER) / turns) * turn;
  return Array.from({ length: turns }, (_, k) => {
    const [from, low, end] = [at(k), at(k + 0.5), at(k + 1)];
    const half = (a: number, b: number, y0: number, y1: number) => `M${MID} ${px(y0)}A${px((a + b) / 2)} ${px((a + b) / 2)} 0 0 1 ${MID} ${px(y1)}`;
    return { write: half(from, low, MID - from, MID + low), review: half(low, end, MID + low, MID - end), end: MID - end };
  });
}

/** A text longer than this is cut after three lines, with a button that opens it */
const LONG = 170;
/** Rounds shown at once */
const FEW = 5;
const WRITER: Who = { id: "writer", name: "Writer" };
const CRITIC: Who = { id: "critic", name: "Critic" };

export function SelfReviewLoop({ rounds, writer = WRITER, critic = CRITIC, threshold = 85, maxRounds = 5, title = "Self-review", loading, children, className }: SelfReviewLoopProps) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const state = reviewState(rounds, threshold, maxRounds);
  // The line into the middle is drawn only for somebody who saw the loop run
  const [before] = useState(state.status);
  const words = reviewInWords(rounds, state, { threshold, maxRounds, writer: writer.name, critic: critic.name });
  const ink = { writer: writer.color ?? agentColor(0), critic: critic.color ?? agentColor(1) };

  const first = all || rounds.length <= FEW + 1 ? 0 : rounds.length - FEW;
  const left = state.status === "running" ? maxRounds - rounds.length : 0;
  const total = Math.max(rounds.length, maxRounds, 1);
  const turns = spiral(Math.min(total, TURNS));
  // With more rounds than turns, the outer ones are left out
  const skip = Math.max(0, rounds.length - turns.length);
  const newest = rounds.filter((r) => overWith(r) && r.score !== undefined).at(-1)?.score;
  const lastTurn = rounds.length - 1 - skip;

  if (loading || !rounds.length) {
    return (
      <section className={cx("ds-srev", className)} aria-label={title}>
        <Style name="self-review-loop">{css}</Style>
        <header><h3 title={title}>{title}</h3></header>
        {loading ? (
          <Loading className="ds-srev__body" label="Loading the rounds">
            <Skeleton className="ds-srev__wait" width={SIZE - 12} height={SIZE - 12} radius={SIZE} />
            <div className="ds-srev__side">{[0, 1, 2].map((i) => <div key={i} className="ds-srev__round"><Skeleton line="20px" height={10} width={8} /><div><Skeleton line="20px" height={10} width={`${70 - i * 14}%`} /><Skeleton line="20px" height={10} width={`${52 + i * 12}%`} /></div><Skeleton line="20px" height={10} width={72} /></div>)}</div>
          </Loading>
        ) : <p className="ds-srev__none">Nothing written yet. Every round shows up here with what was wrong and its score.</p>}
      </section>
    );
  }
  return (
    <section className={cx("ds-srev", className)} aria-label={title} style={{ "--writer": ink.writer, "--critic": ink.critic } as CSSProperties}>
      <Style name="self-review-loop">{css}</Style>
      <header><h3 title={title}>{title}</h3><StatusTag status={state.status} /></header>
      <p className="ds-srev__says">{words}</p>
      <div className="ds-srev__body">
        <div className="ds-srev__spiral" aria-hidden="true">
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} fill="none" strokeLinecap="round">
            {turns.map((t, k) => {
              const r = rounds[k + skip] as ReviewRound | undefined;
              // What wasn't needed is not drawn, or the line into the middle would cross it
              if (!r && state.passed !== undefined) return null;
              const phase = r && (r.phase ?? "done");
              return (
                <g key={k}>
                  <path d={t.write} data-state={!r ? "ahead" : phase === "writing" ? "writer" : "done"} />
                  <path d={t.review} data-state={!r || phase === "writing" ? "ahead" : phase === "reviewing" ? "critic" : "done"} />
                </g>
              );
            })}
            {state.passed !== undefined && <path className="ds-srev__in" data-draws={before !== "done" || undefined} d={`M${MID} ${px(turns[state.passed - skip]?.end ?? MID - INNER)}V${MID - 24}`} pathLength={1} />}
            {turns.slice(0, lastTurn + 1).map((t, k) => overWith(rounds[k + skip]) && <circle key={k} cx={MID} cy={px(t.end)} r={turns.length > 7 ? 2.25 : 3} data-state={k + skip === state.passed ? "passed" : state.status === "failed" && k === lastTurn ? "failed" : undefined} />)}
          </svg>
          {newest !== undefined && <span data-passed={state.passed !== undefined || undefined}><b><Rolling value={newest} format={(n) => String(Math.round(n))} /></b><small>of 100</small></span>}
        </div>
        <div className="ds-srev__side">
          <div className="ds-srev__top">
            {first > 0 || (all && rounds.length > FEW + 1) ? <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `${plural(first, "earlier round")}`}</Button> : <span>{rounds.length > 1 ? "Rounds" : "Round"}</span>}
            <span className="ds-srev__mark" style={{ "--mark": threshold / 100 } as CSSProperties}>{threshold} to pass</span>
          </div>
          <ol start={first + 1}>
            {rounds.slice(first).map((r, k) => {
              const n = first + k;
              const done = overWith(r);
              const passed = n === state.passed;
              const long = (r.draft?.length ?? 0) > LONG || (r.critique?.length ?? 0) > LONG;
              const whole = open[r.id] || !long;
              return (
                <li key={r.id} className="ds-srev__round" data-passed={passed || undefined}>
                  <span className="ds-srev__n"><Hidden>Round </Hidden>{n + 1}</span>
                  <div>
                    <p data-cut={!whole || undefined}><AgentMark id={writer.id} name={writer.name} color={ink.writer} working={r.phase === "writing"} /><span>{r.draft || (r.phase === "writing" ? "Writing" : "Nobody wrote down what was done")}</span></p>
                    {r.phase !== "writing" && <p data-cut={!whole || undefined} data-critic=""><AgentMark id={critic.id} name={critic.name} color={ink.critic} working={r.phase === "reviewing"} /><span>{r.phase === "reviewing" ? "Reading it" : r.critique || (passed ? "Nothing to add" : "No reason given")}</span></p>}
                    {long && <Button size="sm" variant="ghost" aria-expanded={whole} onClick={() => setOpen((o) => ({ ...o, [r.id]: !whole }))}>{whole ? "Show less" : "Show all"}</Button>}
                  </div>
                  <div className="ds-srev__score">
                    {done && (r.score === undefined ? <span>No score</span> : (
                      <>
                        <span>{passed && <StatusGlyph status="done" />}<b>{r.score}</b><Hidden> of 100, {r.score >= threshold ? "passed" : "not passed"}</Hidden></span>
                        <i aria-hidden="true" style={{ "--mark": threshold / 100, "--score": Math.min(100, Math.max(0, r.score)) / 100 } as CSSProperties}><u /></i>
                      </>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          {left > 0 && <p className="ds-srev__left">Up to {plural(left, "more round")}, then it stops.</p>}
          {children && <div className="ds-srev__after">{children}</div>}
        </div>
      </div>
      <Announce>{words}</Announce>
    </section>
  );
}

const css = `
.ds-srev { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-srev :is(p, ol) { margin: 0; padding: 0; list-style: none; }
.ds-srev header { display: flex; align-items: center; gap: 8px; min-height: 40px; box-sizing: border-box; padding: 6px 16px 0; }
.ds-srev h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-srev .ds-srev__says { padding: 0 16px; overflow-wrap: anywhere; }
.ds-srev .ds-srev__none { padding: 20px 24px 28px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-srev__body { display: grid; grid-template-columns: ${SIZE}px minmax(0, 1fr); align-items: start; gap: 20px; padding: 12px 16px 14px; }
.ds-srev__wait { margin: 6px; opacity: 0.6; }

.ds-srev__spiral { position: relative; width: ${SIZE}px; height: ${SIZE}px; }
.ds-srev__spiral > svg { display: block; overflow: visible; }
.ds-srev__spiral path { stroke: var(--ds-slate); stroke-width: 2px; transition: stroke var(--ds-dur-3) ease; }
.ds-srev__spiral path[data-state="ahead"] { stroke: var(--ds-border-strong); stroke-width: 1.5px; stroke-dasharray: 1 5; }
.ds-srev__spiral path[data-state="writer"] { stroke: var(--writer); stroke-width: 3px; }
.ds-srev__spiral path[data-state="critic"] { stroke: var(--critic); stroke-width: 3px; }
.ds-srev__spiral path.ds-srev__in { stroke: var(--ds-green); stroke-width: 2.5px; }
.ds-srev__in[data-draws] { stroke-dasharray: 1; animation: ds-srev-in var(--ds-dur-5) var(--ds-ease) both; }
.ds-srev__spiral circle { fill: var(--ds-slate); stroke: var(--ds-surface); stroke-width: 2px; }
.ds-srev__spiral circle[data-state="passed"] { fill: var(--ds-green); }
.ds-srev__spiral circle[data-state="failed"] { fill: var(--ds-red); }
.ds-srev__spiral > span { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; font-variant-numeric: tabular-nums; }
.ds-srev__spiral b { font-size: 28px; line-height: 32px; font-weight: 500; letter-spacing: -0.02em; }
.ds-srev__spiral small { font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-srev__spiral [data-passed] > b { color: var(--ds-success); }

.ds-srev__side { min-width: 0; }
.ds-srev__top { display: flex; align-items: center; justify-content: space-between; height: 24px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-srev__top > button { margin-inline-start: -8px; }
/* As wide as the scales below, with its end over their mark */
.ds-srev__mark { position: relative; width: 72px; display: flex; justify-content: flex-end; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-srev__round { display: grid; grid-template-columns: 16px minmax(0, 1fr) 72px; gap: 8px; padding: 8px 0; border-top: 0.5px solid var(--ds-border); }
.ds-srev__n { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-srev__round p { display: flex; align-items: flex-start; gap: 8px; }
.ds-srev__round p > svg { margin-top: 2px; }
.ds-srev__round p > span { min-width: 0; overflow-wrap: anywhere; }
.ds-srev__round p[data-cut] > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.ds-srev__round p[data-critic] { margin-top: 2px; color: var(--ds-muted); }
.ds-srev__round p + button, .ds-srev__round p + p + button { margin-inline-start: 16px; }
.ds-srev__score > span { display: flex; align-items: center; justify-content: flex-end; gap: 4px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-srev__score b { font-weight: 500; color: var(--ds-ink); }
[data-passed] > .ds-srev__score b { color: var(--ds-success); }
.ds-srev__score > i { position: relative; display: block; height: 4px; margin-top: 8px; border-radius: 2px; background: var(--ds-subtle-strong); }
.ds-srev__score u { position: absolute; inset-block: 0; inset-inline-start: 0; width: calc(100% * var(--score)); border-radius: 2px; background: var(--ds-slate); }
[data-passed] > .ds-srev__score u { background: var(--ds-green); }
/* The mark it has to reach, at the same place in every round */
.ds-srev__score > i::after { content: ""; position: absolute; inset-block: -3px; inset-inline-start: calc(100% * var(--mark) - 1px); width: 2px; border-radius: 1px; background: var(--ds-ink); box-shadow: 0 0 0 1px var(--ds-surface); }
.ds-srev .ds-srev__left { padding-block: 8px 0; padding-inline: 24px 0; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-srev__after { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); }
@container (max-width: 540px) {
  .ds-srev__body { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .ds-srev__spiral, .ds-srev__wait { justify-self: center; }
}
@keyframes ds-srev-in { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-srev__in[data-draws] { animation: none; } }
`;
