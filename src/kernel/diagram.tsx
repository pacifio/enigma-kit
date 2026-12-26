"use client";

import { useRef, useEffect, useState, type ComponentPropsWithRef, type ReactNode, type RefObject } from "react";
import { Popover } from "../components/ui/popover-clean";
import { type Box } from "./measure";
import { type RunStatus } from "./model";
import { bent, curve, elbow, type Point } from "./path";
import { cx, Style, Wire, WireLayer } from "./ui";

/* Cards and wires: the node card, its details, the wires between cards and the header above, the same in every diagram */

/** A node card's width in a diagram. In the narrow list it is as wide as there is room */
export const NODE_WIDTH = 212;
/** Below this there is no diagram but a list, indented by NODE_INDENT per level */
export const DIAGRAM_FROM = 560;
export const NODE_INDENT = 18;
/** Between a card and the next level, and between neighbors. The wire bends in the middle of the first */
export const LEVEL_GAP = { down: 36, right: 48 } as const;
export const NODE_GAP = 16;

/** Title, one quiet sentence, and at the end the numbers and buttons for the whole diagram */
export function DiagramHead({ title, summary, headingRef, children }: { title: string; summary?: ReactNode; /** For useAction: where the focus goes when a button disappears */ headingRef?: RefObject<HTMLHeadingElement | null>; children?: ReactNode }) {
  return (
    <header className="ds-diagram__top">
      <Style name="diagram">{diagramCss}</Style>
      <div className="ds-diagram__head">
        <h3 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h3>
        <span className="ds-diagram__sum">{summary}</span>
        <span className="ds-diagram__end">{children}</span>
      </div>
    </header>
  );
}

export type NodeCardProps = Omit<ComponentPropsWithRef<"div">, "ref"> & {
  /** The id its wires use */
  node: string;
  as?: "div" | "button";
  /** Quiets the card when it is queued, stopped or skipped. The word for it is yours to show */
  status?: RunStatus;
  /** 16px: an agent's mark, a status glyph, an icon */
  lead?: ReactNode;
  name: ReactNode;
  /** Quiet, next to the name: a model, a provider */
  aside?: string;
  /** At the end of the first line: a status tag */
  end?: ReactNode;
  /** What it does or did, up to two lines */
  line?: ReactNode;
  /** The line says what went wrong */
  wrong?: boolean;
  /** Can be pressed and is chosen, or has its details open */
  open?: boolean;
  /** Takes a click */
  press?: boolean;
  /** Joined to the card under the pointer or the focus: a ring in the color of its wires */
  near?: boolean;
  ref?: (el: HTMLElement | null) => void;
};

/** One card of a diagram: mark, name, tag, then a quiet line, then whatever else (NodeMeta) */
export function NodeCard({ node, as = "div", status, lead, name, aside, end, line, wrong, open, near, press = as === "button", className, children, ref, ...rest }: NodeCardProps) {
  const Tag = as as "div";
  return (
    <Tag {...rest} {...(as === "button" ? { type: "button" } : {})} ref={ref} className={cx("ds-node", className)} data-node={node} data-quiet={status === "queued" || status === "stopped" || status === "skipped" || undefined} data-press={press || undefined} data-open={open || undefined} data-near={near || undefined}>
      <Style name="node-acts">{actsCss}</Style>
      <Style name="node">{nodeCss}</Style>
      <span className="ds-node__who">
        {lead && <span className="ds-node__lead">{lead}</span>}
        <span className="ds-node__name" title={typeof name === "string" ? [name, aside].filter(Boolean).join(", ") : undefined}>{name}</span>
        {aside && <span className="ds-node__aside">{aside}</span>}
        {end && <span className="ds-node__end">{end}</span>}
      </span>
      {line && <span className="ds-node__line" data-wrong={wrong || undefined} title={typeof line === "string" ? line : undefined}>{line}</span>}
      {children}
    </Tag>
  );
}

/** The last line of a card: time, cost, counts */
export const NodeMeta = ({ children }: { children: ReactNode }) => <span className="ds-node__meta">{children}</span>;

export type Fact = { label: string; value: ReactNode };

