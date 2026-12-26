"use client";

import { Fragment, useId, useMemo, useRef, type ReactNode } from "react";
import { AiBrain01Icon, BubbleChatIcon, Database01Icon, File01Icon, Settings01Icon, UserIcon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, Change, ChartError, changeWords, cx, formatNumber, formatCost, formatCount, formatPercent, listed, NodeDetails, Rolling, Style, useControllable, useSize, placeCards, FlowCards, FLOW_CARD, type Fact, type FlowCard } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Token Flow – where an agent's tokens and money went: from what filled the prompt, through each model, to what came of it.
 * Built for this kit from specs/components/token-flow.md.
 *
 * All three columns have to add up to the same total, in tokens and in dollars, or the picture lies. So a model that
 * takes in more than it accounts for gets a band to "Missing", and one that puts out more than came in one from
 * "Unknown". The other hard part is room: a source of 0.1% needs a card as high as any other, so cards push the
 * bands apart, and the one scale of the diagram gives way until everything fits.
 */

export type TokenUnit = "tokens" | "cost";
/** Decides about icon and color of a source, with the same colors as in Context Map */
export type TokenKind = "system" | "tools" | "memory" | "files" | "results" | "chat" | "user";
export type TokenSource = { id: string; label: string; kind?: TokenKind; /** Any CSS color, instead of the one of its kind */ color?: string };
export type TokenModel = { id: string; label: string; /** 16px. The kit ships none: pass a logo only if you may use it */ logo?: ReactNode; /** Dollars per million tokens, for links without a cost of their own */ price?: number };
export type TokenOutcome = { id: string; label: string; /** Paid for, and nothing came of it: retried, cancelled */ wasted?: boolean };
/** From a source to a model, or from a model to an outcome. The same pair twice is added up. Cost in dollars */
export type TokenLink = { from: string; to: string; tokens: number; cost?: number };

