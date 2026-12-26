"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Alert02Icon, CloudIcon, Database01Icon, SquareLock02Icon, SquareUnlock02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, boxStep, cx, curve, DIAGRAM_FROM, DiagramHead, formatAgo, Hidden, loopRoutes, NodeCard, NodeDetails, NodeMeta, NodeMore, plural, Style, useAction, useControllable, useNodeBoxes, useNow, useSize, Wire, WireLabel, WireLayer, type Box, type Fact, type Point } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Threat Model – where an agent's data goes: people, agents, stores and services on a grid of your own, trust
 * boundaries as quiet areas around them, and on every line what it carries.
 * Built for this kit from specs/components/threat-model.md.
 *
 * Nobody marks a flow as risky here. Whether it is follows from what it carries, whether that is redacted and which
 * boundary it leaves, so a changed diagram can't keep an old verdict. For the same reason "fixed" is only what somebody
 * said: the finding stays in the list with their words until the data shows it. What was hard is the label on each line.
 * Lines cross right where labels like to be, so each one slides along its line to the first free place.
 */

export type ThreatNode = {
  id: string;
  name: string;
  kind: "person" | "agent" | "service" | "store";
  /** Its place on the grid. Halves are fine */
  col: number;
  row: number;
  /** One line: "Postgres", "Model provider" */
  detail?: string;
  /** 16px */
  icon?: ReactNode;
  /** An agent's color */
  color?: string;
};
export type ThreatBoundary = { id: string; label: string; /** Ids of the nodes inside. One may lie inside another */ nodes: string[] };
export type ThreatData = "personal" | "secret" | "internal" | "public";
export type ThreatFlow = {
  id: string;
  from: string;
  to: string;
  /** What travels: "Prompt and order" */
  label: string;
  data: ThreatData;
  /** Left out, it isn't known */
  encrypted?: boolean;
  redacted?: boolean;
  /** What to do should it be a finding. Without it there is a general one */
  fix?: string;
  /** What somebody said they did about it. The finding stays until the data says so too */
  fixed?: { note: string; by?: string; /** Epoch ms */ at?: number };
};

export type ThreatModelProps = {
  nodes: ThreatNode[];
  boundaries?: ThreatBoundary[];
  flows: ThreatFlow[];
  /** Shows Mark as fixed. `note` is what was done, never empty. Then hand in the flow with `fixed`, or with its new data */
  onResolve?: (flowId: string, note: string) => void | Promise<unknown>;
  title?: string;
  /** The flow or node whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Findings shown at once, the worst first */
  limit?: number;
  /** For stories and tests */
  now?: number;
  loading?: boolean;
  className?: string;
};

const DATA: Record<ThreatData, { word: string; what: string }> = {
  personal: { word: "Personal", what: "Personal data" },
  secret: { word: "Secret", what: "A secret" },
  internal: { word: "Internal", what: "Internal data" },
  public: { word: "Public", what: "Public data" },
};
const LEVEL = { high: { word: "High", tone: "danger" }, medium: { word: "Medium", tone: "warning" } } as const;

export type ThreatFinding = { flow: ThreatFlow; level: "high" | "medium"; title: string; fix: string };

/** The boundaries a flow leaves: it starts inside and ends outside. Coming in from outside leaves none */
export const leaves = (flow: Pick<ThreatFlow, "from" | "to">, boundaries: ThreatBoundary[]) => boundaries.filter((b) => b.nodes.includes(flow.from) && !b.nodes.includes(flow.to));

/**
 * What is wrong, from the data alone. High: personal data or a secret leaves a boundary and isn't redacted.
 * Medium: anything that isn't public leaves one unencrypted. Unknown encryption is no finding, missing redaction is.
 */
