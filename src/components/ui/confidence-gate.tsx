"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChartError, cx, formatCount, formatPercent, Hidden, linear, Rolling, Style, useControllable, useDrag, useRoving, useSize } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Confidence Gate – where to draw the line between what an agent decides on its own and what a person checks.
 * Built for this kit from specs/components/confidence-gate.md.
 *
 * Every square is a real decision, standing over the score the model gave it. The numbers on top are not kept anywhere:
 * they are counted again from the squares for each place of the line, so dragging it answers "what would this have cost
 * us". A share of wrong ones only counts decisions somebody checked. The line itself is only shown and set here –
 * whoever routes the decisions has to use it.
 */

export type GateDecision = {
  id: string;
  /** How sure the model was, 0 to 1 */
  score: number;
  /** Known afterwards. Leave it out while nobody has checked */
  correct?: boolean;
  /** What it was about */
  title?: string;
  /** What the model answered: "refund" */
  output?: string;
};
export type GateSide = {
  count: number;
  /** Known to be wrong */
  wrong: number;
  /** With a known outcome. The share of wrong ones is out of these */
  checked: number;
};

export type ConfidenceGateProps = {
  title?: string;
  /** Oldest first, all of one kind of question. The latest `max` are drawn and counted */
  decisions: GateDecision[];
  /** At or above it the agent decides alone. Whole hundredths */
  threshold?: number;
  defaultThreshold?: number;
  onThresholdChange?: (threshold: number) => void;
  /** Over the two counts */
  reviewLabel?: string;
  autoLabel?: string;
  max?: number;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with decisions it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

/** Down, so that a square at 0.849 never stands on the wrong side of a line at 0.85 */
const hundredth = (score: number) => Math.floor(Math.min(1, Math.max(0, score)) * 100 + 1e-9);
const snap = (threshold: number) => Math.round(Math.min(1, Math.max(0, threshold)) * 100);

/** What a line at this place does with these decisions */
export function tallyGate(decisions: GateDecision[], threshold: number): { auto: GateSide; review: GateSide } {
  const sides = { auto: { count: 0, wrong: 0, checked: 0 }, review: { count: 0, wrong: 0, checked: 0 } };
  for (const d of decisions) {
    if (!Number.isFinite(d.score)) continue;
    const side = sides[hundredth(d.score) >= snap(threshold) ? "auto" : "review"];
    side.count++;
    if (d.correct !== undefined) side.checked++;
    if (d.correct === false) side.wrong++;
  }
  return sides;
}

/** In a stack the wrong ones lie at the bottom, where they are easy to compare, and the unchecked on top */
const order = (d: GateDecision) => (d.correct === undefined ? 2 : d.correct ? 1 : 0);
/** Squares of one score before the rest becomes "+12" */
const TALL = 80;
const PILL = 44;
const fixed = (h: number) => (h / 100).toFixed(2);

export function ConfidenceGate({
  title = "Confidence gate", decisions, threshold: thresholdProp, defaultThreshold = 0.85, onThresholdChange, reviewLabel = "A person checks", autoLabel = "Runs on its own", max = 200, action,
  loading, error, onRetry, emptyText = "No decisions yet. Each one lands here as a square.", className,
}: ConfidenceGateProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [threshold, setThreshold] = useControllable(thresholdProp, defaultThreshold, onThresholdChange);
  const [at, setAt] = useState<string | null>(null);
  const before = useRef({ threshold, line: 0 });

  const { list, columns, lowest, tallest } = useMemo(() => {
    const list = decisions.filter((d) => Number.isFinite(d.score)).slice(-max).sort((a, b) => hundredth(a.score) - hundredth(b.score) || order(a) - order(b));
    const columns = new Map<number, GateDecision[]>();
    for (const d of list) columns.set(hundredth(d.score), [...(columns.get(hundredth(d.score)) ?? []), d]);
    return { list, columns, lowest: list.length ? Math.min(50, Math.floor(hundredth(list[0].score) / 10) * 10) : 50, tallest: Math.max(0, ...[...columns.values()].map((c) => c.length)) };
  }, [decisions, max]);
  const line = Math.max(lowest, snap(threshold));
  const { auto, review } = useMemo(() => tallyGate(list, line / 100), [list, line]);
  const drawn = useMemo(() => [...columns].sort((a, b) => a[0] - b[0]).flatMap(([h, c]) => c.slice(0, TALL).map((d, row) => ({ d, h, row }))), [columns]);
  const keys = useRoving(drawn.length, { orientation: "both" });

  const cols = 100 - lowest + 1;
  const colWidth = width / cols;
  // Low stacks get big squares, one tall stack makes all of them smaller, and from 4px on the field grows instead. Whole
  // pixels, or some squares come out wider than others
  const pitch = Math.max(4, Math.floor(Math.min(14, colWidth, 176 / Math.max(1, tallest))));
  const size = pitch - (pitch > 7 ? 2 : 1);
  const over = tallest > TALL;
  const field = Math.max(72, Math.min(tallest, TALL) * pitch + (over ? 16 : 4));
  const x = linear([lowest, 101], [0, width]);
  const lineX = x(line);

  const move = (h: number) => { const next = Math.min(100, Math.max(lowest, h)); if (next !== line) setThreshold(next / 100); };
  const { dragging, handle } = useDrag({
    threshold: 2,
    onStart: () => { before.current = { threshold, line }; },
    // By how far, not to where: the line doesn't jump when you grab the edge of its label
    onMove: (s) => move(before.current.line + Math.round(s.dx / colWidth)),
    onEnd: (_, cancelled) => cancelled && setThreshold(before.current.threshold),
  });
  function onKeyDown(e: KeyboardEvent) {
    const by = e.shiftKey ? 10 : 1;
    const to = { ArrowRight: line + by, ArrowUp: line + by, ArrowLeft: line - by, ArrowDown: line - by, PageUp: line + 10, PageDown: line - 10, Home: lowest, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(to);
  }

  // Rounded on their own, 31.5 and 68.5 would add up to 101
  const alone = Math.round((auto.count / list.length) * 100);
  const shares = alone > 0 && alone < 100 ? [`${100 - alone}%`, `${alone}%`] : [formatPercent(review.count / list.length), formatPercent(auto.count / list.length)];
  const empty = !list.length;
  const first = loading && empty;
  const say = (d: GateDecision) => [`${fixed(hundredth(d.score))}, ${(hundredth(d.score) >= line ? autoLabel : reviewLabel).toLowerCase()}`, d.correct === undefined ? "not checked yet" : d.correct ? "right" : "wrong"].join(", ");
  const what = (d: GateDecision) => [d.title, d.output].filter(Boolean).join(" → ") || "Decision";
  const picked = at === null ? undefined : list.find((d) => d.id === at);
  const open = list.length - auto.checked - review.checked;

  return (
    <Card as="section" className={cx("ds-gate", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="confidence-gate">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {decisions.length > max && <Badge>Latest {formatCount(max)} of {formatCount(decisions.length)}</Badge>}
        {action}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {error && empty ? null : first ? <Skeleton height={236} /> : empty ? <p className="ds-gate__empty">{emptyText}</p> : (
        <div className="ds-gate__body">
          <dl>
            <Side label={reviewLabel} side={review} share={shares[0]} kind="review" word="caught" />
            <Side label={autoLabel} side={auto} share={shares[1]} kind="auto" word="let through" />
          </dl>
          <div className="ds-gate__plot" ref={box} style={{ height: 28 + field + 20 }} onPointerLeave={() => setAt(null)}>
            {width > 0 && (
              <>
                <div className="ds-gate__field" role="group" aria-label={`${formatCount(list.length)} decisions by score`} style={{ height: field, "--size": `${size}px`, "--ring": size < 5 ? "1px" : "1.5px" } as CSSProperties}>
                  {drawn.map(({ d, h, row }, i) => (
                    <i
                      key={d.id} {...keys.item(i)} role="img" aria-label={`${what(d)}: ${say(d)}`} data-side={h >= line ? "auto" : "review"} data-out={d.correct === undefined ? "open" : d.correct ? undefined : "wrong"} data-at={at === d.id || undefined}
                      style={{ left: Math.round(x(h) + (colWidth - size) / 2), bottom: 2 + row * pitch }}
                      onFocus={() => { keys.item(i).onFocus(); setAt(d.id); }} onBlur={() => setAt(null)} onPointerEnter={() => setAt(d.id)}
                    />
                  ))}
                  {over && [...columns].filter(([, c]) => c.length > TALL).map(([h, c]) => <span key={h} style={{ left: Math.min(width - 16, Math.max(16, x(h) + colWidth / 2)) }}>+{c.length - TALL}</span>)}
                </div>
                {Array.from({ length: (100 - lowest) / 10 + 1 }, (_, i) => lowest + i * 10).map((h, i, all) => (
                  <span key={h} className="ds-gate__tick" aria-hidden="true" style={i === 0 ? { left: 0 } : i === all.length - 1 ? { right: 0 } : { left: x(h) + colWidth / 2, transform: "translateX(-50%)" }}>{(h / 100).toFixed(1)}</span>
                ))}
                <div
                  className="ds-gate__line" role="slider" tabIndex={0} aria-label="Threshold" aria-valuemin={lowest / 100} aria-valuemax={1} aria-valuenow={line / 100}
                  aria-valuetext={`${fixed(line)}: ${auto.count} of ${list.length} run on their own, ${auto.wrong} wrong let through`}
                  data-dragging={dragging || undefined} onKeyDown={onKeyDown} {...handle} style={{ ...handle.style, left: lineX, height: 28 + field }}
                >
                  <span style={{ left: Math.min(width - PILL, Math.max(0, lineX - PILL / 2)) - lineX }}>{fixed(line)}</span>
                </div>
              </>
            )}
          </div>
          {/* Turns into the reading of the square you are on, so that nothing below it moves */}
          <p className="ds-gate__read" aria-hidden={picked ? true : undefined}>
            {picked ? <><b title={what(picked)}>{what(picked)}</b><span>{say(picked)}</span></> : (
              <>
                <span><i data-side="auto" data-out="wrong" />Wrong</span>
                {open > 0 && <span><i data-side="auto" data-out="open" />{formatCount(open)} not checked yet</span>}
              </>
            )}
          </p>
        </div>
      )}
    </Card>
  );
}

function Side({ label, side, share, kind, word }: { label: string; side: GateSide; share: string; kind: "auto" | "review"; word: string }) {
  return (
    <div data-kind={kind}>
      <dt title={label}><i data-side={kind} />{label}</dt>
      <dd>
        <strong aria-hidden="true"><Rolling value={side.count} format={(n) => formatCount(Math.round(n))} /></strong><Hidden>{formatCount(side.count)}</Hidden> {share}
      </dd>
      <dd>
        <b>{formatCount(side.wrong)}</b> wrong<span className="ds-gate__ones"> {side.wrong === 1 ? "one" : "ones"}</span> {word}
        <small>{side.checked ? `${formatPercent(side.wrong / side.checked, 1)} of ${side.checked === side.count ? "them" : `${formatCount(side.checked)} checked`}` : side.count ? "None checked yet" : "Nothing on this side"}</small>
      </dd>
    </div>
  );
}

const css = `
.ds-gate.ds-gate { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-gate header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 24px; }
.ds-gate h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-gate header + :not(.ds-gate__empty) { margin-top: 10px; }
.ds-gate p, .ds-gate dl, .ds-gate dd { margin: 0; }
.ds-gate .ds-gate__empty { display: grid; place-items: center; min-height: 246px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-gate__body { transition: opacity var(--ds-dur-2) ease; }
.ds-gate[aria-busy] .ds-gate__body { opacity: 0.5; }
/* In the order of the chart: what the line sends to the left stands on the left */
.ds-gate dl { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 0 0 20px; direction: ltr; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gate dl > div { position: relative; min-width: 0; }
.ds-gate dl > div[data-kind="auto"] { text-align: right; }
.ds-gate dt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; }
.ds-gate dt i { display: inline-block; margin-inline-end: 6px; }
.ds-gate dd strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-gate dd b { font-weight: 500; color: var(--ds-ink); }
.ds-gate dd small { display: block; font-size: 12px; line-height: 16px; }
.ds-gate__plot { position: relative; direction: ltr; }
.ds-gate__field { position: absolute; inset: 28px 0 auto; border-bottom: 1px solid var(--ds-border-strong); }
.ds-gate__field > span { position: absolute; top: 0; transform: translateX(-50%); font-size: 11px; line-height: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gate i { --fill: var(--ds-slate); box-sizing: border-box; width: 8px; height: 8px; border-radius: 1.5px; background: var(--fill); font-style: normal; }
.ds-gate i[data-side="auto"] { --fill: var(--ds-accent); }
.ds-gate i[data-out="open"] { background: color-mix(in srgb, var(--fill) 45%, var(--ds-surface)); }
/* Hollow and round, so that it also stands out without its color */
.ds-gate i[data-out="wrong"][data-side] { border: var(--ring, 1.5px) solid var(--ds-red); border-radius: 50%; background: var(--ds-surface); }
.ds-gate__field > i { position: absolute; width: var(--size); height: var(--size); border-radius: min(1.5px, calc(var(--size) / 5)); transition: background-color var(--ds-dur-2) ease; outline: none; }
.ds-gate__field > i[data-at] { box-shadow: 0 0 0 1px var(--ds-surface), 0 0 0 2.5px var(--ds-ink); z-index: 1; }
.ds-gate__field > i:focus-visible { box-shadow: 0 0 0 1px var(--ds-surface), 0 0 0 3px var(--ds-focus); }
.ds-gate__tick { position: absolute; bottom: 0; font-size: 11px; line-height: 14px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
/* The line is one pixel, what you grab is twelve. It only takes the pointer above the squares, or they couldn't be read */
.ds-gate__line { position: absolute; top: 0; z-index: 2; width: 0; outline: none; cursor: ew-resize; pointer-events: none; }
.ds-gate__line::before { content: ""; position: absolute; top: 22px; bottom: 0; left: -1px; width: 2px; border-radius: 1px; background: var(--ds-ink); }
.ds-gate__line > span { position: absolute; top: 0; box-sizing: border-box; width: ${PILL}px; height: 24px; padding: 2px 0; border-radius: var(--ds-radius-sm); text-align: center; font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--ds-on-primary); background: var(--ds-primary); pointer-events: auto; cursor: ew-resize; }
.ds-gate__line > span::after { content: ""; position: absolute; inset: -10px -8px -4px; }
.ds-gate__line:focus-visible > span { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-gate .ds-gate__read { display: flex; gap: 4px 14px; height: 16px; margin-top: 10px; overflow: hidden; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gate__read > span { flex: none; display: flex; align-items: center; gap: 6px; }
.ds-gate__read b { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 500; color: var(--ds-ink); }
@container (max-width: 400px) { .ds-gate__ones { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@media (prefers-reduced-motion: reduce) { .ds-gate__field > i { transition: none; } }
`;
