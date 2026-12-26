"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChartError, cx, formatCount, formatDay, Hidden, keepColors, plural, Rolling, shortDay, Style, useRoving, useSize, everyDay, type Day } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Tool Activity – which tools an agent used, day by day: tools as rows, days as columns, a dot per pair.
 * Built for this kit from specs/components/tool-activity.md.
 *
 * It is a real table. The dots only stand in front of its numbers, so a screen reader walks through the counts with
 * the tool and the day named. All dots share one scale: the same strength is the same number, whichever tool. That
 * scale is a square root in four steps, or one busy day would turn all others pale. A day without a call is a small
 * gray point, a day nobody recorded is empty.
 */

export type ActivityTool = {
  id: string;
  name: string;
  /** Without one, the id picks it and keeps it */
  color?: string;
};
export type ActivityDay = {
  day: Day;
  /** Calls by the id of the tool. A tool that isn't in here had none */
  counts: Record<string, number>;
};

export type ToolActivityProps = {
  title?: string;
  /** One row each, in this order */
  tools: ActivityTool[];
  /** In any order. The last one is today, unless `today` says otherwise. As many of the latest as fit are drawn, all of them count */
  days: ActivityDay[];
  /** The day it is, for days that ended earlier. None of them is called today then */
  today?: Day;
  /** What is counted, for one: "call" */
  unit?: string;
  /** Rows before the quietest tools fold away */
  max?: number;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with days it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

/** 0 for none, then four steps on a square-root scale. One call is never none */
export function stepOf(count: number, busiest: number): 0 | 1 | 2 | 3 | 4 {
  if (!(count > 0)) return 0;
  return Math.min(4, Math.max(1, Math.ceil(4 * Math.sqrt(count / Math.max(count, busiest)) - 1e-9))) as 1 | 2 | 3 | 4;
}

const countOf = (d: ActivityDay | null, id: string) => { const v = d?.counts[id]; return typeof v === "number" && v > 0 && Number.isFinite(v) ? v : 0; };
/** Px. Narrower and the dots would touch. A phone still gets a week */
const CELL = 18;

export function ToolActivity({ title = "Tool activity", tools, days, today: now, unit = "call", max = 8, action, loading, error, onRetry, emptyText = "No calls yet. Each tool the agent uses gets a row here.", className }: ToolActivityProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [at, setAt] = useState<{ tool: string; day: Day } | null>(null);
  const [all, setAll] = useState(false);
  const colors = useRef(new Map<string, string>());
  keepColors(colors.current, tools.filter((t) => !t.color).map((t) => t.id));

  const every = useMemo(() => everyDay(days), [days]);
  const data = useMemo(() => {
    const totals = new Map(tools.map((t) => [t.id, every.reduce((s, d) => s + countOf(d.entry, t.id), 0)]));
    return { totals, sum: [...totals.values()].reduce((a, b) => a + b, 0), busiest: Math.max(0, ...every.flatMap((d) => tools.map((t) => countOf(d.entry, t.id)))) };
  }, [tools, every]);
  const newest = every[every.length - 1];
  const today = now ?? newest?.day;
  const calledLast = tools.reduce((s, t) => s + countOf(newest?.entry ?? null, t.id), 0);

  const rows = useMemo(() => {
    if (all || tools.length <= max) return tools;
    const busy = new Set([...tools].sort((a, b) => data.totals.get(b.id)! - data.totals.get(a.id)!).slice(0, max));
    return tools.filter((t) => busy.has(t));
  }, [tools, all, max, data]);
  const name = width < 480 ? 104 : 148;
  const side = 48;
  const shown = every.slice(-Math.max(1, width ? Math.floor((width - name - side) / CELL) : 14));
  const cols = shown.length;
  const keys = useRoving(rows.length * cols, { columns: cols });

  const empty = !tools.length || !every.length;
  const first = loading && empty;
  // Counted back from the last day. A date needs about 40px
  const step = Math.max(1, Math.ceil(44 / Math.max(CELL, (width - name - side) / Math.max(1, cols))));
  const picked = at && rows.find((t) => t.id === at.tool);
  const lit = picked && shown.find((d) => d.day === at.day);
  const when = (d: Day) => (d === today ? "Today" : shortDay(d));
  const many = (n: number) => `${formatCount(n)} ${n === 1 ? unit : `${unit}s`}`;

  function onKeyDown(e: KeyboardEvent, i: number, own: (e: KeyboardEvent) => void) {
    if (e.key === "Escape" && at) {
      e.preventDefault();
      setAt(null);
    } else if ((e.key === "Home" || e.key === "End") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // The first and the last day of this tool, not the corners of the whole field
      e.preventDefault();
      const start = i - (i % cols);
      keys.focus(e.key === "Home" ? start : start + cols - 1);
    } else own(e);
  }

  return (
    <Card as="section" className={cx("ds-tac", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="tool-activity">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {action}
      </header>
      <p className="ds-tac__sum">
        {first ? <strong><Skeleton line width={168} height={18} /></strong> : empty ? <strong>–</strong> : (
          <>
            <span><strong aria-hidden="true"><Rolling value={calledLast} format={(n) => formatCount(Math.round(n))} /></strong><Hidden>{formatCount(calledLast)}</Hidden> {calledLast === 1 ? unit : `${unit}s`} {newest.day === today ? "today" : `on ${shortDay(newest.day)}`}</span>
            {every.length > 1 && <span><strong>{formatCount(data.sum)}</strong> in {plural(every.length, "day")}</span>}
          </>
        )}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      {error && empty ? null : first ? <Skeleton height={5 * 24 + 20} /> : empty ? <p className="ds-tac__empty">{emptyText}</p> : (
        <div className="ds-tac__body" ref={box} onPointerLeave={() => setAt(null)}>
          <table role="grid" aria-labelledby={uid} style={{ "--name": `${name}px`, "--side": `${side}px` } as CSSProperties}>
            <colgroup><col className="ds-tac__c1" />{shown.map((d) => <col key={d.day} />)}<col className="ds-tac__c2" /></colgroup>
            <thead>
              <tr>
                <th scope="col"><Hidden>Tool</Hidden></th>
                {shown.map(({ day }, i) => <th key={day} scope="col" data-today={day === today || undefined} data-at={day === lit?.day || undefined}><Hidden>{day === today ? "Today" : formatDay(day)}</Hidden>{(cols - 1 - i) % step === 0 && <span aria-hidden="true">{when(day)}</span>}</th>)}
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t, r) => (
                <tr key={t.id} style={{ "--tool": t.color ?? colors.current.get(t.id) } as CSSProperties}>
                  <th scope="row" title={t.name} data-at={t.id === picked?.id || undefined}><i />{t.name}</th>
                  {shown.map(({ day, entry }, c) => {
                    const n = countOf(entry, t.id);
                    const i = r * cols + c;
                    const item = keys.item(i);
                    const here = lit?.day === day && picked?.id === t.id;
                    return (
                      <td
                        key={day} role="gridcell" {...item} data-today={day === today || undefined} data-at={here || undefined} data-dim={(lit && lit.day !== day && picked?.id !== t.id) || undefined}
                        onKeyDown={(e) => onKeyDown(e, i, item.onKeyDown)} onFocus={() => { item.onFocus(); setAt({ tool: t.id, day }); }} onBlur={() => setAt(null)} onPointerEnter={() => setAt({ tool: t.id, day })}
                      >
                        {entry && <i data-step={stepOf(n, data.busiest)} />}<Hidden>{entry ? formatCount(n) : "no data"}</Hidden>
                      </td>
                    );
                  })}
                  <td role="gridcell">{formatCount(data.totals.get(t.id)!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {tools.length > max && <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${plural(tools.length - rows.length, "quieter tool")}`}</Button>}
          {/* Turns into the reading of the dot you are on, so that nothing below it moves */}
          <p className="ds-tac__read">
            {picked && lit ? <span aria-hidden="true"><b>{picked.name}</b> {when(lit.day)}: {lit.entry ? many(countOf(lit.entry, picked.id)) : "no data"}</span> : (
              <>
                <span>{cols < every.length ? `Latest ${cols} of ${every.length} days` : ""}</span>
                <span className="ds-tac__scale" role="img" aria-label={`The stronger a dot, the more ${unit}s, up to ${formatCount(data.busiest)}`}>None <i data-step={0} /> {data.busiest > 1 && <>1 {[1, 2, 3].map((s) => <i key={s} data-step={s} />)}</>}<i data-step={4} /> {formatCount(data.busiest)}</span>
              </>
            )}
          </p>
        </div>
      )}
    </Card>
  );
}

const css = `
.ds-tac.ds-tac { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); --tool: var(--ds-slate); }
.ds-tac header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-tac h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-tac p { margin: 0; }
.ds-tac .ds-tac__sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 20px; min-height: 28px; margin: 6px 0 12px; color: var(--ds-muted); }
.ds-tac__sum > span { position: relative; }
.ds-tac__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-tac__body, .ds-tac__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-tac[aria-busy] :is(.ds-tac__body, .ds-tac__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-tac .ds-tac__empty { display: grid; place-items: center; min-height: 140px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-tac table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
.ds-tac__c1 { width: var(--name); }
.ds-tac__c2 { width: var(--side); }
.ds-tac :is(th, td) { position: relative; box-sizing: border-box; height: 24px; padding: 0; font-weight: 400; }
.ds-tac thead th { height: 20px; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tac thead th > span[aria-hidden] { position: absolute; top: 0; left: 50%; transform: translateX(-50%); white-space: nowrap; }
.ds-tac thead th[data-today] > span[aria-hidden] { color: var(--ds-ink); font-weight: 500; }
.ds-tac :is(td, thead th):last-child { text-align: end; vertical-align: middle; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tac thead th:last-child { vertical-align: top; font-size: 11px; }
.ds-tac tbody th { overflow: hidden; padding-inline-end: 8px; text-align: start; text-overflow: ellipsis; white-space: nowrap; }
.ds-tac tbody th i { display: inline-block; width: 8px; height: 8px; margin-inline-end: 8px; border-radius: 50%; background: var(--tool); }
.ds-tac tbody th[data-at] { font-weight: 500; }
.ds-tac td[data-today] { background: var(--ds-subtle-strong); }
.ds-tac tr:first-child > td[data-today] { border-radius: var(--ds-radius-sm) var(--ds-radius-sm) 0 0; }
.ds-tac tr:last-child > td[data-today] { border-radius: 0 0 var(--ds-radius-sm) var(--ds-radius-sm); }
.ds-tac tr:only-child > td[data-today] { border-radius: var(--ds-radius-sm); }
.ds-tac td { outline: none; }
.ds-tac i[data-step] { display: block; width: 12px; height: 12px; border-radius: 50%; background: var(--dot); transition: background-color var(--ds-dur-4) ease, opacity var(--ds-dur-2) ease; }
.ds-tac td > i { position: absolute; inset: 0; margin: auto; }
.ds-tac i[data-step="0"] { width: 4px; height: 4px; --dot: var(--ds-border-strong); }
.ds-tac i[data-step="1"] { --dot: color-mix(in srgb, var(--tool) 34%, var(--ds-surface)); }
.ds-tac i[data-step="2"] { --dot: color-mix(in srgb, var(--tool) 56%, var(--ds-surface)); }
.ds-tac i[data-step="3"] { --dot: color-mix(in srgb, var(--tool) 78%, var(--ds-surface)); }
.ds-tac i[data-step="4"] { --dot: var(--tool); }
.ds-tac td[data-dim] > i { opacity: 0.3; }
.ds-tac td[data-at]::after { content: ""; position: absolute; inset: 0; width: 18px; height: 18px; margin: auto; border-radius: 50%; box-shadow: 0 0 0 1.5px var(--ds-ink); }
.ds-tac td:focus-visible::after { box-shadow: none; outline: 2px solid var(--ds-focus); }
.ds-tac .ui-buttonc { margin: 4px 0 0 -4px; }
.ds-tac .ds-tac__read { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 16px; margin-top: 10px; overflow: hidden; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tac__read > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-tac__read b { font-weight: 500; color: var(--ds-ink); }
.ds-tac__scale { flex: none; display: flex; align-items: center; gap: 4px; }
.ds-tac__scale i[data-step="0"] { margin-inline-end: 8px; }
@media (prefers-reduced-motion: reduce) { .ds-tac i[data-step] { transition: none; } }
`;
