"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, Chevron, cx, formatCost, formatCount, formatDuration, formatPercent, isLive, kindColor, linear, nestSpans, niceTicks, plural, Rolling, rollup, Style, toggled, useControllable, useGlide, ChartError, type Run, type SpanNode } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { CodeBlock } from "./code-block-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Cost Waterfall – where the money of a run went: every bar starts where the one before it ended.
 * Built for this kit from specs/components/cost-waterfall.md.
 *
 * The total is not a sum of its own. It is the place where the last bar ends, so the two can't differ. A call whose
 * price nobody knows is named and has no bar; as a zero it would look free. And while a run is live, the largest step
 * changes all the time – so the order stands still for as long as someone points at the rows or is inside them.
 */

export type CostMode = "cost" | "tokens";
export type CostOrder = "largest" | "run";

export type CostWaterfallProps = {
  /** Cost and tokens are each span's own. A negative cost is a credit; a model call without one has an unknown price */
  run: Pick<Run, "spans" | "agents">;
  title?: string;
  mode?: CostMode;
  defaultMode?: CostMode;
  onModeChange?: (mode: CostMode) => void;
  /** Largest first, or as they ran */
  order?: CostOrder;
  defaultOrder?: CostOrder;
  onOrderChange?: (order: CostOrder) => void;
  /** Branches that are one bar */
  folded?: string[];
  defaultFolded?: string[];
  onFoldedChange?: (ids: string[]) => void;
  /** The step whose details are open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Px. Longer lists scroll under the axis */
  maxHeight?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const OWN = "\u0000own";
const known = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const tokensOf = (s: SpanNode) => (known(s.tokensIn) ? s.tokensIn : 0) + (known(s.tokensOut) ? s.tokensOut : 0);

/** It is over, it used a model, and nobody wrote down what it cost. A tool without a cost is simply free */
export const hasNoPrice = (s: SpanNode) => !known(s.cost) && (s.kind === "llm" || tokensOf(s) > 0) && !isLive(s.status) && s.status !== "queued" && s.status !== "skipped";
/** Took no money and no tokens, all the way down */
const isFree = (n: SpanNode): boolean => !n.cost && !tokensOf(n) && !hasNoPrice(n) && !(n.kind === "llm" && isLive(n.status)) && n.children.every(isFree);

export type CostRow = {
  node: SpanNode;
  depth: number;
  /** The id of the branch it is in */
  parent?: string;
  /** Where its bar starts and ends. `to` is smaller for a credit */
  from: number;
  to: number;
  /** Has steps that can be shown */
  branch: boolean;
  /** Calls without a price in it, itself included */
  unknown: number;
  /** A branch's own calls, apart from what it started */
  own?: boolean;
};

/**
 * The steps in a row, each from where the one before ended. A single root is the run itself and gets no row. With
 * `held`, siblings keep that order instead of being sorted again
 */
export function costSteps(roots: SpanNode[], { mode = "cost", order = "largest", folded = [], held }: { mode?: CostMode; order?: CostOrder; folded?: string[]; held?: Map<string, number> } = {}): { rows: CostRow[]; total: number; low: number; high: number; unknown: number; free: number; freeFailed: number } {
  const size = (n: SpanNode) => rollup(n)[mode];
  const stepsOf = (n: SpanNode): SpanNode[] => {
    const own = n.children.length > 0 && (n.cost || tokensOf(n) || hasNoPrice(n));
    return [...(own ? [{ ...n, id: n.id + OWN, children: [] }] : []), ...n.children].filter((c) => !isFree(c));
  };
  const sorted = (list: SpanNode[]) => {
    if (order === "run") return list;
    const at = (n: SpanNode) => held?.get(n.id) ?? Infinity;
    return [...list].sort((a, b) => (held && at(a) - at(b)) || size(b) - size(a) || a.start - b.start);
  };
  const rows: CostRow[] = [];
  let [low, high, unknown, free, freeFailed] = [0, 0, 0, 0, 0];
  const place = (n: SpanNode, from: number, depth: number, seen: boolean, parent?: string): CostRow => {
    const steps = stepsOf(n);
    const own = n.id.endsWith(OWN);
    const row: CostRow = { node: n, depth, parent, from, to: from, branch: steps.length > 0, unknown: 0, own: own || undefined };
    if (seen) rows.push(row);
    if (steps.length) {
      for (const s of sorted(steps)) {
        const r = place(s, row.to, depth + 1, seen && !folded.includes(n.id), n.id);
        row.to = r.to;
        row.unknown += r.unknown;
      }
    } else {
      row.to = from + size(n);
      row.unknown = hasNoPrice(n) ? 1 : 0;
      unknown += row.unknown;
    }
    low = Math.min(low, row.to);
    high = Math.max(high, row.to);
    return row;
  };
  const count = (n: SpanNode) => {
    if (n.kind !== "agent" && !n.children.length && isFree(n)) {
      free++;
      if (n.status === "failed") freeFailed++;
    }
    n.children.forEach(count);
  };
  roots.forEach(count);
  const top = roots.length === 1 && roots[0].children.length ? stepsOf(roots[0]) : roots.filter((r) => !isFree(r));
  let total = 0;
  for (const s of sorted(top)) total = place(s, total, 0, true).to;
  return { rows, total, low, high, unknown, free, freeFailed };
}

export function CostWaterfall({
  run, title = "Run cost", mode: modeProp, defaultMode = "cost", onModeChange, order: orderProp, defaultOrder = "largest", onOrderChange, folded: foldedProp, defaultFolded = [], onFoldedChange,
  openId: openProp, defaultOpenId = null, onOpenChange, maxHeight = 480, loading, error, onRetry, className,
}: CostWaterfallProps) {
  const uid = useId();
  const [mode, setMode] = useControllable(modeProp, defaultMode, onModeChange);
  const [order, setOrder] = useControllable(orderProp, defaultOrder, onOrderChange);
  const [folded, setFolded] = useControllable(foldedProp, defaultFolded, onFoldedChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [at, setAt] = useState<string | null>(null);
  const [pointed, setPointed] = useState(false);
  const [inside, setInside] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const jump = useRef<string | null>(null);

  const live = run.spans.some((s) => isLive(s.status));
  // An agent that failed because of its step is the same failure
  const failed = run.spans.filter((s) => s.status === "failed" && !run.spans.some((c) => c.parentId === s.id && c.status === "failed")).length;
  const roots = useMemo(() => nestSpans(run.spans).roots, [run.spans]);
  const last = useRef({ mode, order, places: new Map<string, number>() });
  // A person who changes the switch wants the new order, wherever their pointer is
  const hold = live && (pointed || inside) && last.current.mode === mode && last.current.order === order;
  const { rows, total, low, high, unknown, free, freeFailed } = costSteps(roots, { mode, order, folded, held: hold ? last.current.places : undefined });
  if (!hold) last.current = { mode, order, places: new Map(rows.map((r, i) => [r.node.id, i])) };
  useGlide(body);

  const write = mode === "cost" ? formatCost : (n: number) => formatCount(Math.round(n));
  const ticks = niceTicks(low, high || 1, 4);
  const names = ticks.map((t) => (t === 0 ? (mode === "cost" ? "$0" : "0") : write(t)));
  const marks = names.every((n, i) => ticks[i] === 0 || n.endsWith(".00")) ? names.map((n) => n.replace(/\.00$/, "")) : names;
  const pct = linear([ticks[0], ticks[ticks.length - 1]], [0, 100]);

  // One call, not a branch: a branch is only as expensive as what is in it
  const most = useMemo(() => {
    const all = costSteps(roots, { mode }).rows.filter((r) => !r.branch && r.to > r.from);
    return all.length > 2 ? all.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)) : null;
  }, [roots, mode]);
  const who = (n: SpanNode) => run.agents.find((a) => a.id === n.agentId);
  const nameOf = (r: CostRow) => (r.own ? `${who(r.node)?.name ?? r.node.name} itself` : r.node.kind === "agent" ? who(r.node)?.name ?? r.node.name : r.node.name);

  const focusRow = (id: string | undefined) => {
    const el = id === undefined ? null : body.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
    if (!el) return false;
    setAt(id!);
    el.focus();
    return true;
  };
  function showMost(r: CostRow) {
    const above = new Set<string>();
    for (let p = r.parent; p; p = run.spans.find((s) => s.id === p)?.parentId) above.add(p);
    setOpenId(r.node.id);
    if (folded.some((f) => above.has(f))) {
      // Its row isn't there before the next render
      jump.current = r.node.id;
      setFolded(folded.filter((f) => !above.has(f)));
    } else focusRow(r.node.id);
  }
  const land = (id: string) => (el: HTMLElement | null) => {
    if (!el || jump.current !== id) return;
    jump.current = null;
    el.focus();
  };
  function onKeyDown(e: KeyboardEvent, r: CostRow, i: number) {
    if (e.target !== e.currentTarget) return;
    const id = r.node.id;
    const shut = folded.includes(id);
    const go: Record<string, () => void> = {
      ArrowDown: () => focusRow(rows[i + 1]?.node.id),
      ArrowUp: () => focusRow(rows[i - 1]?.node.id),
      Home: () => focusRow(rows[0]?.node.id),
      End: () => focusRow(rows[rows.length - 1]?.node.id),
      ArrowRight: () => (r.branch && shut ? setFolded(toggled(folded, id)) : r.branch && focusRow(rows[i + 1]?.node.id)),
      ArrowLeft: () => (r.branch && !shut ? setFolded(toggled(folded, id)) : focusRow(r.parent)),
      Enter: () => setOpenId(openId === id ? null : id),
      " ": () => setOpenId(openId === id ? null : id),
      Escape: () => setOpenId(null),
    };
    if (!go[e.key] || (e.key === "Escape" && !openId)) return;
    e.preventDefault();
    go[e.key]();
  }
  const stop = rows.some((r) => r.node.id === at) ? at : rows[0]?.node.id;
  const first = loading && !run.spans.length;

  return (
    <Card as="section" className={cx("ds-cost", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="cost-waterfall">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && <Badge tone="info" live>Live</Badge>}
        {!live && failed > 0 && <Badge tone="danger">{failed} failed</Badge>}
        <SegmentedControl size="sm" aria-label="Measured in" options={[{ value: "cost", label: "Cost" }, { value: "tokens", label: "Tokens" }]} value={mode} onChange={setMode} />
      </header>
      <div className="ds-cost__sum">
        <p><strong>{first ? <Skeleton line width={88} height={18} /> : rows.length ? <Rolling key={mode} value={total} duration={320} format={write} /> : "–"}</strong>{rows.length > 0 && mode === "tokens" && " tokens"}</p>
        {mode === "cost" && unknown > 0 && <Badge tone="warning">Price unknown for {plural(unknown, "call")}</Badge>}
        {rows.length > 1 && <SegmentedControl size="sm" aria-label="Order" options={[{ value: "largest", label: "Largest first" }, { value: "run", label: "As it ran" }]} value={order} onChange={setOrder} />}
      </div>
      {most && total > 0 && <button type="button" className="ds-cost__most" onClick={() => showMost(most)}>{mode === "cost" ? "Most expensive" : "Most tokens"}: <span>{nameOf(most)}</span>, {formatPercent((most.to - most.from) / total)}</button>}
      <ChartError text={error} onRetry={onRetry} />
      {first ? (
        <div className="ds-cost__wait">{[78, 56, 64, 40, 30].map((w) => <Skeleton key={w} line={28} width={`${w}%`} height={12} />)}</div>
      ) : !rows.length ? !error && <p className="ds-cost__empty">{run.spans.length ? "Nothing cost money or tokens yet." : "No steps yet. Their cost shows up here as the run works."}</p> : (
        <div className="ds-cost__scroll" style={{ maxHeight }}>
          <div role="treegrid" aria-label={title}>
            <div className="ds-cost__row ds-cost__head" role="row">
              <span role="columnheader">Step</span>
              <div className="ds-cost__track" role="columnheader" aria-label="Share of the total">{ticks.map((t, i) => <span key={i} className="ds-cost__tick" aria-hidden="true" style={{ insetInlineStart: `${pct(t)}%` }}>{marks[i]}</span>)}</div>
              <span role="columnheader">{mode === "cost" ? "Cost" : "Tokens"}</span>
            </div>
            <div
              className="ds-cost__body" ref={body} role="rowgroup" onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)}
              onFocus={() => setInside(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setInside(false)}
            >
              <div className="ds-cost__grid" aria-hidden="true">
                {ticks.map((t, i) => <i key={i} data-zero={t === 0 || undefined} style={{ insetInlineStart: `${pct(t)}%` }} />)}
                <b style={{ insetInlineStart: `${pct(total)}%` }} />
              </div>
              {rows.map((r, i) => {
                const n = r.node;
                const shut = folded.includes(n.id);
                const open = openId === n.id;
                const amount = r.to - r.from;
                const priceless = mode === "cost" && r.unknown > 0 && amount === 0;
                const next = rows[i + 1];
                const mark = n.kind === "agent" && !r.own;
                return (
                  <div key={n.id} data-glide={n.id}>
                    <div
                      className="ds-cost__row" role="row" data-row={n.id} data-open={open || undefined} aria-level={r.depth + 1} aria-expanded={r.branch ? !shut : undefined} ref={land(n.id)}
                      tabIndex={n.id === stop ? 0 : -1} onFocus={() => setAt(n.id)} onKeyDown={(e) => onKeyDown(e, r, i)} onClick={() => setOpenId(open ? null : n.id)}
                    >
                      <div className="ds-cost__name" role="rowheader" style={{ paddingInlineStart: 8 + r.depth * 14 }}>
                        {r.branch ? <button type="button" tabIndex={-1} aria-label={`${shut ? "Show" : "Hide"} the steps of ${nameOf(r)}`} onClick={(e) => { e.stopPropagation(); setFolded(toggled(folded, n.id)); }}><Chevron open={!shut} /></button> : <i className="ds-cost__gap" />}
                        {mark ? <AgentMark id={n.agentId} color={who(n)?.color} working={n.status === "running"} /> : <i className="ds-cost__kind" style={{ background: kindColor[r.own ? "llm" : n.kind] }} />}
                        <span data-tool={(n.kind === "tool" && !r.own) || undefined} title={r.own ? undefined : n.name}>{nameOf(r)}</span>
                        {mark && <span className="ds-cost__sub">{n.name}</span>}
                        {!mark && !r.own && n.status === "failed" && <em data-bad="">Failed</em>}
                        {!mark && !r.own && n.status === "running" && <em>Running</em>}
                      </div>
                      <div className="ds-cost__track" role="gridcell" aria-label={total > 0 && !priceless ? `${formatPercent(amount / total)} of the total` : undefined}>
                        {/* A step's end is where the next one starts: the line between them shows that they add up */}
                        {next && !open && next.from === r.to && <i className="ds-cost__link" data-through={amount === 0 || undefined} style={{ insetInlineStart: `${pct(r.to)}%` }} />}
                        {!priceless && amount !== 0 && (
                          <span className="ds-cost__fill" data-thin={(r.branch && !shut) || undefined} data-live={(n.status === "running" && !r.branch) || undefined} style={{ insetInlineStart: `${pct(Math.min(r.from, r.to))}%`, width: `max(2px, ${Math.abs(pct(r.to) - pct(r.from))}%)`, color: amount < 0 ? "var(--ds-green)" : n.status === "failed" && !r.branch ? "var(--ds-red)" : kindColor[r.own ? "llm" : n.kind] }} />
                        )}
                      </div>
                      <span className="ds-cost__amount" role="gridcell" data-quiet={priceless || amount === 0 || undefined}>{priceless ? "Unknown" : amount === 0 && isLive(n.status) ? "–" : write(amount)}</span>
                    </div>
                    {open && <Details row={r} onClose={() => { setOpenId(null); focusRow(n.id); }} />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {free > 0 && rows.length > 0 && <p className="ds-cost__free">{plural(free, "step")} without cost or tokens {free === 1 ? "is" : "are"} not listed{freeFailed > 0 && (free === 1 ? ". It failed" : `, ${freeFailed} of them failed`)}.</p>}
      {/* Without the total while it runs: that changes all the time */}
      <Announce>{first || !run.spans.length ? "" : live ? "Running" : `Finished${failed ? `, ${failed} failed` : ""}: ${write(total)}${mode === "tokens" ? " tokens" : ""}${mode === "cost" && unknown ? `, price unknown for ${plural(unknown, "call")}` : ""}`}</Announce>
    </Card>
  );
}

const asText = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

function Details({ row, onClose }: { row: CostRow; onClose: () => void }) {
  const { node: n, branch } = row;
  const sum = rollup(n);
  const facts: [string, string | undefined][] = branch
    ? [["Cost", formatCost(sum.cost)], ["Tokens", formatCount(sum.tokens)], ["Price unknown for", row.unknown ? plural(row.unknown, "call") : undefined]]
    : [["Cost", known(n.cost) ? formatCost(n.cost) : hasNoPrice(n) ? "Unknown" : undefined], ["Tokens in", known(n.tokensIn) ? formatCount(n.tokensIn) : undefined], ["Tokens out", known(n.tokensOut) ? formatCount(n.tokensOut) : undefined], ["Model", n.model], ["Took", n.end !== undefined ? formatDuration(n.end - n.start) : undefined]];
  return (
    <div className="ds-cost__details" role="row" onKeyDown={(e) => { if (e.key !== "Escape" || e.defaultPrevented) return; e.preventDefault(); onClose(); }}>
      <div role="gridcell">
        <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {n.detail && <p>{n.detail}</p>}
        {!branch && !row.own && n.error && <p className="ds-cost__error">{n.error}</p>}
        {!row.own && n.input !== undefined && <CodeBlock language="json" filename="Input" code={asText(n.input)} />}
        {!row.own && n.output !== undefined && <CodeBlock language={typeof n.output === "string" ? "text" : "json"} filename="Output" code={asText(n.output)} />}
      </div>
    </div>
  );
}

const css = `
.ds-cost.ds-cost { container-type: inline-size; gap: 0; padding: 12px 0 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); overflow: clip; }
.ds-cost header { display: flex; align-items: center; gap: 8px; min-height: 24px; padding: 0 16px; }
.ds-cost h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cost header > :not(h3) { flex: none; }
.ds-cost header > :last-child { margin-inline-start: auto; }
.ds-cost p { margin: 0; }
.ds-cost__sum { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 28px; margin-top: 6px; padding: 0 16px; color: var(--ds-muted); }
.ds-cost__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-cost__sum > :last-child:not(p, .ui-bdgc) { margin-inline-start: auto; }
.ds-cost__most { all: unset; box-sizing: border-box; display: flex; width: fit-content; max-width: calc(100% - 32px); margin: 2px 16px 0; font-size: 12px; line-height: 16px; white-space: pre; color: var(--ds-muted); font-variant-numeric: tabular-nums; cursor: pointer; border-radius: var(--ds-radius-sm); }
.ds-cost__most span { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--ds-ink); }
.ds-cost__most:hover span { text-decoration: underline; text-underline-offset: 3px; }
.ds-cost__most:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-cost > .ds-cherr { margin: 12px 16px; }
.ds-cost__scroll { margin-top: 12px; overflow-y: auto; overflow-x: clip; }
.ds-cost [role="treegrid"] { --name: minmax(150px, 34%); --sum: 80px; }
.ds-cost__row { position: relative; display: grid; grid-template-columns: var(--name) minmax(0, 1fr) var(--sum); align-items: center; height: 28px; cursor: pointer; outline: none; }
.ds-cost__row:is(:hover, [data-open]):not(.ds-cost__head) { background: var(--ds-subtle); }
.ds-cost__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-sm); }
.ds-cost__head { position: sticky; z-index: 2; top: 0; height: 24px; background: var(--ds-surface); border-block: 0.5px solid var(--ds-border); font-size: 11px; line-height: 16px; color: var(--ds-muted); cursor: default; }
.ds-cost__head > :first-child { padding-inline-start: 16px; }
.ds-cost__head > :last-child { padding-inline-end: 16px; text-align: end; }
.ds-cost__track { position: relative; height: 100%; }
.ds-cost__tick { position: absolute; top: 50%; transform: translate(-50%, -50%); white-space: nowrap; font-variant-numeric: tabular-nums; transition: inset-inline-start var(--ds-dur-4) var(--ds-ease); }
.ds-cost__tick:dir(rtl) { transform: translate(50%, -50%); }
.ds-cost__body { position: relative; padding-block: 4px; }
.ds-cost__grid { position: absolute; inset-block: 0; inset-inline: max(150px, 34%) var(--sum); pointer-events: none; }
.ds-cost__grid :is(i, b) { position: absolute; inset-block: 0; width: 1px; background: var(--ds-grid-line); }
.ds-cost__grid i[data-zero] { background: var(--ds-border-strong); }
.ds-cost__grid b { width: 0; border-inline-start: 1px dashed var(--ds-muted); background: none; transition: inset-inline-start var(--ds-dur-4) var(--ds-ease); }
.ds-cost__name { display: flex; align-items: center; gap: 6px; min-width: 0; padding-inline-end: 12px; }
.ds-cost__name > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-cost__name > span:first-of-type { flex: 0 1 auto; min-width: 24px; }
.ds-cost__name > span[data-tool] { font: 400 12px/20px var(--ds-font-mono); }
.ds-cost__name > .ds-cost__sub { flex: 1 1 0; min-width: 0; font-size: 12px; color: var(--ds-muted); }
.ds-cost__name em { flex: none; font-style: normal; font-size: 11px; line-height: 16px; color: var(--ds-info); }
.ds-cost__name em[data-bad] { color: var(--ds-danger); }
.ds-cost__name button { all: unset; display: grid; place-items: center; flex: none; width: 16px; height: 20px; color: var(--ds-muted); cursor: pointer; border-radius: 4px; }
.ds-cost__name button:hover { color: var(--ds-ink); background: var(--ds-subtle-strong); }
.ds-cost__gap { flex: none; width: 16px; }
.ds-cost__kind { flex: none; width: 8px; height: 8px; margin: 4px; border-radius: 2.5px; }
.ds-cost__fill { position: absolute; top: 8px; height: 12px; border-radius: 3px; background: color-mix(in srgb, currentColor 34%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 60%, transparent); transition: inset-inline-start var(--ds-dur-4) var(--ds-ease), width var(--ds-dur-4) var(--ds-ease), top var(--ds-dur-3) var(--ds-ease), height var(--ds-dur-3) var(--ds-ease); }
.ds-cost__fill[data-thin] { top: 11px; height: 6px; background: color-mix(in srgb, currentColor 26%, var(--ds-surface)); }
.ds-cost__fill[data-live] { border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-cost__link { position: absolute; z-index: 1; top: 20px; height: 16px; width: 1px; margin-inline-start: -0.5px; background: var(--ds-border-strong); pointer-events: none; }
.ds-cost__link[data-through] { top: 8px; height: 28px; }
.ds-cost__amount { padding-inline-end: 16px; text-align: end; font-variant-numeric: tabular-nums; }
.ds-cost__amount[data-quiet] { color: var(--ds-muted); }
.ds-cost__details > div { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 8px 16px 12px 32px; background: var(--ds-surface); border-block: 0.5px solid var(--ds-border); }
.ds-cost dl { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 0; font-size: 12px; line-height: 16px; }
.ds-cost dl > div { display: flex; gap: 6px; }
.ds-cost dt { color: var(--ds-muted); }
.ds-cost dd { margin: 0; font-variant-numeric: tabular-nums; }
.ds-cost__details p { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-cost__details .ds-cost__error { padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); font: 400 12px/20px var(--ds-font-mono); }
.ds-cost__free { padding: 8px 16px 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-cost__wait { display: grid; padding: 12px 16px; }
.ds-cost__empty { padding: 24px 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
/* Narrow: name and amount on one line, the bar across the whole width under them */
@container (max-width: 520px) {
  .ds-cost__row { grid-template-columns: minmax(0, 1fr) auto; height: auto; padding-block: 4px 2px; }
  .ds-cost__row > .ds-cost__track { grid-row: 2; grid-column: 1 / -1; height: 20px; margin-inline: 24px; }
  /* The lines belong to the bars, not to the words above them */
  .ds-cost__row:not(.ds-cost__head) > :not(.ds-cost__track) { background: var(--ds-surface); }
  .ds-cost__row:is(:hover, [data-open]):not(.ds-cost__head) > :not(.ds-cost__track) { background: var(--ds-subtle-solid); }
  .ds-cost__row .ds-cost__fill { top: 4px; }
  .ds-cost__row .ds-cost__fill[data-thin] { top: 7px; }
  .ds-cost__head { height: 24px; padding: 0; }
  .ds-cost__head > span { position: absolute; clip-path: inset(50%); }
  .ds-cost__grid { inset-inline: 24px; }
  .ds-cost__link { display: none; }
}
@media (pointer: coarse) { .ds-cost__name button { width: 24px; height: 28px; } }
@media (prefers-reduced-motion: reduce) { .ds-cost :is(.ds-cost__fill, .ds-cost__tick, .ds-cost__grid b) { transition: none; } }
`;