export type TokenFlowProps = {
  sources: TokenSource[];
  models: TokenModel[];
  outcomes: TokenOutcome[];
  links: TokenLink[];
  title?: string;
  unit?: TokenUnit;
  defaultUnit?: TokenUnit;
  onUnitChange?: (unit: TokenUnit) => void;
  /** The totals of the run before. Left out while `live`: half a run is always cheaper */
  previous?: { tokens?: number; cost?: number };
  /** The run is still going */
  live?: boolean;
  /** Px. More cards than fit make it taller */
  height?: number;
  /** Cards per column. What is smallest shares the last one */
  max?: number;
  /** The card whose details are open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- Everything adds up ---------- */

export type TokenNode = { id: string; label: string; column: 0 | 1 | 2; kind?: TokenKind; color?: string; logo?: ReactNode; price?: number; wasted?: boolean; /** Names of the small ones that share this card */ parts?: string[]; /** Made up here, because something is missing in the numbers */ gap?: boolean };
export type TokenBand = { id: string; from: string; to: string; tokens: number; cost: number };
// Not \u0000: CSS.escape turns that into another character, and no selector finds the card again
export const LOST = "\u0001lost";
export const UNKNOWN = "\u0001unknown";
const REST = "\u0001rest";
const amount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
const known = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const sum = (list: TokenBand[], unit: TokenUnit) => list.reduce((s, l) => s + l[unit], 0);

/** Bands and cards whose three columns have the same total in both units. `priced` is false when no cost is known at all */
export function balanceTokens({ sources, models, outcomes, links, max = 7 }: Pick<TokenFlowProps, "sources" | "models" | "outcomes" | "links" | "max">): { nodes: TokenNode[]; bands: TokenBand[]; priced: boolean; /** Models without a price or a cost */ unpriced: string[] } {
  const isSource = new Set(sources.map((s) => s.id));
  const isModel = new Set(models.map((m) => m.id));
  const isOutcome = new Set(outcomes.map((o) => o.id));
  const real = links.filter((l) => amount(l.tokens) > 0 && ((isSource.has(l.from) && isModel.has(l.to)) || (isModel.has(l.from) && isOutcome.has(l.to))));
  // What a token of this model costs: its price, or what the links that have a cost say
  const rate = new Map<string, number | undefined>(models.map((m) => {
    const mine = real.filter((l) => (l.from === m.id || l.to === m.id) && known(l.cost));
    const tokens = mine.reduce((s, l) => s + l.tokens, 0);
    return [m.id, known(m.price) ? m.price / 1e6 : tokens ? mine.reduce((s, l) => s + l.cost!, 0) / tokens : undefined];
  }));
  const through = (id: string) => real.reduce((s, l) => s + (l.from === id || l.to === id ? l.tokens : 0), 0);
  // The small ones share a card, and the same ones do in every unit
  const fold = (ids: string[], column: string): Map<string, string> => {
    if (ids.length <= max) return new Map();
    return new Map([...ids].sort((a, b) => through(b) - through(a)).slice(max - 1).map((id) => [id, REST + column]));
  };
  const [smallSources, smallModels] = [fold(sources.map((s) => s.id), "s"), fold(models.map((m) => m.id), "m")];
  const place = (id: string) => smallSources.get(id) ?? smallModels.get(id) ?? id;

  const by = new Map<string, TokenBand>();
  const add = (from: string, to: string, tokens: number, cost: number) => {
    const id = `${from}>${to}`;
    const old = by.get(id);
    by.set(id, { id, from, to, tokens: tokens + (old?.tokens ?? 0), cost: cost + (old?.cost ?? 0) });
  };
  for (const l of real) add(place(l.from), place(l.to), l.tokens, known(l.cost) ? amount(l.cost) : l.tokens * (rate.get(isModel.has(l.to) ? l.to : l.from) ?? 0));

  const hubs = [...new Set(models.map((m) => place(m.id)))];
  for (const hub of hubs) {
    const came = [...by.values()].filter((b) => b.to === hub);
    const left = [...by.values()].filter((b) => b.from === hub);
    const gap = { tokens: sum(came, "tokens") - sum(left, "tokens"), cost: sum(came, "cost") - sum(left, "cost") };
    // Prices are rounded somewhere on their way. Up to half a percent isn't money that went missing
    if (left.length && came.length && Math.abs(gap.cost) <= sum(came, "cost") * 0.005 && sum(left, "cost") > 0) {
      const even = sum(came, "cost") / sum(left, "cost");
      left.forEach((b) => (b.cost *= even));
      gap.cost = 0;
    }
    const more = (v: number, whole: number) => (v > whole * 1e-9 ? v : 0);
    const lost = [more(gap.tokens, sum(came, "tokens")), more(gap.cost, sum(came, "cost"))];
    const extra = [more(-gap.tokens, sum(left, "tokens")), more(-gap.cost, sum(left, "cost"))];
    if (lost[0] || lost[1]) add(hub, LOST, lost[0], lost[1]);
    if (extra[0] || extra[1]) add(UNKNOWN, hub, extra[0], extra[1]);
  }
  const bands = [...by.values()];
  const used = (id: string) => bands.some((b) => b.from === id || b.to === id);
  const rest = (small: Map<string, string>, column: 0 | 1, all: { id: string; label: string }[], what: string): TokenNode[] =>
    small.size ? [{ id: [...small.values()][0], label: `${small.size} ${what}`, column, parts: all.filter((x) => small.has(x.id)).map((x) => x.label) }] : [];
  const nodes: TokenNode[] = [
    ...sources.filter((s) => !smallSources.has(s.id)).map((s): TokenNode => ({ ...s, column: 0 })), ...rest(smallSources, 0, sources, "smaller"),
    ...(used(UNKNOWN) ? [{ id: UNKNOWN, label: "Unknown", column: 0, gap: true } as const] : []),
    ...models.filter((m) => !smallModels.has(m.id)).map((m): TokenNode => ({ ...m, column: 1 })), ...rest(smallModels, 1, models, "smaller"),
    ...outcomes.map((o): TokenNode => ({ ...o, column: 2 })),
    ...(used(LOST) ? [{ id: LOST, label: "Missing", column: 2, gap: true } as const] : []),
  ];
  const quiet = (m: TokenModel) => !real.some((l) => l.from === m.id || l.to === m.id);
  return { nodes, bands, priced: sum(bands, "cost") > 0, unpriced: models.filter((m) => !quiet(m) && rate.get(m.id) === undefined && !real.some((l) => (l.from === m.id || l.to === m.id) && known(l.cost))).map((m) => m.label) };
}



/* ---------- The component ---------- */

const KINDS: Record<TokenKind, { color: string; icon: typeof File01Icon }> = {
  system: { color: "var(--ds-slate)", icon: Settings01Icon },
  tools: { color: "var(--ds-teal)", icon: Wrench01Icon },
  memory: { color: "var(--ds-purple)", icon: AiBrain01Icon },
  files: { color: "var(--ds-blue)", icon: File01Icon },
  results: { color: "var(--ds-cyan)", icon: Database01Icon },
  chat: { color: "var(--ds-pink)", icon: BubbleChatIcon },
  user: { color: "var(--ds-pink)", icon: UserIcon },
};
const FORMAT: Record<TokenUnit, (n: number) => string> = { tokens: (n) => formatCount(Math.round(n)), cost: formatCost };
const NARROW = 520;
/** From here on a column gets one line per card */
const TIGHT = 7;

export function TokenFlow({ sources, models, outcomes, links, title = "Token flow", unit: unitProp, defaultUnit = "tokens", onUnitChange, previous, live, height = 320, max = 7, openId: openProp, defaultOpenId = null, onOpenChange, loading, error, onRetry, className }: TokenFlowProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const { width } = useSize(space);
  const [picked, setUnit] = useControllable<TokenUnit>(unitProp, defaultUnit, onUnitChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const flow = useMemo(() => balanceTokens({ sources, models, outcomes, links, max }), [sources, models, outcomes, links, max]);
  // Without a single known cost there is nothing to switch to
  const unit = flow.priced ? picked : "tokens";
  const narrow = width > 0 && width < NARROW;
  const columns = useMemo(() => [0, 1, 2].map((c) => flow.nodes.filter((n) => n.column === c).map((n) => n.id)), [flow]);
  const tight = columns.some((c) => c.length >= TIGHT);
  const plan = useMemo(() => {
    const card = narrow ? FLOW_CARD.narrow : tight ? FLOW_CARD.tight : FLOW_CARD.full;
    const make = (u: TokenUnit, h: number) => placeCards(columns, flow.bands.map((b) => ({ id: b.id, from: b.from, to: b.to, value: b[u] })), { height: h, card, gap: narrow ? 6 : 8 });
    // As high as the taller of the two, so the page stays where it is when the unit changes
    return make(unit, Math.max(make("tokens", height).height, flow.priced ? make("cost", height).height : 0));
  }, [flow, columns, unit, narrow, tight, height]);

  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const bands = new Map(flow.bands.map((b) => [b.id, b]));
  const format = FORMAT[unit];
  const total = sum(flow.bands.filter((b) => nodes.get(b.to)!.column === 1), unit);
  const throughOf = (id: string, u: TokenUnit = unit) => Math.max(sum(flow.bands.filter((b) => b.from === id), u), sum(flow.bands.filter((b) => b.to === id), u));
  const wasted = flow.nodes.filter((n) => n.wasted).reduce((s, n) => s + throughOf(n.id), 0);
  const waiting = loading && !links.length;
  const nothing = !flow.bands.length;
  const before = live ? undefined : previous?.[unit];
  const change = known(before) && before > 0 ? (total - before) / before : null;
  const shareOf = (v: number) => (total > 0 ? formatPercent(v / total) : "–");
  const priceless = (n: TokenNode) => unit === "cost" && n.column === 1 && flow.unpriced.includes(n.label);

  const colorOf = (id: string) => {
    const { from, to } = bands.get(id)!;
    if (nodes.get(to)!.wasted) return "var(--ds-red)";
    const n = nodes.get(from)!;
    return n.column === 0 ? n.color ?? (n.kind ? KINDS[n.kind].color : "var(--ds-slate)") : "var(--ds-slate)";
  };
  const endsOf = (id: string, way: "from" | "to") => flow.bands.filter((b) => b[way === "to" ? "from" : "to"] === id && b[unit] > 0).sort((a, b) => b[unit] - a[unit]);
  const say = (id: string, way: "from" | "to") => { const list = endsOf(id, way); return list.length ? `${way} ${list.map((b) => `${nodes.get(b[way])!.label} ${format(b[unit])}`).join(", ")}` : ""; };
  const cards = flow.nodes.map((n): FlowCard => {
    const v = throughOf(n.id);
    const color = n.column === 0 ? n.color ?? (n.kind && KINDS[n.kind].color) : undefined;
    return {
      id: n.id, name: n.label, amount: priceless(n) ? "–" : format(v), share: v > 0 ? shareOf(v) : undefined, quiet: v <= 0,
      lead: n.logo ?? (n.kind ? <span style={{ display: "grid", color }}><HugeiconsIcon icon={KINDS[n.kind].icon} size={16} strokeWidth={1.5} aria-hidden="true" /></span> : n.wasted ? <i className="ds-tflow__dot" /> : undefined),
      label: [n.label, priceless(n) ? "cost unknown" : `${format(v)}${unit === "tokens" ? " tokens" : ""}`, v > 0 && `${shareOf(v)} of all`, n.wasted && "wasted", say(n.id, "from"), say(n.id, "to")].filter(Boolean).join(", "),
    };
  });

  const node = openId === null ? undefined : nodes.get(openId);
  // Keeps its words while it fades out
  const last = useRef<TokenNode | undefined>(undefined);
  if (node) last.current = node;
  const shown = last.current;
  const anchorId = shown?.id;
  const anchor = useMemo(() => ({ get current() { return anchorId === undefined ? null : root.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(anchorId)}"]`) ?? null; } }), [anchorId]);
  const lines = (id: string, way: "from" | "to"): Fact[] => {
    const list = endsOf(id, way);
    return list.length ? [{ label: way === "from" ? "Comes from" : "Goes to", value: <span className="ds-tflow__ends">{list.map((b) => <Fragment key={b.id}><span>{nodes.get(b[way])!.label}</span><span>{format(b[unit])}</span></Fragment>)}</span> }] : [];
  };
  const facts = (n: TokenNode): Fact[] => [
    { label: "Tokens", value: formatNumber(Math.round(throughOf(n.id, "tokens"))) },
    ...(flow.priced ? [{ label: "Cost", value: n.column === 1 && flow.unpriced.includes(n.label) ? "Unknown" : formatCost(throughOf(n.id, "cost")) }] : []),
    ...(known(n.price) ? [{ label: "Price", value: `${formatCost(n.price)} per 1M tokens` }] : []),
    ...lines(n.id, "from"), ...lines(n.id, "to"),
  ];
  const verdict = wasted > 0 ? `, ${format(wasted)} of ${unit === "tokens" ? "them" : "it"} wasted, ${shareOf(wasted)}` : "";

  return (
    <Card as="section" ref={root} className={cx("ds-tflow", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="token-flow">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && <Badge tone="info" live>Live</Badge>}
        {flow.priced && <SegmentedControl<TokenUnit> size="sm" aria-label={`${title}, unit`} options={[{ value: "tokens", label: "Tokens" }, { value: "cost", label: "Cost" }]} value={unit} onChange={setUnit} />}
      </header>
      <p className="ds-tflow__sum">
        {waiting ? <Skeleton line={28} width={148} height={18} /> : nothing ? <strong>–</strong> : (
          <><span><strong><Rolling key={unit} value={total} duration={420} format={format} /></strong>{unit === "tokens" && " tokens"}{verdict}</span>{change !== null && <span className="ds-tflow__change"><Change value={change} lowerIsBetter /> against the run before</span>}</>
        )}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      <div className="ds-tflow__plot" ref={space}>
        {waiting ? <div className="ds-tflow__wait" style={{ height }} aria-hidden="true">{[[0.18, 0.3, 0.16], [0.42, 0.24], [0.5, 0.16]].map((c, i) => <div key={i}>{c.map((h, k) => <Skeleton key={k} width="100%" height={h * height} />)}</div>)}</div> : nothing ? !error && <p className="ds-tflow__empty">No tokens yet. Each model call shows up here with what filled it and what came of it.</p> : width > 0 && (
          <FlowCards
            label={`${title}, from sources through models to outcomes`} plan={plan} width={width} cardWidth={narrow ? Math.floor(width * 0.265) : Math.min(168, Math.floor(width * 0.245))} cards={cards} narrow={narrow} tight={tight} openId={openId} onOpen={(id) => setOpenId(openId === id ? null : id)}
            colorOf={(b) => colorOf(b.id)} textOf={(b) => format(b.value)}
            tipOf={(b) => ({ title: `${nodes.get(b.from)!.label} → ${nodes.get(b.to)!.label}`, rows: [{ label: unit === "tokens" ? "Tokens" : "Cost", value: format(b.value), color: colorOf(b.id) }, { label: "Of all", value: shareOf(b.value) }] })}
          />
        )}
      </div>
      {unit === "cost" && flow.unpriced.length > 0 && <p className="ds-tflow__note">Cost unknown for {listed(flow.unpriced)}, so {flow.unpriced.length === 1 ? "it is" : "they are"} not in these sums.</p>}
      <NodeDetails open={width > 0 && !!node} onClose={() => setOpenId(null)} anchor={anchor} title={shown?.label ?? ""} note={shown?.wasted ? "Wasted: paid for, and nothing came of it" : shown?.gap ? (shown.id === LOST ? "Went into a model, and no outcome claims it" : "Came out of a model, and no source claims it") : undefined} rows={shown && facts(shown)}>
        {shown?.parts && <p className="ds-tflow__parts">{listed(shown.parts)}</p>}
      </NodeDetails>
      <Announce>{waiting || nothing || live ? "" : `${format(total)}${unit === "tokens" ? " tokens" : ""}${verdict}${change !== null ? `, ${changeWords(change)}` : ""}`}</Announce>
    </Card>
  );
}

const css = `
.ds-tflow.ds-tflow { container-type: inline-size; gap: 0; padding: 12px 16px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-tflow header { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-tflow h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-tflow header > :not(h3) { flex: none; }
.ds-tflow header > :last-child:not(h3, .ui-bdgc) { margin-inline-start: auto; }
.ds-tflow p { margin: 0; }
.ds-tflow .ds-tflow__sum { display: flex; flex-wrap: wrap; align-items: baseline; margin-block: 6px 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-tflow__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-tflow__change { display: flex; align-items: center; gap: 6px; margin-inline-start: auto; font-size: 12px; line-height: 16px; }
.ds-tflow > .ds-cherr { margin-bottom: 0; }
.ds-tflow__plot { min-width: 0; }
.ds-tflow__dot { width: 8px; height: 8px; border-radius: 2px; background: var(--ds-red); }
.ds-tflow__ends { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; }
.ds-tflow__ends > :nth-child(even) { text-align: end; }
.ds-tflow p.ds-tflow__note { margin-top: 12px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-tflow p.ds-tflow__parts { margin-top: 12px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-tflow p.ds-tflow__empty { padding: 24px 0 28px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-tflow__wait { display: grid; grid-template-columns: repeat(3, 24.5%); justify-content: space-between; }
.ds-tflow__wait > div { display: grid; align-content: center; gap: 8px; }
@container (max-width: 480px) { .ds-tflow__change { margin-inline-start: 0; flex-basis: 100%; } }
`;
