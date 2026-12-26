"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { allot, Announce, ChartError, ChartTip, cx, formatCost, formatCount, formatPercent, Hidden, keepColors, linear, listed, niceTicks, plural, Rolling, Style, useControllable, useGlide, useRoving, useSize } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Model Usage – what each provider's models were used for in a period: a bar per provider, a part per model.
 * Built for this kit from specs/components/model-usage.md.
 *
 * Tokens, cost and requests are three views of the same bars, so the first unit decides once who stands where, and
 * switching only changes heights. That is also what makes the switch worth it: a model that is small in tokens and
 * large in cost grows in its place. Every number is added up here from the raw values, once.
 */

export type UsageUnit = "tokens" | "cost" | "requests";
/** Cost in dollars. Left out or null is not known, which is not a zero */
export type UsageNumbers = Partial<Record<UsageUnit, number | null>>;
export type UsageModel = {
  id: string;
  name: string;
  usage: UsageNumbers;
  /** What it went into: "Search", "Write code". Adds the list under the bars */
  tasks?: Record<string, UsageNumbers>;
};
export type UsageProvider = {
  id: string;
  name: string;
  /** 16px. The kit ships none: a logo belongs to its company, so pass one only if you may use it */
  logo?: ReactNode;
  /** Its models get shades of it. Without one the id picks a color */
  color?: string;
  models: UsageModel[];
};

export type ModelUsageProps = {
  title?: string;
  /** In any order: the one that used the most of the first unit comes first, and stays there in every unit */
  providers: UsageProvider[];
  /** What to switch between. With one there is no switch */
  units?: UsageUnit[];
  unit?: UsageUnit;
  defaultUnit?: UsageUnit;
  onUnitChange?: (unit: UsageUnit) => void;
  /** After the total: "this week" */
  period?: string;
  /** The totals of the period before, and what it is called: "last week" */
  previous?: UsageNumbers;
  previousLabel?: string;
  /** Bars at most. With more providers the small ones share the last bar */
  max?: number;
  height?: number;
  /** The provider whose card is open at first */
  defaultAt?: string | null;
  /** Placeholders of the same height; with providers it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

const UNIT: Record<UsageUnit, { label: string; of: string; format: (n: number) => string }> = {
  tokens: { label: "Tokens", of: "tokens", format: formatCount },
  cost: { label: "Cost", of: "", format: formatCost },
  requests: { label: "Requests", of: "requests", format: formatCount },
};
const REST = "\u0000rest";
const NONE = "\u0000none";
const amount = (u: UsageNumbers | undefined, unit: UsageUnit) => { const v = u?.[unit]; return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0; };
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

type Part = { id: string; name: string; value: number; /** Whole percent of its bar */ percent: number; tasks: Map<string, number> };
export type UsageTally = {
  bars: { id: string; name: string; provider?: UsageProvider; total: number; /** No model of it has a number for this unit */ blank: boolean; parts: Part[] }[];
  tasks: { id: string; name: string }[];
  total: number;
  /** Models without a number for this unit */
  unknown: number;
};

