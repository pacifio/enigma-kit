"use client";

import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Announce, ChartError, Chevron, cx, Fold, formatNumber, formatCount, formatPercent, Hidden, linear, plural, Rolling, StatusTag, Style, useAction, useControllable, usePassed, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Experiment Card – an A/B test in two lines that opens into its variants, and lets you pick the winner.
 * Built for this kit from specs/components/experiment-card.md.
 *
 * A bare "+11%" gets the wrong thing shipped. So a change never stands alone here: it comes with the range it may
 * really have and a word for what follows from that, and before there is enough data there is no change to read at
 * all, only what is missing. judge() decides that in one place, for the sentence in the head as for the rows.
 * The statistics are the caller's. This card doesn't compute them, and says so where a range is missing.
 */

export type ExperimentResult = {
  value: number;
  /** The change against the control as shares, lowest and highest: [0.021, 0.217]. From your statistics, usually the 95% interval */
  range?: [number, number];
};
export type ExperimentVariant = {
  id: string;
  /** One or two letters: "A" */
  key: string;
  name: string;
  /** The one the others are measured against. Without any, it is the first */
  control?: boolean;
  /** How many people have seen it */
  people?: number;
  /** By the id of the metric */
  results: Record<string, ExperimentResult | undefined>;
};
export type ExperimentMetric = { id: string; label: string; format?: (n: number) => string; lowerIsBetter?: boolean };

