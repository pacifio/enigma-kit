"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { UserIcon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, cx, DIAGRAM_FROM, DiagramHead, formatCost, formatDuration, Hidden, isLive, LEVEL_GAP, NODE_GAP, NODE_INDENT, NodeCard, NodeDetails, plural, ring, STATUS, StatusGlyph, StatusTag, Style, useControllable, useGlide, useNodeBoxes, useNow, useSize, Wire, WireLayer, Wires, boxStep, facing, NodeMore, type Box, type Fact, type Point, type RunStatus, type Size, type WireLink } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Graph – agents, the tools they call and the person they answer to, as a network where every call is a light.
 * Built for this kit from specs/components/agent-graph.md.
 *
 * The lead stands in the middle, its agents on a ring around it, tools and people on a second ring, each next to
 * whoever calls it. Cards are far wider than high, so a plain circle makes them cover each other or their wires: the
 * layout tries a fixed set of seats and keeps the shortest wires that cross no card. No chance and no simulation in
 * it, so the same agents and links always stand in the same places, whatever calls come and go.
 */

export type GraphNode = {
  id: string;
  name: string;
  /** Agents stand on the inner ring, tools and people outside */
  kind: "agent" | "tool" | "person";
  /** queued is an agent that rests. A tool gets its status from its calls */
  status?: RunStatus;
  /** One line, in the present: "Comparing plans" */
  activity?: string;
  /** What it is: a model, "Reads the public web" */
  detail?: string;
  cost?: number;
  /** An agent's color. By default the kit's palette in order */
  color?: string;
  /** 16px, for a tool */
  icon?: ReactNode;
  /** The one in the middle. By default the first agent */
  lead?: boolean;
};

export type GraphCall = {
  id: string;
  /** Ids of two nodes */
  from: string;
  to: string;
  /** Ms from the start of the run */
  at: number;
  /** Left out while it runs */
  end?: number;
  /** running · waiting for a person · done · failed */
  status: RunStatus;
  /** What was asked: "pricing pages" */
  label?: string;
};

export type AgentGraphProps = {
  nodes: GraphNode[];
  /** Oldest first. A new id runs a light along its wire, its answer one back; the ones there from the start don't */
  calls?: GraphCall[];
  /** Pairs of ids that are joined before their first call. Calls join what isn't listed here */
  links?: [from: string, to: string][];
  title?: string;
  /** Epoch ms of the run's start. How long a call takes right now needs it, or `now` */
  startedAt?: number;
  /** Ms since the run started. Without it the graph keeps its own clock while details are open */
  now?: number;
  /** The node whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Below the facts in the details */
  renderDetails?: (node: GraphNode) => ReactNode;
  /** Cards shown at once when it is a list; the rest is behind a button */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/** Card widths in the graph. Two rings of full cards don't fit into a page */
const WIDE = { agent: 196, tool: 144, person: 144 } as const;
/** Between two cards at least */
const APART = NODE_GAP;
/** Between two cards that are joined */
const ROOM = LEVEL_GAP.down;

/** Whoever is joined, each pair once, in the order of the nodes – so it makes no difference which call came last */
export function graphLinks(nodes: GraphNode[], calls: GraphCall[] = [], links: [string, string][] = []): [string, string][] {
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  const found = new Map<string, [string, string]>();
  for (const [a, b] of [...links, ...calls.map((c): [string, string] => [c.from, c.to])]) {
    if (a === b || !order.has(a) || !order.has(b)) continue;
    const pair: [string, string] = order.get(a)! < order.get(b)! ? [a, b] : [b, a];
    found.set(pair.join("\n"), pair);
  }
  return [...found.values()].sort((x, y) => order.get(x[0])! - order.get(y[0])! || order.get(x[1])! - order.get(y[1])!);
}

export const graphLead = (nodes: GraphNode[]) => nodes.find((n) => n.lead) ?? nodes.find((n) => n.kind === "agent") ?? nodes[0];

const middle = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const covers = (a: Box, b: Box) => a.x < b.x + b.width + APART && b.x < a.x + a.width + APART && a.y < b.y + b.height + APART && b.y < a.y + a.height + APART;

/** A wire's two ends and what bends it, in the direction it is travelled */
function bends(a: Box, b: Box): [Point, Point, Point, Point] {
  const { axis, gap } = facing(a, b);
  const right = axis === "right";
  const back = right ? middle(b).x < middle(a).x : middle(b).y < middle(a).y;
  const port = (box: Box, far: boolean) => (right ? { x: far ? box.x + box.width : box.x, y: middle(box).y } : { x: middle(box).x, y: far ? box.y + box.height : box.y });
  const [p, q] = [port(a, !back), port(b, back)];
  const bend = Math.max(16, gap / 2) * (back ? -1 : 1);
  return right ? [p, { x: p.x + bend, y: p.y }, { x: q.x - bend, y: q.y }, q] : [p, { x: p.x, y: p.y + bend }, { x: q.x, y: q.y - bend }, q];
}
/** Points along that wire */
function along(a: Box, b: Box): Point[] {
  const [p, c, d, q] = bends(a, b);
  return Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return { x: w[0] * p.x + w[1] * c.x + w[2] * d.x + w[3] * q.x, y: w[0] * p.y + w[1] * c.y + w[2] * d.y + w[3] * q.y };
  });
}
/**
 * The lights, instead of the ones `Wires` has: the kernel's `curve` bends the wrong way when it runs to the left or up,
 * so an answer on its way back would leave the wire. Only the newest three, none that was there from the start.
 */
