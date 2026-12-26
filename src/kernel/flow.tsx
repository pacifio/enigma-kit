"use client";

import { useMemo, useState, useRef, type CSSProperties, type ReactNode, type KeyboardEvent } from "react";
import { boxStep, NodeCard } from "./diagram";
import { band } from "./path";
import { ChartTip, type TipRow } from "./plot";
import { Style } from "./ui";

/*
 * Bands between nodes. placeFlow instead of layoutFlow for everything new: links stay visible however small they are, and
 * many tiny nodes still fit in.
 */

export type FlowPart = { id: string; from: string; to: string; value: number };
export type FlowSpot = { id: string; column: number; at: number; size: number; value: number };
export type FlowRun = FlowPart & { at0: number; at1: number; size: number };
export type FlowPlan = { nodes: FlowSpot[]; bands: FlowRun[]; scale: number };

/**
 * Places nodes and bands across the direction the flow runs in: `at` and `size` are x in a flow that runs down and y
 * in one that runs right. One scale for everything, with three rules on top. Nothing that exists is thinner than
 * `min`. What that costs is taken from the widest band that leaves the same node, so what comes out is never wider
 * than what went in. And it always fits: first the gaps give way, then the scale. A zero gets no band; its node keeps
 * its place for the label
 */
export function placeFlow(columns: string[][], links: FlowPart[], length: number, { gap = 12, min = 2, align = "center" }: { gap?: number; min?: number; align?: "center" | "start" } = {}): FlowPlan {
  const columnOf = new Map(columns.flatMap((c, i) => c.map((id): [string, number] => [id, i])));
  const real = links.filter((l) => l.value > 0 && Number.isFinite(l.value) && columnOf.has(l.from) && columnOf.has(l.to) && columnOf.get(l.from)! < columnOf.get(l.to)!);
  const outs = new Map<string, FlowPart[]>();
  const ins = new Map<string, FlowPart[]>();
  for (const l of real) {
    outs.set(l.from, [...(outs.get(l.from) ?? []), l]);
    ins.set(l.to, [...(ins.get(l.to) ?? []), l]);
  }
  const sum = (list: FlowPart[] = []) => list.reduce((s, l) => s + l.value, 0);
  const value = (id: string) => Math.max(sum(outs.get(id)), sum(ins.get(id)));
  // At most half of what the minimum leaves goes into gaps
  const gapOf = columns.map((c) => (c.length < 2 ? 0 : Math.min(gap, Math.max(0, (length - c.filter((id) => value(id) > 0).length * min) / 2 / (c.length - 1)))));

  const measure = (k: number) => {
    const wide = new Map<FlowPart, number>();
    const size = new Map<string, number>();
    for (const id of columns.flat()) {
      const mine = outs.get(id) ?? [];
      const came = (ins.get(id) ?? []).reduce((s, l) => s + wide.get(l)!, 0);
      for (const l of mine) wide.set(l, Math.max(min, l.value * k));
      let over = came > 0 && sum(mine) <= sum(ins.get(id)) * (1 + 1e-9) ? mine.reduce((s, l) => s + wide.get(l)!, 0) - came : 0;
      for (const l of [...mine].sort((a, b) => b.value - a.value)) {
        if (over <= 0) break;
        const less = Math.min(over, wide.get(l)! - min);
        wide.set(l, wide.get(l)! - less);
        over -= less;
      }
      size.set(id, Math.max(came, mine.reduce((s, l) => s + wide.get(l)!, 0)));
    }
    const used = columns.map((c, i) => c.reduce((s, id) => s + size.get(id)!, 0) + gapOf[i] * (c.length - 1));
    return { wide, size, used, fits: used.every((u) => u <= length + 0.01) };
  };
  const top = Math.min(...columns.map((c, i) => { const total = c.reduce((s, id) => s + value(id), 0); return total > 0 ? Math.max(0, length - gapOf[i] * (c.length - 1)) / total : Infinity; }));
  let k = Number.isFinite(top) ? top : 0;
  let plan = measure(k);
  // The minimum made a column too long: look for the largest scale that fits
  for (let lo = 0, hi = k, i = 0; !plan.fits && i < 24; i++) {
    const mid = (lo + hi) / 2;
    const tried = measure(mid);
    if (tried.fits) lo = mid;
    else hi = mid;
    if (i === 23) [k, plan] = [lo, measure(lo)];
  }

  const nodes = columns.flatMap((c, column) => {
    let at = align === "start" ? 0 : Math.max(0, (length - plan.used[column]) / 2);
    return c.map((id): FlowSpot => {
      const spot = { id, column, at, size: plan.size.get(id)!, value: value(id) };
      at += spot.size + gapOf[column];
      return spot;
    });
  });
  const spots = new Map(nodes.map((n) => [n.id, n]));
  // Bands leave and arrive in the order of the nodes at their other end, so they don't cross right at a node
  const ports = (by: Map<string, FlowPart[]>, end: "from" | "to") => {
    const start = new Map<FlowPart, number>();
    for (const [id, list] of by) {
      let at = spots.get(id)!.at;
      for (const l of [...list].sort((a, b) => spots.get(a[end])!.at - spots.get(b[end])!.at)) {
        start.set(l, at);
        at += plan.wide.get(l)!;
      }
    }
    return start;
  };
  const [leave, arrive] = [ports(outs, "to"), ports(ins, "from")];
  return { nodes, scale: k, bands: real.map((l) => ({ ...l, at0: leave.get(l)!, at1: arrive.get(l)!, size: plan.wide.get(l)! })) };
}