export function findRisks(flows: ThreatFlow[], boundaries: ThreatBoundary[]): ThreatFinding[] {
  const found = flows.flatMap((flow): ThreatFinding[] => {
    const out = leaves(flow, boundaries).map((b) => b.label);
    if (!out.length) return [];
    const { what } = DATA[flow.data];
    const where = out.join(" and ");
    const open = flow.encrypted === false;
    if ((flow.data === "personal" || flow.data === "secret") && !flow.redacted) {
      return [{ flow, level: "high", title: `${what} leaves ${where} unredacted${open ? " and unencrypted" : ""}`, fix: flow.fix ?? `${flow.data === "secret" ? "Keep it inside, or send one that expires soon." : `Redact it before it leaves ${where}.`}${open ? " Encrypt the connection too." : ""}` }];
    }
    return open && flow.data !== "public" ? [{ flow, level: "medium", title: `${what} leaves ${where} unencrypted`, fix: flow.fix ?? "Encrypt the connection." }] : [];
  });
  return found.sort((a, b) => Number(a.level === "medium") - Number(b.level === "medium"));
}

/* ---------- Places ---------- */

const CARD = { min: 140, max: 168 };
const GAP_Y = 64;
/** Around the cards of a boundary: its sides, and more on top for its name. Per boundary that lies inside it */
const PAD = 14;
const PAD_TOP = 28;
const LABEL = { words: 82, icon: 28, height: 20 };

export type ThreatArea = Box & { id: string; label: string };
export type ThreatWire = { d: string; at: Point; points: Point[] };

const apart = (a: Box, b: Box, room: number) => a.x + a.width + room <= b.x || b.x + b.width + room <= a.x || a.y + a.height + room <= b.y || b.y + b.height + room <= a.y;
const middle = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** kernel? Points along what `curve` draws, from its start to its end */
function along(a: Point, b: Point, axis: "right" | "down", steps = 24): Point[] {
  const right = axis === "right";
  const d = Math.max(16, Math.abs(right ? b.x - a.x : b.y - a.y) / 2) * ((right ? b.x < a.x : b.y < a.y) ? -1 : 1);
  const [c, e] = right ? [{ x: a.x + d, y: a.y }, { x: b.x - d, y: b.y }] : [{ x: a.x, y: a.y + d }, { x: b.x, y: b.y - d }];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return { x: w[0] * a.x + w[1] * c.x + w[2] * e.x + w[3] * b.x, y: w[0] * a.y + w[1] * c.y + w[2] * e.y + w[3] * b.y };
  });
}

/**
 * Everything's place, in px. Columns share the width as far as it goes; what is wider than `width` has to scroll.
 * A line that would run through a card goes around below, and no label lies on a card or on another label
 * as long as there is a free place on its line.
 */
