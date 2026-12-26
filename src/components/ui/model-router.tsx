"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { allot, Announce, Change, changeWords, ChartError, cx, FlowPlot, Fold, formatCost, formatDuration, formatPercent, keepColors, listed, NodeCard, placeFlow, Rolling, Style, useAction, useFlowTrace, useSize, type FlowPlan } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Model Router – how a gateway splits its traffic across models, and what another split would cost.
 * Built for this kit from specs/components/model-router.md.
 *
 * Each band ends at the row of its model, so drawing and table are one thing and no number is written twice. Bands have
 * to fit into rows: the scale comes from the largest share in ANY strategy, or the picture would change its measure
 * together with the split. Picking a strategy is a draft. Until it is deployed the card says so, and every changed
 * share keeps the live one under it.
 */

export type RouterModel = {
  id: string;
  name: string;
  provider?: string;
  /** 16px. The kit ships none: pass a logo only if you may use it */
  logo?: ReactNode;
  /** Any CSS color. Without one the id picks it */
  color?: string;
  /** Dollars per million tokens */
  price?: number;
  /** Ms: 95 of 100 answers are faster */
  p95?: number;
};
/** Shares by model id, in any scale: they are evened out to 100%. None at all means the same for every model */
export type RouterStrategy = { id: string; label: string; shares: Record<string, number> };
export type RouterPolicy = { strategy: string; version: number };