/** Everything connected to a node, up and down. `steps` 1 is only what goes into it and comes out of it */
export function traceFlow(links: FlowPart[], id: string, steps = Infinity): Set<string> {
  const found = new Set<string>();
  for (const [here, there] of [["from", "to"], ["to", "from"]] as const) {
    let edge = [id];
    const seen = new Set(edge);
    for (let i = 0; i < steps && edge.length; i++) {
      const next = links.filter((l) => l.value > 0 && edge.includes(l[here]));
      next.forEach((l) => found.add(l.id));
      edge = next.map((l) => l[there]).filter((n) => !seen.has(n) && seen.add(n));
    }
  }
  return found;
}

/** Which node someone points at or has focused. Spread item(id) on its label, row or card, and give `lit` to FlowPlot */
export function useFlowTrace(links: FlowPart[], steps?: number) {
  const [pointed, setPointed] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const at = pointed ?? focused;
  return {
    at,
    lit: useMemo(() => (at === null ? null : traceFlow(links, at, steps)), [links, at, steps]),
    item: (id: string) => ({ onPointerEnter: () => setPointed(id), onPointerLeave: () => setPointed(null), onFocus: () => setFocused(id), onBlur: () => setFocused(null) }),
  };
}

/** Bands and nodes. The numbers belong next to it as text: this is hidden from screen readers */
export function FlowPlot({ plan, axis = "right", length, across, place, color, lit, label, node = 3 }: {
  plan: FlowPlan;
  /** Where it runs to */
  axis?: "right" | "down";
  /** Px in the direction it runs, and across it */
  length: number;
  across: number;
  /** Where a node stands in that direction, in px */
  place: (n: FlowSpot) => number;
  color: (id: string) => string;
  /** Ids of bands that stay while the others fade */
  lit?: Set<string> | null;
  /** On the band, and only where it fits */
  label?: (b: FlowRun) => string | undefined;
  /** Px */
  node?: number;
}) {
  const down = axis === "down";
  const at = new Map(plan.nodes.map((n) => [n.id, place(n)]));
  const ends = new Set(plan.bands.filter((b) => lit?.has(b.id)).flatMap((b) => [b.from, b.to]));
  return (
    <>
    <Style name="flow">{flowCss}</Style>
    <svg className="ds-flow" width={down ? across : length} height={down ? length : across} aria-hidden="true">
      {plan.bands.map((b) => {
        const [a, z] = [at.get(b.from)! + node, at.get(b.to)!];
        const d = band(a, b.at0, b.at0 + b.size, z, b.at1, b.at1 + b.size);
        const path = down ? d.replace(/(-?[\d.]+) (-?[\d.]+)/g, "$2 $1") : d;
        const text = label?.(b);
        const [mid, center] = [(a + z) / 2, (b.at0 + b.at1 + b.size) / 2];
        // 11px digits are about 7px wide
        const wide = (text?.length ?? 0) * 7 + 12;
        const fits = down ? b.size >= wide && z - a >= 20 : b.size >= 18 && z - a >= wide;
        return (
          <g key={b.id} data-dim={(lit && !lit.has(b.id)) || undefined}>
            <path d={path} style={{ d: `path("${path}")`, "--band": color(b.id) } as CSSProperties} />
            {text && fits && <text x={down ? center : mid} y={down ? mid : center}>{text}</text>}
          </g>
        );
      })}
      {plan.nodes.map((n) => n.size > 0 && (
        <rect key={n.id} data-dim={(lit && !ends.has(n.id)) || undefined} rx={Math.min(1.5, n.size / 2)} fill={color(n.id)} {...(down ? { x: n.at, y: at.get(n.id), width: n.size, height: node } : { x: at.get(n.id), y: n.at, width: node, height: n.size })} />
      ))}
    </svg>
    </>
  );
}
const flowCss = `
.ds-flow { display: block; overflow: visible; }
.ds-flow:dir(rtl), .ds-flow:dir(rtl) text { transform: scaleX(-1); }
.ds-flow path { fill: color-mix(in srgb, var(--band) 26%, var(--ds-surface)); transition: d var(--ds-dur-5) var(--ds-ease); }
.ds-flow rect { transition: x var(--ds-dur-5) var(--ds-ease), y var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-flow g { transition: opacity var(--ds-dur-2) ease; }
.ds-flow [data-dim] { opacity: 0.35; }
.ds-flow text { font: 400 11px/16px var(--ds-font); font-variant-numeric: tabular-nums; fill: var(--ds-ink); text-anchor: middle; dominant-baseline: central; transform-box: fill-box; transform-origin: center; }
@media (prefers-reduced-motion: reduce) { .ds-flow :is(path, rect) { transition: none; } }
`;