export function layoutThreat({ nodes, boundaries, flows, width, heights }: { nodes: ThreatNode[]; boundaries: ThreatBoundary[]; flows: ThreatFlow[]; width: number; heights?: Map<string, number> }): { cards: Map<string, Box>; areas: ThreatArea[]; wires: Map<string, ThreatWire>; width: number; height: number; /** Whether the labels have room for a word */ words: boolean } {
  if (!nodes.length) return { cards: new Map(), areas: [], wires: new Map(), width: 0, height: 0, words: true };
  const [left, top] = [Math.min(...nodes.map((n) => n.col)), Math.min(...nodes.map((n) => n.row))];
  const known = boundaries.map((b) => ({ ...b, nodes: b.nodes.filter((id) => nodes.some((n) => n.id === id)) })).filter((b) => b.nodes.length);
  const holds = (a: ThreatBoundary, b: ThreatBoundary) => a !== b && b.nodes.every((id) => a.nodes.includes(id)) && (a.nodes.length > b.nodes.length || known.indexOf(a) < known.indexOf(b));
  const level = (b: ThreatBoundary): number => 1 + Math.max(0, ...known.filter((o) => holds(b, o)).map(level));
  const most = Math.max(0, ...known.map(level));

  /* Columns: first the cards get narrower, then the gaps lose their words */
  const cols = Math.max(...nodes.map((n) => n.col)) - left + 1;
  const inner = width - most * PAD * 2;
  const [roomy, tight] = [LABEL.words + PAD, LABEL.icon + PAD * 2];
  const words = cols * CARD.min + (cols - 1) * roomy <= inner;
  const card = Math.min(CARD.max, Math.max(CARD.min, (inner - (cols - 1) * (words ? roomy : tight)) / cols));
  const gap = cols > 1 ? Math.min(160, Math.max(words ? roomy : tight, (inner - cols * card) / (cols - 1))) : 0;
  const tall = Math.max(0, ...nodes.map((n) => heights?.get(n.id) || 58));
  const cards = new Map(nodes.map((n): [string, Box] => {
    const height = heights?.get(n.id) || 58;
    return [n.id, { x: most * PAD + (n.col - left) * (card + gap), y: most * PAD_TOP + (n.row - top) * (tall + GAP_Y) + (tall - height) / 2, width: card, height }];
  }));
  const areas = known.map((b): ThreatArea & { level: number } => {
    const inside = b.nodes.map((id) => cards.get(id)!);
    const n = level(b);
    const [x, y] = [Math.min(...inside.map((c) => c.x)), Math.min(...inside.map((c) => middle(c).y - tall / 2))];
    return { id: b.id, label: b.label, level: n, x: x - n * PAD, y: y - n * PAD_TOP, width: Math.max(...inside.map((c) => c.x + c.width)) - x + n * PAD * 2, height: Math.max(...inside.map((c) => middle(c).y + tall / 2)) - y + n * PAD_TOP + n * PAD };
  }).sort((a, b) => b.level - a.level).map(({ level: _, ...a }) => a);

  /* Lines: between the sides that face each other, each with a place of its own there */
  const joined = flows.filter((f) => cards.has(f.from) && cards.has(f.to));
  const axisOf = (f: ThreatFlow) => { const [a, b] = [cards.get(f.from)!, cards.get(f.to)!]; return Math.max(b.x - a.x - a.width, a.x - b.x - b.width) >= 24 ? "right" as const : "down" as const; };
  const sideOf = (f: ThreatFlow, id: string) => { const [me, other] = [middle(cards.get(id)!), middle(cards.get(id === f.from ? f.to : f.from)!)]; return axisOf(f) === "right" ? (other.x > me.x ? "right" : "left") : other.y > me.y ? "bottom" : "top"; };
  const port = (f: ThreatFlow, id: string, among: ThreatFlow[]): Point => {
    const box = cards.get(id)!;
    const side = sideOf(f, id);
    const flat = side === "right" || side === "left";
    const place = (o: ThreatFlow) => { const m = middle(cards.get(o.from === id ? o.to : o.from)!); return flat ? m.y : m.x; };
    const mine = among.filter((o) => (o.from === id || o.to === id) && sideOf(o, id) === side).sort((a, b) => place(a) - place(b) || flows.indexOf(a) - flows.indexOf(b));
    const length = flat ? box.height : box.width;
    const step = mine.length > 1 ? Math.min(flat ? LABEL.height + 4 : (words ? LABEL.words : LABEL.icon) + 6, (length - 12) / (mine.length - 1)) : 0;
    const off = (mine.indexOf(f) - (mine.length - 1) / 2) * step;
    const m = middle(box);
    return flat ? { x: side === "right" ? box.x + box.width : box.x, y: m.y + off } : { x: m.x + off, y: side === "bottom" ? box.y + box.height : box.y };
  };
  const line = (f: ThreatFlow, among: ThreatFlow[]) => { const [a, b, axis] = [port(f, f.from, among), port(f, f.to, among), axisOf(f)]; return { d: curve(a, b, axis), points: along(a, b, axis) }; };
  const blocked = (f: ThreatFlow, points: Point[]) => f.from === f.to || [...cards].some(([id, c]) => id !== f.from && id !== f.to && points.some((p) => p.x > c.x - 4 && p.x < c.x + c.width + 4 && p.y > c.y - 4 && p.y < c.y + c.height + 4));
  let direct = joined;
  // Once a line goes around, the others move closer together: look again
  for (let i = 0; i < 3; i++) direct = direct.filter((f) => !blocked(f, line(f, direct).points));
  const around = joined.filter((f) => !direct.includes(f));
  const size = { width: words ? LABEL.words : LABEL.icon, height: LABEL.height };
  const { routes, depth } = loopRoutes(cards, around, { axis: "right", label: size });

  const wires = new Map<string, ThreatWire>();
  const taken: Box[] = [];
  const at = (p: Point): Box => ({ x: p.x - size.width / 2, y: p.y - size.height / 2, ...size });
  for (const f of around) {
    const r = routes.get(f.id);
    if (r) { wires.set(f.id, { d: r.d, at: r.label, points: [] }); taken.push(at(r.label)); }
  }
  for (const f of direct) {
    const { d, points } = line(f, direct);
    // From the middle outwards
    const spots = points.slice(3, -3).map((p, i) => ({ p, far: Math.abs(i - (points.length - 7) / 2) })).sort((a, b) => a.far - b.far).map((s) => s.p);
    const free = spots.find((p) => taken.every((t) => apart(t, at(p), 2)) && [...cards.values()].every((c) => apart(c, at(p), 2))) ?? spots[0];
    wires.set(f.id, { d, at: free, points });
    taken.push(at(free));
  }
  const bottom = Math.max(...[...cards.values()].map((c) => c.y + c.height));
  return {
    cards, areas, wires, words,
    width: most * PAD * 2 + cols * card + (cols - 1) * gap,
    height: Math.max(bottom, ...areas.map((a) => a.y + a.height), around.length ? bottom + depth + 4 : 0),
  };
}