/** Everything the card shows, added up from the raw values. `by` is the unit that decides about order and what is folded */
export function tallyUsage(providers: UsageProvider[], unit: UsageUnit, by: UsageUnit = unit, { bars = 6, parts: most = 5, tasks: rows = 7 } = {}): UsageTally {
  // Largest first by `by`. What doesn't fit shares the last place, and the same ones do in every unit
  const fold = <T extends { rank: number }>(list: T[], max: number): [T[], T[]] => {
    const sorted = list.map((x, i) => ({ x, i })).sort((a, b) => b.x.rank - a.x.rank || a.i - b.i).map(({ x }) => x);
    return sorted.length <= max ? [sorted, []] : [sorted.slice(0, max - 1), sorted.slice(max - 1)];
  };
  const kinds = new Map<string, number>();
  let unknown = 0;
  const all = [...new Map(providers.map((p) => [p.id, p])).values()].map((provider) => {
    const models = [...new Map(provider.models.map((m) => [m.id, m])).values()].map((m) => {
      const value = amount(m.usage, unit);
      if (typeof m.usage[unit] !== "number") unknown++;
      const tasks = new Map<string, number>();
      for (const [kind, used] of Object.entries(m.tasks ?? {})) {
        tasks.set(kind, amount(used, unit));
        kinds.set(kind, (kinds.get(kind) ?? 0) + amount(used, by));
      }
      return { id: m.id, name: m.name, value, blank: typeof m.usage[unit] !== "number", rank: amount(m.usage, by), tasks };
    });
    return { provider, models, rank: sum(models.map((m) => m.rank)) };
  });
  type Raw = (typeof all)[number]["models"][number];
  const merge = (list: Raw[], id: string, name: string): Raw => {
    const tasks = new Map<string, number>();
    for (const m of list) for (const [k, v] of m.tasks) tasks.set(k, (tasks.get(k) ?? 0) + v);
    return { id, name, value: sum(list.map((m) => m.value)), blank: list.every((m) => m.blank), rank: sum(list.map((m) => m.rank)), tasks };
  };
  const stack = (models: Raw[]): Part[] => {
    const [big, small] = fold(models, most);
    const parts = small.length ? [...big, merge(small, REST, `${small.length} more`)] : big;
    const percents = allot(parts.map((p) => p.value), 100);
    return parts.map(({ rank: _, blank: __, ...p }, i) => ({ ...p, percent: percents[i] }));
  };
  const [big, small] = fold(all, bars);
  const out: UsageTally["bars"] = big.map((p) => ({ id: p.provider.id, name: p.provider.name, provider: p.provider, total: sum(p.models.map((m) => m.value)), blank: p.models.length > 0 && p.models.every((m) => m.blank), parts: stack(p.models) }));
  if (small.length) out.push({ id: REST, name: `${small.length} more`, total: sum(small.flatMap((p) => p.models.map((m) => m.value))), blank: small.every((p) => p.models.every((m) => m.blank)), parts: stack(small.map((p) => merge(p.models, p.provider.id, p.provider.name))) });
  const [named, others] = fold([...kinds].map(([id, rank]) => ({ id, name: id, rank })), rows);
  if (others.length) {
    // The kinds that share a row are one kind from here on
    const ids = new Set(others.map((o) => o.id));
    for (const b of out) for (const p of b.parts) p.tasks.set(REST, sum([...p.tasks].filter(([k]) => ids.has(k)).map(([, v]) => v)));
  }
  const total = sum(out.map((b) => b.total));
  const tasks = [...named.map(({ id, name }) => ({ id, name })), ...(others.length ? [{ id: REST, name: `${others.length} more` }] : [])];
  if (tasks.length) {
    let open = 0;
    for (const b of out) for (const p of b.parts) {
      const left = Math.max(0, p.value - sum(tasks.map((t) => p.tasks.get(t.id) ?? 0)));
      // Below a thousandth it is the rounding of whoever counted
      p.tasks.set(NONE, left > p.value / 1000 ? left : 0);
      open += p.tasks.get(NONE)!;
    }
    if (open > 0) tasks.push({ id: NONE, name: "Not recorded" });
  }
  return { bars: out, tasks, total, unknown };
}

const CHAR = 6.6;
const [TOP, FOOT] = [8, 44];

