"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AgentMark, allot, Announce, ChartError, cx, Fold, formatCost, formatCount, formatDuration, formatPercent, Hidden, plural, Rolling, Style, useCalm, useGlide, useRoving, useSize } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";
import { Tooltip } from "./tooltip-clean";

/*
 * Model Cascade – a small model answers first, a large one takes what it isn't sure of and a person the rest.
 * Built for this kit from specs/components/model-cascade.md.
 *
 * A request pays for every tier it passed, not only for the one that answered. The saving is against one named
 * alternative: the same requests, sent to the large model right away. Those a person had to take would still have ended
 * with a person, so their cost is on both sides and never looks like a loss of the cascade. Squares have one size in all
 * tiers and every strip has room for the whole window, so lengths compare and nothing moves when a request lands.
 */

export type CascadeTier = {
  id: string;
  name: string;
  /** What it does here: "Reads the messy ones" */
  subtitle?: string;
  kind?: "model" | "person";
  /** What one request takes here, without the tiers before it. Left out if nobody knows */
  latencyMs?: number;
  /** What 1,000 requests cost here, in dollars. Left out if nobody knows */
  costPer1k?: number;
  /** 16px, instead of the mark. The caller's own */
  logo?: ReactNode;
};
export type CascadeItem = {
  id: string;
  /** The tier that settled it. It passed all the ones before */
  tier: string;
  title: string;
  /** What came in */
  text?: string;
  source?: { name: string; logo?: ReactNode };
  /** What was answered: total, $1,284.00 */
  output?: { name: string; value: string };
};

export type ModelCascadeProps = {
  title?: string;
  /** Cheapest first, in the order a request goes through them */
  tiers: CascadeTier[];
  /** Oldest first */
  items: CascadeItem[];
  /** The tier everything would be sent to instead. The last model by default */
  baseline?: string;
  /** How many of the latest requests are drawn and counted. 600 at most */
  window?: number;
  /** At the end of the title line */
  action?: ReactNode;
  /** Placeholders of about the same height; with requests it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

export type CascadeSum = {
  /** Per tier: how many stopped there, how many it passed on, and what a request that stops there took and cost in all */
  tiers: { stopped: number; passed: number; ms: number; cost: number }[];
  /** Of all requests together. NaN if a tier that was used has no price */
  cost: number;
  /** Place of the tier the saving is measured against. -1 if there is no cheaper one before it */
  baseline: number;
  /** What the same requests cost if they went to the baseline right away */
  baseCost: number;
  /** Half are answered within this */
  medianMs: number;
};

/** What a cascade costs, with every tier a request passed. Requests of an unknown tier aren't counted */
export function sumCascade(items: Pick<CascadeItem, "tier">[], tiers: CascadeTier[], baseline?: string): CascadeSum {
  const place = new Map(tiers.map((t, i) => [t.id, i]));
  const own = tiers.map((t) => (t.costPer1k ?? NaN) / 1000);
  const upTo = (list: number[], from: number, to: number) => list.slice(from, to + 1).reduce((a, b) => a + b, 0);
  const times = tiers.map((t) => t.latencyMs ?? NaN);
  const base = place.get(baseline ?? "") ?? tiers.map((t) => t.kind ?? "model").lastIndexOf("model");
  const stops = items.map((i) => place.get(i.tier)).filter((i) => i !== undefined);
  const per = tiers.map((_, i) => ({ stopped: stops.filter((s) => s === i).length, passed: stops.filter((s) => s > i).length, ms: upTo(times, 0, i), cost: upTo(own, 0, i) }));
  const sorted = stops.map((s) => per[s].ms).sort((a, b) => a - b);
  return {
    tiers: per,
    cost: stops.reduce((sum, s) => sum + per[s].cost, 0),
    baseline: base > 0 ? base : -1,
    baseCost: base > 0 ? stops.reduce((sum, s) => sum + upTo(own, base, Math.max(base, s)), 0) : NaN,
    medianMs: sorted.length && sorted.every(Number.isFinite) ? sorted[Math.ceil(sorted.length / 2) - 1] : NaN,
  };
}

const COLORS = ["var(--ds-blue)", "var(--ds-purple)", "var(--ds-teal)", "var(--ds-orange)", "var(--ds-green)"];
const PERSON = "var(--ds-pink)";