/* ---------- The picture ---------- */

const icon = (i: typeof CloudIcon, size = 16) => <HugeiconsIcon icon={i} size={size} strokeWidth={1.8} />;
const once = <T extends { id: string }>(list: T[]) => list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i);
const BONES: { nodes: ThreatNode[]; flows: ThreatFlow[] } = {
  nodes: [[0, 0], [1, 0], [2, 0], [1, 1]].map(([col, row], i) => ({ id: `bone ${i}`, name: "", kind: "service", col, row })),
  flows: [["bone 0", "bone 1"], ["bone 1", "bone 2"], ["bone 1", "bone 3"]].map(([from, to]) => ({ id: to, from, to, label: "", data: "public" })),
};
const NONE: ThreatBoundary[] = [];

export function ThreatModel({ nodes: givenNodes, boundaries = NONE, flows: givenFlows, onResolve, title = "Threat model", open: openProp, defaultOpen = null, onOpenChange, limit = 5, now: nowProp, loading, className }: ThreatModelProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const now = useNow(givenFlows.some((f) => f.fixed?.at !== undefined), 60_000, nowProp);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [from, setFrom] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const bones = !!loading && !givenNodes.length;
  const nodes = useMemo(() => (bones ? BONES.nodes : once(givenNodes)), [bones, givenNodes]);
  const flows = useMemo(() => (bones ? BONES.flows : once(givenFlows).filter((f) => nodes.some((n) => n.id === f.from) && nodes.some((n) => n.id === f.to))), [bones, givenFlows, nodes]);
  const findings = useMemo(() => findRisks(flows, boundaries), [flows, boundaries]);
  const findingOf = (id: string) => findings.find((f) => f.flow.id === id);
  const openRisks = findings.filter((f) => !f.flow.fixed);
  const sorted = [...openRisks, ...findings.filter((f) => f.flow.fixed)];
  const nameOf = (id: string) => nodes.find((n) => n.id === id)?.name ?? id;

  /* ---- Heights come from the real cards ---- */
  const [measured] = useNodeBoxes(canvas, `${wide}|${bones}|${nodes.map((n) => n.id).join("\n")}`);
  const sizes = nodes.map((n) => measured.get(`node ${n.id}`)?.height ?? 0).join();
  const place = useMemo(() => layoutThreat({ nodes, boundaries, flows, width, heights: new Map(nodes.map((n) => [n.id, measured.get(`node ${n.id}`)?.height ?? 0])) }), [nodes, boundaries, flows, width, sizes]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- What belongs to the one under the pointer. An open one holds it ---- */
  const at = over ?? (openId === null ? null : flows.some((f) => f.id === openId) ? `flow ${openId}` : `node ${openId}`);
  const lit = new Set(flows.filter((f) => at === `flow ${f.id}` || at === `node ${f.from}` || at === `node ${f.to}`).map((f) => f.id));
  const near = new Set(flows.filter((f) => lit.has(f.id)).flatMap((f) => [f.from, f.to]));

  /* ---- Keyboard: cards and labels are one stop, arrows go to what lies there ---- */
  const readOrder = [...nodes].sort((a, b) => a.col - b.col || a.row - b.row);
  const order = bones ? [] : [...readOrder.map((n) => `node ${n.id}`), ...flows.map((f) => `flow ${f.id}`)];
  const stop = focused && order.includes(focused) ? focused : order[0];
  const node = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-at="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const boxes = new Map<string, Box>([...[...place.cards].map(([n, b]): [string, Box] => [`node ${n}`, b]), ...[...place.wires].map(([f, w]): [string, Box] => [`flow ${f}`, { ...w.at, width: 0, height: 0 }])]);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    const el = to && node(to);
    if (!el) return;
    el.focus();
    // focus() alone leaves a card half outside when the diagram scrolls sideways
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
  const show = (id: string | null, source: string | null = null) => { setFrom(source); setOpen(id); };
  const keys = (id: string, own: string) => ({
    "data-at": id, tabIndex: id === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": openId === own && !from,
    onClick: () => show(openId === own && !from ? null : own), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id),
    onFocus: () => { setFocused(id); setOver(id); }, onBlur: () => setOver(null), onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null),
  });

  /* ---- Words ---- */
  const route = (f: ThreatFlow) => `${nameOf(f.from)} to ${nameOf(f.to)}`;
  const kept = (f: ThreatFlow) => `${f.encrypted === undefined ? "encryption unknown" : f.encrypted ? "encrypted" : "not encrypted"}${f.redacted ? ", redacted" : ""}`;
  const summary = flows.length ? `${plural(flows.length, "flow")}, ${openRisks.length ? `${openRisks.length} to fix` : boundaries.length ? "nothing to fix" : "no boundaries"}` : "";
  const says = (f: ThreatFlow) => { const r = findingOf(f.id); return `${f.label}, ${route(f)}. ${DATA[f.data].word}, ${kept(f)}${r ? `. ${r.flow.fixed ? "Marked as fixed" : LEVEL[r.level].word}: ${r.title}` : ""}`; };

  const card = (n: ThreatNode) => {
    const mine = flows.filter((f) => f.from === n.id || f.to === n.id);
    const risks = openRisks.filter((r) => mine.includes(r.flow)).length;
    return (
      <NodeCard {...keys(`node ${n.id}`, n.id)} as="button" node={`node ${n.id}`} open={openId === n.id} near={near.has(n.id)} name={n.name} line={n.detail}
        lead={n.icon ?? (n.kind === "person" || n.kind === "agent" ? <AgentMark id={n.id} person={n.kind === "person"} color={n.color} /> : icon(n.kind === "store" ? Database01Icon : CloudIcon))}>
        <Hidden>{`, ${plural(mine.length, "flow")}${risks ? `, ${risks} to fix` : ""}`}</Hidden>
      </NodeCard>
    );
  };
  const label = (f: ThreatFlow) => {
    const risk = findingOf(f.id);
    const w = place.wires.get(f.id);
    const red = risk && !f.fixed;
    return w && (
      <WireLabel key={f.id} {...keys(`flow ${f.id}`, f.id)} at={w.at} className="ds-threat__label" data-words={place.words || undefined} tone={red ? (risk.level === "high" ? "failed" : "waiting") : lit.has(f.id) ? "active" : undefined} open={openId === f.id} muted={!red && !lit.has(f.id)} title={f.label} aria-label={says(f)}>
        {icon(red ? Alert02Icon : f.encrypted === false ? SquareUnlock02Icon : SquareLock02Icon, 12)}{place.words && DATA[f.data].word}
      </WireLabel>
    );
  };
  const flowCard = (f: ThreatFlow) => {
    const risk = findingOf(f.id);
    return (
      <li key={f.id}>
        <NodeCard {...keys(`flow ${f.id}`, f.id)} as="button" node={`flow ${f.id}`} open={openId === f.id} name={f.label} line={route(f)} end={risk && !f.fixed && <Badge tone={LEVEL[risk.level].tone}>{LEVEL[risk.level].word}</Badge>}>
          <NodeMeta><span>{`${DATA[f.data].word}, ${kept(f)}`}</span></NodeMeta>
        </NodeCard>
      </li>
    );
  };
  // In the list: nodes with the same boundaries under the names of these
  const groups = new Map<string, ThreatNode[]>();
  for (const n of readOrder) {
    const names = boundaries.filter((b) => b.nodes.includes(n.id)).map((b) => b.label).join(", ") || (boundaries.length ? "Outside" : "");
    groups.set(names, [...(groups.get(names) ?? []), n]);
  }

  const flow = flows.find((f) => f.id === openId);
  const current = flow ? undefined : nodes.find((n) => n.id === openId);
  const cut = !all && sorted.length > limit + 1;
  const anchor = { get current() { return (from && root.current?.querySelector<HTMLElement>(`[data-risk="${CSS.escape(from)}"]`)) || (openId === null ? null : node(`${flow ? "flow" : "node"} ${openId}`)); } };

  const list = !bones && sorted.length > 0 && (
    <div className="ds-threat__findings">
      <h4>Findings</h4>
      <ul>
        {(cut ? sorted.slice(0, limit) : sorted).map((r) => (
          <li key={r.flow.id}>
            <button type="button" data-risk={r.flow.id} data-fixed={!!r.flow.fixed || undefined} aria-haspopup="dialog" aria-expanded={openId === r.flow.id && from === r.flow.id} onClick={() => (openId === r.flow.id && from === r.flow.id ? show(null) : show(r.flow.id, r.flow.id))}
              onPointerEnter={() => setOver(`flow ${r.flow.id}`)} onPointerLeave={() => setOver(null)} onFocus={() => setOver(`flow ${r.flow.id}`)} onBlur={() => setOver(null)}>
              <Badge tone={r.flow.fixed ? "neutral" : LEVEL[r.level].tone}>{LEVEL[r.level].word}</Badge>
              <span><b>{r.title}</b><em>{r.flow.fixed ? `Marked as fixed${r.flow.fixed.by ? ` by ${r.flow.fixed.by}` : ""}: ${r.flow.fixed.note}` : `${r.flow.label}, ${route(r.flow)}. ${r.fix}`}</em></span>
            </button>
          </li>
        ))}
      </ul>
      {cut && <NodeMore onClick={() => { setAll(true); root.current?.querySelector<HTMLElement>(`[data-risk="${CSS.escape(sorted[limit - 1].flow.id)}"]`)?.focus(); }}>{`${sorted.length - limit} more`}</NodeMore>}
    </div>
  );

  return (
    <section className={cx("ds-threat", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="threat-model">{css}</Style>
      <DiagramHead title={title} summary={bones ? "" : summary} headingRef={heading} />
      {!nodes.length ? <p className="ds-diagram__none">Nothing drawn yet. Add who the agent talks to and what it stores, and every flow of data shows up here with what it carries.</p> : (
        <>
          {!wide && list}
          {wide ? (
            <div className="ds-threat__scroll">
              <div className="ds-threat__canvas" ref={canvas} style={{ width: place.width, height: place.height }}>
                {place.areas.map((a) => <div key={a.id} className="ds-threat__area" style={{ left: a.x, top: a.y, width: a.width, height: a.height }} aria-hidden="true"><span title={a.label}>{a.label}</span></div>)}
                <div className="ds-wires" data-still aria-hidden="true">
                  {/* A layer for each, always in the same order, or they would jump instead of easing. What is wrong and what is pointed at lies on top */}
                  {flows.map((f) => {
                    const w = place.wires.get(f.id);
                    const risk = f.fixed ? undefined : findingOf(f.id);
                    // The light shows which way it goes
                    return w && <WireLayer key={f.id} width={1} height={1} z={lit.has(f.id) ? 5 : risk ? (risk.level === "high" ? 3 : 2) : 1}><Wire d={w.d} active={lit.has(f.id)} color={risk && (risk.level === "high" ? "var(--ds-red)" : "var(--ds-orange)")} muted={lit.size > 0 && !lit.has(f.id)} light={at === `flow ${f.id}`} lightKey={f.id} /></WireLayer>;
                  })}
                </div>
                <ul aria-label={bones ? undefined : title}>
                  {readOrder.map((n) => {
                    const p = place.cards.get(n.id)!;
                    return <li key={n.id} style={{ left: p.x, top: p.y, width: p.width }}>{bones ? <NodeCard node={`node ${n.id}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={64} height={8} />} /> : card(n)}</li>;
                  })}
                </ul>
                {!bones && flows.map(label)}
              </div>
            </div>
          ) : (
            <div className="ds-threat__canvas" ref={canvas}>
              {[...groups].map(([name, of]) => (
                <div key={name}>
                  {name && !bones && <h4>{name}</h4>}
                  <ul aria-label={bones ? undefined : name || title}>{of.map((n) => <li key={n.id}>{bones ? <NodeCard node={n.id} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={64} height={8} />} /> : card(n)}</li>)}</ul>
                </div>
              ))}
              {!bones && flows.length > 0 && <div><h4>Flows</h4><ul aria-label="Flows">{flows.map(flowCard)}</ul></div>}
            </div>
          )}
          {wide && list}
          {!bones && flows.length > 0 && !findings.length && <p className="ds-threat__quiet">{boundaries.length ? "No personal data or secret leaves a boundary unredacted, and nothing is known to leave one unencrypted." : "There are no trust boundaries, so nothing can leave one. Draw them to get findings."}</p>}
        </>
      )}
      <NodeDetails title={flow?.label ?? current?.name ?? ""} note={flow ? route(flow) : current?.detail} width={300} open={!!flow || !!current} onClose={() => show(null)} anchor={anchor}
        rows={flow ? [
          { label: "Carries", value: DATA[flow.data].what },
          { label: "Leaves", value: leaves(flow, boundaries).map((b) => b.label).join(", ") || "No boundary" },
          { label: "Encrypted", value: flow.encrypted === undefined ? "Unknown" : flow.encrypted ? "Yes" : "No" },
          ...(flow.data === "personal" || flow.data === "secret" ? [{ label: "Redacted", value: flow.redacted ? "Yes" : "No" }] : []),
        ] satisfies Fact[] : current && [{ label: "Inside", value: boundaries.filter((b) => b.nodes.includes(current.id)).map((b) => b.label).join(", ") || "No boundary" }]}>
        {flow && findingOf(flow.id) && <Risk key={flow.id} risk={findingOf(flow.id)!} now={now} onResolve={onResolve} onDone={() => { show(null); (from ? root.current?.querySelector<HTMLElement>(`[data-risk="${CSS.escape(from)}"]`) : node(`flow ${flow.id}`))?.focus(); }} />}
        {current && (() => {
          const mine = flows.filter((f) => f.from === current.id || f.to === current.id);
          return mine.length ? (
            <ul className="ds-threat__flows" aria-label="Its flows">
              {mine.map((f) => {
                const risk = f.fixed ? undefined : findingOf(f.id);
                return <li key={f.id}><button type="button" onClick={() => show(f.id)}><span title={f.label}>{f.label}</span><em>{f.from === current.id ? `to ${nameOf(f.to)}` : `from ${nameOf(f.from)}`}</em>{risk && <Badge tone={LEVEL[risk.level].tone}>{LEVEL[risk.level].word}</Badge>}</button></li>;
              })}
            </ul>
          ) : <p className="ds-threat__quiet">Nothing flows in or out.</p>;
        })()}
      </NodeDetails>
      <Announce>{bones ? "" : summary}</Announce>
    </section>
  );
}

/** What is wrong with a flow and how to fix it. Saying that it is fixed takes a sentence on what was done */
function Risk({ risk, now, onResolve, onDone }: { risk: ThreatFinding; now: number; onResolve?: ThreatModelProps["onResolve"]; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const { busy, error, run, clearError } = useAction(root);
  const [note, setNote] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const { fixed } = risk.flow;
  const send = () => {
    if (!note?.trim()) {
      setWrong(true);
      root.current?.querySelector("textarea")?.focus();
      return;
    }
    void run("fix", () => onResolve!(risk.flow.id, note.trim()), { fallback: "It couldn't be saved. It is still open.", done: onDone });
  };
  return (
    <div className="ds-threat__risk" ref={root}>
      <p data-level={fixed ? undefined : risk.level}>{risk.title}</p>
      {fixed ? <p className="ds-threat__quiet">{`Marked as fixed${fixed.by ? ` by ${fixed.by}` : ""}${fixed.at === undefined ? "" : formatAgo(fixed.at, now) === "now" ? " just now" : ` ${formatAgo(fixed.at, now)} ago`}: ${fixed.note}`}</p> : <p>{risk.fix}</p>}
      {fixed && <p className="ds-threat__quiet">It stays here until the diagram shows it.</p>}
      {onResolve && !fixed && (note === null ? <Button size="sm" variant="secondary" onClick={() => setNote("")}>Mark as fixed</Button> : (
        <>
          <TextArea label="What was done?" autoFocus minRows={2} maxRows={6} value={note} readOnly={!!busy} error={wrong ? "Write a few words, so others can check it." : undefined} onChange={(e) => { setNote(e.target.value); setWrong(false); clearError(); }} onSubmitShortcut={send} />
          <div className="ds-node__actions">
            <Button size="sm" loading={busy === "fix"} onClick={send}>Mark as fixed</Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => { setNote(null); setWrong(false); clearError(); }}>Cancel</Button>
          </div>
          {error && <span className="ds-node__error" role="alert">{error.text}</span>}
        </>
      ))}
    </div>
  );
}

const css = `
.ds-threat { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
/* The rings of its cards must not be cut off */
.ds-threat__scroll { margin: -4px; padding: 4px; overflow-x: auto; }
.ds-threat__scroll > .ds-threat__canvas { position: relative; margin-inline: auto; }
.ds-threat ul { list-style: none; margin: 0; padding: 0; }
.ds-threat__scroll li { position: absolute; }
.ds-threat__canvas:not(.ds-threat__scroll > *) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 480px; }
.ds-threat__canvas:not(.ds-threat__scroll > *) ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-threat h4 { margin: 0 0 8px; color: var(--ds-muted); font: 500 12px/16px var(--ds-font); }
.ds-threat .ds-node__line { display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-threat__area { position: absolute; box-sizing: border-box; border: 1px dashed var(--ds-border-strong); border-radius: 16px; background: var(--ds-subtle); }
.ds-threat__area > span { display: block; margin: 6px 14px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 11px; font-weight: 500; line-height: 16px; }
.ds-threat .ds-threat__label { display: flex; align-items: center; justify-content: center; gap: 4px; width: ${LABEL.icon}px; padding: 0; }
.ds-threat .ds-threat__label[data-words] { width: ${LABEL.words}px; }
.ds-threat__label > svg { flex: none; }
.ds-threat__findings { margin-top: 20px; }
.ds-threat header + .ds-threat__findings { margin: 0 0 24px; }
.ds-threat__findings > ul { margin: 0 -12px; }
.ds-threat__findings li > button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 56px minmax(0, 1fr); justify-items: start; gap: 8px; width: 100%; padding: 6px 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-threat__findings li > button:hover, .ds-threat__findings li > button[aria-expanded="true"] { background: var(--ds-subtle); }
.ds-threat__findings li > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-threat__findings li > button > .ui-bdgc { margin-top: 1px; }
.ds-threat__findings b, .ds-threat__findings em { display: block; font-style: normal; overflow-wrap: anywhere; }
.ds-threat__findings b { font-weight: 500; }
.ds-threat__findings em { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-threat__findings [data-fixed] b { font-weight: 400; color: var(--ds-muted); }
.ds-threat__quiet { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-threat > .ds-threat__quiet { margin-top: 16px; }
.ds-threat__risk { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 8px; padding-top: 12px; border-top: 1px solid var(--ds-border); }
.ds-threat__risk > p { margin: 0; overflow-wrap: anywhere; }
.ds-threat__risk > p[data-level] { font-weight: 500; }
.ds-threat__risk > p[data-level="high"] { color: var(--ds-danger); }
.ds-threat__risk > p[data-level="medium"] { color: var(--ds-warning); }
.ds-threat__risk > .ui-tac { width: 100%; }
.ds-threat__risk .ds-node__actions, .ds-threat__risk .ds-node__error { margin: 0; }
.ds-threat .ds-threat__flows { margin: 8px -8px 0; max-height: 240px; overflow-y: auto; }
.ds-threat__flows button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-threat__flows button:hover { background: var(--ds-subtle); }
.ds-threat__flows button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-threat__flows span, .ds-threat__flows em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-threat__flows button > .ui-bdgc { flex: none; margin-inline-start: auto; }
.ds-threat__flows em { flex: 0 100 auto; font-style: normal; color: var(--ds-muted); }
`;