export function ModelUsage({
  title = "Model usage", providers, units = ["tokens", "cost", "requests"], unit: unitProp, defaultUnit, onUnitChange, period = "this week", previous, previousLabel = "last week", max = 6, height = 212, defaultAt = null,
  loading, error, onRetry, emptyText = "No usage yet. Each provider gets a bar here with its first request.", className,
}: ModelUsageProps) {
  const uid = useId();
  const [unit, setUnit] = useControllable<UsageUnit>(unitProp, defaultUnit ?? units[0] ?? "tokens", onUnitChange);
  const [at, setAt] = useState<string | null>(defaultAt);
  const [task, setTask] = useState<string | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { width } = useSize(plot);
  // A narrow card has room for fewer names under the bars, so it also draws fewer bars
  const room = Math.max(2, Math.min(max, width ? Math.floor((width - 40) / 56) : max));
  const data = useMemo(() => tallyUsage(providers, unit, units[0] ?? unit, { bars: room }), [providers, unit, units[0], room]); // eslint-disable-line react-hooks/exhaustive-deps
  useGlide(plot);
  useGlide(list);
  const { bars, tasks } = data;
  const keys = useRoving(bars.length, { orientation: "horizontal" });
  const taskKeys = useRoving(tasks.length);

  const colors = useRef(new Map<string, string>());
  keepColors(colors.current, bars.filter((b) => b.provider && !b.provider.color).map((b) => b.id));
  const shade = (b: UsageTally["bars"][number], i: number) => {
    const base = b.provider ? b.provider.color ?? colors.current.get(b.id)! : "var(--ds-slate)";
    return `color-mix(in srgb, ${base} ${Math.round(100 - i * Math.min(22, 66 / Math.max(1, b.parts.length - 1)))}%, var(--ds-surface))`;
  };

  const { format, of, label: unitLabel } = UNIT[unit];
  const known = bars.length > 0;
  const lit = bars.find((b) => b.id === at) ?? null;
  const first = loading && !known;

  const ticks = niceTicks(0, Math.max(...bars.map((b) => b.total), 0) || 1, 4);
  const written = ticks.map(format);
  const marks = written.every((t) => t.endsWith(".00")) ? written.map((t) => t.slice(0, -3)) : written;
  // Nothing was used in this unit: one line at zero, no made-up scale
  const flat = known && !data.total;
  const left = Math.max(...marks.map((t) => t.length)) * CHAR + 12;
  const base = height - FOOT;
  const y = linear([0, ticks[ticks.length - 1] || 1], [0, base - TOP], true);
  const step = bars.length ? Math.max(0, width - left) / bars.length : 0;
  const thick = Math.max(10, Math.min(40, step * 0.4));
  // Beside the bar and not in it: there a name has more room than 40px, and reads the same on every shade
  const beside = step - thick - 14;

  // Rows are what the bar in question went into, or all of them
  const spent = tasks.map((t) => sum((lit ? [lit] : bars).flatMap((b) => b.parts.map((p) => p.tasks.get(t.id) ?? 0))));
  const shares = allot(spent, 100);
  const most = Math.max(...spent, 0);

  const before = amount(previous, unit);
  const change = before && data.total ? data.total / before - 1 : null;
  const verdict = change === null ? "" : Math.abs(change) < 0.005 ? `The same as ${previousLabel}` : `${formatPercent(Math.abs(change))} ${change > 0 ? "more" : "less"} than ${previousLabel}`;
  const said = (b: UsageTally["bars"][number]) => `${b.name}: ${b.blank ? `${unitLabel.toLowerCase()} unknown` : `${format(b.total)}${of && ` ${of}`}`}${b.parts.length && !b.blank ? `. ${b.parts.map((p) => `${p.name} ${format(p.value)}`).join(", ")}` : ""}`;
  const shut = (e: KeyboardEvent) => { if (e.key === "Escape" && (at !== null || task !== null)) { e.preventDefault(); setAt(null); setTask(null); } };

  return (
    <Card as="section" className={cx("ds-mus", className)} aria-labelledby={uid} aria-busy={loading || undefined} onKeyDown={shut}>
      <Style name="model-usage">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {units.length > 1 && <SegmentedControl<UsageUnit> size="sm" aria-label={`${title}, unit`} options={units.map((u) => ({ value: u, label: UNIT[u].label }))} value={unit} onChange={setUnit} />}
      </header>
      <div className="ds-mus__sum">
        <p>{first ? <strong><Skeleton line width={128} height={18} /></strong> : !known ? <strong>–</strong> : <><strong aria-hidden="true"><Rolling value={data.total} duration={420} format={(n) => format(unit === "cost" ? n : Math.round(n))} /></strong><Hidden>{format(data.total)}</Hidden> {of} {period}</>}</p>
        {verdict && <Badge>{verdict}</Badge>}
      </div>
      <ChartError text={error} onRetry={onRetry} />
      {error && !known ? null : first ? <Skeleton height={height} /> : !known ? <p className="ds-mus__empty" style={{ height }}>{emptyText}</p> : (
        <div className="ds-mus__body">
          <div className="ds-mus__plot" ref={plot} style={{ height }} role="group" aria-label={`${unitLabel} by provider`} data-lit={lit ? "" : undefined} data-task={task !== null ? "" : undefined} onPointerLeave={() => setAt(null)}>
            {width > 0 && (
              <>
                <div aria-hidden="true">{(flat ? [0] : ticks).map((t, i) => <span key={t} className="ds-mus__tick" data-zero={i === 0 || undefined} style={{ bottom: FOOT + y(t), width: left - 8 }}>{flat ? format(0) : marks[i]}<i style={{ width: width - left }} /></span>)}</div>
                {bars.map((b, i) => {
                  let from = 0;
                  const { onFocus, ...rove } = keys.item(i);
                  const fits = b.name.length * CHAR + (b.provider?.logo ? 20 : 0) <= step - 6;
                  return (
                    <div
                      key={b.id} {...rove} role="img" aria-label={said(b)} className="ds-mus__slot" data-glide={b.id} data-at={b.id === at || undefined} style={{ left: left + i * step, width: step }}
                      onFocus={() => { onFocus(); setAt(b.id); }} onBlur={() => setAt(null)} onPointerEnter={() => setAt(b.id)}
                    >
                      {b.parts.map((p, k) => {
                        const [lo, hi] = [y(from), y((from += p.value))];
                        const tall = hi - lo;
                        // One pixel of every part above the first is the gap to the one below
                        const size = p.value > 0 ? Math.max(1.5, tall - (k ? 1 : 0)) : 0;
                        // A name that would end after three letters says less than none
                        const named = beside >= 96 || p.name.length * CHAR + (b.parts.length > 1 ? 32 : 0) <= beside;
                        const part = task !== null && p.value ? Math.min(1, (p.tasks.get(task) ?? 0) / p.value) : 1;
                        return (
                          <div key={p.id} className="ds-mus__part" data-part={p.id} style={{ bottom: FOOT + hi - size, height: size, width: thick, "--shade": shade(b, k) } as CSSProperties}>
                            <i style={{ height: `${part * 100}%` }} />
                            {tall >= 16 && beside >= 30 && (named || b.parts.length > 1) && <span style={{ maxWidth: beside }} title={p.name}>{named && <em>{p.name}</em>}{b.parts.length > 1 && <b>{p.percent}%</b>}</span>}
                          </div>
                        );
                      })}
                      <div className="ds-mus__name" title={b.name}>{b.provider?.logo && <span className="ds-mus__logo" aria-hidden="true">{b.provider.logo}</span>}{(fits || !b.provider?.logo) && <span>{b.name}</span>}</div>
                      <div className="ds-mus__total">{b.blank ? "–" : format(b.total)}</div>
                    </div>
                  );
                })}
                {lit && !!lit.parts.length && !lit.blank && <ChartTip x={left + (bars.indexOf(lit) + (bars.indexOf(lit) >= bars.length / 2 ? 0 : 1)) * step - 8} width={width} title={lit.name} rows={lit.parts.map((p, k) => ({ label: p.name, value: format(p.value), color: shade(lit, k) })).reverse()} />}
              </>
            )}
          </div>
          {tasks.length > 0 && (
            <div className="ds-mus__tasks">
              <h4 id={`${uid}-t`}>What {lit ? <span title={lit.name}>{lit.id === REST ? "the others" : lit.name}</span> : "it"} went into</h4>
              <ul ref={list} aria-labelledby={`${uid}-t`} onPointerLeave={() => setTask(null)}>
                {tasks.map((t, i) => {
                  const { onFocus, ...rove } = taskKeys.item(i);
                  return (
                    <li key={t.id} data-at={task === t.id || undefined} data-none={t.id === NONE || undefined} onPointerEnter={() => setTask(t.id)}>
                      <div {...rove} role="group" aria-label={`${t.name}, ${format(spent[i])}, ${shares[i]}%`} onFocus={() => { onFocus(); setTask(t.id); }} onBlur={() => setTask(null)}>
                        <span className="ds-mus__kind" title={t.name}>{t.name}</span>
                        <span className="ds-mus__bar"><i style={{ transform: `scaleX(${most ? spent[i] / most : 0})` }} /></span>
                        <span className="ds-mus__value">{format(spent[i])}</span>
                        <span className="ds-mus__share">{shares[i]}%</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {data.unknown > 0 && <p className="ds-mus__note">{unitLabel} unknown for {plural(data.unknown, "model")}: {listed(providers.flatMap((p) => p.models).filter((m) => typeof m.usage[unit] !== "number").map((m) => m.name))}.</p>}
        </div>
      )}
      <Announce>{loading || !known ? "" : `${unitLabel}: ${format(data.total)} ${period}${verdict && `, ${verdict.toLowerCase()}`}`}</Announce>
    </Card>
  );
}

const css = `
.ds-mus.ds-mus { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-mus header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 24px; }
.ds-mus h3 { flex: 1 1 100px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-mus p, .ds-mus h4 { margin: 0; }
.ds-mus__sum { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; min-height: 28px; margin: 6px 0 16px; color: var(--ds-muted); }
.ds-mus__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-mus .ds-mus__empty { display: grid; place-items: center; padding: 0 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-mus__body, .ds-mus__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-mus[aria-busy] :is(.ds-mus__body, .ds-mus__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-mus__plot { position: relative; direction: ltr; }
.ds-mus__tick { position: absolute; left: 0; height: 0; display: flex; align-items: center; justify-content: flex-end; font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-mus__tick i { position: absolute; left: calc(100% + 8px); height: 1px; background: var(--ds-grid-line); }
.ds-mus__tick[data-zero] i { background: var(--ds-border-strong); }
.ds-mus__slot { position: absolute; inset-block: 0; border-radius: var(--ds-radius); outline: none; }
.ds-mus__slot:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-mus__part { position: absolute; left: 8px; background: color-mix(in srgb, var(--shade) 28%, var(--ds-surface)); border-radius: 1.5px; transition: height var(--ds-dur-4) var(--ds-ease), bottom var(--ds-dur-4) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-mus__part > i { position: absolute; inset: auto 0 0; border-radius: inherit; background: var(--shade); transition: height var(--ds-dur-3) var(--ds-ease); }
.ds-mus__plot[data-lit] .ds-mus__slot:not([data-at]) .ds-mus__part { opacity: 0.3; }
.ds-mus__part > span { position: absolute; left: calc(100% + 6px); top: 50%; display: flex; gap: 4px; margin-top: -8px; font-size: 11px; line-height: 16px; white-space: nowrap; /* The grid stops at the words */ background: var(--ds-surface); }
.ds-mus__part em { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-style: normal; color: var(--ds-ink); }
.ds-mus__part b { font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-mus__name { position: absolute; left: 8px; right: 0; bottom: 18px; display: flex; align-items: center; gap: 6px; height: 16px; font-size: 12px; line-height: 16px; white-space: nowrap; }
.ds-mus__name > span:not(.ds-mus__logo) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-mus__logo { flex: none; display: grid; place-items: center; width: 16px; height: 16px; }
.ds-mus__total { position: absolute; left: 8px; right: 0; bottom: 0; overflow: hidden; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-mus__tasks { margin-top: 14px; padding-top: 12px; border-top: 0.5px solid var(--ds-border); }
.ds-mus h4 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; font-weight: 400; color: var(--ds-muted); }
.ds-mus h4 span { color: var(--ds-ink); }
.ds-mus ul { list-style: none; margin: 4px -8px 0; padding: 0; }
.ds-mus li > div { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 2fr) 64px 40px; align-items: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
.ds-mus li[data-at] > div { background: var(--ds-subtle); }
.ds-mus li > div:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-mus li[data-none] .ds-mus__kind { color: var(--ds-muted); }
.ds-mus__kind { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mus__bar { height: 4px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-mus__bar i { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); transform-origin: left; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-mus__bar:dir(rtl) i { transform-origin: right; }
.ds-mus__value, .ds-mus__share { text-align: end; font-variant-numeric: tabular-nums; }
.ds-mus__share { color: var(--ds-muted); }
.ds-mus .ds-mus__note { margin-top: 10px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
@container (max-width: 420px) { .ds-mus li > div { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 52px 36px; } }
@media (pointer: coarse) { .ds-mus li > div { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-mus__part, .ds-mus__part > i, .ds-mus__bar i { transition: none; } }
`;