/* ---------- Cards on bands ---------- */

export type CardPlan = FlowPlan & { height: number; boxes: Map<string, { top: number; height: number; column: number }> };
/** Between the ends of a card and its bands, so that they meet its straight side and not its round corners */
const CARD_EDGE = 8;

/**
 * placeFlow for nodes that are cards: none is lower than `card`, whatever its share. The largest scale at which every column
 * fits into `height` wins, and with too many cards the plan gets taller. `bare` nodes have no card, only their band
 */
export function placeCards(columns: string[][], links: FlowPart[], { height, card, gap = 8, bare = [], least = 96 }: { height: number; card: number; gap?: number; bare?: string[]; /** Px that all bands of a column have together at least */ least?: number }): CardPlan {
  const slot = (n: { id: string; size: number }) => (bare.includes(n.id) ? n.size : Math.max(n.size + 2 * CARD_EDGE, card));
  const measure = (length: number) => {
    const plan = placeFlow(columns, links, length, { gap: 0 });
    const used = columns.map((c, i) => plan.nodes.filter((n) => n.column === i).reduce((s, n) => s + slot(n), 0) + gap * Math.max(0, c.length - 1));
    return { plan, used, tall: Math.max(0, ...used) };
  };
  const whole = Math.max(height, measure(least).tall);
  let [lo, hi] = [least, whole];
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (measure(mid).tall <= whole + 0.01) lo = mid;
    else hi = mid;
  }
  const { plan, used } = measure(lo);
  const at = used.map((u) => (whole - u) / 2);
  const boxes: CardPlan["boxes"] = new Map();
  const moved = new Map<string, number>();
  const nodes = plan.nodes.map((n) => {
    const h = slot(n);
    const top = at[n.column];
    at[n.column] += h + gap;
    boxes.set(n.id, { top, height: h, column: n.column });
    const spot = { ...n, at: top + (h - n.size) / 2 };
    moved.set(n.id, spot.at - n.at);
    return spot;
  });
  return { ...plan, nodes, bands: plan.bands.map((b) => ({ ...b, at0: b.at0 + moved.get(b.from)!, at1: b.at1 + moved.get(b.to)! })), height: whole, boxes };
}

export type FlowCard = {
  id: string; name: string; /** "104K" */ amount: ReactNode; /** "34%", left out where it is narrow */ share?: string; lead?: ReactNode;
  /** Read out, with everything the card and its bands show */
  label: string;
  quiet?: boolean;
};
export type FlowCardsProps = {
  label: string;
  plan: CardPlan;
  /** Px */
  width: number;
  cardWidth: number;
  cards: FlowCard[];
  colorOf: (band: FlowRun) => string;
  /** What a band carries: on it while its card is pointed at, and in its tooltip */
  textOf: (band: FlowRun) => string;
  tipOf: (band: FlowRun) => { title: string; rows: TipRow[] };
  openId?: string | null;
  onOpen: (id: string) => void;
  /** One line per card */
  tight?: boolean;
  /** Smaller type, no icons, two lines for a name */
  narrow?: boolean;
  /** Between the bands and the cards, in the drawing's own coordinates. `x` is where a column begins */
  children?: (x: (column: number) => number) => ReactNode;
};