function Lights({ boxes, lights }: { boxes: Map<string, Box>; lights: { id: string; from: string; to: string }[] }) {
  const [old] = useState(() => new Set(lights.map((l) => l.id)));
  return (
    <WireLayer width={1} height={1}>
      {lights.filter((l) => !old.has(l.id)).slice(-3).map((l) => {
        const [a, b] = [boxes.get(l.from), boxes.get(l.to)];
        if (!a || !b) return null;
        const [p, c, d, q] = bends(a, b);
        return <Wire key={l.id} d={`M${p.x} ${p.y}C${c.x} ${c.y} ${d.x} ${d.y} ${q.x} ${q.y}`} color="transparent" light lightKey={l.id} />;
      })}
    </WireLayer>
  );
}
const inside = (p: Point, b: Box) => p.x > b.x - 5 && p.x < b.x + b.width + 5 && p.y > b.y - 5 && p.y < b.y + b.height + 5;

/** Where agents stand around the lead: left, over and right of it first, from five on in two columns */
function seatsFor(count: number, rx: number, ry: number): Point[] {
  if (count > 4) return ring(6, { rx: rx / Math.cos(Math.PI / 6), ry, from: 210, to: 570 }).slice(0, count);
  return count === 1 ? ring(1, { rx, ry, from: 90 }) : count === 3 ? ring(3, { rx, ry, from: 180, to: 360 }) : ring(count, { rx, ry, from: 180, to: 540 });
}

/** Every order of a short list, the given one first */
const orders = <T,>(list: T[]): T[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])));

/** A wire over a card, or two joined cards with no room between them, costs as much as a very long wire */
const BAD = 5_000;

/**
 * The places, or null when the cards don't fit into `width` without covering each other or a wire. The lead is in the
 * middle; the ring grows in steps until every tool finds a free seat next to whoever calls it.
 */
