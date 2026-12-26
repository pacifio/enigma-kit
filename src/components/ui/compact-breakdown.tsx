"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { allot, Announce, Chevron, cx, Fold, formatCount, Hidden, Style, useControllable, useGlide, useRoving, Change, changeWords, keepColors, Rolling } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Compact Breakdown – one total and what it is made of, in a small card.
 * Built for this kit from specs/components/compact-breakdown.md.
 *
 * Rows are ranked, the bar is not: a part keeps its color and its place in the bar for as long as the card lives, so
 * a new period only changes widths and the eye can follow. The shares are handed out by allot(), because rounding
 * each one alone gives 99 or 101.
 */

export type BreakdownItem = {
  /** Same id across periods – that is what lets a row move instead of being replaced. Defaults to the label */
  id?: string;
  label: string;
  /** Raw and unrounded. A part of a total can't be negative; below zero counts as zero */
  value: number;
  /** Leave it out and the id picks one. Give it when the same part shows up in other cards too */
  color?: string;
};

export type CompactBreakdownProps = {
  title: string;
  /** The parts of the shown period, in any order */
  items: BreakdownItem[];
  /** Two to four options. No switch without them */
  periods?: { id: string; label: string }[];
  period?: string;
  defaultPeriod?: string;
  /** Pass the matching items and change back in */
  onPeriodChange?: (id: string) => void;
  /** Of the total against the period before, as a share: 0.124 is 12.4% more */
  change?: number | null;
  /** Compared to what: "vs the week before". Read out, and shown on hover */
  changeLabel?: string;
  lowerIsBetter?: boolean;
  format?: (n: number) => string;
  /** What the total counts: "tokens" */
  totalLabel?: string;
  /** Most rows shown. With more parts, the small ones share a last row that opens */
  max?: number;
  /** Bars instead of rows; with items it keeps them, dimmed, until the new ones are there */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  /** A last row under a hairline */
  footer?: ReactNode;
  className?: string;
};

type Part = { id: string; label: string; value: number; color?: string; percent: number; rest?: { id: string; label: string; value: number }[] };
const MORE = "\u0000more";

/** Ranks the parts, puts what is over `max` into one, and hands out whole percents that add up to 100 */
export function breakdown(items: BreakdownItem[], max = 7): { total: number; parts: Part[] } {
  const all = items.map((i) => ({ ...i, id: i.id ?? i.label, value: Number.isFinite(i.value) ? Math.max(0, i.value) : 0 })).sort((a, b) => b.value - a.value);
  const total = all.reduce((s, i) => s + i.value, 0);
  const room = Math.max(2, max);
  const rest = all.length > room ? all.slice(room - 1) : [];
  const parts = [...all.slice(0, all.length - rest.length), ...(rest.length ? [{ id: MORE, label: `${rest.length} more`, value: rest.reduce((s, i) => s + i.value, 0), color: "var(--ds-slate)", rest }] : [])];
  const percents = allot(parts.map((p) => p.value), 100);
  return { total, parts: parts.map((p, i) => ({ ...p, percent: percents[i] })) };
}