/** Cards joined by bands. One tab stop, arrows go to the nearest card, and every band can be pointed at however thin it is */
export function FlowCards({ label, plan, width, cardWidth, cards, colorOf, textOf, tipOf, openId, onOpen, tight, narrow, children }: FlowCardsProps) {
  const root = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  const trace = useFlowTrace(plan.bands, 1);
  const last = Math.max(1, ...[...plan.boxes.values()].map((b) => b.column));
  // Whole pixels: two bands that meet would show a seam
  const x = (column: number) => Math.round((column * (width - cardWidth)) / last);
  const byId = new Map(plan.bands.map((b) => [b.id, b]));
  const pointed = tip ? byId.get(tip.id) : undefined;
  const order = cards.map((c) => c.id);
  const stop = focus && order.includes(focus) ? focus : order[0];
  const onKeyDown = (e: KeyboardEvent, id: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rtl = root.current && getComputedStyle(root.current).direction === "rtl";
    const key = !rtl ? e.key : e.key === "ArrowLeft" ? "ArrowRight" : e.key === "ArrowRight" ? "ArrowLeft" : e.key;
    const boxes = new Map(order.map((o) => { const b = plan.boxes.get(o)!; return [o, { x: x(b.column), y: b.top, width: cardWidth, height: b.height }]; }));
    // Up and down stay in the column, also next to a taller one
    const column = order.filter((o) => plan.boxes.get(o)!.column === plan.boxes.get(id)!.column);
    const to = boxStep(key, id, key === "ArrowUp" || key === "ArrowDown" ? column : order, boxes);
    if (!to) return;
    e.preventDefault();
    root.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(to)}"]`)?.focus();
  };
  return (
    <div className="ds-fcards" ref={root} role="group" aria-label={label} data-tight={(tight && !narrow) || undefined} data-narrow={narrow || undefined} style={{ height: plan.height }}>
      <Style name="flow-cards">{cardsCss}</Style>
      <FlowPlot
        plan={plan} length={width} across={plan.height} node={cardWidth} place={(n) => x(n.column)} lit={pointed ? new Set([pointed.id]) : trace.lit} label={(b) => (trace.lit?.has(b.id) ? textOf(b) : undefined)}
        // Nodes hide behind their cards. One without a card goes on in the color of its band
        color={(id) => { const b = byId.get(id); const from = plan.bands.find((o) => o.from === id); return b ? colorOf(b) : from ? `color-mix(in srgb, ${colorOf(from)} 26%, var(--ds-surface))` : "var(--ds-surface)"; }}
      />
      {children?.(x)}
      <svg className="ds-fcards__hits" width={width} height={plan.height} aria-hidden="true">
        {/* The thinnest last, or the wide one next to it would take its edge */}
        {[...plan.bands].sort((a, b) => b.size - a.size).map((b) => {
          const [from, to] = [x(plan.boxes.get(b.from)!.column) + cardWidth, x(plan.boxes.get(b.to)!.column)];
          return (
            <path
              key={b.id} data-band={b.id} d={band(from, b.at0, b.at0 + b.size, to, b.at1, b.at1 + b.size)} style={{ strokeWidth: Math.max(0, 14 - b.size) }}
              onPointerEnter={(e) => { const box = root.current!.getBoundingClientRect(); setTip({ id: b.id, x: e.clientX - box.left, y: e.clientY - box.top }); }} onPointerLeave={() => setTip(null)}
            />
          );
        })}
      </svg>
      {cards.map((c) => {
        const box = plan.boxes.get(c.id)!;
        const tracer = trace.item(c.id);
        return (
          <NodeCard
            key={c.id} node={c.id} as="button" lead={narrow ? undefined : c.lead} name={c.name} open={openId === c.id} status={c.quiet ? "skipped" : undefined} tabIndex={c.id === stop ? 0 : -1} aria-label={c.label} aria-haspopup="dialog" aria-expanded={openId === c.id}
            end={tight && !narrow ? <span className="ds-fcards__end">{c.amount}</span> : undefined}
            line={tight && !narrow ? undefined : <>{c.amount}{c.share && !narrow && ` · ${c.share}`}</>}
            style={{ insetInlineStart: x(box.column), top: box.top, width: cardWidth, height: box.height } as CSSProperties}
            {...tracer} onFocus={() => { setFocus(c.id); tracer.onFocus(); }} onKeyDown={(e) => onKeyDown(e, c.id)} onClick={() => onOpen(c.id)}
          />
        );
      })}
      {pointed && <div className="ds-fcards__tip" style={{ top: Math.max(0, Math.min(tip!.y - 28, plan.height - 72)) }}><ChartTip x={tip!.x} width={width} {...tipOf(pointed)} /></div>}
    </div>
  );
}
/** Px: with an icon and two lines, on one line, and narrow with a name on two lines */
export const FLOW_CARD = { full: 50, tight: 32, narrow: 62 } as const;
const cardsCss = `
.ds-fcards { position: relative; }
.ds-fcards__hits { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
.ds-fcards__hits:dir(rtl) { transform: scaleX(-1); }
.ds-fcards__hits path { fill: transparent; stroke: transparent; pointer-events: all; }
.ds-fcards .ds-node { position: absolute; display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; padding: 0 12px; transition: top var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease); }
.ds-fcards .ds-node:focus-visible { z-index: 1; }
.ds-fcards .ds-node__line { white-space: nowrap; display: block; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.ds-fcards__end { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-fcards[data-narrow] .ds-node { padding: 0 6px; }
.ds-fcards[data-narrow] .ds-node__name { font-size: 12px; line-height: 16px; white-space: normal; overflow-wrap: break-word; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.ds-fcards__tip { position: absolute; inset-inline: 0; z-index: 2; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .ds-fcards .ds-node { transition: none; } }
`;
