"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AgentMark, Announce, cx, DIAGRAM_FROM, DiagramHead, elbow, Hidden, LEVEL_GAP, NodeCard, plural, prefersReducedMotion, StatusGlyph, StatusTag, Style, useAction, useControllable, useSize, Wire, WireLayer, type Agent, type Box, formatNumber } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Judge Bracket – several attempts at the same task, and a judge that compares two at a time until one is left.
 * Built for this kit from specs/components/judge-bracket.md.
 *
 * The bracket is only the way to the comparison, so that one is always open: below it, or in the list right under its
 * match. Without a choice it follows the judge. A match is never filled in by guessing: it waits, and says for whom.
 * The rows come from the matches that feed each other and not from their number, so an odd one that moves on unjudged
 * leaves no hole.
 */

export type Contender = {
  id: string;
  /** What makes this attempt different: "Rounds at the end" */
  name: string;
  /** A quiet line: "118 words, 2.1s" */
  meta?: string;
  /** What it made, as text. For anything else there is `renderOutput` */
  output?: string;
};
/** What the judge decided about one match */
export type MatchVerdict = {
  /** The id of one of the two */
  winner: string;
  /** Why, in a sentence */
  reason?: string;
  /** Of the upper and the lower one. Only the order counts */
  scores?: [number, number];
};

export type JudgeBracketProps = {
  /** In the order in which they meet: the first against the second, the third against the fourth. An odd last one moves on unjudged */
  contenders: Contender[];
  /** By match, "round:match" from 0. "0:2" is the third match of the first round */
  verdicts: Record<string, MatchVerdict>;
  /** The match the judge works on, same key */
  judging?: string;
  judge: Pick<Agent, "id" | "name" | "model" | "color"> & { /** What it judges by, a few words each */ criteria: string[] };
  /** What they all tried to do. The heading */
  task?: string;
  /** The match whose answers show. null, or leaving it out, follows the judge */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (match: string | null) => void;
  /** Shows "Use this one" on the winner of the final. Return a promise and the button waits for it */
  onPick?: (winner: Contender) => void | Promise<unknown>;
  /** Instead of the text of `output`, e.g. a diff */
  renderOutput?: (contender: Contender) => ReactNode;
  loading?: boolean;
  className?: string;
};

type Side = { who?: Contender; /** The match that decides who it is */ from?: string };
export type Match = { id: string; round: number; sides: [Side, Side]; verdict?: MatchVerdict; winner?: Contender; loser?: Contender };

/** All matches, round by round. A verdict counts only once both sides are known, and for one of them */
export function buildBracket(contenders: Contender[], verdicts: Record<string, MatchVerdict>): { rounds: Match[][]; winner?: Contender } {
  let entries: Side[] = contenders.map((who) => ({ who }));
  const rounds: Match[][] = [];
  while (entries.length > 1) {
    const round = rounds.length;
    const matches: Match[] = [];
    const on: Side[] = [];
    for (let i = 0; i < entries.length; i += 2) {
      const [a, b] = [entries[i], entries[i + 1]];
      if (!b) {
        on.push(a);
        continue;
      }
      const id = `${round}:${i / 2}`;
      const given = verdicts[id];
      const winner = a.who && b.who ? [a.who, b.who].find((c) => c.id === given?.winner) : undefined;
      matches.push({ id, round, sides: [a, b], verdict: winner && given, winner, loser: winner && (winner === a.who ? b.who : a.who) });
      on.push({ who: winner, from: id });
    }
    rounds.push(matches);
    entries = on;
  }
  return { rounds, winner: rounds.length ? entries[0]?.who : undefined };
}

const WIDTH = 204;
const HEIGHT = 64;
const GAP = 12;
/**
 * Where each match stands: its round is the column, its row the middle of the ones that feed it. Matches of one round
 * stand for separate stretches of the first one, so they are always a full row apart, also when some moved on unjudged.
 */