export function layoutGraph(nodes: GraphNode[], links: [string, string][], { width, size }: { width: number; size: (id: string) => Size }): { at: Map<string, Box>; width: number; height: number } | null {
  const lead = graphLead(nodes);
  if (!lead) return null;
  const inner = nodes.filter((n) => n.kind === "agent" && n !== lead);
  const outer = nodes.filter((n) => n.kind !== "agent" && n !== lead);
  if (inner.length > 6) return null;
  const near = new Map(nodes.map((n) => [n.id, links.flatMap(([a, b]) => (a === n.id ? [b] : b === n.id ? [a] : []))]));
  const put = (id: string, p: Point): Box => ({ x: p.x - size(id).width / 2, y: p.y - size(id).height / 2, ...size(id) });
  const most = (list: GraphNode[], side: "width" | "height") => Math.max(0, ...list.map((n) => size(n.id)[side]));
  const [tall, low] = [Math.max(most(inner, "height"), size(lead.id).height), most(outer, "height")];
  const rx = (width - most(inner, "width")) / 2;
  const edge = (width - most(outer, "width")) / 2;
  const half = (most(outer, "width") + APART) / 2;
  if (inner.length > 1 && rx < (size(lead.id).width + most(inner, "width")) / 2 + ROOM) return null;
  // Whoever has only one seat that makes sense is seated first
  const queue = [...outer].sort((a, b) => near.get(a.id)!.length - near.get(b.id)!.length);

  let best: { at: Map<string, Box>; cost: number } | null = null;
  for (const grown of [0, 28, 60, 100, 150]) {
    for (const around of inner.length < 5 && outer.length < 9 ? orders(inner) : [inner]) {
      const seats = seatsFor(inner.length, rx, tall + ROOM + 4 + grown);
      const at = new Map<string, Box>([[lead.id, put(lead.id, { x: 0, y: 0 })], ...around.map((n, i): [string, Box] => [n.id, put(n.id, seats[i])])]);
      const step = (tall + low) / 2 + ROOM;
      const xs = [...new Set([0, half, half * 2, rx, edge, edge - half * 2].flatMap((x) => [x, -x]).filter((x) => Math.abs(x) <= edge + 0.5))];
      const rows = [...new Set([...at.values()].map((b) => middle(b).y))];
      const ys = [...new Set(rows.flatMap((y) => [y, y - step, y + step, y - step - low - APART, y + step + low + APART]))];
      const price = (id: string, p: Point): number => {
        const box = put(id, p);
        for (const b of at.values()) if (covers(box, b)) return Infinity;
        let sum = 0;
        for (const other of near.get(id)!) {
          const end = at.get(other);
          if (!end) continue;
          const wire = along(box, end);
          sum += Math.hypot(wire[0].x - wire[12].x, wire[0].y - wire[12].y);
          if (facing(box, end).gap < ROOM - 6) sum += BAD;
          for (const [who, card] of at) if (who !== other && wire.some((w) => inside(w, card))) sum += BAD;
        }
        return sum;
      };
      let cost = grown;
      for (const { id } of queue) {
        let seat: Point | null = null;
        let least = Infinity;
        for (const y of ys) {
          for (const x of xs) {
            const p = price(id, { x, y });
            if (p < least - 0.01) [seat, least] = [{ x, y }, p];
          }
        }
        if (seat) at.set(id, put(id, seat));
        else cost = Infinity;
      }
      if (!Number.isFinite(cost)) continue;
      // Once all are seated: every wire against every card
      for (const [a, b] of links) {
        const wire = along(at.get(a)!, at.get(b)!);
        cost += Math.hypot(wire[0].x - wire[12].x, wire[0].y - wire[12].y);
        for (const [who, card] of at) if (who !== a && who !== b && wire.some((w) => inside(w, card))) cost += BAD;
      }
      const all = [...at.values()];
      cost += Math.max(...all.map((b) => b.y + b.height)) - Math.min(...all.map((b) => b.y));
      if (!best || cost < best.cost - 0.01) best = { at, cost };
    }
    if (best && best.cost < BAD) break;
  }
  if (!best || best.cost >= BAD) return null;
  const all = [...best.at.values()];
  // As much room on both sides, so the lead stays in the middle
  const reach = Math.min(width / 2, Math.max(...all.map((b) => Math.max(-b.x, b.x + b.width))));
  const top = Math.min(...all.map((b) => b.y));
  return { at: new Map([...best.at].map(([id, b]) => [id, { ...b, x: b.x + reach, y: b.y - top }])), width: reach * 2, height: Math.max(...all.map((b) => b.y + b.height)) - top };
}

const BONES: GraphNode[] = [{ id: "bone-0", name: "", kind: "agent" }, ...[1, 2, 3].map((i): GraphNode => ({ id: `bone-${i}`, name: "", kind: "agent" })), ...[4, 5, 6, 7].map((i): GraphNode => ({ id: `bone-${i}`, name: "", kind: "tool" }))];
const BONE_LINKS: [string, string][] = [["bone-0", "bone-1"], ["bone-0", "bone-2"], ["bone-0", "bone-3"], ["bone-1", "bone-4"], ["bone-2", "bone-5"], ["bone-3", "bone-6"], ["bone-3", "bone-7"]];
const NOBODY: GraphCall[] = [];
const PAIRS: [string, string][] = [];

