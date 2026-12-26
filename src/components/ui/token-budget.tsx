"use client";

import { useId, useMemo, useRef, type ReactNode } from "react";
import { Announce, cx, formatCount, keepColors, plural, Rolling, Style, ChartTip, ChartError, BarPlot, type PlotBar } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Token Budget – what an agent's latest runs took, against the limit each of them has.
 * Built for this kit from specs/components/token-budget.md.
 *
 * The average alone hides the runs that got out of hand, so every run is a bar, and only the part of it above the
 * limit is red: a clip at the line cuts it there, in every bar and also while the scale moves. One run that took ten
 * times the usual would flatten all others, so such a bar is cut at the top, with a break and its number.
 *
 * BarPlot, ChartTip and ChartError below are shared: Latency Range, Breakdown Chart and Agent Incident Card use them.
 */

export type BudgetRun = {
  /** Stays the same while the run is shown, so its bar can move over when a new one comes in */
  id: string;
  /** "Run 482" */
  label: string;
  /** null or left out is not known yet: a gap, not a zero */
  tokens?: number | null;
  model?: string;
};

export type TokenBudgetProps = {
  title?: string;
  /** Oldest first. Only the latest `max` are drawn, and counted */
  runs: BudgetRun[];
  /** Tokens one run should stay under */
  limit?: number;
  /** Names and colors for the ids in `runs`. Without it, the id is the name and picks the color */
  models?: { id: string; name: string; color?: string }[];
  max?: number;
  format?: (n: number) => string;
  height?: number;
  /** The highlighted run, counted among the ones drawn. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with runs it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

const GRAY = "var(--ds-slate)";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Average, how many went over, and how many are known – all from the same runs, so the numbers fit the picture */
export function budgetOf(runs: BudgetRun[], limit?: number): { average: number | null; over: number; known: number } {
  const known = runs.map((r) => r.tokens).filter(isNumber);
  return { known: known.length, average: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null, over: limit === undefined ? 0 : known.filter((t) => t > limit).length };
}

export function TokenBudget({
  title = "Tokens per run", runs, limit, models, max = 40, format = formatCount, height = 160, index, defaultIndex, onIndexChange, action, loading, error, onRetry,
  emptyText = "No runs yet. Each one shows up here when it ends.", className,
}: TokenBudgetProps) {
  const uid = useId();
  const shown = useMemo(() => runs.slice(-Math.max(1, max)), [runs, max]);
  const { average, over, known } = budgetOf(shown, limit);
  const first = loading && !shown.length;

  const colors = useRef(new Map<string, string>());
  const { legend, bars } = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of shown) if (r.model && isNumber(r.tokens)) count.set(r.model, (count.get(r.model) ?? 0) + 1);
    // Seven colors are as many as anybody can tell apart; with more models, the rarest share the gray
    const ids = [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!);
    const named = ids.length > 6 ? ids.slice(0, 5) : ids;
    const known = (id?: string) => models?.find((m) => m.id === id);
    keepColors(colors.current, named.filter((id) => !known(id)?.color));
    const colorOf = (id?: string) => (id && named.includes(id) ? known(id)?.color ?? colors.current.get(id)! : GRAY);
    return {
      legend: [
        ...[...(models ?? []).map((m) => m.id).filter((id) => named.includes(id)), ...named.filter((id) => !known(id))].map((id) => ({ id, name: known(id)?.name ?? id, color: colorOf(id) })),
        ...(named.length < ids.length ? [{ id: "\u0000more", name: `${ids.length - named.length} more`, color: GRAY }] : []),
      ],
      bars: shown.map((r): PlotBar => !isNumber(r.tokens) ? { id: r.id, label: r.label, parts: [], rows: [{ label: "Tokens not known yet", value: "" }] } : {
        id: r.id, label: r.label, parts: [{ id: "run", from: 0, to: r.tokens, color: colorOf(r.model) }],
        rows: [
          { label: known(r.model)?.name ?? r.model ?? "Tokens", value: format(r.tokens), color: colorOf(r.model) },
          ...(limit !== undefined && r.tokens > limit ? [{ label: "Over limit", value: format(r.tokens - limit), color: "var(--ds-red)" }] : []),
        ],
      }),
    };
  }, [shown, models, limit, format]);

  const verdict = limit === undefined || !known ? "" : `${over} of ${shown.length < runs.length ? `the latest ${plural(known, "run")}` : plural(known, "run")} over the limit`;
  return (
    <Card as="section" className={cx("ds-tbg", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="token-budget">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {action}
      </header>
      <div className="ds-tbg__sum">
        <span><strong>{first ? <Skeleton line width={88} height={18} /> : average === null ? "–" : <Rolling value={average} format={format} />}</strong>{average !== null && " on average"}</span>
        {verdict && <Badge tone={over ? "danger" : "neutral"}>{verdict}</Badge>}
      </div>
      <ChartError text={error} onRetry={onRetry} />
      {error && !shown.length ? null : (
        <div className="ds-tbg__body">
          {first ? <Skeleton height={height} /> : <BarPlot label={title} bars={bars} limit={limit === undefined ? undefined : { value: limit, label: "Limit" }} format={format} height={height} cut index={index} defaultIndex={defaultIndex} onIndexChange={onIndexChange} emptyText={emptyText} />}
          {legend.length > 0 && <ul aria-label="Models">{legend.map((m) => <li key={m.id}><i style={{ background: m.color }} /><span title={m.name}>{m.name}</span></li>)}</ul>}
        </div>
      )}
      {/* Without the average: it changes with every run */}
      <Announce>{loading ? "" : verdict}</Announce>
    </Card>
  );
}

const css = `
.ds-tbg.ds-tbg { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-tbg header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-tbg h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-tbg__sum { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 28px; margin: 6px 0 16px; color: var(--ds-muted); }
.ds-tbg__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-tbg__body, .ds-tbg__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-tbg[aria-busy] :is(.ds-tbg__body, .ds-tbg__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-tbg ul { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; margin: 10px 0 0; padding: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-tbg li { display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
.ds-tbg li i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-tbg li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