export function placeMatches(rounds: Match[][]): { at: Map<string, Box>; width: number; height: number } {
  const at = new Map<string, Box>();
  for (const m of rounds.flat()) {
    const from = m.sides.flatMap((s) => (s.from ? [at.get(s.from)!.y] : []));
    const y = from.length ? from.reduce((a, b) => a + b, 0) / from.length : at.size * (HEIGHT + GAP);
    at.set(m.id, { x: m.round * (WIDTH + LEVEL_GAP.right), y, width: WIDTH, height: HEIGHT });
  }
  const rows = rounds[0]?.length ?? 0;
  return { at, width: Math.max(0, rounds.length * (WIDTH + LEVEL_GAP.right) - LEVEL_GAP.right), height: Math.max(0, rows * (HEIGHT + GAP) - GAP) };
}

const roundName = (rounds: Match[][], i: number) => {
  const left = rounds.length - 1 - i;
  // With an odd number the names of a tournament would promise more than there is
  return left === 0 ? "Final" : left === 1 && rounds[i].length === 2 ? "Semifinals" : left === 2 && rounds[i].length === 4 ? "Quarterfinals" : `Round ${i + 1}`;
};
const one = (name: string) => name.replace(/s$/, "");
/** One decimal for all, or for none: 5.4 above 6 would not line up */
const pointsOf = (all: number[]) => {
  const digits = all.some((n) => Math.round(n * 10) % 10) ? 1 : 0;
  return (n: number) => formatNumber(n, digits, digits);
};
const EARLIER = "An earlier winner";
const BONES: Contender[] = ["a", "b", "c", "d"].map((id) => ({ id, name: "" }));

