"use client";

import { useId, useMemo, useRef, type ReactNode } from "react";
import { Announce, cx, formatCount, Hidden, plural, Style, Change, changeWords, keepColors, Rolling } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";
import { TrendChart, type TrendSeries } from "./trend-chart";

/*
 * KPI Chart – one headline number, and the lines that explain it.
 * Built for this kit from specs/components/kpi-chart.md.
 *
 * Every line is drawn by the Trend Chart; this card decides what is worth drawing. A chart of nothing but zeros looks
 * like a broken one, so it becomes a sentence. And with more than six lines nobody can follow any, so the small ones
 * are added up – or left out and said so, where adding makes no sense.
 */

export type KpiChartProps = {
  title: string;
  /** The headline for the whole period. A number rolls and goes through format, a string is shown as it is, null reads "–" */
  value: number | string | null;
  /** Headline, axis and tooltip */
  format?: (n: number) => string;
  axisFormat?: (n: number) => string;
  /** Against the period before, as a share: 0.124 is 12.4% more */
  change?: number | null;
  /** Compared to what: "vs last week" */
  changeLabel?: string;
  lowerIsBetter?: boolean;
  /** One per point */
  labels: string[];
  /** One value per label, null where there is none. Without a color, a line gets one by its place: keep the order */
  series: TrendSeries[];
  /** Most lines drawn, without the ones marked `previous` */
  max?: number;
  /** What happens to the lines over `max`: added up, or left out. Rates and percentages can't be added up */
  rest?: "sum" | "hide";
  variant?: "line" | "area";
  /** false lets the axis start near the lowest value, and says so */
  zero?: boolean;
  height?: number;
  /** The highlighted point. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** At the end of the title line: a period switch, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with data it stays, dimmed, until the new one is there */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  footer?: ReactNode;
  className?: string;
};

const size = (s: TrendSeries) => s.values.reduce<number>((a, v) => a + (Number.isFinite(v) ? Math.abs(v!) : 0), 0);

/** The largest lines in the order they came, and how many small ones that leaves. A point is only a gap if no line has it */
export function pickLines(series: TrendSeries[], max = 6, rest: "sum" | "hide" = "sum"): { lines: TrendSeries[]; left: number } {
  const now = series.filter((s) => !s.previous);
  if (now.length <= max) return { lines: series, left: 0 };
  const room = Math.max(1, rest === "sum" ? max - 1 : max);
  const big = new Set([...now].sort((a, b) => size(b) - size(a)).slice(0, room));
  const small = now.filter((s) => !big.has(s));
  const lines = series.filter((s) => s.previous || big.has(s));
  if (rest === "hide") return { lines, left: small.length };
  const values = Array.from({ length: Math.max(...small.map((s) => s.values.length)) }, (_, i) => {
    const known = small.map((s) => s.values[i]).filter((v): v is number => Number.isFinite(v));
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  });
  return { lines: [...lines, { label: `${small.length} more`, values, color: "var(--ds-slate)" }], left: small.length };
}

export function KpiChart({
  title, value, format = formatCount, axisFormat, change, changeLabel, lowerIsBetter, labels, series, max = 6, rest = "sum", variant = "line", zero, height = 180,
  index, defaultIndex, onIndexChange, action, loading, error, onRetry, emptyText, footer, className,
}: KpiChartProps) {
  const uid = useId();
  const picked = useMemo(() => pickLines(series, max, rest), [series, max, rest]);
  // Which lines are the big ones can change with the period. Then their place says nothing, so the name picks the color
  const colors = useRef(new Map<string, string>());
  const lines = useMemo(() => {
    if (!picked.left) return picked.lines;
    keepColors(colors.current, picked.lines.filter((s) => !s.color && !s.previous).map((s) => s.label));
    return picked.lines.map((s) => ({ ...s, color: s.color ?? colors.current.get(s.label) }));
  }, [picked]);

  const known = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const flat = known.length > 0 && known.every((v) => v === 0);
  const first = loading && !known.length;
  const amount = typeof value === "number" && Number.isFinite(value) ? value : null;
  const text = amount !== null ? format(amount) : typeof value === "string" && value ? value : null;
  const spoken = [text ?? "No value", [changeWords(change), changeWords(change) && changeLabel].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <Card as="section" className={cx("ds-kpi", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="kpi-chart">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {action}
      </header>
      <div className="ds-kpi__sum">
        {!first && <Hidden>{spoken}</Hidden>}
        <strong aria-hidden="true">{first ? <Skeleton line width={104} height={18} /> : amount !== null ? <Rolling value={amount} format={format} /> : text ?? "–"}</strong>
        {!first && changeWords(change) && <span className="ds-kpi__change" aria-hidden="true"><Change value={change} lowerIsBetter={lowerIsBetter} />{changeLabel && <span title={changeLabel}>{changeLabel}</span>}</span>}
      </div>
      {error && <div className="ds-kpi__error" role="alert"><p>{error}</p>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}</div>}
      {error && !known.length ? null : (
        <div className="ds-kpi__plot">
          {flat ? <p style={{ minHeight: height }}>{format(0)} the whole time{labels.length > 1 && `, ${labels[0]} to ${labels[labels.length - 1]}`}</p> : (
            <TrendChart
              label={title} labels={labels} series={lines} variant={variant} format={format} axisFormat={axisFormat} zero={zero} height={height} loading={first} emptyText={emptyText}
              index={index} defaultIndex={defaultIndex} onIndexChange={onIndexChange}
            />
          )}
        </div>
      )}
      {picked.left > 0 && rest === "hide" && <p className="ds-kpi__left">{plural(picked.left, "smaller line")} left out</p>}
      {footer && <footer>{footer}</footer>}
      <Announce>{loading ? "" : `${title}: ${spoken}`}</Announce>
    </Card>
  );
}

const css = `
.ds-kpi.ds-kpi { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-kpi header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-kpi h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-kpi__sum { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; min-height: 28px; margin: 6px 0 16px; }
.ds-kpi__sum strong { flex: none; max-width: 100%; font-size: 20px; line-height: 28px; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-kpi__change { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-kpi__change > span:last-child:not(.ui-bdgc) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-kpi__plot, .ds-kpi__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-kpi[aria-busy] :is(.ds-kpi__plot, .ds-kpi__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-kpi p { margin: 0; }
.ds-kpi__plot > p { display: grid; place-items: center; box-sizing: border-box; padding: 16px; border-radius: var(--ds-radius); background: var(--ds-subtle); color: var(--ds-muted); text-align: center; text-wrap: balance; }
.ds-kpi__left { padding-top: 8px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-kpi__error { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-kpi__error + .ds-kpi__plot { margin-top: 12px; }
.ds-kpi__error p { flex: 1 1 140px; min-width: 0; }
.ds-kpi > footer { margin-top: 12px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
`;
