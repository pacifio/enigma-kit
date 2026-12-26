"use client";

import { useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Announce, Chevron, cx, Fold, formatDate, formatCount, formatPercent, plural, Style, useControllable, useNow, useRoving, formatIn, keepColors, Rolling } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { breakdown, type BreakdownItem } from "./compact-breakdown";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { TrendChart } from "./trend-chart";

/*
 * Usage Meter – how much of the plan is gone, what used it, and whether it lasts until it comes back.
 * Built for this kit from specs/components/usage-meter.md.
 *
 * It asks for money, so it has to be fair: the button hangs on a reason that stands next to it as a sentence, and no
 * reason means no button. usageReason() decides that in one place. Over the plan, the bar changes its scale instead
 * of stopping at the end: a line marks where the plan was, and what lies behind it is striped.
 */

export type UsageLimit = {
  id?: string;
  /** "Seats" */
  label: string;
  used: number;
  /** null is unlimited, and is written instead of drawn */
  total: number | null;
  format?: (n: number) => string;
};

/** Why the button is there. `pace`: it won't last · `near`: from warnAt · `over`: used up · `limit`: one of the limits is full */
export type UsageReason = { kind: "pace" | "near" | "over" | "limit"; text: string; urgent: boolean };

export type UsageMeterProps = {
  title?: string;
  /** "Team plan" */
  plan?: string;
  /** What the plan includes. null is unlimited */
  total: number | null;
  /** What used it, in the shown period */
  used: BreakdownItem[];
  /** In the plural: "credits", "tokens", "minutes" */
  unit?: string;
  format?: (n: number) => string;
  /** Other things the plan limits, as thin bars */
  limits?: UsageLimit[];
  /** Usage per day; null for days without a number or still to come */
  daily?: { label: string; value: number | null }[];
  /** `closed` is a period that is over: nothing in it can still run out, so it gets no warning and no button */
  periods?: { id: string; label: string; closed?: boolean }[];
  period?: string;
  defaultPeriod?: string;
  /** Pass the matching used, daily and limits back in */
  onPeriodChange?: (id: string) => void;
  /** Epoch ms. When the period began. With it and resetAt, the meter says if the plan runs out too early */
  startedAt?: number;
  /** Epoch ms. When the credits come back */
  resetAt?: number;
  /** Epoch ms. The kernel's clock by default */
  now?: number;
  /** Share from which it warns */
  warnAt?: number;
  /** Shows a button, but only while there is a reason. Return a promise and it waits */
  onUpgrade?: (reason: UsageReason) => void | Promise<unknown>;
  upgradeLabel?: string;
  /** From 95% on: "Add credits" */
  topUpLabel?: string;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const SAY: Record<UsageReason["kind"] | "last", (unit: string) => string> = {
  pace: (u) => `${u} won't last at this pace`,
  near: (u) => `${u} are running low`,
  last: (u) => `${u} are almost used up`,
  over: (u) => `${u} are used up`,
  limit: () => "A limit of the plan is reached",
};
const DAY = 86_400_000;
const ALMOST = 0.95;
const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
const dateOf = (t: number, how: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => formatDate(t, how);

/** When the plan is used up if it goes on like this. null if it lasts, or if a day hasn't passed yet: too early to tell */
export function runsOut({ used, total, startedAt, resetAt, now }: { used: number; total: number | null; startedAt?: number; resetAt?: number; now: number }): number | null {
  if (total === null || startedAt === undefined || resetAt === undefined || now - startedAt < DAY || now >= resetAt || !(used > 0) || used >= total) return null;
  const at = now + (total - used) * ((now - startedAt) / used);
  return at < resetAt ? at : null;
}

/** The one place that decides if there is something to say. The most pressing reason wins; null means no sentence and no button */
export function usageReason({ used, total, unit, format, limits = [], warnAt = 0.8, startedAt, resetAt, now }: { used: number; total: number | null; unit: string; format: (n: number) => string; limits?: UsageLimit[]; warnAt?: number; startedAt?: number; resetAt?: number; now: number }): UsageReason | null {
  const share = total === null ? 0 : total > 0 ? used / total : used > 0 ? Infinity : 0;
  if (total !== null && share > 1) return { kind: "over", urgent: true, text: `${format(used - total)} ${unit} over the plan.` };
  if (total !== null && total > 0 && share === 1) return { kind: "over", urgent: true, text: `All ${format(total)} ${unit} are used.` };
  const out = runsOut({ used, total, startedAt, resetAt, now });
  let pace = "";
  if (out !== null) {
    const days = dayOf(out) - dayOf(now);
    const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? `on ${dateOf(out, { weekday: "long" })}` : `around ${dateOf(out)}`;
    const early = dayOf(resetAt!) - dayOf(out);
    pace = `At this pace the plan runs out ${when}${early > 0 ? `, ${plural(early, "day")} too early` : ""}.`;
  }
  if (total !== null && share >= warnAt) return { kind: "near", urgent: share >= ALMOST, text: [`${format(total - used)} ${unit} left.`, pace].filter(Boolean).join(" ") };
  if (pace) return { kind: "pace", urgent: false, text: pace };
  const full = limits.find((l) => l.total !== null && l.used >= l.total && l.used > 0);
  if (full) return { kind: "limit", urgent: false, text: full.used > full.total! ? `${full.label}: ${(full.format ?? formatCount)(full.used - full.total!)} over the plan.` : `${full.label}: all ${(full.format ?? formatCount)(full.total!)} are taken.` };
  return null;
}

export function UsageMeter({
  title = "Usage", plan, total, used, unit = "credits", format = formatCount, limits = [], daily, periods, period: periodProp, defaultPeriod, onPeriodChange, startedAt, resetAt, now: nowProp,
  warnAt = 0.8, onUpgrade, upgradeLabel = "Upgrade", topUpLabel = `Add ${unit}`, loading, error, onRetry, className,
}: UsageMeterProps) {
  const uid = useId();
  const [period, setPeriod] = useControllable(periodProp, defaultPeriod ?? periods?.[0]?.id ?? "", onPeriodChange);
  const closed = !!periods?.find((p) => p.id === period)?.closed;
  const now = useNow(!closed && resetAt !== undefined, 60_000, nowProp);
  const [at, setAt] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const locked = useRef(false);

  const { total: sum, parts } = useMemo(() => breakdown(used, 6), [used]);
  // A part keeps its color and its place in the bar when the period changes. Both lists only grow
  const colors = useRef(new Map<string, string>());
  const places = useRef<string[]>([]);
  keepColors(colors.current, parts.filter((p) => !p.color).map((p) => p.id));
  for (const p of parts) if (!p.rest && !places.current.includes(p.id)) places.current.push(p.id);
  const bar = [...places.current.map((id) => ({ id, part: parts.find((p) => p.id === id) })), { id: "\u0000rest", part: parts.find((p) => p.rest) }];
  const lit = parts.some((p) => p.id === at);
  const keys = useRoving(parts.length, { orientation: "both" });

  const first = loading && !used.length;
  const over = total !== null && sum > total;
  const share = total === null ? null : total > 0 ? sum / total : sum > 0 ? Infinity : 0;
  // The bar ends at the plan, or at what was used if that is more
  const span = total === null ? 0 : Math.max(total, sum);
  const reason = closed || first || (error && !used.length) ? null : usageReason({ used: sum, total, unit, format, limits, warnAt, startedAt, resetAt, now });
  const unitUp = unit.charAt(0).toUpperCase() + unit.slice(1);
  const amount = total === null ? `${format(sum)} ${unit} used, no limit` : `${format(sum)} of ${format(total)} ${unit}`;

  async function upgrade() {
    if (locked.current || !reason) return;
    locked.current = true;
    setFailed(null);
    try {
      const result = onUpgrade?.(reason);
      if (result instanceof Promise) {
        setBusy(true);
        await result;
      }
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : "That didn't work. Your plan is unchanged.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <Card as="section" className={cx("ds-usage", className)} aria-labelledby={uid} aria-busy={loading || undefined} data-lit={lit || undefined} onPointerLeave={() => setAt(null)}>
      <Style name="usage-meter">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {plan && <span className="ds-usage__plan" title={plan}>{plan}</span>}
        {!!periods && periods.length > 1 && <SegmentedControl size="sm" aria-label={`${title}, period`} options={periods.map((p) => ({ value: p.id, label: p.label }))} value={period} onChange={setPeriod} />}
      </header>
      {error && <div className="ds-usage__note" data-tone="danger" role="alert"><p>{error}</p>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}</div>}
      {first ? (
        <div className="ds-usage__wait"><Skeleton line={32} width={150} height={18} /><Skeleton height={10} radius={5} />{[60, 44, 52].map((w) => <Skeleton key={w} line={24} width={`${w}%`} height={10} />)}</div>
      ) : error && !used.length ? null : (
        <div className="ds-usage__main">
          <p className="ds-usage__sum">
            <span><strong><Rolling value={sum} format={format} /></strong> {total === null ? `${unit} used` : `of ${format(total)} ${unit}`}</span>
            {share === null ? <Badge>Unlimited</Badge> : <Badge tone={closed ? "neutral" : share >= ALMOST ? "danger" : share >= warnAt ? "warning" : "neutral"}>{Number.isFinite(share) ? `${formatPercent(share)} used` : "Over"}</Badge>}
          </p>
          {total !== null && (
            <div className="ds-usage__bar" role="meter" aria-label={unit} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(sum, total)} aria-valuetext={over ? `${amount}, ${format(sum - total)} over` : amount} data-over={over || undefined}>
              <div>
                {bar.map(({ id, part }) => <i key={id} data-on={part?.value ? "" : undefined} data-at={(part && part.id === at) || undefined} style={{ flexGrow: part && span ? part.value / span : 0, background: part?.color ?? colors.current.get(id) }} onPointerEnter={() => part && setAt(part.id)} />)}
                <b style={{ flexGrow: span ? Math.max(0, 1 - sum / span) : 1 }} />
              </div>
              {over && <span className="ds-usage__over" style={{ insetInlineStart: `${(total / sum) * 100}%` }} />}
            </div>
          )}
          {!closed && resetAt !== undefined && total !== null && <p className="ds-usage__back">{resetAt > now ? `${unitUp} come back ${dateOf(resetAt)}, ${formatIn(resetAt, now)}` : `${unitUp} come back any moment`}</p>}
          {reason && (
            <div className="ds-usage__note" data-tone={reason.urgent ? "danger" : "warning"}>
              <p>{reason.text}</p>
              {onUpgrade && <Button size="sm" variant={reason.urgent ? "primary" : "secondary"} loading={busy} onClick={upgrade}>{reason.urgent ? topUpLabel : upgradeLabel}</Button>}
              {failed && <p role="alert">{failed}</p>}
            </div>
          )}
          {parts.length ? (
            <ul className="ds-usage__parts" aria-label={`What used the ${unit}`} onKeyDown={(e) => e.key === "Escape" && setAt(null)}>
              {parts.map((p, i) => {
                const rove = keys.item(i);
                const row = { ...rove, className: "ds-usage__row", "aria-label": `${p.label}, ${format(p.value)} ${unit}`, onFocus: () => { rove.onFocus(); setAt(p.id); }, onBlur: () => setAt(null) };
                const inside = (
                  <>
                    <i style={{ background: p.color ?? colors.current.get(p.id) }} />
                    <span className="ds-usage__name" title={p.label}>{p.label}</span>
                    {p.rest && <Chevron open={open} />}
                    <span className="ds-usage__value"><Rolling value={p.value} format={format} /></span>
                  </>
                );
                return (
                  <li key={p.id} data-at={p.id === at || undefined} onPointerEnter={() => setAt(p.id)}>
                    {p.rest ? <button type="button" {...row} aria-expanded={open} aria-controls={`${uid}-rest`} onClick={() => setOpen(!open)}>{inside}</button> : <div role="group" {...row}>{inside}</div>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="ds-usage__empty">Nothing used in this period.</p>}
          {parts.filter((p) => p.rest).map((p) => (
            <Fold key={p.id} id={`${uid}-rest`} open={open}>
              <ul className="ds-usage__rest" aria-label={p.label} tabIndex={p.rest!.length > 8 ? 0 : undefined}>{p.rest!.map((r) => <li key={r.id}><span className="ds-usage__name" title={r.label}>{r.label}</span><span className="ds-usage__value">{format(r.value)}</span></li>)}</ul>
            </Fold>
          ))}
          {!!daily?.length && (
            <div className="ds-usage__part">
              <h4>Per day</h4>
              <TrendChart label={`${unit} per day`} variant="sparkline" height={36} format={format} labels={daily.map((d) => d.label)} series={[{ label: unit, values: daily.map((d) => d.value), color: "var(--ds-slate)" }]} />
            </div>
          )}
          {limits.length > 0 && (
            <ul className="ds-usage__part ds-usage__limits" aria-label="Limits">
              {limits.map((l) => {
                const write = l.format ?? formatCount;
                const part = l.total === null ? 0 : l.total > 0 ? l.used / l.total : l.used > 0 ? 2 : 0;
                const words = l.total === null ? `${write(l.used)}, unlimited` : `${write(l.used)} of ${write(l.total)}`;
                return (
                  <li key={l.id ?? l.label} data-tone={closed ? undefined : part > 1 ? "danger" : part >= 1 ? "warning" : undefined}>
                    <span className="ds-usage__name" title={l.label}>{l.label}</span>
                    <span className="ds-usage__value">{words}</span>
                    {l.total !== null && <div className="ds-usage__thin" role="meter" aria-label={l.label} aria-valuemin={0} aria-valuemax={l.total} aria-valuenow={Math.min(l.used, l.total)} aria-valuetext={words} data-over={part > 1 || undefined}><i style={{ "--plan": `${part > 1 ? 100 / part : 100}%`, width: `${Math.min(1, part) * 100}%` } as CSSProperties} /></div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {/* Without the amount: while agents work it changes all the time, and each change would be read out */}
      <Announce>{reason ? SAY[reason.urgent && reason.kind === "near" ? "last" : reason.kind](unitUp) : ""}</Announce>
    </Card>
  );
}

const css = `
.ds-usage.ds-usage { container-type: inline-size; gap: 0; padding: 12px 16px 14px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-usage header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 24px; margin-bottom: 6px; }
.ds-usage :is(h3, h4, p, ul) { margin: 0; padding: 0; list-style: none; }
.ds-usage h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-usage__plan { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-usage header > :last-child:not(h3, .ds-usage__plan) { margin-inline-start: auto; }
.ds-usage__main { transition: opacity var(--ds-dur-2) ease; }
.ds-usage[aria-busy] .ds-usage__main { opacity: 0.5; }
.ds-usage__sum { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 8px; min-height: 28px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-usage__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-usage__bar { position: relative; margin-top: 8px; }
.ds-usage__bar > div { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-usage__bar i { flex: 0 1 0; min-width: 0; transition: flex-grow var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-usage__bar b { flex: 0 1 0; transition: flex-grow var(--ds-dur-5) var(--ds-ease); }
.ds-usage__bar i[data-on] { min-width: 3px; }
/* The gap is a line in the card's color, so that a part without width leaves none */
.ds-usage__bar i[data-on] ~ i[data-on] { min-width: 5px; box-shadow: inset 2px 0 0 var(--ds-surface); }
.ds-usage__bar:dir(rtl) i[data-on] ~ i[data-on] { box-shadow: inset -2px 0 0 var(--ds-surface); }
.ds-usage[data-lit] .ds-usage__bar i:not([data-at]) { opacity: 0.25; }
/* Behind the end of the plan: striped, so that the parts keep their colors, with a line that sticks out of the bar */
.ds-usage__over { position: absolute; top: 0; inset-inline-end: 0; height: 10px; border-start-end-radius: 5px; border-end-end-radius: 5px; background: repeating-linear-gradient(-45deg, transparent 0 2px, var(--ds-surface) 2px 4px); pointer-events: none; }
.ds-usage__over::before { content: ""; position: absolute; inset-block: -4px; inset-inline-start: -2px; width: 2px; border-radius: 1px; background: var(--ds-red); box-shadow: 0 0 0 1px var(--ds-surface); }
.ds-usage__back { margin-top: 8px !important; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-usage__note { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; padding: 8px 12px; border-radius: var(--ds-radius); font-variant-numeric: tabular-nums; }
.ds-usage__note[data-tone="warning"] { color: var(--ds-warning); background: var(--ds-warning-soft); }
.ds-usage__note[data-tone="danger"] { color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-usage__note p { flex: 1 1 160px; min-width: 0; }
.ds-usage__note p[role="alert"] { flex-basis: 100%; }
.ds-usage__parts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; margin: 8px -8px 0 !important; }
.ds-usage__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-usage__row { cursor: pointer; }
.ds-usage__row > i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-usage__row > svg { color: var(--ds-muted); }
.ds-usage li[data-at] > .ds-usage__row { background: var(--ds-subtle); }
.ds-usage__row:focus-visible, .ds-usage__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-usage__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-usage__value { flex: none; margin-inline-start: auto; font-variant-numeric: tabular-nums; }
.ds-usage__rest { max-height: 204px; overflow-y: auto; border-radius: var(--ds-radius); }
.ds-usage__rest li { display: flex; gap: 8px; height: 24px; padding-inline-start: 16px; color: var(--ds-muted); }
.ds-usage__empty { padding: 12px 0 4px !important; color: var(--ds-muted); }
.ds-usage__part { margin-top: 12px !important; padding-top: 12px !important; border-top: 0.5px solid var(--ds-border); }
.ds-usage h4 { margin-bottom: 6px; font-size: 12px; line-height: 16px; font-weight: 400; color: var(--ds-muted); }
.ds-usage__limits { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 12px 16px; }
.ds-usage__limits li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: start; gap: 6px 8px; min-width: 0; font-size: 12px; line-height: 16px; }
.ds-usage__limits .ds-usage__name { color: var(--ds-muted); }
.ds-usage__limits li[data-tone="warning"] .ds-usage__value { color: var(--ds-warning); }
.ds-usage__limits li[data-tone="danger"] .ds-usage__value { color: var(--ds-danger); }
.ds-usage__thin { grid-column: 1 / -1; height: 4px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-usage__thin i { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); transition: width var(--ds-dur-5) var(--ds-ease); }
.ds-usage li[data-tone="warning"] .ds-usage__thin i { background: var(--ds-orange); }
.ds-usage__thin[data-over] i { background: linear-gradient(to right, var(--ds-slate) calc(var(--plan) - 1px), var(--ds-surface) 0 calc(var(--plan) + 1px), var(--ds-red) 0); }
.ds-usage__wait > :nth-child(2) { margin: 8px 0; }
@container (max-width: 330px) { .ds-usage__parts, .ds-usage__limits { grid-template-columns: minmax(0, 1fr); } .ds-usage__parts { margin-inline: -8px !important; } }
@media (pointer: coarse) { .ds-usage__row { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-usage :is(.ds-usage__bar i, .ds-usage__bar b, .ds-usage__thin i) { transition: none; } }
`;