export function JudgeBracket({ contenders: given, verdicts, judging, judge, task = "Judge", open: openProp, defaultOpen = null, onOpenChange, onPick, renderOutput, loading, className }: JudgeBracketProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [chosen, setChosen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [focused, setFocused] = useState<string | null>(null);
  const [used, setUsed] = useState<string | null>(null);
  const { busy, error, run } = useAction(root, heading);

  const bones = !!loading && !given.length;
  const contenders = bones ? BONES : given;
  const { rounds, winner } = useMemo(() => buildBracket(contenders, bones ? {} : verdicts), [contenders, verdicts, bones]);
  const { at, width: across, height } = useMemo(() => placeMatches(rounds), [rounds]);
  const matches = rounds.flat();
  const byId = new Map(matches.map((m) => [m.id, m]));
  const final = matches.at(-1);
  const points = pointsOf(matches.flatMap((m) => m.verdict?.scores ?? []));
  const judged = matches.filter((m) => m.winner);
  const [early] = useState(() => new Set(judged.map((m) => m.id)));
  const live = judging !== undefined && !byId.get(judging)?.winner && byId.get(judging)?.sides.every((s) => s.who) ? judging : undefined;

  // The judge's match, then what was decided last. The winner's own match at the end
  const shown = byId.get(chosen ?? "") ?? byId.get(live ?? "") ?? judged.at(-1) ?? matches[0];
  const nameOf = (m: Match) => one(roundName(rounds, m.round));
  const feeds = (id: string) => matches.find((m) => m.sides.some((s) => s.from === id));
  /** Who may still get here */
  const maybe = (s: Side) => {
    const from = byId.get(s.from ?? "");
    const [a, b] = from?.sides ?? [];
    return a?.who && b?.who ? `${a.who.name} or ${b.who.name}` : EARLIER;
  };
  const waitsFor = (m: Match) => {
    const names = m.sides.filter((s) => !s.who).map(maybe);
    return names.length > 1 && names.every((n) => n === EARLIER) ? "two earlier winners" : names.map((n) => (n === EARLIER ? "an earlier winner" : n)).join(" and ");
  };
  const stands = (m: Match) => (m.winner ? `${m.winner.name} preferred${m.verdict?.scores ? `, ${m.verdict.scores.map(points).join(" to ")}` : ""}` : m.id === live ? "being judged" : m.sides.every((s) => s.who) ? "not judged yet" : `waits for ${waitsFor(m)}`);

  /* ---- The match at work, or the one that was opened, stays in sight ---- */
  useEffect(() => {
    const el = view.current;
    const box = shown && at.get(shown.id);
    if (!wide || !el || !box || el.matches(":hover") || el.contains(document.activeElement)) return;
    if (box.x >= el.scrollLeft && box.x + box.width <= el.scrollLeft + el.clientWidth) return;
    el.scrollTo?.({ left: box.x - (el.clientWidth - box.width) / 2, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [shown?.id, wide, at]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- Keyboard: one stop, then along the wires ---- */
  const stop = byId.has(focused ?? "") ? focused : shown?.id;
  function onKeyDown(e: KeyboardEvent, m: Match) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && chosen !== null) {
      e.stopPropagation();
      return setChosen(null);
    }
    if (!/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const same = rounds[m.round];
    const i = same.indexOf(m);
    const all = matches.indexOf(m);
    const to = {
      ArrowRight: feeds(m.id), ArrowLeft: byId.get(m.sides.find((s) => s.from)?.from ?? ""),
      // In the list the next round is below
      ArrowDown: wide ? same[i + 1] : matches[all + 1], ArrowUp: wide ? same[i - 1] : matches[all - 1], Home: matches[0], End: final,
    }[e.key];
    const card = to && root.current?.querySelector<HTMLElement>(`[data-node="${to.id}"]`);
    card?.focus();
    // Focus alone doesn't scroll in Chrome as long as the edge of a card shows
    card?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  const row = (m: Match, i: 0 | 1) => {
    const s = m.sides[i];
    const won = !!m.winner && m.winner === s.who;
    return { name: s.who?.name ?? maybe(s), won, out: !!m.winner && !won, open: !s.who, score: m.verdict?.scores?.[i] };
  };
  const card = (m: Match) => {
    if (bones) return <NodeCard node={m.id} name={<Skeleton line="20px" width={96} height={10} />}><div className="ds-bracket__side"><Skeleton line="20px" width={120} height={10} /></div></NodeCard>;
    const [a, b] = [row(m, 0), row(m, 1)];
    const side = (s: typeof a, tag?: ReactNode) => (
      <span className="ds-bracket__side" data-out={s.out || undefined} data-open={s.open || undefined}>
        <span title={s.name}>{s.name}</span>
        {tag}
        {s.won && <StatusGlyph status="done" size={14} />}
        {s.score !== undefined && <em>{points(s.score)}</em>}
      </span>
    );
    return (
      <NodeCard
        as="button" node={m.id} open={m === shown} near={m.id === live} aria-pressed={m === shown} aria-controls={`${uid}-match`} aria-label={`${nameOf(m)}: ${a.name} against ${b.name}, ${stands(m)}`} tabIndex={m.id === stop ? 0 : -1}
        onFocus={() => setFocused(m.id)} onKeyDown={(e) => onKeyDown(e, m)} onClick={() => setChosen(chosen === m.id ? null : m.id)}
        name={side(a, m.id === live && <StatusTag status="running" label="Judging" />)}
      >
        {side(b)}
      </NodeCard>
    );
  };

  /* ---- The comparison ---- */
  const isFinal = !!shown && shown === final && !!winner;
  const compare = shown && !bones && (
    <div className="ds-bracket__match" id={`${uid}-match`} role="region" aria-label={`${nameOf(shown)}, the answers`} key="match">
      <p className="ds-bracket__why">
        <span>{nameOf(shown)}</span>
        {shown.winner ? <><b>{shown.winner.name}</b>{shown.verdict?.reason ? `: ${shown.verdict.reason}` : " was preferred. No reason was given."}</> : stands(shown).replace(/^./, (c) => c.toUpperCase())}
      </p>
      <div className="ds-bracket__answers">
        {shown.sides.map((s, i) => {
          const won = !!s.who && s.who === shown.winner;
          const score = shown.verdict?.scores?.[i];
          return (
            <article key={i} data-won={won || undefined} aria-label={s.who?.name ?? maybe(s)}>
              <header>
                <h4 title={s.who?.name}>{s.who?.name ?? maybe(s)}</h4>
                {score !== undefined && <span><Hidden>Score </Hidden>{points(score)}</span>}
                {won && <Badge tone="success">{isFinal ? "Winner" : "Preferred"}</Badge>}
              </header>
              {s.who?.meta && <p>{s.who.meta}</p>}
              {s.who && (renderOutput ? renderOutput(s.who) : s.who.output ? <div className="ds-bracket__output" tabIndex={0} role="group" aria-label={`What ${s.who.name} made`}>{s.who.output}</div> : <p>No answer to show.</p>)}
              {won && isFinal && onPick && (used === s.who!.id ? <p role="status">In use</p> : (
                <div className="ds-node__actions"><Button size="sm" loading={busy === "use"} onClick={() => run("use", () => onPick(s.who!), { done: () => setUsed(s.who!.id), fallback: "That didn't work. It isn't in use." })}>Use this one</Button></div>
              ))}
              {won && isFinal && error && <span className="ds-node__error" role="alert">{error.text}</span>}
            </article>
          );
        })}
      </div>
    </div>
  );

  // The winner's way, and into the match being judged. Everything else is quiet
  const wires = matches.flatMap((m) => m.sides.flatMap((s) => {
    const [from, to] = [at.get(s.from ?? ""), at.get(m.id)];
    if (!from || !to) return [];
    const way = LEVEL_GAP.right / 2;
    const end = { x: to.x, y: to.y + to.height / 2 };
    const start = { x: from.x + from.width, y: from.y + from.height / 2 };
    // One that skipped a round bends right before its match, not in the middle of the rows it passes
    return [{ id: s.from!, d: elbow(start, end, 8, "right", 1 - way / (end.x - start.x)), active: winner ? s.who === winner : m.id === live, decided: !!s.who }];
  }));

  const summary = !given.length ? "" : given.length === 1 ? "1 attempt" : judged.length === matches.length ? `All ${plural(matches.length, "match", "matches")} judged` : `${judged.length} of ${plural(matches.length, "match", "matches")} judged`;
  const now = byId.get(live ?? "");
  return (
    <section className={cx("ds-bracket", className)} ref={root} aria-label={task} aria-busy={loading || undefined}>
      <Style name="judge-bracket">{css}</Style>
      <DiagramHead title={task} headingRef={heading} summary={summary} />
      <div className="ds-bracket__judge">
        <AgentMark id={judge.id} color={judge.color} working={!!live} />
        <span>{judge.name}{judge.model && <em> {judge.model}</em>}</span>
        {judge.criteria.length ? <><span className="ds-bracket__by">judges by</span><ul aria-label="Criteria">{judge.criteria.map((c) => <li key={c}><Badge>{c}</Badge></li>)}</ul></> : <span className="ds-bracket__by">gave no criteria</span>}
      </div>
      {!matches.length ? <p className="ds-diagram__none">{given.length ? `“${given[0].name}” is the only attempt, so there is nothing to compare it with.` : "No attempts yet. They meet here two at a time as soon as there are two."}</p> : wide ? (
        <>
          <ScrollArea orientation="horizontal" fade viewportRef={view} className="ds-bracket__view">
            <div className="ds-bracket__canvas" style={{ width: across }}>
              {rounds.map((r, i) => <h4 key={i} style={{ left: i * (WIDTH + LEVEL_GAP.right) }}>{roundName(rounds, i)}</h4>)}
              <div className="ds-bracket__field" style={{ height }}>
                <WireLayer width={across} height={height}>
                  {[...wires].sort((a, b) => Number(a.active) - Number(b.active)).map((w) => <Wire key={w.id} d={w.d} active={w.active} dashed={!w.decided} light={w.decided && !early.has(w.id)} lightKey={w.id} />)}
                </WireLayer>
                <ul aria-label="Matches">{matches.map((m) => <li key={m.id} style={{ left: at.get(m.id)!.x, top: at.get(m.id)!.y }}>{card(m)}</li>)}</ul>
              </div>
            </div>
          </ScrollArea>
          {compare}
        </>
      ) : rounds.map((r, i) => (
        <div key={i} className="ds-bracket__round">
          <h4>{roundName(rounds, i)}</h4>
          <ul aria-label={roundName(rounds, i)}>{r.map((m) => <li key={m.id}>{card(m)}{m === shown && compare}</li>)}</ul>
        </div>
      ))}
      <Announce>{winner ? `${winner.name} won` : now ? `${judge.name} compares ${now.sides[0].who!.name} and ${now.sides[1].who!.name}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-bracket { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-bracket h4 { margin: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-bracket__judge { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-bottom: 16px; }
.ds-bracket__judge > span { overflow-wrap: anywhere; }
.ds-bracket__judge em, .ds-bracket__by { font-style: normal; color: var(--ds-muted); }
.ds-bracket__judge > ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px; }
/* 4px larger than what it holds, or it would cut off shadows and focus rings */
.ds-bracket__view { margin: -4px; }
.ds-bracket__canvas { position: relative; box-sizing: content-box; padding: 28px 4px 12px; }
.ds-bracket__canvas > h4 { position: absolute; top: 4px; width: ${WIDTH}px; margin-inline-start: 4px; box-sizing: border-box; padding: 0 12px; }
.ds-bracket__field { position: relative; }
.ds-bracket ul { list-style: none; margin: 0; padding: 0; }
.ds-bracket__field li { position: absolute; width: ${WIDTH}px; }
.ds-bracket .ds-node { height: ${HEIGHT}px; transition: box-shadow var(--ds-dur-2) ease; scroll-margin: 4px 24px; }
.ds-bracket .ds-node__name { flex: 1; font-weight: 400; }
.ds-bracket__side { display: flex; align-items: center; gap: 6px; min-width: 0; height: 20px; }
.ds-node__who + .ds-bracket__side { margin-top: 4px; }
.ds-bracket__side > span:first-child { flex: 0 1 auto; min-width: 0; margin-inline-end: auto; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-bracket__side[data-out], .ds-bracket__side[data-open] { color: var(--ds-muted); }
.ds-bracket__side[data-out] > span:first-child, .ds-bracket__side[data-open] > span:first-child { font-weight: 400; }
.ds-bracket__side em { flex: none; min-width: 20px; text-align: end; font-style: normal; font-variant-numeric: tabular-nums; }
/* Winning a match is everyday. Only the way to the final has a color */
.ds-bracket__side > .ds-glyph { color: var(--ds-muted) !important; }
.ds-bracket__match { margin-top: 12px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-bracket__why { margin: 0; padding: 10px 16px; overflow-wrap: anywhere; }
.ds-bracket__why > span { margin-inline-end: 8px; color: var(--ds-muted); }
.ds-bracket__why > b { font-weight: 500; }
.ds-bracket__answers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--ds-border); }
.ds-bracket__answers > article { min-width: 0; padding: 12px 16px 16px; }
.ds-bracket__answers > article + article { border-inline-start: 1px solid var(--ds-border); }
.ds-bracket__answers header { display: flex; align-items: center; gap: 8px; min-height: 20px; font-variant-numeric: tabular-nums; }
.ds-bracket__answers header > h4 { flex: 1; min-width: 0; font-size: 13px; line-height: 20px; color: var(--ds-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-bracket__answers article > p { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-bracket__output { max-height: 220px; margin-top: 8px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); }
.ds-bracket__output:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-bracket .ds-node__actions { margin-top: 12px; }
.ds-bracket article > p[role="status"] { margin-top: 12px; }
.ds-bracket__round > h4 { margin: 16px 0 6px; }
.ds-bracket__round > ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-bracket__round .ds-bracket__match { margin-top: 8px; }
.ds-bracket__round .ds-bracket__answers { grid-template-columns: minmax(0, 1fr); }
.ds-bracket__round .ds-bracket__answers > article + article { border-inline-start: 0; border-top: 1px solid var(--ds-border); }
@media (prefers-reduced-motion: reduce) { .ds-bracket .ds-node { transition: none; } }
`;