export function ModelCascade({
  title = "Model cascade", tiers, items, baseline, window: windowProp = 120, action, loading, error, onRetry, emptyText = "No requests yet. Each one lands in the row of whoever answers it.", className,
}: ModelCascadeProps) {
  const uid = useId();
  const list = useRef<HTMLUListElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const { width } = useSize(strip);
  const [at, setAt] = useState<string | null>(null);
  const [how, setHow] = useState(false);
  const most = Math.min(600, Math.max(1, Math.round(windowProp)));

  const { known, shown, sum, groups } = useMemo(() => {
    const ids = new Set(tiers.map((t) => t.id));
    const known = [...new Map(items.filter((i) => ids.has(i.tier)).map((i) => [i.id, i])).values()];
    const shown = known.slice(-most);
    return { known, shown, sum: sumCascade(shown, tiers, baseline), groups: tiers.map((t) => shown.filter((i) => i.tier === t.id)) };
  }, [items, tiers, baseline, most]);
  const flat = useMemo(() => groups.flat(), [groups]);
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.length, 0));
  const keys = useRoving(flat.length, { orientation: "both" });
  useGlide(list);

  // The largest squares with which the whole window still fits into four rows
  let pitch = 12;
  while (pitch > 5 && Math.ceil(most / Math.max(1, Math.floor((width + 2) / pitch))) > 4) pitch--;
  const cols = Math.max(1, Math.floor((width + 2) / pitch));
  const height = Math.ceil(most / cols) * pitch;
  const size = pitch - 2;

  const colors = tiers.map((t, i) => (t.kind === "person" ? PERSON : COLORS[i % COLORS.length]));
  // Rounded on their own they would add up to 101
  const shares = allot(groups.map((g) => g.length), 100);
  const empty = !shown.length;
  const first = loading && empty;
  const newest = shown.at(-1);
  const picked = shown.find((i) => i.id === at) ?? newest;
  const tierOf = (i: CascadeItem) => tiers.findIndex((t) => t.id === i.tier);
  const name = (i: number) => tiers[i].name;
  const spent = (i: number) => `${formatDuration(sum.tiers[i].ms)}, ${Number.isNaN(sum.tiers[i].cost) ? "cost unknown" : formatCost(sum.tiers[i].cost)}`;

  const base = sum.baseline >= 0 ? tiers[sum.baseline] : undefined;
  const saved = sum.baseCost - sum.cost;
  const share = sum.baseCost > 0 ? saved / sum.baseCost : NaN;
  const even = Math.abs(share) < 0.005;
  const words = base && (Number.isNaN(share) ? "Not every tier has a price" : `${even ? "as much as" : `${formatPercent(Math.abs(share))} ${share > 0 ? "less" : "more"} than`} sending ${shown.length === 1 ? "it" : `all ${formatCount(shown.length)}`} to ${base.name}`);
  const later = base ? sum.tiers.slice(sum.baseline + 1).reduce((n, t) => n + t.stopped, 0) : 0;
  const direct = shown.length * ((base?.costPer1k ?? NaN) / 1000);
  const rest = sum.baseCost - direct;
  const formula = base && `All to ${base.name}: ${formatCount(shown.length)} × ${formatCost((base.costPer1k ?? NaN) / 1000)}${later ? ` + ${formatCost(rest)} for the ${formatCount(later)} it couldn't settle either` : ""} = ${formatCost(sum.baseCost)}. This way: ${formatCost(sum.cost)}.`;

  const news = newest ? `${newest.title}: ${newest.output ? `${newest.output.name} ${newest.output.value}, ` : ""}answered by ${name(tierOf(newest))}` : "";
  const said = useCalm(news, newest?.id ?? "", "", 5000);
  const [quiet] = useState(newest?.id);

  return (
    <Card as="section" className={cx("ds-casc", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="model-cascade">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {!empty && <Badge>{known.length > most ? `Latest ${formatCount(most)}` : plural(shown.length, "request")}</Badge>}
        {action}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {error && empty ? null : first ? <div className="ds-casc__wait"><Skeleton height={48} width={220} /><Skeleton height={196} /></div> : empty ? <p className="ds-casc__empty">{emptyText}</p> : (
        <div className="ds-casc__body">
          <div className="ds-casc__sum">
            {base && (
              <div>
                <strong>{Number.isNaN(share) ? "Saving unknown" : even ? "Costs the same" : <><span aria-hidden="true"><Rolling value={Math.abs(saved)} format={formatCost} /></span><Hidden>{formatCost(Math.abs(saved))}</Hidden> {saved > 0 ? "saved" : "more"}</>}</strong>
                <div className="ds-casc__words"><span>{words}</span>
                {!Number.isNaN(share) && <Tooltip content={how ? null : formula} side="bottom" align="start"><button type="button" aria-expanded={how} onClick={() => setHow(!how)}>How it's counted</button></Tooltip>}</div>
                <Fold open={how}><p>{formula} Both count every tier a request goes through.</p></Fold>
              </div>
            )}
            <dl>
              <div><dt>Cost per request</dt><dd>{formatCost(sum.cost / shown.length)}</dd></div>
              <div><dt>Half answered within</dt><dd>{formatDuration(sum.medianMs)}</dd></div>
            </dl>
          </div>
          <div className="ds-casc__cols">
            {picked && (
              <div className="ds-casc__card" onPointerEnter={() => setAt(null)}>
                <small>{picked === newest ? "Newest request" : "This request"}</small>
                <b title={picked.title}>{picked.title}</b>
                {picked.source && <span className="ds-casc__from">{picked.source.logo && <i aria-hidden="true">{picked.source.logo}</i>}{picked.source.name}</span>}
                <p title={picked.text}>{picked.text}</p>
                <div className="ds-casc__out">
                  {picked.output && <span title={`${picked.output.name}: ${picked.output.value}`}>{picked.output.name} <b>{picked.output.value}</b></span>}
                  <span><i data-dot="" style={{ background: colors[tierOf(picked)] }} />{name(tierOf(picked))}</span>
                  <small>{spent(tierOf(picked))}</small>
                </div>
              </div>
            )}
            <ul ref={list} onPointerLeave={() => setAt(null)}>
              {tiers.map((t, i) => {
                const s = sum.tiers[i];
                const last = newest && newest.tier === t.id ? groups[i].length - 1 : -1;
                return (
                  <li key={t.id} style={{ "--tier": colors[i] } as CSSProperties}>
                    <div className="ds-casc__head">
                      {t.logo ? <i aria-hidden="true">{t.logo}</i> : <AgentMark id={t.id} color={colors[i]} person={t.kind === "person"} />}
                      <span title={t.name}>{t.name}</span>
                      <span><b>{shares[i]}%</b> {formatCount(s.stopped)}<Hidden> {s.stopped === 1 ? "request" : "requests"} stopped here</Hidden></span>
                      <small title={t.subtitle}>{t.subtitle}</small>
                      <small>{spent(i)}{Number.isNaN(s.cost) ? "" : " each"}</small>
                    </div>
                    <div className="ds-casc__strip" ref={i ? undefined : strip} role="group" aria-label={`Answered by ${t.name}`} style={{ height, "--size": `${size}px` } as CSSProperties}>
                      {width > 0 && groups[i].map((r, n) => (
                        <i
                          key={r.id} {...keys.item(starts[i] + n)} role="img" aria-label={[r.title, r.output && `${r.output.name} ${r.output.value}`, spent(i)].filter(Boolean).join(", ")} data-at={r.id === at || undefined}
                          style={{ left: (n % cols) * pitch, top: Math.floor(n / cols) * pitch }}
                          onPointerEnter={() => setAt(r.id)} onFocus={() => { keys.item(starts[i] + n).onFocus(); setAt(r.id); }} onBlur={() => setAt(null)}
                        />
                      ))}
                      {width > 0 && last >= 0 && <span className="ds-casc__new" data-glide="newest" style={{ left: (last % cols) * pitch - 2, top: Math.floor(last / cols) * pitch - 2 }} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="ds-casc__note">Time and cost of a request include the tiers it passed before.{items.length > 0 && items.some((i) => !tiers.some((t) => t.id === i.tier)) ? " Requests of an unknown tier aren't counted." : ""}</p>
        </div>
      )}
      <Announce>{newest && newest.id !== quiet ? said : ""}</Announce>
    </Card>
  );
}

const css = `
.ds-casc.ds-casc { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-casc header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 24px; }
.ds-casc h3 { flex: 1 1 120px; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-casc header + .ds-cherr { margin-top: 10px; }
.ds-casc p, .ds-casc dl, .ds-casc dd { margin: 0; }
.ds-casc small { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-casc b { font-weight: 500; }
.ds-casc i { font-style: normal; }
.ds-casc .ds-casc__empty { display: grid; place-items: center; min-height: 220px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-casc__wait { display: grid; gap: 16px; padding-top: 8px; }
.ds-casc__body { transition: opacity var(--ds-dur-2) ease; }
.ds-casc[aria-busy] .ds-casc__body { opacity: 0.5; }
.ds-casc__sum { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px 32px; margin: 4px 0 16px; font-variant-numeric: tabular-nums; }
.ds-casc__sum > div { flex: 1; min-width: 0; color: var(--ds-muted); }
.ds-casc__sum strong { display: block; font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-casc__words { display: flex; flex-wrap: wrap; gap: 0 8px; }
.ds-casc__sum button { all: unset; box-sizing: border-box; border-radius: var(--ds-radius-sm); color: var(--ds-muted); text-decoration: underline dotted; text-underline-offset: 3px; cursor: pointer; }
.ds-casc__sum button:hover { color: var(--ds-ink); }
.ds-casc__sum button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-casc__sum p { max-width: 520px; padding-top: 6px; text-wrap: pretty; }
.ds-casc dl { flex: none; display: flex; gap: 24px; padding-top: 6px; }
.ds-casc dt { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-casc dd { font-weight: 500; }
.ds-casc__cols { display: grid; grid-template-columns: 208px minmax(0, 1fr); gap: 20px; }
.ds-casc__card { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; padding: 10px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-casc__card > b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; margin-top: 2px; }
.ds-casc__from { display: flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-casc__card > p { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; margin-top: 6px; color: var(--ds-muted); }
.ds-casc__out { display: grid; margin-top: auto; padding-top: 10px; }
.ds-casc__out > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-casc__out i[data-dot] { display: inline-block; width: 8px; height: 8px; margin-inline-end: 6px; border-radius: 2px; }
.ds-casc ul { display: grid; align-content: space-between; gap: 12px; min-width: 0; margin: 0; padding: 0; list-style: none; }
.ds-casc li + li { padding-top: 12px; border-top: 0.5px solid var(--ds-border); }
.ds-casc__head { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; align-items: center; gap: 0 8px; font-variant-numeric: tabular-nums; }
.ds-casc__head > :nth-child(1) { grid-row: 1; }
.ds-casc__head > :nth-child(2) { font-weight: 500; }
.ds-casc__head > :nth-child(3) { text-align: end; color: var(--ds-muted); }
.ds-casc__head > :nth-child(3) b { color: var(--ds-ink); margin-inline-end: 4px; }
.ds-casc__head > :nth-child(4) { grid-column: 2; }
.ds-casc__head > :nth-child(5) { text-align: end; }
.ds-casc__head > :nth-child(2), .ds-casc__head > :nth-child(4) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-casc__strip { position: relative; margin-top: 8px; direction: ltr; }
.ds-casc__strip > i { position: absolute; width: var(--size); height: var(--size); border-radius: min(2px, calc(var(--size) / 5)); background: var(--tier); outline: none; }
.ds-casc__strip > i[data-at] { box-shadow: 0 0 0 1px var(--ds-surface), 0 0 0 2.5px var(--ds-ink); z-index: 2; }
.ds-casc__strip > i:focus-visible { box-shadow: 0 0 0 1px var(--ds-surface), 0 0 0 3px var(--ds-focus); }
.ds-casc__new { position: absolute; z-index: 1; box-sizing: border-box; width: calc(var(--size) + 4px); height: calc(var(--size) + 4px); border: 1.5px solid var(--ds-ink); border-radius: 3px; pointer-events: none; }
.ds-casc .ds-casc__note { margin-top: 12px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
@container (max-width: 640px) {
  .ds-casc__sum { flex-direction: column; }
  .ds-casc__sum > div { flex: none; width: 100%; }
  .ds-casc__cols { grid-template-columns: minmax(0, 1fr); }
  .ds-casc__card { height: 188px; }
  .ds-casc__card > b { -webkit-line-clamp: 1; }
  .ds-casc__card > p { -webkit-line-clamp: 2; }
}
@media (prefers-reduced-motion: reduce) { .ds-casc__body { transition: none; } }
`;
