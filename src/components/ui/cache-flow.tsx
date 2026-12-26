"use client";

import { useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowDown02Icon, ArrowUp02Icon } from "@hugeicons/core-free-icons";
import { Announce, ChartError, cx, formatNumber, formatCount, formatPercent, Keyframes, listed, NodeDetails, Rolling, Style, useControllable, useReducedMotion, useSize, FLOW_CARD, FlowCards, placeCards, type Fact, type FlowRun, type CardPlan, type FlowCard } from "@/kernel";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Cache Flow – how many requests a cache answers itself, and what still reaches a model.
 * Built for this kit from specs/components/cache-flow.md.
 *
 * Everything is worked out from two numbers per source, its rate and its hit rate, so hits and misses can't disagree with
 * what came in; when they are rounded, the misses take the rest. What the cache answers runs past the models through a
 * place of its own in their column. The dots say "this is traffic" and no more than that: a few per band, more on a
 * wider one, and they stand still while somebody points at the diagram or has the focus in it.
 */

export type CacheSource = { id: string; name: string; /** 16px. The kit ships none: pass a logo only if you may use it */ logo?: ReactNode; /** Requests a second */ rate: number; /** 0 to 1. NaN when nobody knows: then they count as missed */ hitRate: number };
export type CacheModel = { id: string; name: string; logo?: ReactNode; /** Of what the cache missed. Evened out to add up to 1 */ share: number; /** 0 to 1, of its own calls */ errorRate?: number };

