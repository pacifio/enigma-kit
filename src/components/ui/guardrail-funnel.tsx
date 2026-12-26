"use client";

import { useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Announce, ChartError, cx, Fold, formatNumber, formatAgo, formatCount, formatPercent, Rolling, Style, toggled, useAction, useControllable, useNow, useRoving, useSize, placeFlow, useFlowTrace, FlowPlot, type FlowPart } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Guardrail Funnel – what passes an agent's guardrails, and what each of them stopped.
 * Built for this kit from specs/components/guardrail-funnel.md.
 *
 * The traffic runs down along one straight edge; whatever is stopped peels off the other one and ends beside it, so
 * no width goes missing without a band and a number of its own. Numbers from a backend rarely add up to the last
 * digit. What nobody accounts for is drawn and named like everything else instead of being hidden in the curve.
 *
 * Examples are shown as they come. Take out names, numbers and secrets BEFORE you pass them: this component cannot
 * know what is private, and whatever it is given is in the page.
 */

export type GuardrailExample = {
  id: string;
  /** What was caught, ALREADY REDACTED by you: "My card is [card number]". It is shown word for word */
  text: string;
  /** The rule that caught it */
  rule?: string;
  /** Epoch ms */
  at?: number;
  /** Set it once someone decided. The buttons make room for the word */
  resolved?: "allowed" | "overridden";
};

export type GuardrailStage = {
  id: string;
  label: string;
  /** What it looks for: "Prompt injection, jailbreak" */
  hint?: string;
  /** How many got through. NaN when nobody knows */
  passed: number;
  /** How many it stopped */
  blocked?: number;
  /** How many got through, but not as they were: with something redacted, for example */
  changed?: number;
  /** After the numbers. "stopped" and "changed" without them */
  verb?: string;
  changedVerb?: string;
  examples?: GuardrailExample[];
};