export function CompactBreakdown({
  title, items, periods, period: periodProp, defaultPeriod, onPeriodChange, change, changeLabel, lowerIsBetter, format = formatCount, totalLabel = "Total", max = 7,
  loading, error, onRetry, emptyText = "No data for this period", footer, className,
}: CompactBreakdownProps) {
  const uid = useId();
  const [period, setPeriod] = useControllable(periodProp, defaultPeriod ?? periods?.[0]?.id ?? "", onPeriodChange);
  const [at, setAt] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { total, parts } = useMemo(() => breakdown(items, max), [items, max]);

  // Both only ever grow, so a second render of the same data changes nothing
  const colors = useRef(new Map<string, string>());
  const places = useRef<string[]>([]);
  keepColors(colors.current, parts.filter((p) => !p.color).map((p) => p.id));
  for (const p of parts) if (p.id !== MORE && !places.current.includes(p.id)) places.current.push(p.id);
  const colorOf = (p: Part | undefined, id: string) => p?.color ?? colors.current.get(id);

  const list = useRef<HTMLUListElement>(null);
  useGlide(list);
  const keys = useRoving(parts.length);
  const lit = parts.find((p) => p.id === at);
  const first = loading && !items.length;
  const moved = changeWords(change);
  const spoken = `${format(total)} ${totalLabel}${moved && `, ${moved}${changeLabel ? ` ${changeLabel}` : ""}`}`;
  const shown = periods?.find((p) => p.id === period)?.label;

  return (
    <Card as="section" className={cx("ds-brk", className)} aria-labelledby={uid} aria-busy={loading || undefined} data-lit={lit ? "" : undefined} onPointerLeave={() => setAt(null)}>
      <Style name="compact-breakdown">{css}</Style>
      <header>
        <h3 id={uid}>{title}</h3>
        {!!periods && periods.length > 1 && <SegmentedControl size="sm" aria-label={`${title}, period`} options={periods.map((p) => ({ value: p.id, label: p.label }))} value={period} onChange={setPeriod} />}
      </header>
      <div className="ds-brk__sum">
        {items.length > 0 && <Hidden>{spoken}</Hidden>}
        <strong aria-hidden="true">{first ? <Skeleton line width={96} height={18} /> : items.length ? <Rolling value={lit ? lit.value : total} duration={420} format={format} /> : "–"}</strong>
        {!first && items.length > 0 && <span className="ds-brk__of" aria-hidden="true">{lit ? lit.label : totalLabel}</span>}
        {/* The change is the total's. It keeps its place while a part's number is up there */}
        {!first && moved && items.length > 0 && <span className="ds-brk__change" aria-hidden="true" title={changeLabel}><Change value={change} lowerIsBetter={lowerIsBetter} /></span>}
      </div>
      {error && <div className="ds-brk__error" role="alert"><p>{error}</p>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}</div>}
      {first ? (
        <div className="ds-brk__wait"><Skeleton height={8} radius={4} />{[52, 40, 46, 30].map((w) => <Skeleton key={w} line={28} width={`${w}%`} />)}</div>
      ) : !items.length ? !error && <p className="ds-brk__empty">{emptyText}</p> : (
        <div className="ds-brk__body">
          <div className="ds-brk__bar" aria-hidden="true">
            {[...places.current, MORE].map((id) => {
              const p = parts.find((x) => x.id === id);
              // What isn't in this period stays with no width, so that it can shrink away and come back in place
              return <i key={id} data-on={p?.value ? "" : undefined} data-at={id === at || undefined} style={{ flexGrow: total && p ? p.value / total : 0, background: colorOf(p, id) }} onPointerEnter={() => p && setAt(id)} />;
            })}
          </div>
          <ul ref={list} aria-label={title}>
            {parts.map((p, i) => {
              const { ref, ...rove } = keys.item(i);
              const row = {
                ...rove, ref, className: "ds-brk__row",
                onFocus: () => { rove.onFocus(); setAt(p.id); },
                onBlur: () => setAt(null),
              };
              const inside = (
                <>
                  <i style={{ background: colorOf(p, p.id) }} />
                  <span className="ds-brk__name" title={p.label}>{p.label}</span>
                  {p.rest && <Chevron open={open} />}
                  <span className="ds-brk__value" aria-hidden="true"><Rolling value={p.value} duration={420} format={format} /></span>
                  <span className="ds-brk__share" aria-hidden="true"><Rolling value={p.percent} duration={420} format={(n) => `${Math.round(n)}%`} /></span>
                </>
              );
              const name = `${p.label}, ${format(p.value)}, ${p.percent}%`;
              return (
                <li key={p.id} data-glide={p.id} data-at={p.id === at || undefined} onPointerEnter={() => setAt(p.id)}>
                  {p.rest ? <button type="button" {...row} aria-label={name} aria-expanded={open} onClick={() => setOpen(!open)}>{inside}</button> : <div role="group" {...row} aria-label={name}>{inside}</div>}
                  {p.rest && <Fold open={open}><ul className="ds-brk__rest" tabIndex={p.rest.length > 8 ? 0 : undefined} aria-label={p.label}>{p.rest.map((r) => <li key={r.id}><span className="ds-brk__name" title={r.label}>{r.label}</span><span className="ds-brk__value">{format(r.value)}</span></li>)}</ul></Fold>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {footer && <footer>{footer}</footer>}
      <Announce>{loading ? "" : `${title}${shown ? `, ${shown}` : ""}: ${items.length ? spoken : emptyText}`}</Announce>
    </Card>
  );
}

const css = `
.ds-brk.ds-brk { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-brk header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-brk h3 { flex: 1 1 100px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-brk__sum { display: flex; align-items: baseline; gap: 6px; height: 28px; margin: 6px 0 12px; color: var(--ds-muted); }
.ds-brk__sum strong { flex: none; font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-brk__of { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-brk__change { flex: none; align-self: center; margin-inline-start: auto; }
.ds-brk[data-lit] .ds-brk__change { visibility: hidden; }
.ds-brk__body, .ds-brk__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-brk[aria-busy] :is(.ds-brk__body, .ds-brk__sum) { opacity: 0.5; }
.ds-brk__bar { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-brk__bar i { flex: 0 1 0; min-width: 0; transition: flex-grow var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-brk__bar i[data-on] { min-width: 3px; }
/* The gap is a line in the card's color, so that a part without width leaves none */
.ds-brk__bar i[data-on] ~ i[data-on] { box-shadow: inset 2px 0 0 var(--ds-surface); min-width: 5px; }
.ds-brk__bar:dir(rtl) i[data-on] ~ i[data-on] { box-shadow: inset -2px 0 0 var(--ds-surface); }
.ds-brk[data-lit] .ds-brk__bar i:not([data-at]) { opacity: 0.25; }
.ds-brk ul { list-style: none; margin: 0; padding: 0; }
.ds-brk__body > ul { margin: 10px -8px 0; }
.ds-brk__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-brk__row { cursor: pointer; }
.ds-brk__row > i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-brk__row > svg { color: var(--ds-muted); }
.ds-brk li[data-at] > .ds-brk__row { background: var(--ds-subtle); }
.ds-brk__row:focus-visible, .ds-brk__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-brk__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-brk__value { flex: none; margin-inline-start: auto; font-variant-numeric: tabular-nums; }
.ds-brk__share { flex: none; width: 38px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-brk__rest { max-height: 204px; overflow-y: auto; border-radius: var(--ds-radius); }
.ds-brk__rest li { display: flex; align-items: center; gap: 8px; height: 24px; padding-inline: 24px 54px; color: var(--ds-muted); }
.ds-brk p { margin: 0; }
.ds-brk__empty { padding: 16px 0; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-brk__error { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-brk__error + :is(.ds-brk__body, .ds-brk__wait) { margin-top: 12px; }
.ds-brk__error p { flex: 1 1 140px; min-width: 0; }
.ds-brk__wait { display: grid; }
.ds-brk__wait > :first-child { margin-bottom: 10px; }
.ds-brk > footer { margin-top: 10px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
@container (max-width: 220px) { .ds-brk__share { display: none; } .ds-brk__rest li { padding-inline-end: 8px; } }
@media (pointer: coarse) { .ds-brk__row { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-brk__bar i { transition: none; } }
`;