export type ExperimentCardProps = {
  title: string;
  /** In the order of the rows */
  variants: ExperimentVariant[];
  /** With more than one there is a switch */
  metrics: ExperimentMetric[];
  /** People each variant needs before its result counts. Below that it reads "Not enough data yet" */
  needed?: number;
  status?: RunStatus;
  /** Quiet, after the result: "Day 9 of 14" */
  note?: string;
  metric?: string;
  defaultMetric?: string;
  onMetricChange?: (id: string) => void;
  /** Id of the picked variant. Rows can be picked if one of these, or `action`, is given */
  winner?: string | null;
  defaultWinner?: string | null;
  onWinnerChange?: (id: string | null) => void;
  /** What to do with the winner. Return a promise and the button waits for it */
  action?: { label: (v: ExperimentVariant) => string; onClick: (v: ExperimentVariant) => void | Promise<unknown> };
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** false: only a click opens it. Better in a list, where opening moves what is below */
  hover?: boolean;
  /** Rows before the rest folds away */
  max?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/** `early`: too few people · `unsure`: the range includes no change, or there is none · `none`: no number for this metric */
export type Verdict = { kind: "control" | "early" | "none" | "unsure" | "better" | "worse"; lift: number | null; range?: [number, number] };

/** What may be said about each variant, by id */
export function judge(variants: ExperimentVariant[], metric: ExperimentMetric, needed = 0): Map<string, Verdict> {
  const control = variants.find((v) => v.control) ?? variants[0];
  const base = control?.results[metric.id]?.value;
  const few = (v: ExperimentVariant) => needed > 0 && (v.people ?? 0) < needed;
  return new Map(variants.map((v): [string, Verdict] => {
    const r = v.results[metric.id];
    if (v === control) return [v.id, { kind: "control", lift: null }];
    if (!r || !Number.isFinite(r.value)) return [v.id, { kind: "none", lift: null }];
    // Too few people behind the control spoil every comparison with it
    if (few(v) || few(control)) return [v.id, { kind: "early", lift: null }];
    const lift = base ? r.value / base - 1 : null;
    const range = r.range && r.range.every(Number.isFinite) ? ([Math.min(...r.range), Math.max(...r.range)] as [number, number]) : undefined;
    if (lift === null || !range || (range[0] <= 0 && range[1] >= 0)) return [v.id, { kind: "unsure", lift, range }];
    return [v.id, { kind: range[0] > 0 === !metric.lowerIsBetter ? "better" : "worse", lift, range }];
  }));
}

const signed = (share: number) => `${share > 0 ? "+" : share < 0 ? "−" : ""}${formatPercent(Math.abs(share), 1)}`;
const WORD = { better: "better", worse: "worse", unsure: "unclear" };

export function ExperimentCard({
  title, variants, metrics, needed, status = "running", note, metric: metricProp, defaultMetric, onMetricChange, winner: winnerProp, defaultWinner = null, onWinnerChange, action,
  open: openProp, defaultOpen = false, onOpenChange, hover = true, max = 5, loading, error, onRetry, className,
}: ExperimentCardProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLButtonElement>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [metricId, setMetric] = useControllable(metricProp, defaultMetric ?? metrics[0]?.id ?? "", onMetricChange);
  const [winner, setWinner] = useControllable<string | null>(winnerProp, defaultWinner, onWinnerChange);
  const [at, setAt] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [all, setAll] = useState(false);
  const { busy, error: failed, run } = useAction(root, head);

  // Passing over the card on the way to another one doesn't open it. What a click opened, or confirmed, stays open
  const [inside, setInside] = useState(false);
  const byHover = useRef(false);
  const stayed = usePassed(inside && hover ? "in" : null, 50, 50);
  useEffect(() => {
    if (!stayed || open) return;
    byHover.current = true;
    setOpen(true);
  }, [stayed]); // eslint-disable-line react-hooks/exhaustive-deps
  function leave() {
    setInside(false);
    setAt(null);
    if (byHover.current && !root.current?.contains(document.activeElement)) setOpen(false);
  }
  function toggle() {
    if (!folded && byHover.current) byHover.current = false;
    else setOpen(folded);
  }

  const metric = metrics.find((m) => m.id === metricId) ?? metrics[0];
  const verdicts = useMemo(() => (metric ? judge(variants, metric, needed) : new Map<string, Verdict>()), [variants, metric, needed]);
  const write = metric?.format ?? formatCount;
  const control = variants.find((v) => v.control) ?? variants[0];
  const kinds = [...verdicts.values()].map((v) => v.kind);
  const early = kinds.includes("early");
  const good = (v: ExperimentVariant) => (verdicts.get(v.id)?.lift ?? 0) * (metric?.lowerIsBetter ? -1 : 1);
  const best = variants.filter((v) => verdicts.get(v.id)?.kind === "better").sort((a, b) => good(b) - good(a))[0];

  // Few enough to compare: the control, the picked one and the strongest, in the order they came in
  const shown = useMemo(() => {
    if (all || variants.length <= max) return variants;
    const keep = [...new Set([control, ...variants.filter((v) => v.id === winner), ...[...variants].sort((a, b) => good(b) - good(a))])].slice(0, max);
    return variants.filter((v) => keep.includes(v));
  }, [variants, all, max, winner, verdicts]); // eslint-disable-line react-hooks/exhaustive-deps

  const picks = winnerProp !== undefined || !!onWinnerChange || !!action;
  const picked = variants.find((v) => v.id === winner);
  const asked = variants.find((v) => v.id === asking);
  const lift = best && verdicts.get(best.id)!.lift!;
  const result = !variants.length ? (error ? "–" : "No variants yet") : !metric ? "Nothing is measured yet" : variants.length === 1 ? `Only ${control.key} so far, nothing to compare`
    : best ? `${metric.label} ${formatPercent(Math.abs(lift!), 1)} ${lift! > 0 ? "higher" : "lower"} with ${best.key}`
    : early ? "Not enough data yet" : kinds.includes("unsure") ? "No clear difference" : kinds.includes("worse") ? `No variant beats ${control.key}` : "No numbers yet";
  const opens = variants.length > 0 && !!metric;
  const folded = !open || !opens;

  function pick(v: ExperimentVariant) {
    byHover.current = false;
    if (winner === v.id) return setWinner(null);
    // Once per experiment: who has read it and goes on knows what they do
    if (!agreed && (verdicts.get(v.id)?.kind === "early" || (v === control && early))) return setAsking(v.id);
    setAsking(null);
    setWinner(v.id);
  }
  function anyway(v: ExperimentVariant) {
    setAgreed(true);
    setAsking(null);
    setWinner(v.id);
    rows.current.get(v.id)?.focus();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || folded) return;
    e.preventDefault();
    e.stopPropagation();
    if (asked) {
      rows.current.get(asked.id)?.focus();
      return setAsking(null);
    }
    setOpen(false);
    head.current?.focus();
  }

  const ends = [...verdicts.values()].flatMap((v) => (v.range ? [...v.range, v.lift ?? 0] : []));
  const [low, high] = [Math.min(0, ...ends), Math.max(0, ...ends)];
  // A little air at both ends, or the widest range would look cut off
  const x = linear([low - (high - low) * 0.06, high + (high - low) * 0.06], [0, 100]);
  const top = metric ? Math.max(0, ...variants.map((v) => v.results[metric.id]?.value ?? 0)) : 0;
  const first = loading && !variants.length;

  return (
    <Card as="section" ref={root} className={cx("ds-exp", className)} aria-labelledby={`${uid}t`} aria-busy={loading || undefined} data-open={!folded || undefined} onKeyDown={onKeyDown}
      onPointerEnter={(e: PointerEvent) => e.pointerType === "mouse" && setInside(true)} onPointerLeave={leave}>
      <Style name="experiment-card">{css}</Style>
      <h3 className="ds-exp__head">
        <button type="button" ref={head} aria-expanded={opens ? !folded : undefined} aria-controls={opens ? `${uid}b` : undefined} disabled={!opens} onClick={toggle}>
          <span className="ds-exp__title"><span id={`${uid}t`} title={title}>{title}</span><StatusTag status={status} /></span>
          <span className="ds-exp__sum">{first ? <Skeleton line={16} width={180} /> : [result, note].filter(Boolean).join(" · ")}</span>
          {variants.length > 1 && top > 0 && (
            <span className="ds-exp__mini" aria-hidden="true">
              {shown.slice(0, 8).map((v) => <i key={v.id} data-control={v === control || undefined} data-dim={(at !== null ? at !== v.id : early) || undefined} style={{ height: `${Math.max(4, ((v.results[metric.id]?.value ?? 0) / top) * 100)}%` }} />)}
            </span>
          )}
          {opens && <Chevron open={!folded} />}
        </button>
      </h3>
      {error && <div className="ds-exp__error"><ChartError text={error} onRetry={onRetry} /></div>}
      <Fold open={!folded} id={`${uid}b`}>
        {opens && (
          <div className="ds-exp__body">
            <div className="ds-exp__bar">
              {metrics.length > 1 && <SegmentedControl size="sm" aria-label="Metric" options={metrics.map((m) => ({ value: m.id, label: m.label }))} value={metric.id} onChange={setMetric} />}
              {variants.length > 1 && <p>{metrics.length > 1 ? "" : `${metric.label}. `}{early && !ends.length ? `Changes show from ${plural(needed!, "person", "people")} per variant.` : `Change against ${control.key}, with the range it may really have.`}</p>}
            </div>
            <ul aria-label="Variants">
              {shown.map((v) => {
                const verdict = verdicts.get(v.id)!;
                const { kind, lift, range } = verdict;
                const value = v.results[metric.id]?.value;
                const rangeText = range ? `${signed(range[0])} to ${signed(range[1])}` : "Range unknown";
                const short = (v.people ?? 0) < (needed ?? 0);
                const [what, more] = kind === "control" ? ["", ""] : kind === "none" ? ["No numbers yet", ""] : kind === "early" ? ["Not enough data yet", short || control.people === undefined ? `${formatNumber(needed!)} needed` : `Waiting for ${control.key}`]
                  : [`${lift === null ? "–" : signed(lift)}, ${WORD[kind]}`, rangeText];
                const inner = (
                  <>
                    <span className="ds-exp__key">{picked === v ? <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} aria-hidden /> : v.key}</span>
                    <span className="ds-exp__name"><span title={v.name}>{v.name}</span>{kind === "control" && <Badge>Control</Badge>}</span>
                    <span className="ds-exp__people">{v.people === undefined ? "" : plural(v.people, "person", "people")}</span>
                    <span className="ds-exp__range" data-kind={kind} aria-hidden="true">
                      {range && <><i style={{ insetInlineStart: `${x(range[0])}%`, width: `${x(range[1]) - x(range[0])}%` }} />{lift !== null && <b style={{ insetInlineStart: `${x(lift)}%` }} />}</>}
                      {variants.length > 1 && ends.length > 0 && <em style={{ insetInlineStart: `${x(0)}%` }} />}
                    </span>
                    <span className="ds-exp__value">{value === undefined || !Number.isFinite(value) ? "–" : <><span aria-hidden="true"><Rolling value={value} format={write} duration={320} /></span><Hidden>{write(value)}</Hidden></>}</span>
                    <span className="ds-exp__lift" data-kind={kind}><span>{what}</span>{more && <span>{more}</span>}</span>
                  </>
                );
                const look = { "data-at": at === v.id || undefined, onPointerEnter: () => setAt(v.id) };
                return (
                  <li key={v.id}>
                    {picks ? (
                      <button type="button" className="ds-exp__row" {...look} ref={(el) => void (el ? rows.current.set(v.id, el) : rows.current.delete(v.id))} aria-pressed={picked === v} onClick={() => pick(v)} onFocus={() => setAt(v.id)} onBlur={() => setAt(null)}>{inner}</button>
                    ) : <div className="ds-exp__row" {...look}>{inner}</div>}
                  </li>
                );
              })}
            </ul>
            {variants.length > max && <Button size="sm" variant="ghost" className="ds-exp__more" onClick={() => setAll(!all)}>{all ? "Show fewer" : plural(variants.length - shown.length, "more variant")}</Button>}
            {picks && (
              <footer>
                {asked ? (
                  <>
                    <p role="alert">{asked === control ? "Too few people have seen this test yet." : `Only ${plural(asked.people ?? 0, "person has", "people have")} seen ${asked.key}${needed ? `, ${formatNumber(needed)} are needed` : ""}.`} The result can still turn around.</p>
                    <Button size="sm" variant="secondary" onClick={() => { rows.current.get(asked.id)?.focus(); setAsking(null); }}>Wait for more</Button>
                    <Button size="sm" variant="secondary" onClick={() => anyway(asked)}>Pick {asked.key} anyway</Button>
                  </>
                ) : (
                  <>
                    <p title={picked?.name}>{failed ? <span className="ds-exp__failed" role="alert">{failed.text}</span> : picked ? `Winner: ${picked.name}` : "Pick a winner"}</p>
                    {picked && action && <Button size="sm" loading={busy === "act"} onClick={() => run("act", () => action.onClick(picked))}>{action.label(picked)}</Button>}
                  </>
                )}
              </footer>
            )}
          </div>
        )}
      </Fold>
      <Announce>{loading ? "" : `${title}: ${result}`}</Announce>
    </Card>
  );
}