export type GuardrailFunnelProps = {
  /** In the order the traffic passes them: the first is what came in, the last what got out */
  stages: GuardrailStage[];
  title?: string;
  /** Time ranges to choose from. One alone isn't shown */
  ranges?: string[];
  range?: string;
  defaultRange?: string;
  onRangeChange?: (range: string) => void;
  /** The stage whose examples are shown. By default the first one that stopped something */
  stage?: string;
  defaultStage?: string;
  onStageChange?: (id: string) => void;
  live?: boolean;
  /** Lets this one through and changes nothing else. A promise keeps the button busy; a rejection shows its reason */
  onAllowOnce?: (stageId: string, exampleId: string) => void | Promise<unknown>;
  /** The guardrail was wrong here. What follows from that, such as a changed rule, is up to you */
  onOverride?: (stageId: string, exampleId: string) => void | Promise<unknown>;
  /** Epoch ms, for the age of the examples */
  now?: number;
  /** Px. More stages scroll */
  maxHeight?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- The funnel ---------- */

export type FunnelStep = {
  stage: GuardrailStage;
  /** What reached it, and what left it. The difference is `stopped` plus `missing` */
  came: number;
  left: number;
  stopped: number;
  changed: number;
  /** Lost between two stages, and nobody says why */
  missing: number;
  /** More than the stage before let through */
  joined: number;
  known: boolean;
};

const amount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

/** Makes every stage start with what the one before let through, and puts a name to whatever doesn't add up */
export function funnelSteps(stages: GuardrailStage[]): FunnelStep[] {
  let before: number | null = null;
  return stages.map((stage) => {
    const known = Number.isFinite(stage.passed);
    const stopped = amount(stage.blocked);
    const left = known ? amount(stage.passed) : Math.max(0, (before ?? 0) - stopped);
    const needs = left + stopped;
    const came = Math.max(before ?? needs, needs);
    const step = { stage, came, left, stopped, changed: Math.min(left, amount(stage.changed)), missing: came - needs, joined: before === null ? 0 : came - before, known };
    before = left;
    return step;
  });
}

const flowOf = (steps: FunnelStep[]) => {
  const columns: string[][] = steps.map(() => []).concat([[]]);
  const links: FlowPart[] = [];
  const link = (kind: string, i: number, from: string, to: string, value: number) => value > 0 && links.push({ id: `${kind}:${steps[i].stage.id}`, from, to, value });
  const name = (i: number) => (steps[i] ? `stage:${steps[i].stage.id}` : "out");
  steps.forEach((s, i) => {
    const id = s.stage.id;
    columns[i].unshift(name(i));
    link("kept", i, name(i), name(i + 1), s.left - s.changed);
    link("changed", i, name(i), name(i + 1), s.changed);
    link("stopped", i, name(i), `stopped-end:${id}`, s.stopped);
    link("missing", i, name(i), `missing-end:${id}`, s.missing);
    if (s.stopped) columns[i + 1].push(`stopped-end:${id}`);
    if (s.missing) columns[i + 1].push(`missing-end:${id}`);
  });
  columns[steps.length].unshift("out");
  return { columns, links };
};

const COLOR: Record<string, string> = { stopped: "var(--ds-red)", changed: "var(--ds-purple)", joined: "var(--ds-blue)" };
const colorOf = (id: string) => COLOR[id.split(/[-:]/)[0]] ?? "var(--ds-slate)";
/** Digit for digit, or a cut of three in sixteen thousand would leave no trace in the numbers */
const exact = (n: number) => (n >= 1e9 ? formatCount(n) : formatNumber(Math.round(n)));
/** Examples shown before "4 more" */
const FEW = 3;
const HEAD = 10;

export function GuardrailFunnel({
  stages, title = "Guardrails", ranges = [], range: rangeProp, defaultRange, onRangeChange, stage: stageProp, defaultStage, onStageChange, live, onAllowOnce, onOverride, now: nowProp, maxHeight = 520, loading, error, onRetry, className,
}: GuardrailFunnelProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const { width } = useSize(space);
  const [range, setRange] = useControllable(rangeProp, defaultRange ?? ranges[0] ?? "", onRangeChange);
  const [picked, setPicked] = useControllable<string | undefined>(stageProp, defaultStage, (id) => id !== undefined && onStageChange?.(id));
  // The stage the arrow keys are on, until somebody leaves or presses Escape
  const [visited, setVisited] = useState<string | null>(null);
  const [whole, setWhole] = useState<string[]>([]);
  const { busy, error: failed, run } = useAction(root, heading);

  const steps = useMemo(() => funnelSteps(stages), [stages]);
  const { columns, links } = useMemo(() => flowOf(steps), [steps]);
  const plan = useMemo(() => {
    const flow = placeFlow(columns, links, width, { align: "start" });
    // What joined comes from nowhere: it widens the line it arrives at, in a color of its own
    const joined = steps.flatMap((s, i) => {
      const node = flow.nodes.find((n) => n.id === `stage:${s.stage.id}`)!;
      const came = flow.bands.filter((b) => b.to === node.id).reduce((n, b) => n + b.size, 0);
      return s.joined > 0 ? [{ id: `joined:${s.stage.id}`, column: i, at: came, size: Math.max(2, node.size - came), value: s.joined }] : [];
    });
    return { ...flow, nodes: [...flow.nodes, ...joined] };
  }, [columns, links, width, steps]);
  const trace = useFlowTrace(links, 1);
  const caught = steps.find((s) => s.stage.id === picked) ?? steps.find((s) => s.stopped || s.changed || s.stage.examples?.length) ?? steps[0];
  const shown = steps.find((s) => s.stage.id === visited) ?? caught;
  const keys = useRoving(steps.length, { onActivate: (i) => setPicked(steps[i].stage.id) });

  const total = steps.reduce((s, x) => s + x.joined, steps[0]?.came ?? 0);
  const stopped = steps.reduce((s, x) => s + x.stopped, 0);
  const notesOf = (s: FunnelStep) => [
    s.stopped > 0 && { id: "stopped", text: `${exact(s.stopped)} ${s.stage.verb ?? "stopped"}` },
    s.changed > 0 && { id: "changed", text: `${exact(s.changed)} ${s.stage.changedVerb ?? "changed"}` },
    s.missing > 0 && { id: "missing", text: `${exact(s.missing)} missing`, hint: "Neither let through nor stopped, according to these numbers" },
    s.joined > 0 && { id: "joined", text: `${exact(s.joined)} joined`, hint: "More than the stage before let through" },
  ].filter((n) => !!n);
  // All rows as high as the fullest one, so a width can be followed down
  const row = Math.max(56, 28 + 16 * Math.max(0, ...steps.map((s) => notesOf(s).length)));
  const first = loading && !stages.length;
  const examples = shown?.stage.examples ?? [];
  const now = useNow(examples.some((e) => e.at !== undefined), 30_000, nowProp);
  const list = !shown || whole.includes(shown.stage.id) || examples.length <= FEW + 1 ? examples : examples.slice(0, FEW);
  const said = stages.length ? `${range ? `${range}: ` : ""}${exact(stopped)} of ${exact(total)} stopped` : "";
  // Counts that go up all the time are not read out, only what a person asked for
  const last = useRef({ range, said });
  if (!live || last.current.range !== range) last.current = { range, said };
  const decided = stages.flatMap((s) => s.examples ?? []).filter((e) => e.resolved).length;

  return (
    <Card as="section" ref={root} className={cx("ds-gfun", className)} aria-labelledby={uid} aria-busy={loading || undefined} onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setVisited(null)}>
      <Style name="guardrail-funnel">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && <Badge tone="info" live>Live</Badge>}
        {ranges.length > 1 && <SegmentedControl size="sm" aria-label="Time range" options={ranges.map((r) => ({ value: r, label: r }))} value={range} onChange={setRange} />}
      </header>
      <p className="ds-gfun__sum">
        <strong>{first ? <Skeleton line width={72} height={18} /> : stages.length ? <Rolling value={stopped} duration={420} format={exact} /> : "–"}</strong>
        {stages.length > 0 && ` stopped${total ? `, ${formatPercent(stopped / total, 1)} of what came in` : ""}`}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      {first ? (
        <div className="ds-gfun__wait">{[96, 84, 84, 72, 66].map((w, i) => <div key={i}><Skeleton line={20} width={96} /><Skeleton width={`${w}%`} height={24} /></div>)}</div>
      ) : !steps.length ? !error && <p className="ds-gfun__empty">No traffic yet. Each check shows up here with what it stopped.</p> : (
        <>
          <div className="ds-gfun__scroll" style={{ maxHeight }}>
            <div className="ds-gfun__body" style={{ "--row": `${row}px` } as CSSProperties}>
              <ul role="listbox" aria-label={`${title}, stages`} onKeyDown={(e) => { if (e.key !== "Escape" || !visited || visited === caught?.stage.id) return; e.preventDefault(); setVisited(null); }}>
                {steps.map((s, i) => {
                  const { stage } = s;
                  const { onFocus, tabIndex, ...rove } = keys.item(i);
                  const tracer = trace.item(`stage:${stage.id}`);
                  const notes = notesOf(s);
                  return (
                    <li
                      key={stage.id} {...rove} {...tracer} role="option" tabIndex={tabIndex} aria-selected={stage.id === caught?.stage.id} data-shown={s === shown || undefined}
                      aria-label={[stage.label, stage.hint, s.known ? `${exact(s.left)} got through` : "unknown how many got through", ...notes.map((n) => n.text), s.stopped > 0 && `${formatPercent(s.stopped / s.came, 1)} of what reached it`].filter(Boolean).join(", ")}
                      onFocus={() => { onFocus(); tracer.onFocus(); setVisited(stage.id); }} onClick={() => { setVisited(stage.id); setPicked(stage.id); }}
                    >
                      <div className="ds-gfun__name">
                        <span title={stage.label}>{stage.label}</span>
                        {stage.hint && <span title={stage.hint}>{stage.hint}</span>}
                      </div>
                      <div className="ds-gfun__nums">
                        <span>{s.known ? <Rolling value={s.left} duration={420} format={exact} /> : "–"}</span>
                        {notes.map((n) => <span key={n.id} title={n.hint ?? n.text}><i style={{ background: colorOf(n.id) }} /><span>{n.text}</span></span>)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="ds-gfun__plot" ref={space}>
                {width > 0 && (
                  <FlowPlot
                    plan={plan} axis="down" length={row * steps.length} across={width} color={colorOf} lit={trace.lit}
                    // A stage stands at the top of its row; what it stopped ends at the bottom of the same row
                    place={(n) => (/^(stage|joined):/.test(n.id) ? n.column * row + HEAD : n.column * row - 14)}
                    label={(b) => (b.id.startsWith("kept") && total > 0 ? formatPercent(steps.find((s) => `kept:${s.stage.id}` === b.id)!.left / total) : undefined)}
                  />
                )}
              </div>
            </div>
          </div>
          {shown && (
            <div className="ds-gfun__panel" role="region" aria-labelledby={`${uid}p`}>
              <h4 id={`${uid}p`} ref={heading} tabIndex={-1} title={shown.stage.label}>{shown.stage.label}</h4>
              <p>
                {shown.stage.hint && `${shown.stage.hint}. `}
                {shown.stopped > 0 ? `${capital(shown.stage.verb ?? "stopped")} ${formatPercent(shown.stopped / shown.came, 1)} of what reached it.` : shown.changed > 0 ? `${capital(shown.stage.changedVerb ?? "changed")} ${formatPercent(shown.changed / shown.came, 1)} of what reached it.` : "Nothing was stopped here."}
                {!examples.length && (shown.stopped > 0 || shown.changed > 0) && " No examples were kept."}
              </p>
              {examples.length > 0 && (
                <ul aria-label={`Examples from ${shown.stage.label}`}>
                  {list.map((e) => {
                    const key = (what: string) => `${what}:${shown.stage.id}:${e.id}`;
                    const wrong = failed && [key("allow"), key("override")].includes(failed.action);
                    const act = (what: string, call: typeof onAllowOnce, label: string) => call && (
                      <Button size="sm" variant="secondary" aria-label={`${label}: ${e.text}`} loading={busy === key(what)} disabled={busy !== null && busy !== key(what)} onClick={() => run(key(what), () => call(shown.stage.id, e.id))}>{label}</Button>
                    );
                    return (
                      <li key={e.id}>
                        <div className="ds-gfun__case">
                          <div className="ds-gfun__text">
                            <p>{e.text}</p>
                            {(e.rule || e.at !== undefined) && <p>{[e.rule, e.at !== undefined && formatAgo(e.at, now).replace(/^(\d.*)$/, "$1 ago")].filter(Boolean).join(" · ")}</p>}
                          </div>
                          {e.resolved ? <Badge>{e.resolved === "allowed" ? "Allowed once" : "Overridden"}</Badge> : (onAllowOnce || onOverride) && <span className="ds-gfun__acts">{act("allow", onAllowOnce, "Allow once")}{act("override", onOverride, "Override")}</span>}
                        </div>
                        <Fold open={!!wrong}><p className="ds-gfun__error" role={wrong ? "alert" : undefined}>{wrong ? failed.text : ""}</p></Fold>
                      </li>
                    );
                  })}
                </ul>
              )}
              {list.length < examples.length && <button type="button" className="ds-gfun__more" onClick={() => setWhole(toggled(whole, shown.stage.id))}>{examples.length - list.length} more</button>}
            </div>
          )}
        </>
      )}
      <Announce>{loading ? "" : [last.current.said, decided ? `${decided} decided` : ""].filter(Boolean).join(", ")}</Announce>
    </Card>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const css = `
.ds-gfun.ds-gfun { container-type: inline-size; gap: 0; padding: 12px 0 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); overflow: clip; }
.ds-gfun header { display: flex; align-items: center; gap: 8px; min-height: 24px; padding: 0 16px; }
.ds-gfun h3, .ds-gfun h4 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-gfun header > :not(h3) { flex: none; }
.ds-gfun header > :last-child:not(h3, .ui-bdgc) { margin-inline-start: auto; }
.ds-gfun p { margin: 0; }
.ds-gfun .ds-gfun__sum { margin: 6px 0 12px; padding: 0 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gfun__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-gfun > .ds-cherr { margin: 0 16px 12px; }
.ds-gfun ul { list-style: none; margin: 0; padding: 0; }
.ds-gfun__scroll { overflow-y: auto; overflow-x: clip; border-top: 0.5px solid var(--ds-border); }
.ds-gfun__body { --name: 30cqi; --nums: 132px; --gap: 16px; position: relative; }
/* The rows carry the words, the drawing lies over the empty column between them */
.ds-gfun__plot { position: absolute; inset-block: 0; inset-inline: calc(16px + var(--name)) calc(16px + var(--nums)); margin-inline: var(--gap); pointer-events: none; }
.ds-gfun__body li { position: relative; box-sizing: border-box; display: flex; justify-content: space-between; height: var(--row); padding: 8px 16px; cursor: pointer; outline: none; }
.ds-gfun__body li:hover { background: var(--ds-subtle); }
.ds-gfun__body li[data-shown] { background: var(--ds-subtle-strong); }
.ds-gfun__body li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-gfun__name { width: var(--name); }
.ds-gfun__name, .ds-gfun__nums { flex: none; display: grid; align-content: start; grid-template-columns: minmax(0, 1fr); }
.ds-gfun__name > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-gfun__name > :nth-child(2), .ds-gfun__nums > :nth-child(n + 2) { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-gfun__nums { width: var(--nums); text-align: end; font-variant-numeric: tabular-nums; }
.ds-gfun__nums > :nth-child(n + 2) { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
.ds-gfun__nums i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-gfun__nums span > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-gfun__panel { padding: 12px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-gfun h4 { width: fit-content; max-width: 100%; border-radius: var(--ds-radius-sm); }
.ds-gfun :is(h4, .ds-gfun__more):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-gfun__panel > p { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-gfun__panel > ul { margin-top: 8px; }
.ds-gfun__panel li + li { border-top: 0.5px solid var(--ds-border); }
.ds-gfun__case { display: flex; align-items: center; gap: 12px; min-height: 36px; padding: 6px 0; }
.ds-gfun__text { flex: 1; min-width: 0; }
.ds-gfun__acts { flex: none; display: flex; gap: 6px; }
.ds-gfun__case p { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.ds-gfun__case p + p { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-gfun .ds-gfun__error { margin-bottom: 8px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-gfun__more { all: unset; margin: 4px 0 0 -4px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-gfun__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-gfun .ds-gfun__empty { padding: 24px 16px 36px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-gfun__wait { border-top: 0.5px solid var(--ds-border); }
.ds-gfun__wait > div { display: grid; grid-template-columns: 30% minmax(0, 1fr); gap: 16px; height: 56px; padding: 8px 16px; box-sizing: border-box; }
@container (max-width: 520px) {
  .ds-gfun__body { --name: 84px; --nums: 104px; --gap: 8px; }
  /* The panel says it in full */
  .ds-gfun__body .ds-gfun__name > :first-child { white-space: normal; overflow-wrap: anywhere; hyphens: auto; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
  .ds-gfun__name > :nth-child(2) { display: none; }
  .ds-gfun__case { flex-wrap: wrap; gap: 6px 12px; padding: 8px 0; }
  .ds-gfun__text { flex-basis: 100%; }
}
@media (pointer: coarse) { .ds-gfun__more { padding-block: 8px; } }
`;