export function AgentGraph({ nodes: given, calls = NOBODY, links = PAIRS, title = "Agents", startedAt, now: nowProp, open: openProp, defaultOpen = null, onOpenChange, renderDetails, limit = 24, loading, className }: AgentGraphProps) {
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [all, setAll] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLUListElement>(null);
  const { width } = useSize(root);

  const bones = !!loading && !given.length;
  const nodes = bones ? BONES : given;
  const lead = graphLead(nodes);
  const nameOf = (id: string) => nodes.find((n) => n.id === id)?.name ?? id;
  // Calls come and go every second; who is joined changes rarely, and only that moves cards
  const joined = graphLinks(nodes, calls, bones ? BONE_LINKS : links);
  const pairKey = JSON.stringify([joined, nodes.map((n) => [n.id, n.kind, n === lead])]);
  const near = useMemo(() => new Map(nodes.map((n) => [n.id, joined.flatMap(([a, b]) => (a === n.id ? [b] : b === n.id ? [a] : []))])), [pairKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The list: the lead, what it calls itself, then every agent with its tools. A shared tool stands at the first one */
  const listed = useMemo(() => {
    const out: { id: string; depth: number }[] = [];
    const seen = new Set<string>();
    const add = (id: string, depth: number) => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ id, depth });
    };
    const outside = (id: string) => (near.get(id) ?? []).filter((o) => nodes.find((n) => n.id === o)?.kind !== "agent");
    const inner = nodes.filter((n) => n.kind === "agent" && n !== lead);
    if (lead) {
      add(lead.id, 0);
      outside(lead.id).filter((t) => !inner.some((a) => near.get(a.id)!.includes(t))).forEach((t) => add(t, 1));
    }
    for (const a of inner) {
      add(a.id, 1);
      outside(a.id).forEach((t) => add(t, 2));
    }
    nodes.forEach((n) => add(n.id, 1));
    return out;
  }, [pairKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const [measured] = useNodeBoxes(canvas, pairKey);
  const sizes = nodes.map((n) => measured.get(n.id)?.height ?? 0).join();
  const kinds = new Map(nodes.map((n) => [n.id, n.kind]));
  const layout = useMemo(
    () => (width < DIAGRAM_FROM ? null : layoutGraph(nodes, joined, { width, size: (id) => ({ width: WIDE[kinds.get(id)!], height: measured.get(id)?.height || (kinds.get(id) === "agent" ? 58 : 40) }) })),
    [pairKey, width, sizes], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const wide = !!layout;
  useGlide(canvas, { enabled: wide && measured.size > 0 });

  /* ---- What is going on on each wire ---- */
  const last = new Map<string, GraphCall>();
  const keyOf = (a: string, b: string) => (near.get(a)?.includes(b) ? [a, b].sort().join("\n") : "");
  for (const c of calls) if (c.from !== c.to && keyOf(c.from, c.to)) last.set(keyOf(c.from, c.to), c);
  const stateOf = (n: GraphNode): RunStatus => {
    if (n.status || n.kind === "agent") return n.status ?? "queued";
    const mine = [...last.values()].filter((c) => c.to === n.id).map((c) => c.status);
    return (["waiting", "failed", "running"] as const).find((s) => mine.includes(s)) ?? "done";
  };
  const boxes = layout?.at ?? new Map<string, Box>();
  const axisOf = (a: string, b: string) => (boxes.has(a) && boxes.has(b) ? facing(boxes.get(a)!, boxes.get(b)!).axis : "down");
  const wires: WireLink[] = !wide ? [] : joined.map(([a, b]) => {
    const c = last.get(keyOf(a, b));
    const mine = !!over && (a === over || b === over);
    return { id: `${a} ${b}`, from: a, to: b, status: c && c.status !== "done" ? c.status : "done", active: mine, muted: !!over && !mine };
  });
  const beside = over ? new Set(near.get(over)) : null;
  // One light per wire: the newest call on it, there and, once it is over, back
  const lights = [...last.values()].map((c) => ({ id: `${c.id} ${isLive(c.status) ? "to" : "back"}`, from: isLive(c.status) ? c.from : c.to, to: isLive(c.status) ? c.to : c.from, at: c.end ?? c.at })).sort((a, b) => a.at - b.at);
  // Two layers, because `Wires` joins all its cards on the same two sides. Always from left to right and down: see Lights
  const side = (axis: "right" | "down") => ({
    axis, shape: "curve" as const, glide: true, boxes,
    links: wires.filter((w) => axisOf(w.from, w.to) === axis).map((w) => {
      const [a, b] = [middle(boxes.get(w.from)!), middle(boxes.get(w.to)!)];
      return (axis === "right" ? b.x < a.x : b.y < a.y) ? { ...w, from: w.to, to: w.from } : w;
    }),
  });

  /* ---- Cards ---- */
  const agents = given.filter((n) => n.kind === "agent");
  const tools = given.filter((n) => n.kind === "tool");
  const count = (s: RunStatus, of = agents) => of.filter((n) => stateOf(n) === s).length;
  const needWords = (n: number) => `${n} ${n === 1 ? "needs" : "need"} you`;
  const failed = count("failed", agents) + count("failed", tools);
  const summary = !given.length ? "" : [plural(agents.length, "agent"), tools.length > 0 && plural(tools.length, "tool"), count("running") > 0 && `${count("running")} running`, count("waiting") > 0 && needWords(count("waiting")), failed > 0 && `${failed} failed`].filter(Boolean).join(", ");
  const cost = given.some((n) => Number.isFinite(n.cost)) ? given.reduce((sum, n) => sum + (Number.isFinite(n.cost) ? n.cost! : 0), 0) : null;

  // As a list it may be cut. Whoever needs you or failed stays, in its place
  const cut = !wide && !all && listed.length > limit + 1;
  const loud = (id: string) => ["waiting", "failed"].includes(stateOf(nodes.find((n) => n.id === id)!));
  const shown = cut ? listed.filter((n, i) => i < limit || loud(n.id)) : listed;
  const order = shown.map((n) => n.id);
  const stop = focused && order.includes(focused) ? focused : order[0];

  const current = given.find((n) => n.id === openId);
  const mine = current ? calls.filter((c) => c.from === current.id || c.to === current.id).slice(-4).reverse() : [];
  const clock = useNow(mine.some((c) => c.end === undefined && isLive(c.status)) && startedAt !== undefined, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? (startedAt === undefined ? NaN : clock - startedAt);
  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;

  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowRight: order[i + 1], ArrowUp: order[i - 1], ArrowLeft: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) card(to)?.focus();
  }

  const facts = (n: GraphNode): Fact[] => [
    ...(n.detail ? [{ label: n.kind === "agent" ? "Model" : "What", value: n.detail }] : []),
    ...(near.get(n.id)?.length ? [{ label: n.kind === "tool" ? "Used by" : "Works with", value: near.get(n.id)!.map(nameOf).join(", ") }] : []),
    ...(Number.isFinite(n.cost) ? [{ label: "Cost", value: formatCost(n.cost!) }] : []),
  ];
  const lastCall = calls[calls.length - 1];
  const sentence = (c: GraphCall) => (c.status === "failed" ? `${nameOf(c.to)} didn't answer ${nameOf(c.from)}` : `${nameOf(c.from)} ${isLive(c.status) ? "is asking" : "asked"} ${nameOf(c.to)}`);

  return (
    <section className={cx("ds-graph", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-graph">{css}</Style>
      <DiagramHead title={title} summary={summary}>{cost !== null && <span>{formatCost(cost)}</span>}</DiagramHead>
      {!nodes.length ? <p className="ds-diagram__none">No agents yet. The lead shows up here as soon as the run starts, and around it whoever it calls.</p> : (
        <div className="ds-graph__canvas" data-wide={wide || undefined} style={layout ? { width: layout.width, height: layout.height } : undefined}>
          {wide && <><Wires {...side("down")} /><Wires {...side("right")} /><Lights boxes={boxes} lights={lights} /></>}
          <ul ref={canvas} aria-label={bones ? undefined : title}>
            {shown.map(({ id, depth }) => {
              const n = nodes.find((x) => x.id === id)!;
              const p = boxes.get(id);
              const place = p ? { left: p.x, top: p.y, width: p.width } : { marginInlineStart: depth * NODE_INDENT };
              if (bones) return <li key={id} style={place}><NodeCard node={id} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={n.kind === "agent" ? 84 : 60} height={10} />} line={n.kind === "agent" && <Skeleton line="16px" width={124} height={8} />} /></li>;
              const state = stateOf(n);
              const others = near.get(id) ?? [];
              // In the list it stands under the first one that uses it. The others have to be named
              const loose = n.kind !== "agent" && !wide && others.length > 1;
              const line = n.kind === "agent" ? (n.activity ?? n.detail ?? (state === "queued" ? "Waits for work" : state === "running" ? "Working" : STATUS[state].label)) : loose ? `${n.kind === "tool" ? "Used by" : "Works with"} ${others.map(nameOf).join(", ")}` : wide ? undefined : n.detail;
              return (
                <li key={id} style={place} data-glide={wide ? id : undefined}>
                  <NodeCard
                    as="button" node={id} status={n.kind === "agent" ? state : undefined} open={openId === id} near={beside?.has(id)}
                    tabIndex={id === stop ? 0 : -1} aria-haspopup="dialog" aria-expanded={openId === id}
                    onClick={() => setOpen(openId === id ? null : id)} onKeyDown={(e) => onKeyDown(e, id)}
                    onFocus={() => { setFocused(id); setOver(id); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(id)} onPointerLeave={() => setOver(null)}
                    lead={n.kind === "tool" ? n.icon ?? <HugeiconsIcon icon={Wrench01Icon} size={16} strokeWidth={1.8} /> : n.kind === "person" ? n.icon ?? <HugeiconsIcon icon={UserIcon} size={16} strokeWidth={1.8} /> : <AgentMark id={id} color={n.color ?? agentColor(nodes.indexOf(n))} working={state === "running"} />}
                    name={n.name} line={line}
                    end={n.kind !== "agent" ? (state === "done" || state === "queued" ? undefined : <StatusGlyph status={state} title={state === "failed" ? "Failed" : state === "running" ? "In use" : "Needs you"} />)
                      : state === "done" ? <Hidden>Done</Hidden> : state === "queued" ? <Hidden>Queued</Hidden> : <StatusTag status={state} />}
                  >
                    {!loose && others.length > 0 && <Hidden>{`, ${n.kind === "tool" ? "used by" : "works with"} ${others.map(nameOf).join(", ")}`}</Hidden>}
                  </NodeCard>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {cut && listed.length > shown.length && <NodeMore onClick={() => setAll(true)}>{`${listed.length - shown.length} more`}</NodeMore>}
      {/* The light is gone after a second, and there is none in the list or with reduced motion. This stays */}
      {!bones && lastCall && <p className="ds-graph__last" title={lastCall.label}>{sentence(lastCall)}{lastCall.label && `: ${lastCall.label}`}</p>}
      <NodeDetails title={current?.name ?? ""} note={current?.activity} open={!!current} onClose={() => setOpen(null)} anchor={{ get current() { return openId ? card(openId) : null; } }} rows={current && facts(current)}>
        {mine.length > 0 && (
          <ul className="ds-graph__calls" aria-label="Last calls">
            {mine.map((c) => {
              const out = c.from === current!.id;
              const took = (c.end ?? now) - c.at;
              return (
                <li key={c.id}>
                  <StatusGlyph status={c.status} title={{ running: "Running", waiting: "Needs you", failed: "Failed", done: "Done" }[c.status as string] ?? "Stopped"} />
                  <span title={c.label}>{out ? nameOf(c.to) : `From ${nameOf(c.from)}`}{c.label && <em>{c.label}</em>}</span>
                  {Number.isFinite(took) && <b>{formatDuration(took, c.end === undefined)}</b>}
                </li>
              );
            })}
          </ul>
        )}
        {current && renderDetails?.(current)}
      </NodeDetails>
      <Announce>{summary}</Announce>
    </section>
  );
}

const css = `
.ds-graph { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-graph__canvas { position: relative; max-width: 480px; }
.ds-graph__canvas[data-wide] { max-width: none; margin-inline: auto; }
.ds-graph__canvas > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-graph__canvas[data-wide] > ul { display: block; position: absolute; inset: 0; }
.ds-graph__canvas > ul > li { min-width: 0; }
.ds-graph__canvas[data-wide] > ul > li { position: absolute; }
/* One line, whatever the agent does, so no card grows and nobody has to move */
.ds-graph .ds-node__line { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-graph .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
.ds-graph__last { margin: 12px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-graph__calls { list-style: none; margin: 0; padding: 10px 0 0; border-top: 1px solid var(--ds-border); display: grid; gap: 6px; font-size: 12px; line-height: 16px; }
.ds-graph__calls li { display: flex; gap: 6px; }
.ds-graph__calls span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-graph__calls em { margin-inline-start: 6px; font-style: normal; color: var(--ds-muted); }
.ds-graph__calls b { font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { .ds-graph .ds-node { transition: none; } }
`;