const css = `
.ds-exp.ds-exp { container-type: inline-size; gap: 0; padding: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-exp p { margin: 0; }
.ds-exp__head { margin: 0; font: inherit; }
.ds-exp__head > button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) auto 12px; column-gap: 12px; align-items: center; width: 100%; min-height: 64px; padding: 12px 16px; border-radius: var(--ds-radius-lg); cursor: pointer; }
.ds-exp__head > button:disabled { cursor: default; }
.ds-exp :is(.ds-exp__head > button, .ds-exp__row):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-exp__title { grid-column: 1; display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 500; }
.ds-exp__title > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-exp__sum { grid-column: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-exp__mini { grid-column: 2; grid-row: 1 / 3; display: flex; align-items: flex-end; gap: 3px; height: 28px; }
.ds-exp__mini i { width: 8px; border-radius: 2px; background: var(--ds-blue); transition: height var(--ds-dur-4) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-exp__mini i[data-control] { background: var(--ds-slate); }
.ds-exp__mini i[data-dim] { opacity: 0.3; }
.ds-exp__head svg { grid-column: 3; grid-row: 1 / 3; color: var(--ds-muted); }
.ds-exp__error { padding: 0 16px 12px; }
.ds-exp__body { padding: 0 8px 8px; }
.ds-exp__bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; padding: 8px 8px 8px; border-top: 0.5px solid var(--ds-border); }
.ds-exp__bar p { font-size: 12px; line-height: 16px; color: var(--ds-muted); text-wrap: balance; }
.ds-exp ul { list-style: none; margin: 0; padding: 0; }
.ds-exp__row { all: unset; box-sizing: border-box; display: grid; grid-template: "key name range value lift" 20px "key people range value lift" 16px / 20px minmax(0, 1.3fr) minmax(72px, 1fr) auto 136px; align-items: center; align-content: center; column-gap: 12px; width: 100%; min-height: 48px; padding: 6px 8px; border-radius: var(--ds-radius); }
button.ds-exp__row { cursor: pointer; }
.ds-exp__row[data-at] { background: var(--ds-subtle); }
.ds-exp__row[aria-pressed="true"] { background: var(--ds-subtle-strong); }
.ds-exp__key { grid-area: key; display: grid; place-items: center; height: 20px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); font-size: 11px; line-height: 16px; font-weight: 500; overflow: hidden; }
.ds-exp__row[aria-pressed="true"] .ds-exp__key { color: var(--ds-on-primary); background: var(--ds-primary); }
.ds-exp__row[aria-pressed="true"] .ds-exp__key svg { animation: ds-exp-pop var(--ds-dur-3) var(--ds-spring); }
@keyframes ds-exp-pop { from { transform: scale(0.6); opacity: 0; } }
.ds-exp__name { grid-area: name; display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 500; }
.ds-exp__name > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-exp__people { grid-area: people; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-exp__value { grid-area: value; min-width: 56px; text-align: end; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-exp__range { grid-area: range; position: relative; height: 24px; --tone: var(--ds-slate); }
.ds-exp__range[data-kind="better"] { --tone: var(--ds-green); }
.ds-exp__range[data-kind="worse"] { --tone: var(--ds-red); }
.ds-exp__range :is(i, b, em) { position: absolute; transition: inset-inline-start var(--ds-dur-4) var(--ds-ease), width var(--ds-dur-4) var(--ds-ease); }
.ds-exp__range i { top: 10px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--tone) 45%, var(--ds-surface)); }
.ds-exp__range b { top: 8px; width: 8px; height: 8px; margin-inline-start: -4px; border-radius: 50%; background: var(--tone); }
.ds-exp__range em { inset-block: 0; border-inline-start: 1px dashed var(--ds-border-strong); }
.ds-exp__lift { grid-area: lift; display: grid; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-exp__lift[data-kind="better"] > :first-child { color: var(--ds-success); }
.ds-exp__lift[data-kind="worse"] > :first-child { color: var(--ds-danger); }
.ds-exp__lift:is([data-kind="early"], [data-kind="none"], [data-kind="unsure"]) > :first-child, .ds-exp__lift > :last-child:not(:first-child) { color: var(--ds-muted); }
.ds-exp__lift > :last-child:not(:first-child) { font-size: 12px; line-height: 16px; }
.ds-exp .ds-exp__more { margin: 4px 0 0 2px; }
.ds-exp footer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; margin-top: 4px; padding: 8px 8px 0; border-top: 0.5px solid var(--ds-border); }
.ds-exp footer p { flex: 1 1 180px; min-width: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-exp__failed { color: var(--ds-danger); }
@container (max-width: 560px) {
  .ds-exp__row { grid-template: "key name value" 20px "key lift lift" auto "key people people" auto / 20px minmax(0, 1fr) auto; min-height: 0; padding-block: 8px; align-items: start; }
  .ds-exp__range { display: none; }
  .ds-exp__lift { display: flex; flex-wrap: wrap; gap: 0 8px; }
  .ds-exp__lift > * { font-size: 12px; line-height: 16px; }
  .ds-exp__sum { white-space: normal; }
}
@media (prefers-reduced-motion: reduce) { .ds-exp :is(i, b, em, svg) { transition: none; animation: none; } }
`;