/** More about one card: a second card at its edge, in the top layer, so the diagram never makes room for it */
export function NodeDetails({ title, note, open, onClose, anchor, rows, width = 264, children }: { title: string; note?: ReactNode; open: boolean; onClose: () => void; /** The card. Without it, the parent element that holds card and details */ anchor?: RefObject<HTMLElement | null>; rows?: Fact[]; /** 360 for lines of code */ width?: number; children?: ReactNode }) {
  // Escape gives the focus back by itself. A button inside that closes the card takes it along when it goes
  const was = useRef(open);
  useEffect(() => {
    const closed = was.current && !open;
    was.current = open;
    if (!closed) return;
    const t = setTimeout(() => {
      const card = anchor?.current;
      if (!card?.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
      const to = card.matches("button, a[href], [tabindex]") ? card : card.querySelector<HTMLElement>("button, a[href], [tabindex]");
      to?.focus({ preventScroll: true });
    });
    return () => clearTimeout(t);
  }, [open, anchor]);
  return (
    <Popover open={open} onClose={onClose} anchor={anchor} title={title} description={note} width={width} aria-label={title}>
      <Style name="node-acts">{actsCss}</Style>
      <Style name="facts">{factsCss}</Style>
      {!!rows?.length && <dl className="ds-facts">{rows.map((r, i) => <div key={`${i} ${r.label}`}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>}
      {children}
    </Popover>
  );
}

/** "9 more", under or next to the cards: opens what a full diagram leaves out */
export const NodeMore = ({ className, near, ...rest }: ComponentPropsWithRef<"button"> & { near?: boolean }) => (
  <>
    <Style name="node-acts">{actsCss}</Style>
    <Style name="node">{nodeCss}</Style>
    <button type="button" {...rest} className={cx("ds-nodemore", className)} data-near={near || undefined} />
  </>
);

export type WireLink = {
  id: string;
  /** Ids of two cards */
  from: string;
  to: string;
  /** Of what the wire leads to. running: blue · waiting: orange · failed: red · queued: dashed · skipped, stopped: dashed and faint · others: gray */
  status?: RunStatus;
  /** On the path that was taken, or belongs to the card under the pointer */
  active?: boolean;
  /** Never arrived: stops short of the card, with a cross */
  broken?: boolean;
  muted?: boolean;
  /** Whose wire it is, at rest. What waits, failed or is active keeps its own color */
  color?: string;
  /** Where an elbow turns, 0 to 1 of the way. Give wires that would run on top of each other a lane of their own */
  bend?: number;
};
type Axis = "down" | "right";
type Shape = "elbow" | "curve";

/** How far a broken wire stops before its card */
const SHORT = 12;
/** A wire that would make a step smaller than this is drawn straight: it leaves its card a little off the middle, and its neighbors with it */
const SNAP = 10;

/** From the middle of one card's side to the middle of the facing side of the other, whichever way round they lie */
export function wirePath(from: Box, to: Box, { axis = "down", shape = "elbow", broken, bend: turn = 0.5 }: { axis?: Axis; shape?: Shape; broken?: boolean; bend?: number } = {}): string {
  const right = axis === "right";
  const back = right ? to.x + to.width / 2 < from.x + from.width / 2 : to.y + to.height / 2 < from.y + from.height / 2;
  const way = back ? -1 : 1;
  const port = (b: Box, far: boolean) => (right ? { x: far ? b.x + b.width : b.x, y: b.y + b.height / 2 } : { x: b.x + b.width / 2, y: far ? b.y + b.height : b.y });
  const a = port(from, !back);
  const b = port(to, back);
  const draw = (end: typeof b, bend = turn) => (shape === "curve" ? curve(a, end, axis) : elbow(a, end, 8, axis, bend));
  if (!broken) return draw(b);
  const gap = right ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y);
  const end = right ? { x: b.x - SHORT * way, y: b.y } : { x: b.x, y: b.y - SHORT * way };
  // The bend stays where the whole wires have theirs, or the trunk would split
  return `${draw(end, gap > SHORT ? Math.min(1, (gap * turn) / (gap - SHORT)) : 0.5)}M${end.x - 3} ${end.y - 3}l6 6m0 -6l-6 6`;
}

const LOOK: Record<RunStatus, { rank: number; color?: string; dashed?: boolean; muted?: boolean }> = {
  running: { rank: 4 }, waiting: { rank: 3, color: "var(--ds-orange)" }, failed: { rank: 2, color: "var(--ds-red)" }, done: { rank: 1 }, paused: { rank: 1 },
  queued: { rank: 0, dashed: true }, stopped: { rank: 0, dashed: true, muted: true }, skipped: { rank: 0, dashed: true, muted: true },
};

/**
 * All wires of a diagram, behind its cards. What matters most is drawn last, so nothing at rest crosses over it.
 * Put it first in a positioned box and give it the boxes of its cards, from useNodeBoxes or a layout.
 */
export function Wires({ boxes, links, lights = [], axis = "down", shape = "elbow", glide, clip }: {
  boxes: Map<string, Box>; links: WireLink[];
  /** Events: each new id runs one light through these cards. The ones there from the start don't */
  lights?: { id: string; through: string[]; color?: string }[];
  axis?: Axis; shape?: Shape;
  /** The cards move with useGlide, so the wires ease along. Leave it out when cards jump or scroll, or the wires would come loose */
  glide?: boolean;
  /** Cuts wires off at the edge of the box, for columns that scroll */
  clip?: boolean;
}) {
  const [old] = useState(() => new Set(lights.map((l) => l.id)));
  const look = (l: WireLink) => (l.active ? { rank: 5 } : { ...LOOK[l.status ?? "done"] });
  // Per card, not per wire: all wires that leave it share one trunk. A curve has no steps to avoid
  const nudge = new Map<string, number>();
  for (const l of shape === "elbow" ? links : []) {
    const [a, b] = [boxes.get(l.from), boxes.get(l.to)];
    if (!a || !b) continue;
    const off = axis === "right" ? b.y + b.height / 2 - a.y - a.height / 2 : b.x + b.width / 2 - a.x - a.width / 2;
    if (Math.abs(off) < SNAP && Math.abs(off) < Math.abs(nudge.get(l.from) ?? SNAP)) nudge.set(l.from, off);
  }
  const path = (from: string, to: string, broken?: boolean) => {
    const [a, b] = [boxes.get(from), boxes.get(to)];
    if (!a || !b) return null;
    // A light also runs against the direction of a wire
    const link = links.find((l) => l.from === from && l.to === to);
    const forth = !!link;
    const bend = (link ?? links.find((l) => l.from === to && l.to === from))?.bend;
    const off = nudge.get(forth ? from : to) ?? 0;
    const moved = (box: Box) => (axis === "right" ? { ...box, y: box.y + off } : { ...box, x: box.x + off });
    return wirePath(forth ? moved(a) : a, forth ? b : moved(b), { axis, shape, broken, bend });
  };
  const route = (ids: string[]) => {
    const parts = ids.slice(1).map((id, i) => path(ids[i], id));
    // One unbroken line: the light would start over at every new M
    return parts.length && parts.every(Boolean) ? parts.join("").replace(/(?!^)M/g, "L") : null;
  };
  return (
    <div className="ds-wires" data-still={!glide || undefined} data-clip={clip || undefined} aria-hidden="true">
      <Style name="diagram">{diagramCss}</Style>
      {/* A layer for each, always in the same order: a wire that is put somewhere else in the page stops easing and jumps */}
      {links.map((l) => {
        const d = path(l.from, l.to, l.broken);
        if (!d) return null;
        const { rank, color, dashed, muted } = { color: undefined, dashed: undefined, muted: undefined, ...look(l) };
        return <WireLayer key={l.id} width={1} height={1} z={rank}><Wire d={d} active={rank >= 4} color={color ?? (rank < 4 ? l.color : undefined)} dashed={dashed} muted={l.muted ?? muted} /></WireLayer>;
      })}
      {lights.filter((l) => !old.has(l.id)).slice(-3).map((l) => {
        const d = route(l.through);
        return d && <WireLayer key={`light ${l.id}`} width={1} height={1} z={6}><Wire d={d} color="transparent" light lightKey={l.id} lightColor={l.color} /></WireLayer>;
      })}
    </div>
  );
}

/** Arrow keys for a tree whose cards are in reading order: the id to go to. Same keys as agent-tree, minus the folding */
export function treeStep(key: string, id: string, order: { id: string; parentId?: string }[]): string | undefined {
  const i = order.findIndex((n) => n.id === id);
  switch (key) {
    case "ArrowDown": return order[i + 1]?.id;
    case "ArrowUp": return order[i - 1]?.id;
    case "ArrowRight": return order.find((n) => n.parentId === id)?.id;
    case "ArrowLeft": return order.some((n) => n.id === order[i]?.parentId) ? order[i].parentId : undefined;
    case "Home": return order[0]?.id;
    case "End": return order[order.length - 1]?.id;
  }
}

/* Buttons and what went wrong: on a card, and in its details */
const actsCss = `
.ds-node__actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ds-node__error { display: block; color: var(--ds-danger); margin-top: 6px; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
`;
const factsCss = `
.ds-facts ~ .ui-codec { margin-top: 12px; }
.ds-facts { display: grid; gap: 6px; margin: 0; font-size: 12px; line-height: 16px; }
.ds-facts > div { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px; }
.ds-facts dt { color: var(--ds-muted); }
.ds-facts dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
/* Twice, or the margin a button brings would win */
.ds-facts.ds-facts ~ * { margin-top: 12px; }
`;
const nodeCss = `
.ds-node { appearance: none; box-sizing: border-box; display: block; width: 100%; margin: 0; padding: 10px 12px; border: 0; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); color: var(--ds-ink); font: 400 13px/20px var(--ds-font); text-align: start; outline: 1px solid transparent; }
.ds-node[data-quiet] { color: var(--ds-muted); }
.ds-node[data-press] { cursor: pointer; }
.ds-node[data-press]:hover { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
.ds-node[data-open], .ds-node[data-open]:hover { background: linear-gradient(var(--ds-subtle-strong), var(--ds-subtle-strong)), var(--ds-surface); }
.ds-node.ds-node[data-near] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-nodemore { all: unset; box-sizing: border-box; display: block; width: fit-content; margin-top: 8px; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font: 400 12px/28px var(--ds-font); cursor: pointer; }
.ds-nodemore:hover, .ds-nodemore[data-near] { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-nodemore:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-node:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-node__who { display: flex; align-items: center; gap: 6px; }
.ds-node__lead { flex: none; display: grid; place-items: center; width: 16px; height: 16px; color: var(--ds-muted); }
.ds-node__name { font-weight: 500; }
.ds-node__name, .ds-node__aside { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The name matters more: with too little room the quiet word goes first */
.ds-node__aside { flex: 0 1000 auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-node__end { flex: none; display: flex; margin-inline-start: auto; }
.ds-node__line { margin-top: 2px; color: var(--ds-muted); font-size: 12px; line-height: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.ds-node__line[data-wrong] { color: var(--ds-danger); }
.ds-node__meta { display: flex; align-items: center; gap: 10px; margin-top: 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
`;
const diagramCss = `
.ds-diagram__top { container-type: inline-size; margin-bottom: 12px; }
.ds-diagram__head { display: flex; align-items: baseline; gap: 8px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-diagram__head h3 { flex: 0 1 auto; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); }
.ds-diagram__head h3:focus { outline: none; }
.ds-diagram__head h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-diagram__sum { flex: 1 0 auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-diagram__end { flex: none; display: flex; align-items: center; gap: 10px; font-weight: 500; font-variant-numeric: tabular-nums; }
/* The sentence takes a line of its own, the title keeps the room next to the numbers */
@container (max-width: 559px) {
  .ds-diagram__head { display: grid; grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; }
  .ds-diagram__sum { grid-area: 2 / 1 / 3 / -1; }
}
.ds-diagram__none { margin: 0; padding: 20px 24px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-wires { position: absolute; inset: 0; isolation: isolate; pointer-events: none; }
.ds-wires[data-clip] { overflow: hidden; }
.ds-wires[data-still] .ds-wire > path:first-child { transition: none; }
@media (prefers-reduced-motion: reduce) { .ds-wires .ds-wire > path:first-child { transition: none; } }
`;

/* ---------- Cards that stand anywhere ---------- */

const middle = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Which sides of two cards a wire joins when nothing says so: the ones with more room between them */
export function facing(a: Box, b: Box): { axis: "right" | "down"; gap: number } {
  const x = Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width);
  const y = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
  return x > y ? { axis: "right", gap: x } : { axis: "down", gap: y };
}

/** Arrow keys for cards that stand anywhere: the nearest one in that direction. Home and End go by `order` */
export function boxStep(key: string, id: string, order: string[], boxes: Map<string, Box>): string | undefined {
  if (key === "Home") return order[0];
  if (key === "End") return order[order.length - 1];
  const here = boxes.get(id);
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
  if (!way || !here) return undefined;
  const from = middle(here);
  let best: string | undefined;
  let least = Infinity;
  for (const to of order) {
    const box = boxes.get(to);
    if (to === id || !box) continue;
    const d = middle(box);
    const along = (d.x - from.x) * way[0] + (d.y - from.y) * way[1];
    const across = Math.abs((d.x - from.x) * way[1] + (d.y - from.y) * way[0]);
    if (along <= 4) continue;
    if (along + across * 2 < least) [best, least] = [to, along + across * 2];
  }
  return best;
}

/* ---------- Ways back, for every diagram ---------- */

export type LoopRoute = { d: string; /** The middle of its label */ label: Point; /** 0 is next to the cards */ lane: number };

/**
 * Lines that must not run through the cards: back to an earlier one, to the same one, or over the next one.
 * They run in lanes beside the diagram, short ones inside long ones. `axis` is the way the diagram reads: "right" puts
 * the lanes under it (over it with side -1), "down" to its right (left). A card that has another between itself and the
 * lanes is left through the gap to the next level instead, so no line ever crosses a card.
 */
export function loopRoutes(boxes: Map<string, Box>, links: { id: string; from: string; to: string }[], { axis = "right", side = 1, label = { width: 28, height: 20 }, port = 12 }: { axis?: "right" | "down"; side?: 1 | -1; label?: { width: number; height: number }; port?: number } = {}): { routes: Map<string, LoopRoute>; /** How far the lanes reach out from the cards */ depth: number } {
  const row = axis === "right";
  // From here on: `u` along the diagram, `v` across, growing towards the lanes
  const flat = (b: Box) => (row ? { u: b.x, w: b.width, near: side > 0 ? b.y : -b.y - b.height, far: side > 0 ? b.y + b.height : -b.y } : { u: b.y, w: b.height, near: side > 0 ? b.x : -b.x - b.width, far: side > 0 ? b.x + b.width : -b.x });
  const real = (u: number, v: number): Point => (row ? { x: u, y: v * side } : { x: v * side, y: u });
  const cards = new Map([...boxes].map(([id, b]) => [id, flat(b)]));
  const edge = cards.size ? Math.max(...[...cards.values()].map((c) => c.far)) : 0;
  const known = links.filter((l) => cards.has(l.from) && cards.has(l.to));
  const mid = (id: string) => cards.get(id)!.u + cards.get(id)!.w / 2;
  const span = (l: { from: string; to: string }) => Math.abs(mid(l.from) - mid(l.to));
  const [thick, wide] = row ? [label.height, label.width] : [label.width, label.height];
  // A loop to itself is wide enough for its label
  const own = wide + 20;

  /* Every end gets a place of its own at its card: lines to the left on the left, long ones towards the middle */
  const ends = new Map<string, { u: number; key: string }[]>();
  for (const id of cards.keys()) {
    const mine = known.flatMap((l) => {
      if (l.from === l.to) return l.from === id ? [{ key: `${l.id} out`, rank: 0, wide: true }, { key: `${l.id} in`, rank: 0.001, wide: true }] : [];
      const other = l.from === id ? l.to : l.to === id ? l.from : null;
      if (!other) return [];
      const left = mid(other) < mid(id);
      return [{ key: `${l.id} ${l.from === id ? "out" : "in"}`, rank: left ? -1e6 + span(l) : 1e6 - span(l), wide: false }];
    }).sort((a, b) => a.rank - b.rank);
    let at = 0;
    const places = mine.map((m, i) => ((at += i === 0 ? 0 : m.wide && mine[i - 1].wide && m.key.endsWith(" in") ? own : port), { key: m.key, u: at }));
    const room = Math.max(0, cards.get(id)!.w - 16);
    const tight = at > room && at > 0 ? room / at : 1;
    ends.set(id, places.map((p) => ({ key: p.key, u: mid(id) + (p.u - at / 2) * tight })));
  }
  const cardOf = (l: { from: string; to: string }, which: "out" | "in") => (which === "out" ? l.from : l.to);
  const portOf = (l: { id: string; from: string; to: string }, which: "out" | "in") => ends.get(cardOf(l, which))!.find((e) => e.key === `${l.id} ${which}`)!.u;

  /* A card behind another one is left through the gap */
  const hidden = (id: string, u: number) => [...cards].some(([other, c]) => other !== id && c.near >= cards.get(id)!.far && u > c.u - 4 && u < c.u + c.w + 4);
  const way = (l: { id: string; from: string; to: string }, which: "out" | "in") => {
    const id = cardOf(l, which);
    const card = cards.get(id)!;
    const u = portOf(l, which);
    if (!hidden(id, u)) return { u, start: [real(u, card.far)] };
    // On the side that faces the other end, 10px off the card and all that stand next to it. A little beside the
    // middle, where the wires to the next level leave
    const forth = mid(which === "out" ? l.to : l.from) > mid(id);
    const level = [...cards.values()].filter((c) => c.u < card.u + card.w && card.u < c.u + c.w);
    const [out, gap] = forth ? [card.u + card.w, Math.max(...level.map((c) => c.u + c.w)) + 10] : [card.u, Math.min(...level.map((c) => c.u)) - 10];
    const v = (card.near + card.far) / 2 + port;
    return { u: gap, start: [real(out, v), real(gap, v)] };
  };

  const first = thick / 2 + 12;
  const pitch = thick + 8;
  const planned: { l: (typeof known)[number]; a: ReturnType<typeof way>; b: ReturnType<typeof way>; from: number; to: number; lane: number; v: number }[] = [];
  for (const l of [...known].sort((x, y) => span(x) - span(y))) {
    const [a, b] = [way(l, "out"), way(l, "in")];
    const [from, to] = [Math.min(a.u, b.u), Math.max(a.u, b.u)];
    // Next to the cards it passes, and outside the shorter lines it passes
    const inner = planned.filter((o) => o.from < to + 4 && from < o.to + 4);
    const passed = [...cards].filter(([id, c]) => id === l.from || id === l.to || (c.u < to && c.u + c.w > from)).map(([, c]) => c.far);
    planned.push({ l, a, b, from, to, lane: Math.max(-1, ...inner.map((o) => o.lane)) + 1, v: Math.max(Math.max(...passed) + first, ...inner.map((o) => o.v + pitch)) });
  }
  const routes = new Map<string, LoopRoute>();
  for (const { l, a, b, from, to, lane, v } of planned) {
    // The label takes the widest stretch that no line further out crosses on its way
    const cuts = [from, ...planned.filter((o) => o.v > v).flatMap((o) => [o.a.u, o.b.u]).filter((u) => u > from && u < to).sort((x, y) => x - y), to];
    const at = cuts.slice(1).reduce((best, u, i) => (u - cuts[i] > best[1] - best[0] + 0.01 ? [cuts[i], u] : best), [cuts[0], cuts[0]]);
    routes.set(l.id, { d: bent([...a.start, real(a.u, v), real(b.u, v), ...[...b.start].reverse()]), label: real((at[0] + at[1]) / 2, v), lane });
  }
  return { routes, depth: planned.length ? Math.max(0, Math.max(...planned.map((p) => p.v)) + thick / 2 - edge) : 0 };
}

export type LoopWire = LoopRoute & { id: string; /** Each new value runs one light along it */ event?: string | number; active?: boolean; muted?: boolean; dashed?: boolean; color?: string };

/** Draws the lines `loopRoutes` found. The events there from the start send no light */
export function LoopWires({ wires }: { wires: LoopWire[] }) {
  const [old] = useState(() => new Map(wires.map((w) => [w.id, w.event])));
  return (
    // data-still: the cards jump when their row gets wider, so the lines have to as well
    <div className="ds-wires" data-still aria-hidden="true"><Style name="diagram">{diagramCss}</Style><WireLayer width={1} height={1}>
      {[...wires].sort((a, b) => Number(!!a.active) - Number(!!b.active)).map((w) => {
        const light = w.event !== undefined && old.get(w.id) !== w.event;
        return <Wire key={w.id} d={w.d} active={w.active} muted={w.muted} dashed={w.dashed} color={w.color} light={light} lightKey={w.event} />;
      })}
    </WireLayer></div>
  );
}

/** A word or number on a wire: a pill whose middle is `at`. With onClick it is a button */
export function WireLabel({ at, tone, open, muted, className, children, ...rest }: { at: Point; tone?: "active" | "waiting" | "failed"; open?: boolean; muted?: boolean } & ComponentPropsWithRef<"button"> & { "data-loop"?: string; "data-wire"?: string }) {
  const Tag = (rest.onClick ? "button" : "span") as "button";
  return (
    <Tag {...rest} {...(rest.onClick ? { type: "button" } : {})} className={cx("ds-wirelabel", className)} data-tone={tone} data-open={open || undefined} data-muted={muted || undefined} style={{ ...rest.style, left: at.x, top: at.y }}>
      <Style name="wirelabel">{labelCss}</Style>
      {children}
    </Tag>
  );
}

const labelCss = `
.ds-wirelabel { appearance: none; position: absolute; box-sizing: border-box; min-width: 28px; height: 20px; margin: 0; padding: 0 7px; border: 0; border-radius: 10px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); color: var(--ds-ink); font: 500 11px/20px var(--ds-font); font-variant-numeric: tabular-nums; text-align: center; white-space: nowrap; transform: translate(-50%, -50%); outline: 1px solid transparent; }
button.ds-wirelabel { cursor: pointer; }
/* 24px to hit, 20px to see */
button.ds-wirelabel::after { content: ""; position: absolute; inset: -4px; }
button.ds-wirelabel:hover { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
button.ds-wirelabel[data-open] { background: linear-gradient(var(--ds-subtle-strong), var(--ds-subtle-strong)), var(--ds-surface); }
button.ds-wirelabel:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-wirelabel[data-muted] { color: var(--ds-muted); }
.ds-wirelabel[data-tone="active"] { color: var(--ds-accent-ink); }
.ds-wirelabel[data-tone="waiting"] { color: var(--ds-warning); }
.ds-wirelabel[data-tone="failed"] { color: var(--ds-danger); }
`;

/* ---------- A state between cards ---------- */

export type NodePillProps = Omit<ComponentPropsWithRef<"button">, "name"> & {
  /** The id its wires use */
  node?: string;
  /** 16 or 18px: a ring, a glyph */
  lead?: ReactNode;
  name: ReactNode;
  /** Has not happened, or is empty */
  quiet?: boolean;
  /** Joined to the card under the pointer or the focus */
  near?: boolean;
  open?: boolean;
};
/** The round sibling of `NodeCard`, for what is a state and no work: a place, a milestone. With onClick it is a button */
export function NodePill({ node, lead, name, quiet, near, open, className, children, ...rest }: NodePillProps) {
  const Tag = (rest.onClick ? "button" : "span") as "button";
  return (
    <Tag {...rest} {...(rest.onClick ? { type: "button" } : {})} className={cx("ds-nodepill", className)} data-node={node} data-quiet={quiet || undefined} data-near={near || undefined} data-open={open || undefined}>
      <Style name="nodepill">{pillCss}</Style>
      {lead}
      <span className="ds-nodepill__name">{name}</span>
      {children}
    </Tag>
  );
}
const pillCss = `
.ds-nodepill { appearance: none; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 28px; margin: 0; padding: 0 12px 0 6px; border: 0; border-radius: 14px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; color: var(--ds-ink); font: 400 12px/16px var(--ds-font); text-align: start; transition: box-shadow var(--ds-dur-2) ease, color var(--ds-dur-2) ease; }
.ds-nodepill[data-quiet] { color: var(--ds-muted); }
.ds-nodepill[data-near] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-nodepill__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button.ds-nodepill { cursor: pointer; }
button.ds-nodepill:hover { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
button.ds-nodepill[data-open] { background: linear-gradient(var(--ds-subtle-strong), var(--ds-subtle-strong)), var(--ds-surface); }
button.ds-nodepill:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .ds-nodepill { transition: none; } }
`;