export type ModelRouterProps = {
  /** From top to bottom. This order stays, whatever the shares are */
  models: RouterModel[];
  /** What to switch between: "Cost", "Balanced", "Quality" */
  strategies: RouterStrategy[];
  /** What is deployed now */
  live: RouterPolicy;
  title?: string;
  /** Where the traffic comes in: "chat-prod" */
  environment?: string;
  /** Under it: "1.2M requests a day" */
  traffic?: string;
  /** The picked strategy. Left out, it starts at the live one and follows it */
  strategy?: string;
  defaultStrategy?: string;
  onStrategyChange?: (strategy: string) => void;
  /** Gets the policy with its new version, one up. Return a promise and the button waits for it; a rejection shows its reason */
  onDeploy?: (policy: RouterPolicy) => void | Promise<unknown>;
  /** Rows before "12 more" */
  max?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- Shares and prices ---------- */

const amount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
export type RouterShare = { id: string; /** 0 to 1, exact */ share: number; /** In percent, as printed: all of them add up to exactly 100 */ percent: number };

/** Evens the shares out to 100%, also as printed: whole percents if they are, one digit otherwise */
export function splitTraffic(models: RouterModel[], strategy?: RouterStrategy): RouterShare[] {
  const given = models.map((m) => amount(strategy?.shares[m.id]));
  const total = given.reduce((a, b) => a + b, 0);
  const shares = given.map((v) => (total ? v / total : 1 / models.length));
  const whole = shares.every((s) => Math.abs(s * 100 - Math.round(s * 100)) < 1e-6);
  const printed = allot(shares, whole ? 100 : 1000);
  return models.map((m, i) => ({ id: m.id, share: shares[i], percent: whole ? printed[i] : printed[i] / 10 }));
}

/** Dollars per million tokens over the whole split. Null when a model that gets traffic has no price */
export function blendPrice(models: RouterModel[], split: RouterShare[]): number | null {
  let sum = 0;
  for (const [i, m] of models.entries()) {
    if (split[i].share > 0 && !Number.isFinite(m.price)) return null;
    sum += split[i].share * (m.price ?? 0);
  }
  return models.length ? sum : null;
}

/** Px */
const ROW = 44;
const HEAD = 28;
const WIDEST = ROW - 10;
const GATE = "\u0001gateway";
const REST = "\u0001rest";

/** One band per row, all in the scale at which the largest share of any strategy still fits into its row */
export function routerPlan(rows: { id: string; share: number }[], largest: number): FlowPlan {
  const plan = placeFlow([[GATE], rows.map((r) => r.id)], rows.map((r) => ({ id: r.id, from: GATE, to: r.id, value: r.share })), WIDEST / Math.max(largest, 1e-6), { gap: 0 });
  const middle = (rows.length * ROW) / 2;
  const gate = plan.nodes[0];
  const top = new Map(rows.map((r, i) => [r.id, i * ROW + ROW / 2]));
  const at = middle - gate.size / 2;
  return {
    ...plan,
    nodes: plan.nodes.map((n) => ({ ...n, at: n.id === GATE ? at : top.get(n.id)! - n.size / 2 })),
    bands: plan.bands.map((b) => ({ ...b, at0: b.at0 - gate.at + at, at1: top.get(b.to)! - b.size / 2 })),
  };
}

const NARROW = 520;
const perMillion = " per 1M tokens";

export function ModelRouter({
  models, strategies, live: liveProp, title = "Model router", environment = "Gateway", traffic = "All traffic", strategy: strategyProp, defaultStrategy, onStrategyChange, onDeploy, max = 8, loading, error, onRetry, className,
}: ModelRouterProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const { width } = useSize(space);
  const { width: length } = useSize(plot);
  const [draft, setDraft] = useState<string | null>(defaultStrategy ?? null);
  // What went out from here, until `live` says something new
  const [sent, setSent] = useState<{ over: string; policy: RouterPolicy } | null>(null);
  const [whole, setWhole] = useState(false);
  const colors = useRef(new Map<string, string>());
  const { busy, error: failed, run, clearError } = useAction(root, heading);

  const over = `${liveProp.version} ${liveProp.strategy}`;
  const live = sent?.over === over ? sent.policy : liveProp;
  const find = (id: string) => strategies.find((s) => s.id === id);
  const picked = strategyProp ?? draft ?? live.strategy;
  const strategy = find(picked) ?? find(live.strategy) ?? strategies[0];
  const changed = !!strategy && strategy.id !== live.strategy;
  const pick = (id: string) => {
    if (id === strategy?.id) return;
    clearError();
    setDraft(id === live.strategy ? null : id);
    onStrategyChange?.(id);
  };
  const deploy = () => {
    const policy = { strategy: strategy.id, version: live.version + 1 };
    void run("deploy", () => onDeploy!(policy), { done: () => { setSent({ over, policy }); setDraft(null); }, fallback: `That didn't work. v${live.version} is still live.` });
  };

  const split = useMemo(() => splitTraffic(models, strategy), [models, strategy]);
  const before = useMemo(() => splitTraffic(models, strategies.find((s) => s.id === live.strategy)), [models, strategies, live.strategy]);
  const [price, was] = [blendPrice(models, split), blendPrice(models, before)];
  const change = changed && price !== null && was ? (price - was) / was : null;
  const unpriced = models.filter((m, i) => split[i].share > 0 && !Number.isFinite(m.price)).map((m) => m.name);

  const { rows, plan } = useMemo(() => {
    const all = strategies.length ? strategies.map((s) => splitTraffic(models, s)) : [splitTraffic(models)];
    const most = models.map((_, i) => Math.max(...all.map((s) => s[i].share)));
    // The same ones are folded in every strategy: those that never get much
    const small = models.length > max + 1 ? new Set(models.map((m, i) => ({ id: m.id, most: most[i] })).sort((a, b) => b.most - a.most).slice(max).map((m) => m.id)) : new Set<string>();
    const shown = models.flatMap((m, i) => (whole || !small.has(m.id) ? [{ model: m, split: split[i], before: before[i] }] : []));
    const hidden = whole ? [] : split.filter((s) => small.has(s.id));
    const rest = { count: small.size, share: hidden.reduce((s, x) => s + x.share, 0), percent: Math.round(hidden.reduce((s, x) => s + x.percent, 0) * 10) / 10 };
    const folded = Math.max(0, ...all.map((s) => s.reduce((n, x) => n + (small.has(x.id) ? x.share : 0), 0)));
    return { rows: { shown, rest }, plan: routerPlan([...shown.map((r) => r.split), ...(hidden.length ? [{ id: REST, share: rest.share }] : [])], Math.max(...most, folded, 1e-6)) };
  }, [models, strategies, split, before, max, whole]);
  const trace = useFlowTrace(plan.bands, 1);
  keepColors(colors.current, models.filter((m) => !m.color).map((m) => m.id));
  const colorOf = (id: string) => models.find((m) => m.id === id)?.color ?? colors.current.get(id) ?? "var(--ds-slate)";

  const waiting = loading && !models.length;
  const nothing = !models.length;
  const narrow = width > 0 && width < NARROW;
  const priced = models.some((m) => Number.isFinite(m.price));
  const timed = models.some((m) => Number.isFinite(m.p95));
  const cost = (v: number | undefined) => (Number.isFinite(v) ? formatCost(v!) : "–");
  const height = HEAD + (rows.shown.length + (rows.rest.count && !whole ? 1 : 0)) * ROW;
  const state = busy ? `Deploying v${live.version + 1}` : changed ? `v${live.version}, ${find(live.strategy)?.label ?? live.strategy}, is still live` : `v${live.version} is live`;

  return (
    <Card as="section" ref={root} className={cx("ds-mrou", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="model-router">{css}</Style>
      <header>
        <h3 id={uid} ref={heading} tabIndex={-1} title={title}>{title}</h3>
        {changed && !nothing && <Badge tone="warning">Not deployed</Badge>}
        {strategies.length > 1 && !nothing && <SegmentedControl size="sm" aria-label="Strategy" disabled={busy !== null} options={strategies.map((s) => ({ value: s.id, label: s.label }))} value={strategy.id} onChange={pick} />}
      </header>
      <p className="ds-mrou__sum">
        {waiting ? <Skeleton line={28} width={148} height={18} /> : nothing ? <strong>–</strong> : priced && (
          <>
            <span><strong>{price === null ? "–" : <Rolling value={price} duration={420} format={formatCost} />}</strong>{perMillion}{changed && was !== null && `, live ${formatCost(was)}`}</span>
            {change !== null && <span className="ds-mrou__change"><Change value={change} lowerIsBetter /> against v{live.version}</span>}
          </>
        )}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      <div ref={space}>
        {waiting ? <div className="ds-mrou__wait" aria-hidden="true">{[64, 48, 56].map((w) => <div key={w}><Skeleton width="100%" height={20} /><Skeleton line width={`${w}%`} /></div>)}</div> : nothing ? !error && <p className="ds-mrou__empty">No models to route to. Add one to the gateway and it gets a row here.</p> : (
          <div className="ds-mrou__body" data-narrow={narrow || undefined}>
            {!narrow && (
              <div className="ds-mrou__gate" style={{ marginTop: HEAD, height: height - HEAD }}>
                <NodeCard node={GATE} name={environment} line={traffic} style={{ minHeight: plan.nodes[0].size + 16 }} />
              </div>
            )}
            <div className="ds-mrou__plot" ref={plot} style={{ marginTop: HEAD, height: height - HEAD }}>
              {length > 0 && <FlowPlot plan={plan} length={length} across={height - HEAD} place={(n) => (n.id === GATE ? 0 : length - 3)} color={(id) => (id === GATE || id === REST ? "var(--ds-slate)" : colorOf(id))} lit={trace.lit} />}
            </div>
            <table>
              <thead>
                <tr><th scope="col">Model</th><th scope="col">Share</th>{priced && !narrow && <th scope="col">Per 1M tokens</th>}{timed && !narrow && <th scope="col">p95</th>}</tr>
              </thead>
              <tbody>
                {rows.shown.map(({ model, split: now, before: then }) => {
                  const { onPointerEnter, onPointerLeave } = trace.item(model.id);
                  const second = narrow ? [priced && cost(model.price), timed && formatDuration(model.p95 ?? NaN)].filter(Boolean).join(" · ") : model.provider;
                  return (
                    <tr key={model.id} data-none={now.share <= 0 || undefined} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
                      <th scope="row">
                        <span className="ds-mrou__name">{model.logo && <span>{model.logo}</span>}<span title={[model.name, model.provider].filter(Boolean).join(", ")}>{model.name}</span></span>
                        {second && <span className="ds-mrou__more">{second}</span>}
                      </th>
                      <td>{now.percent}%{changed && now.percent !== then.percent && <span className="ds-mrou__more">live {then.percent}%</span>}</td>
                      {priced && !narrow && <td>{cost(model.price)}</td>}
                      {timed && !narrow && <td>{formatDuration(model.p95 ?? NaN)}</td>}
                    </tr>
                  );
                })}
                {rows.rest.count > 0 && (
                  <tr data-rest="">
                    <th scope="row"><button type="button" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show fewer" : `${rows.rest.count} more`}</button></th>
                    <td>{!whole && `${rows.rest.percent}%`}</td>{priced && !narrow && <td />}{timed && !narrow && <td />}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!nothing && unpriced.length > 0 && priced && <p className="ds-mrou__note">No price for {listed(unpriced)}, so there is no price for the whole split.</p>}
      {!nothing && (
        <footer>
          <p>{state}</p>
          <Fold open={changed && !!onDeploy}>
            <span className="ds-mrou__acts">
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run("revert", () => pick(live.strategy))}>Revert</Button>
              <Button size="sm" variant="primary" loading={busy === "deploy"} onClick={deploy}>Deploy v{live.version + 1}</Button>
            </span>
          </Fold>
        </footer>
      )}
      <Fold open={!!failed}><p className="ds-mrou__error" role={failed ? "alert" : undefined}>{failed?.text ?? ""}</p></Fold>
      <Announce>{waiting || nothing ? "" : busy ? state : `${strategy ? `${strategy.label}, ` : ""}${price === null ? "price unknown" : formatCost(price) + perMillion}${change !== null ? `, ${changeWords(change)}` : ""}. ${changed ? "Not deployed" : state}`}</Announce>
    </Card>
  );
}

const css = `
.ds-mrou.ds-mrou { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-mrou header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 24px; }
.ds-mrou h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); }
.ds-mrou h3:focus { outline: none; }
.ds-mrou h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mrou header > :last-child:not(h3, .ui-bdgc) { flex: none; margin-inline-start: auto; }
.ds-mrou p { margin: 0; }
.ds-mrou .ds-mrou__sum { display: flex; flex-wrap: wrap; align-items: baseline; margin-block: 6px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-mrou__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-mrou__change { display: flex; align-items: center; gap: 6px; margin-inline-start: auto; font-size: 12px; line-height: 16px; }
.ds-mrou > .ds-cherr { margin-bottom: 0; }
.ds-mrou__body { display: grid; grid-template-columns: 148px minmax(0, 1fr) minmax(0, 60%); }
.ds-mrou__body[data-narrow] { grid-template-columns: 44px minmax(0, 1fr); }
.ds-mrou__gate { display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; min-width: 0; }
/* As high as what leaves it, so that the bar lies on its straight side */
.ds-mrou__gate .ds-node { display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; }
.ds-mrou table { width: 100%; height: fit-content; border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
.ds-mrou :is(th, td) { box-sizing: border-box; padding: 0 0 0 12px; text-align: end; font-weight: 400; vertical-align: middle; }
.ds-mrou :is(th:first-child) { text-align: start; }
.ds-mrou thead tr { height: 28px; }
.ds-mrou thead th { width: 74px; padding-bottom: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); white-space: nowrap; }
.ds-mrou thead th:first-child { width: auto; }
.ds-mrou thead th:nth-child(3) { width: 96px; }
.ds-mrou thead th:nth-child(4) { width: 56px; }
.ds-mrou tbody tr { height: 44px; }
.ds-mrou tbody tr:hover > * { background: var(--ds-subtle); }
.ds-mrou tbody tr[data-none] { color: var(--ds-muted); }
.ds-mrou__name { display: flex; align-items: center; gap: 6px; }
.ds-mrou__name > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mrou__name > :not(:last-child) { flex: none; display: grid; place-items: center; width: 16px; height: 16px; }
.ds-mrou__more { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-mrou tr button { all: unset; margin-inline-start: -4px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-mrou tr button:hover { color: var(--ds-ink); }
.ds-mrou tr button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 0; }
.ds-mrou p.ds-mrou__note { margin-top: 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-mrou footer { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; box-sizing: border-box; min-height: 40.5px; margin-top: 12px; padding-top: 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-mrou footer > p { flex: 1; min-width: 0; }
.ds-mrou__acts { display: flex; gap: 6px; padding: 2px; margin: -2px; white-space: nowrap; }
.ds-mrou p.ds-mrou__error { margin-top: 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); overflow-wrap: anywhere; }
.ds-mrou p.ds-mrou__empty { padding: 24px 0 28px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-mrou__wait > div { display: grid; grid-template-columns: 36% minmax(0, 1fr); align-items: center; gap: 12px; height: 44px; }
@container (max-width: 480px) { .ds-mrou__change { margin-inline-start: 0; flex-basis: 100%; } .ds-mrou thead th { width: 64px; } }
@media (pointer: coarse) { .ds-mrou tr button { padding-block: 8px; } }
`;
