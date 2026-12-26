"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AgentMark, Announce, ChartError, Chevron, cx, formatPercent, linear, plural, smoothPath, StatusGlyph, Style, useControllable, useSize, type Agent, type Point } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Belief Trail – how an agent came to a yes or a no: each source it read pulls a line to one of the two sides.
 * Built for this kit from specs/components/belief-trail.md.
 *
 * Time runs down, so each source is a row and its point stands beside its name; nobody has to look anything up. All rows
 * have one height, and the ones still to come and the verdict have theirs from the start, so the page never moves while
 * the agent reads. The one source that swung it most is named in its row, because that is the one to check.
 */

export type BeliefSource = {
  id: string;
  title: string;
  /** Where it is from: "Contract archive" */
  from?: string;
  /** What in it moved the agent */
  note?: string;
  /** 16px, in front of the title. The caller's own */
  icon?: ReactNode;
  href?: string;
  /** 0 to 100: how sure the agent is after this source that the answer is yes. Left out while it is still being read */
  belief?: number;
};

export type BeliefTrailProps = {
  /** What the agent has to answer with yes or no */
  question: string;
  /** In the order they were read */
  sources: BeliefSource[];
  /** How many it plans to read. Their rows are kept free */
  expected?: number;
  /** 0 to 100: what it believed before the first source */
  prior?: number;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** Running as long as a source is being read or fewer than `expected` are, then done. Say so if it ended otherwise */
  status?: "running" | "done" | "stopped" | "failed";
  labels?: { no: string; yes: string };
  /** Rows before the earlier sources fold into one */
  max?: number;
  /** Whether the earlier sources are shown as well */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

export type BeliefStep = {
  source: BeliefSource;
  /** After it */
  belief: number;
  /** How far it moved the needle. null if it isn't read yet, or gave no usable number */
  shift: number | null;
  reading: boolean;
};

/** What each source did to the belief, and which one did the most (null if none moved it by 10 or more) */
export function trailOf(sources: BeliefSource[], prior = 50): { steps: BeliefStep[]; biggest: string | null; end: number } {
  let belief = Math.min(100, Math.max(0, prior));
  const steps = [...new Map([...sources].reverse().map((s) => [s.id, s])).values()].reverse().map((source): BeliefStep => {
    if (typeof source.belief !== "number" || !Number.isFinite(source.belief)) return { source, belief, shift: null, reading: source.belief === undefined };
    const next = Math.min(100, Math.max(0, source.belief));
    const shift = Math.round(next) - Math.round(belief);
    belief = next;
    return { source, belief, shift, reading: false };
  });
  const top = steps.reduce<BeliefStep | null>((a, b) => (b.shift !== null && Math.abs(b.shift) >= Math.max(10, a ? Math.abs(a.shift!) + 1 : 0) ? b : a), null);
  return { steps, biggest: steps.filter((s) => s.shift !== null).length > 1 ? top?.source.id ?? null : null, end: belief };
}

/** The verdict with how sure it is, as a number and as a word. Close to the middle there is none */
export function verdictOf(belief: number, labels = { no: "No", yes: "Yes" }): { side: "yes" | "no" | null; label: string; sure: number; word: string } {
  const side = belief >= 50 ? "yes" : "no";
  const sure = side === "yes" ? belief : 100 - belief;
  if (sure < 55) return { side: null, label: "Undecided", sure, word: `${formatPercent(belief / 100)} ${labels.yes.toLowerCase()}` };
  return { side, label: labels[side], sure, word: sure >= 90 ? "very sure" : sure >= 70 ? "fairly sure" : "only leaning" };
}

/** smoothPath for a line that runs down: monotone in y, so it never swings further out than its points. kernel? */
export const smoothDown = (points: Point[]) => smoothPath(points.map((p) => ({ x: p.y, y: p.x }))).replace(/(-?[\d.]+) (-?[\d.]+)/g, "$2 $1");

/** The same line, one piece per step */
function pieces(d: string, points: Point[]): string[] {
  return [...d.matchAll(/[CL][^CL]+/g)].map((m, i) => `M${points[i].x} ${points[i].y}${m[0]}`);
}

const [ROW, START, END] = [48, 36, 60];
const MOST_FREE = 8;
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const COLOR = { yes: "var(--ds-blue)", no: "var(--ds-pink)", flat: "var(--ds-slate)" };

export function BeliefTrail({
  question, sources, expected = 0, prior = 50, agent, status: statusProp, labels = { no: "No", yes: "Yes" }, max = 10, open: openProp, defaultOpen = false, onOpenChange,
  loading, error, onRetry, emptyText = "Nothing read yet. Each source moves the line toward one side.", className,
}: BeliefTrailProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const { steps, biggest, end } = useMemo(() => trailOf(sources, prior), [sources, prior]);
  const read = steps.filter((s) => !s.reading).length;
  const status = statusProp ?? (steps.some((s) => s.reading) || steps.length < expected ? "running" : "done");
  const live = status === "running" && !loading;
  // Pieces that come after the first render draw themselves in, the others are simply there
  const [there] = useState(read);

  const nothing = !steps.length && !expected;
  const first = loading && !steps.length;
  const hidden = steps.length > Math.max(3, max) ? steps.length - Math.max(3, max) + 1 : 0;
  const folded = open ? 0 : hidden;
  const shown = steps.slice(folded);
  const free = live ? Math.min(MOST_FREE, Math.max(0, expected - steps.length)) : 0;
  const from = folded ? steps[folded - 1].belief : Math.min(100, Math.max(0, prior));
  const swing = steps.find((s) => s.source.id === biggest);
  const above = swing && steps.indexOf(swing) < folded ? swing : null;
  const top = hidden ? ROW : START;

  const x = linear([0, 100], [6, Math.max(6, width - 6)]);
  const height = top + (shown.length + free) * ROW + END;
  const middle = (i: number) => top + i * ROW + ROW / 2;
  const known = shown.map((s, i) => ({ ...s, i })).filter((s) => !s.reading);
  const dots: Point[] = [{ x: x(from), y: top / 2 }, ...known.map((s) => ({ x: x(s.belief), y: middle(s.i) }))];
  const over = !live && known.length > 0;
  const last = { x: x(end), y: height - END / 2 };
  const drawn = over ? [...dots, last] : dots;
  const parts = width > 0 ? pieces(smoothDown(drawn), drawn) : [];
  const colorOf = (shift: number | null) => (!shift ? COLOR.flat : shift > 0 ? COLOR.yes : COLOR.no);
  const v = verdictOf(end, labels);
  const how = `${formatPercent(v.sure / 100)}, ${v.word}`;
  const verdict = v.side ? `${v.label}, ${how}` : `${v.label}, ${v.word}`;
  const count = `${read}${expected > read || live ? ` of ${Math.max(expected, steps.length)}` : ""} ${Math.max(expected, steps.length) === 1 ? "source" : "sources"} read`;

  return (
    <Card as="section" className={cx("ds-blf", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="belief-trail">{css}</Style>
      <header>
        {agent && <AgentMark id={agent.id} name={agent.name} color={agent.color} working={live} />}
        <h3 id={uid}>{question}</h3>
        {status === "stopped" ? <Badge>Stopped</Badge> : status === "failed" ? <Badge tone="danger">Failed</Badge> : live && !nothing && <Badge tone="info" live>Reading</Badge>}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {error && !steps.length ? null : first ? (
        <div className="ds-blf__wait">{[62, 48, 70].map((w) => <Skeleton key={w} line={ROW} width={`${w}%`} />)}</div>
      ) : nothing ? <p className="ds-blf__empty">{emptyText}</p> : (
        <div className="ds-blf__body">
          <div className="ds-blf__axis" aria-hidden="true"><span>{labels.no}</span><span>50%</span><span>{labels.yes}</span></div>
          <div className="ds-blf__rows" style={{ height }}>
            <div className="ds-blf__plot" ref={box} aria-hidden="true">
              {width > 0 && (
                <svg width={width} height={height}>
                  <line x1={x(50)} x2={x(50)} y1={0} y2={height} stroke="var(--ds-border-strong)" strokeDasharray="2 3" />
                  {[0, 100].map((b) => <line key={b} x1={x(b)} x2={x(b)} y1={0} y2={height} stroke="var(--ds-grid-line)" />)}
                  {parts.map((d, i) => {
                    const step = known[i];
                    return <path key={step?.source.id ?? "end"} className="ds-blf__line" data-came={(step && steps.indexOf(steps.find((s) => s.source.id === step.source.id)!) >= there) || (!step && there < read) || undefined} data-big={step?.source.id === biggest || undefined} d={d} pathLength={1} fill="none" stroke={step ? colorOf(step.shift) : COLOR.flat} strokeWidth={step?.source.id === biggest ? 3 : 1.75} strokeLinecap="round" />;
                  })}
                  {live && shown.some((s) => s.reading) && <line x1={dots.at(-1)!.x} x2={dots.at(-1)!.x} y1={dots.at(-1)!.y} y2={middle(shown.findIndex((s) => s.reading))} stroke="var(--ds-accent)" strokeWidth={1.5} strokeDasharray="3 4" />}
                  <circle cx={dots[0].x} cy={dots[0].y} r={3} fill="var(--ds-surface)" stroke="var(--ds-slate)" strokeWidth={1.5} />
                  {known.map((s, i) => <circle key={s.source.id} cx={dots[i + 1].x} cy={dots[i + 1].y} r={s.source.id === biggest ? 4.5 : 3} fill={colorOf(s.shift)} stroke="var(--ds-surface)" strokeWidth={1.5} />)}
                  {live && shown.map((s, i) => s.reading && <circle key={s.source.id} cx={x(s.belief)} cy={middle(i)} r={3} fill="var(--ds-surface)" stroke="var(--ds-accent)" strokeWidth={1.5} />)}
                  {over && <circle cx={last.x} cy={last.y} r={5} fill={v.side ? COLOR[v.side] : COLOR.flat} stroke="var(--ds-surface)" strokeWidth={2} />}
                </svg>
              )}
            </div>
            {hidden > 0 ? (
              <button type="button" className="ds-blf__row ds-blf__more" aria-expanded={open} onClick={() => setOpen(!open)}>
                <span className="ds-blf__what">
                  <span className="ds-blf__title"><Chevron open={open} />{open ? "Fold the earlier sources" : `${plural(hidden, "earlier source")}`}</span>
                  {above && <span className="ds-blf__note"><Badge>Moved it most, {signed(above.shift!)}</Badge><span title={above.source.title}>{above.source.title}</span></span>}
                </span>
                <span />
                <span className="ds-blf__by"><small>{formatPercent(from / 100)}</small></span>
              </button>
            ) : <div className="ds-blf__row ds-blf__start"><span>Before the first source</span><span /><span className="ds-blf__by"><small>{formatPercent(from / 100)}</small></span></div>}
            <ol aria-label="Sources, in the order they were read">
              {shown.map((s) => {
                const { source } = s;
                const waits = s.reading && live;
                return (
                  <li key={source.id} className="ds-blf__row" data-waits={waits || undefined}>
                    <span className="ds-blf__what">
                      <span className="ds-blf__title">
                        {source.icon && <i aria-hidden="true">{source.icon}</i>}
                        {source.href ? <a href={source.href} target="_blank" rel="noreferrer" title={source.title}>{source.title}</a> : <span title={source.title}>{source.title}</span>}
                      </span>
                      <span className="ds-blf__note">
                        {source.id === biggest && <Badge>Moved it most</Badge>}
                        <span title={[source.from, source.note].filter(Boolean).join(": ")}>{waits ? "Reading it now" : [source.from, source.note].filter(Boolean).join(": ")}</span>
                      </span>
                    </span>
                    <span />
                    <span className="ds-blf__by">{s.shift === null ? !waits && "–" : <><b data-big={source.id === biggest || undefined}>{signed(s.shift)}</b><small>{formatPercent(s.belief / 100)}</small></>}</span>
                  </li>
                );
              })}
            </ol>
            {Array.from({ length: free }, (_, i) => <div key={i} className="ds-blf__row ds-blf__free"><span className="ds-blf__title"><StatusGlyph status="queued" />Source {steps.length + i + 1}</span></div>)}
            <div className="ds-blf__row ds-blf__end" data-live={live || undefined}>
              <span className="ds-blf__what">
                <strong>{!read ? "No verdict yet" : live ? `So far ${v.side ? `leaning ${v.label.toLowerCase()}` : "undecided"}` : v.label}{read > 0 && <span>{!live && v.side ? how : v.side ? formatPercent(v.sure / 100) : v.word}</span>}</strong>
                <span className="ds-blf__note"><span>{status === "stopped" ? "Stopped early, " : status === "failed" ? "Broke off, " : ""}{status === "stopped" || status === "failed" ? `${read}${expected > read ? ` of ${expected}` : ""} read` : count}</span></span>
              </span>
            </div>
          </div>
        </div>
      )}
      <Announce>{loading || nothing ? "" : live ? `${count}` : `${status === "done" ? "Verdict" : "It ended early"}: ${verdict}`}</Announce>
    </Card>
  );
}

const css = `
.ds-blf.ds-blf { --scale: min(38%, 280px); --by: 44px; container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-blf header { display: flex; align-items: flex-start; gap: 8px; min-height: 24px; }
.ds-blf header > svg { margin-top: 2px; }
.ds-blf header > .ui-bdgc { flex: none; margin-top: 1px; }
.ds-blf h3 { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-blf header + .ds-cherr { margin-top: 10px; }
.ds-blf .ds-blf__empty { margin: 0; padding: 32px 16px 36px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-blf__wait { display: grid; padding-top: 24px; }
.ds-blf__body { margin-top: 8px; transition: opacity var(--ds-dur-2) ease; }
.ds-blf[aria-busy] .ds-blf__body { opacity: 0.5; }
/* No is always on the left, also where text runs the other way */
.ds-blf__axis { direction: ltr; display: flex; justify-content: space-between; box-sizing: border-box; width: var(--scale); margin-inline-start: calc(100% - var(--scale) - var(--by)); font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-blf__axis > span { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-blf__axis > :nth-child(2) { flex: none; padding-inline: 4px; }
.ds-blf__axis > :last-child { text-align: right; }
.ds-blf__rows { position: relative; }
.ds-blf__plot { position: absolute; z-index: 1; inset-block: 0; inset-inline-end: var(--by); width: var(--scale); direction: ltr; pointer-events: none; }
.ds-blf__plot svg { display: block; overflow: visible; }
.ds-blf ol { list-style: none; margin: 0; padding: 0; }
.ds-blf__row { box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) var(--scale) var(--by); align-items: center; width: 100%; height: ${ROW}px; }
.ds-blf__start { height: ${START}px; color: var(--ds-muted); }
.ds-blf__more { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) var(--scale) var(--by); align-items: center; width: 100%; height: ${ROW}px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-blf__more:hover { background: var(--ds-subtle); }
.ds-blf__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-blf__what { display: grid; min-width: 0; padding-inline-end: 16px; }
.ds-blf__title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ds-blf__title > i { flex: none; display: grid; place-items: center; width: 16px; height: 16px; font-style: normal; color: var(--ds-muted); }
.ds-blf__title > :is(a, span) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-blf a { color: inherit; text-decoration: none; border-radius: var(--ds-radius-sm); }
.ds-blf a:hover { text-decoration: underline; text-underline-offset: 3px; }
.ds-blf a:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-blf__note { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 16px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-blf__note > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-blf__note > .ui-bdgc { flex: none; }
.ds-blf__by { display: grid; text-align: end; font-variant-numeric: tabular-nums; }
.ds-blf__by b { font-weight: 400; }
.ds-blf__by b[data-big] { font-weight: 500; }
.ds-blf__by small { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-blf__free { color: var(--ds-muted); }
.ds-blf__end { height: ${END}px; border-top: 0.5px solid var(--ds-border); }
.ds-blf__end strong { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-blf__end strong > span { font-size: 13px; font-weight: 400; font-variant-numeric: tabular-nums; }
.ds-blf__end[data-live] strong { font-size: 13px; font-weight: 400; color: var(--ds-muted); }
.ds-blf__line[data-came] { stroke-dasharray: 1; animation: ds-blf-draw var(--ds-dur-5) var(--ds-ease); }
@keyframes ds-blf-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@container (max-width: 480px) { .ds-blf__body { --scale: 84px; --by: 38px; } .ds-blf__what { padding-inline-end: 8px; } .ds-blf__note > .ui-bdgc + span { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-blf__line[data-came] { animation: none; } }
`;