export type CacheFlowProps = {
  sources: CacheSource[];
  models: CacheModel[];
  title?: string;
  /** The hit rate of the period before, 0 to 1 */
  previousHitRate?: number;
  /** After the change: "against yesterday" */
  previousLabel?: string;
  /** Time ranges to choose from. One alone isn't shown */
  ranges?: string[];
  range?: string;
  defaultRange?: string;
  onRangeChange?: (range: string) => void;
  /** Px. More cards than fit make it taller */
  height?: number;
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

/* ---------- The paths ---------- */

export const CACHE = "\u0001cache";
export const PASS = "\u0001pass";
export const ANSWER = "\u0001answer";
export const FAILED = "\u0001failed";
const OTHER = { source: "\u0001sources", model: "\u0001models" };
const MOST = { source: 6, model: 4 };
const amount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
const within = (n: number | undefined) => Math.min(1, amount(n));

export type CacheNode = { id: string; name: string; column: number; logo?: ReactNode; /** Requests a second */ rate: number; hits?: number; errors?: number; /** Nobody knows its hit rate */ unknown?: boolean; parts?: string[] };
export type CacheBand = { id: string; from: string; to: string; value: number };

/** Every path in requests a second. Sources past six and models past four share a card */
export function cachePaths(sources: CacheSource[], models: CacheModel[]) {
  const from = sources.map((s) => ({ id: s.id, name: s.name, logo: s.logo, rate: amount(s.rate), hits: amount(s.rate) * within(s.hitRate), unknown: !Number.isFinite(s.hitRate) }));
  const came = from.reduce((s, x) => s + x.rate, 0);
  const hits = from.reduce((s, x) => s + x.hits, 0);
  const misses = Math.max(0, came - hits);
  const weight = models.reduce((s, m) => s + amount(m.share), 0);
  // Without any share nobody knows better than "evenly"
  const list = models.length ? models : [{ id: "\u0001model", name: "Model", share: 1 } as CacheModel];
  const to = list.map((m) => {
    const rate = misses * (weight ? amount(m.share) / weight : 1 / list.length);
    return { id: m.id, name: m.name, logo: m.logo, rate, errors: rate * within(m.errorRate) };
  });
  const few = <T extends { id: string; name: string; rate: number; logo?: ReactNode }>(all: T[], most: number, id: string, add: (small: T[]) => T): (T & { parts?: string[] })[] => {
    if (all.length <= most) return all;
    const small = new Set([...all].sort((a, b) => b.rate - a.rate).slice(most - 1));
    return [...all.filter((x) => !small.has(x)), { ...add([...small]), id, name: `${small.size} others`, logo: undefined, parts: all.filter((x) => small.has(x)).map((x) => x.name) }];
  };
  const total = <K extends string>(all: Record<K, number>[], key: K) => all.reduce((s, x) => s + x[key], 0);
  const left = few(from, MOST.source, OTHER.source, (small) => ({ ...small[0], rate: total(small, "rate"), hits: total(small, "hits"), unknown: false }));
  const right = few(to, MOST.model, OTHER.model, (small) => ({ ...small[0], rate: total(small, "rate"), errors: total(small, "errors") }));
  const failed = total(to, "errors");
  const nodes: CacheNode[] = [
    ...left.map((s) => ({ ...s, column: 0 })),
    { id: CACHE, name: "Cache", column: 1, rate: came, hits },
    ...(hits > 0 ? [{ id: PASS, name: "", column: 2, rate: hits }] : []),
    ...right.map((m) => ({ ...m, column: 2 })),
    { id: ANSWER, name: "Answered", column: 3, rate: came - failed },
    ...(models.some((m) => m.errorRate !== undefined) ? [{ id: FAILED, name: "Failed", column: 3, rate: failed }] : []),
  ];
  const band = (a: string, b: string, value: number): CacheBand => ({ id: `${a}>${b}`, from: a, to: b, value });
  const bands = [
    ...left.map((s) => band(s.id, CACHE, s.rate)),
    band(CACHE, PASS, hits), band(PASS, ANSWER, hits),
    ...right.flatMap((m) => [band(CACHE, m.id, m.rate), band(m.id, ANSWER, m.rate - m.errors), band(m.id, FAILED, m.errors)]),
  ].filter((b) => b.value > 0);
  return { came, hits, misses, failed, nodes, bands };
}

/** Requests a second: 0.4 · 8.2 · 437 · 12.4K */
export const formatRate = (v: number) => (v > 0 && v < 0.05 ? "<0.1" : v < 10 && Number.isFinite(v) ? String(Math.round(v * 10) / 10) : formatCount(Math.round(v)));

/** Hits and misses as printed: rounded like their total, so that a person who adds them up gets it */
export function splitRate(came: number, hits: number): { came: string; hits: string; misses: string } {
  const step = came < 9.95 ? 0.1 : came < 999.5 ? 1 : came < 99_950 ? 100 : 10 ** (Math.floor(Math.log10(came)) - 2);
  const all = Math.round(came / step);
  const some = Math.round(hits / step);
  const misses = came - hits;
  // Too small for the step of the total, but there: say the small one as it is
  const say = (n: number, real: number) => (n <= 0 && real > came * 1e-9 ? formatRate(real) : formatRate(Math.max(0, n) * step));
  return { came: formatRate(all * step), hits: say(some, hits), misses: say(all - some, misses) };
}

/* ---------- The dots ---------- */

/** At most this many on the widest band */
const HANDFUL = 6;
const TURN = 2.6;
/** Straight pieces per curve */
const STEPS = 10;

export type FlowDot = { id: string; /** Points along the way, close enough for a straight line between them */ way: [x: number, y: number][]; /** Seconds for the whole way */ takes: number; /** 0 to 1, where it is on that way at first */ at: number; color: string };

/** A few dots per band, spread over its width, as many as its share of everything. What the cache answers is one way, not two */
export function flowDots(plan: CardPlan, x: (column: number) => number, cardWidth: number, total: number, colorOf: (b: FlowRun) => string): FlowDot[] {
  if (!(total > 0)) return [];
  const by = new Map(plan.bands.map((b) => [b.id, b]));
  const ends = (b: FlowRun) => [x(plan.boxes.get(b.from)!.column) + cardWidth, x(plan.boxes.get(b.to)!.column)];
  const r = (v: number) => Math.round(v * 10) / 10;
  return plan.bands.filter((b) => b.from !== PASS).flatMap((b) => {
    const next = b.to === PASS ? by.get(`${PASS}>${ANSWER}`) : undefined;
    const count = Math.max(1, Math.round((b.value / total) * HANDFUL));
    return Array.from({ length: count }, (_, k): FlowDot => {
      // Golden steps: spread out, never the same line twice, and the same in every render
      const lane = 0.5 + (((k + 1) * 0.618) % 1 - 0.5) * (b.size > 8 ? 0.7 : 0);
      // The band's own curve: level at both ends, halfway up in the middle
      const way = (o: FlowRun) => {
        const [a, z] = ends(o);
        const [y0, y1] = [o.at0 + o.size * lane, o.at1 + o.size * lane];
        return Array.from({ length: STEPS + 1 }, (_, i): [number, number] => {
          const t = i / STEPS;
          return [r(a + (z - a) * (1.5 * t * (1 - t) + t ** 3)), r(y0 + (y1 - y0) * (3 - 2 * t) * t * t)];
        });
      };
      return { id: `${b.id} ${k}`, way: [...way(b), ...(next ? way(next) : [])], takes: next ? TURN * 2.6 : TURN, at: ((k + 0.5) / count + lane * 0.2) % 1, color: colorOf(b) };
    });
  });
}

const spot = ([x, y]: [number, number]) => `translate(${+(x - 2).toFixed(1)}px,${+(y - 2).toFixed(1)}px)`;
/**
 * One dot's way as keyframes, at an even pace. An offset-path would say it shorter, but the browser works that out on
 * the page's own thread, sixty times a second for as long as the chart is there. A transform costs the page nothing
 */
export function dotFrames(name: string, way: FlowDot["way"]): string {
  const far = [0];
  for (let i = 1; i < way.length; i++) far.push(far[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
  const all = far.at(-1) || 1;
  return `@keyframes ${name}{${way.map(([x, y], i) => `${+((far[i] / all) * 100).toFixed(2)}%{transform:${spot([x, y])}}`).join("")}}`;
}

/* ---------- The component ---------- */

const NARROW = 560;
const points = (v: number) => `${formatNumber(Math.round(Math.abs(v) * 1000) / 10)} ${Math.abs(v) === 0.01 ? "point" : "points"}`;

export function CacheFlow({
  sources, models, title = "Semantic cache", previousHitRate, previousLabel = "against the period before", ranges = [], range: rangeProp, defaultRange, onRangeChange, height = 260, openId: openProp, defaultOpenId = null, onOpenChange, loading, error, onRetry, className,
}: CacheFlowProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const { width } = useSize(space);
  const still = useReducedMotion();
  const [range, setRange] = useControllable(rangeProp, defaultRange ?? ranges[0] ?? "", onRangeChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const flow = useMemo(() => cachePaths(sources, models), [sources, models]);
  // Four columns of cards don't fit on a phone. There it starts at the cache, and the sources are a list
  const narrow = width > 0 && width < NARROW;
  const plan = useMemo(() => {
    const inside = flow.nodes.filter((n) => !narrow || n.column > 0);
    const ids = [0, 1, 2, 3].map((c) => inside.filter((n) => n.column === c).map((n) => n.id)).slice(narrow ? 1 : 0);
    return placeCards(ids, flow.bands.filter((b) => inside.some((n) => n.id === b.from)), { height, card: narrow ? FLOW_CARD.narrow : FLOW_CARD.full, bare: [PASS] });
  }, [flow, narrow, height]);
  const cardWidth = Math.floor(width * (narrow ? 0.265 : 0.18));

  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const { came, hits, misses } = flow;
  const rate = came > 0 ? hits / came : 0;
  const printed = splitRate(came, hits);
  const nothing = !(came > 0);
  const waiting = loading && !sources.length;
  const change = previousHitRate !== undefined && Number.isFinite(previousHitRate) && !nothing ? Math.round((rate - previousHitRate) * 1000) / 1000 : null;
  const unknown = sources.filter((s) => amount(s.rate) > 0 && !Number.isFinite(s.hitRate));

  const colorOf = (b: { from: string; to: string }) => (b.to === FAILED ? "var(--ds-red)" : b.from === PASS || b.to === PASS ? "var(--ds-green)" : nodes.get(b.from)!.column === 0 ? "var(--ds-slate)" : "var(--ds-indigo)");
  const nameOf = (id: string) => (id === PASS ? "Cache" : nodes.get(id)!.name);
  const hitOf = (n: CacheNode) => (n.rate > 0 && !n.unknown ? formatPercent(n.hits! / n.rate) : "–");
  const cards = flow.nodes.filter((n) => n.id !== PASS && plan.boxes.has(n.id)).map((n): FlowCard => ({
    id: n.id, name: n.name, quiet: n.rate <= 0,
    amount: n.id === CACHE ? <>{printed.hits} hit<br />{printed.misses} {narrow ? "miss" : "missed"}</> : `${formatRate(n.rate)}/s`,
    share: n.column === 0 && n.rate > 0 && !n.unknown ? `${hitOf(n)} hit` : undefined,
    lead: n.logo ?? (n.id === FAILED && n.rate > 0 ? <i className="ds-cflow__dot" /> : undefined),
    label: n.id === CACHE ? `Cache, ${printed.came} requests a second, ${printed.hits} hit, ${printed.misses} missed` : [n.name, `${formatRate(n.rate)} requests a second`, n.column === 0 && n.rate > 0 && (n.unknown ? "hit rate unknown" : `${hitOf(n)} answered from the cache`), n.errors ? `${formatRate(n.errors)} of them failed` : ""].filter(Boolean).join(", "),
  }));

  const node = openId === null ? undefined : nodes.get(openId);
  // Keeps its words while it fades out
  const last = useRef<CacheNode | undefined>(undefined);
  if (node) last.current = node;
  const shown = last.current;
  const anchorId = shown?.id;
  const anchor = useMemo(() => ({ get current() { return anchorId === undefined ? null : root.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(anchorId)}"]`) ?? null; } }), [anchorId]);
  const a = (v: number) => `${formatRate(v)} a second`;
  const facts = (n: CacheNode): Fact[] => {
    const parts = n.hits === undefined ? null : splitRate(n.rate, n.hits);
    return [
      { label: "Requests", value: a(n.rate) },
      ...(parts ? [{ label: "Hit rate", value: n.unknown ? "Unknown" : n.rate > 0 ? formatPercent(n.hits! / n.rate, 1) : "–" }, { label: "Cache", value: `${parts.hits} a second` }, { label: "Models", value: `${parts.misses} a second` }] : []),
      ...(n.column === 2 ? [{ label: "Of all misses", value: misses > 0 ? formatPercent(n.rate / misses, 1) : "–" }] : []),
      ...(n.errors !== undefined ? [{ label: "Failed", value: n.rate > 0 ? `${formatRate(n.errors)} a second, ${formatPercent(n.errors / n.rate, 1)}` : "–" }] : []),
      ...(n.column === 3 && n.id === FAILED ? flow.nodes.filter((m) => m.errors).map((m) => ({ label: m.name, value: a(m.errors!) })) : []),
    ];
  };

  return (
    <Card as="section" ref={root} className={cx("ds-cflow", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="cache-flow">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {ranges.length > 1 && <SegmentedControl size="sm" aria-label="Time range" options={ranges.map((r) => ({ value: r, label: r }))} value={range} onChange={setRange} />}
      </header>
      <p className="ds-cflow__sum">
        {waiting ? <Skeleton line={28} width={148} height={18} /> : nothing ? <strong>–</strong> : (
          <><span><strong><Rolling value={rate} duration={420} format={(n) => formatPercent(n, 1)} /></strong> hits, {printed.came} requests a second</span></>
        )}
        {change !== null && (
          <span className="ds-cflow__change">
            <Badge tone={change === 0 ? "neutral" : change > 0 ? "success" : "danger"} icon={change === 0 ? undefined : change > 0 ? ArrowUp02Icon : ArrowDown02Icon}>{change === 0 ? "No change" : points(change)}</Badge> {previousLabel}
          </span>
        )}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      <div className="ds-cflow__plot" ref={space}>
        {waiting ? <div className="ds-cflow__wait" style={{ height }} aria-hidden="true">{[[0.2, 0.2, 0.2], [0.7], [0.36, 0.2], [0.6, 0.2]].map((c, i) => <div key={i}>{c.map((h, k) => <Skeleton key={k} width="100%" height={h * height} />)}</div>)}</div> : nothing ? !error && <p className="ds-cflow__empty">No requests in this period. Each source shows up here as soon as it asks something.</p> : width > 0 && (
          <FlowCards
            label={`${title}, from sources through the cache to an answer`} plan={plan} width={width} cardWidth={cardWidth} cards={cards} narrow={narrow} openId={openId} onOpen={(id) => setOpenId(openId === id ? null : id)}
            colorOf={colorOf} textOf={(b) => `${formatRate(b.value)}/s`}
            tipOf={(b) => ({ title: `${nameOf(b.from)} → ${b.to === PASS ? "Answered" : nameOf(b.to)}`, rows: [{ label: "Requests", value: `${formatRate(b.value)}/s`, color: colorOf(b) }, { label: "Of all", value: formatPercent(b.value / came) }] })}
          >
            {(x) => {
              if (still) return null;
              const dots = flowDots(plan, x, cardWidth, came, colorOf);
              const name = (i: number) => `ds-cflow-${uid.replace(/\W/g, "")}-${i}`;
              return (
                <div className="ds-cflow__dots" aria-hidden="true">
                  <Keyframes>{dots.map((d, i) => dotFrames(name(i), d.way)).join("")}</Keyframes>
                  {dots.map((d, i) => <i key={d.id} style={{ "--dot": d.color, transform: spot(d.way[Math.floor(d.at * d.way.length)]), animationName: `ds-cflow-go, ${name(i)}`, animationDuration: `${d.takes}s`, animationDelay: `${(-d.at * d.takes).toFixed(2)}s` } as CSSProperties} />)}
                </div>
              );
            }}
          </FlowCards>
        )}
      </div>
      {narrow && !nothing && (
        <ul className="ds-cflow__list" aria-label="Sources">
          {flow.nodes.filter((n) => n.column === 0).map((n) => (
            <li key={n.id}>
              {n.logo && <span className="ds-cflow__logo">{n.logo}</span>}
              <span title={n.parts ? listed(n.parts) : n.name}>{n.name}</span>
              <span>{formatRate(n.rate)}/s</span>
              <span>{n.rate > 0 ? n.unknown ? "–" : `${hitOf(n)} hit` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {unknown.length > 0 && <p className="ds-cflow__note">Hit rate unknown for {listed(unknown.map((s) => s.name))}, so {unknown.length === 1 ? "its" : "their"} requests count as missed.</p>}
      <NodeDetails open={width > 0 && !!node && plan.boxes.has(node.id)} onClose={() => setOpenId(null)} anchor={anchor} title={shown?.name ?? ""} rows={shown && facts(shown)}>
        {shown?.parts && <p className="ds-cflow__parts">{listed(shown.parts)}</p>}
      </NodeDetails>
      <Announce>{waiting || nothing ? "" : `${range ? `${range}: ` : ""}${formatPercent(rate, 1)} hits, ${printed.came} requests a second${change ? `, ${change > 0 ? "up" : "down"} ${points(change)}` : ""}`}</Announce>
    </Card>
  );
}

const css = `
.ds-cflow.ds-cflow { container-type: inline-size; gap: 0; padding: 12px 16px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-cflow header { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-cflow h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cflow header > :last-child:not(h3) { flex: none; margin-inline-start: auto; }
.ds-cflow p { margin: 0; }
.ds-cflow .ds-cflow__sum { display: flex; flex-wrap: wrap; align-items: baseline; margin-block: 6px 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cflow__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-cflow__change { display: flex; align-items: center; gap: 6px; margin-inline-start: auto; font-size: 12px; line-height: 16px; }
.ds-cflow > .ds-cherr { margin-bottom: 0; }
.ds-cflow__plot { min-width: 0; }
.ds-cflow__plot .ds-node__line { line-height: 16px; }
.ds-cflow__dot { width: 8px; height: 8px; border-radius: 2px; background: var(--ds-red); }
.ds-cflow__dots { position: absolute; inset: 0; pointer-events: none; }
.ds-cflow__dots:dir(rtl) { transform: scaleX(-1); }
.ds-cflow__dots i { position: absolute; left: 0; top: 0; width: 4px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--dot) 80%, var(--ds-surface)); animation-timing-function: linear; animation-iteration-count: infinite; }
.ds-cflow__plot:is(:hover, :focus-within) .ds-cflow__dots i { animation-play-state: paused; }
.ds-cflow__list { list-style: none; margin: 12px 0 0; padding: 4px 0 0; border-top: 0.5px solid var(--ds-border); }
.ds-cflow__list li { display: flex; align-items: center; gap: 8px; height: 28px; font-variant-numeric: tabular-nums; }
.ds-cflow__logo { flex: none; display: grid; place-items: center; width: 16px; }
.ds-cflow__list li > :nth-last-child(3) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cflow__list li > :last-child { flex: none; width: 56px; text-align: end; color: var(--ds-muted); }
.ds-cflow p:is(.ds-cflow__note, .ds-cflow__parts) { margin-top: 12px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-cflow p.ds-cflow__empty { padding: 24px 0 28px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-cflow__wait { display: grid; grid-template-columns: repeat(4, 18%); justify-content: space-between; }
.ds-cflow__wait > div { display: grid; align-content: center; gap: 8px; }
@keyframes ds-cflow-go { 0%, 100% { opacity: 0; } 12%, 88% { opacity: 1; } }
@container (max-width: 560px) { .ds-cflow__change { margin-inline-start: 0; flex-basis: 100%; } }
@media (prefers-reduced-motion: reduce) { .ds-cflow__dots i { display: none; } }
`;
