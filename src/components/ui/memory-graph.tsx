"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BookOpen01Icon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, boxStep, cx, DiagramHead, formatAgo, formatCount, Hidden, listed, NODE_GAP, NODE_INDENT, NodeCard, NodeDetails, NodeMore, plural, StatusGlyph, StatusTag, Style, useAction, useControllable, useGlide, useNodeBoxes, useNow, useSize, Wires, type Agent, type Fact, type RunStatus, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";

/*
 * Memory Graph – what an agent remembers on one half of a ring, the tools it can reach on the other, and the agent in
 * the middle.
 * Built for this kit from specs/components/memory-graph.md.
 *
 * It answers one question about every memory: how does it know that? So the source is written on each card, and
 * pointing at one also lights up the tool it came through. A memory that another one replaced isn't joined to the agent
 * any more, only to the one that took its place. Evenly spread angles crowd wide cards at the top and the bottom, so
 * the cards are spread evenly by height and only their distance to the side follows the ring.
 */

export type GraphMemory = {
  id: string;
  /** Short and in the present: "Prefers short answers" */
  text: string;
  /** Where it came from: "budget-q4.xlsx", "You said it on Monday". Without it the card says that nobody knows */
  source?: string;
  /** Opens the source */
  href?: string;
  /** Id of the tool it was learned through */
  via?: string;
  /** Id of the memory it took the place of. That one stays, quieter, until you leave it out */
  replaces?: string;
  /** What kind it is: "Preference" */
  tag?: string;
  /** 16px, for the source */
  icon?: ReactNode;
  /** Epoch ms */
  learnedAt?: number;
  /** How often it was used */
  used?: number;
  /** Switched off: it stays, but the agent doesn't use it */
  off?: boolean;
};
export type GraphTool = {
  id: string;
  name: string;
  /** 16px */
  icon?: ReactNode;
  /** What it may do: "Reads", "Reads and writes" */
  access?: string;
  /** Where: "lumen/web" */
  scope?: string;
  /** What it did last: "Read the standup notes" */
  note?: string;
  /** Epoch ms */
  usedAt?: number;
  calls?: number;
  off?: boolean;
};

export type MemoryGraphProps = {
  agent: Agent & { status?: RunStatus };
  memories: GraphMemory[];
  tools: GraphTool[];
  /** Ids of the memories and tools it uses right now. Each one that joins sends a light along its wire */
  using?: string[];
  /** Shows a switch in the details. Then hand in the memory or tool with `off`. Return a promise and it waits for it */
  onToggle?: (kind: "memory" | "tool", id: string, on: boolean) => void | Promise<unknown>;
  /** Shows Forget in a memory's details. Then hand in the memories without it */
  onForget?: (memoryId: string) => void | Promise<unknown>;
  title?: string;
  /** The memory or tool whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** For stories and tests */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** Cards on each half of the ring */
const PLACES = 6;
/** Below this the ring becomes two lists */
const RING_FROM = 640;
/** A card with two lines */
const ROW = 58;
const STEP = ROW + NODE_GAP;

/** A memory and right below it what it replaced, and so on back. Loops in the data end where they began */
export function withReplaced(memories: GraphMemory[]): GraphMemory[] {
  const byId = new Map(memories.map((m) => [m.id, m]));
  const old = new Set(memories.flatMap((m) => (m.replaces !== undefined && m.replaces !== m.id && byId.has(m.replaces) ? [m.replaces] : [])));
  const out = new Set<GraphMemory>();
  const add = (m?: GraphMemory) => {
    if (!m || out.has(m)) return;
    out.add(m);
    if (m.replaces !== undefined) add(byId.get(m.replaces));
  };
  memories.filter((m) => !old.has(m.id)).forEach(add);
  memories.forEach(add);
  return [...out];
}

/** The first few in their order. Whatever is in use further back takes the last places, so nobody else has to move */
export function inPlaces<T extends { id: string }>(list: T[], using: string[], places = PLACES): T[] {
  if (list.length <= places) return list;
  const first = list.slice(0, places);
  const late = list.slice(places).filter((x) => using.includes(x.id)).slice(0, places);
  const free = [...first].reverse().filter((x) => !using.includes(x.id)).slice(0, late.length);
  return [...first.filter((x) => !free.includes(x)), ...late.slice(0, free.length)];
}

/** How far each card stands in from its side of the ring, and its top. The middle ones touch the side */
export function halfRing(count: number, { width, card, rows = count }: { width: number; card: number; /** Of the longer half: the shorter one stands in its middle */ rows?: number }): { in: number; top: number }[] {
  const rx = (width - card) / 2;
  const ry = ((PLACES - 1) / 2) * STEP / 0.64;
  return Array.from({ length: count }, (_, i) => {
    const y = (i - (count - 1) / 2) * STEP;
    return { in: rx * (1 - Math.sqrt(Math.max(0, 1 - (y / ry) ** 2))), top: (rows - 1) * STEP / 2 + y };
  });
}

const once = <T extends { id: string }>(list: T[]) => list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i);
const icon = (i: typeof Wrench01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const NONE: string[] = [];
const bones = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `bone-${i}` }));
type Side = "memory" | "tool";

export function MemoryGraph({ agent, memories: given, tools: givenTools, using: usingProp = NONE, onToggle, onForget, title, open: openProp, defaultOpen = null, onOpenChange, now: nowProp, loading, className }: MemoryGraphProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= RING_FROM;
  const now = useNow(true, 60_000, nowProp);
  const { busy, error, run, clearError } = useAction<string>(root, heading);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [asking, setAsking] = useState(false);
  const [rest, setRest] = useState<Side | null>(null);
  const [all, setAll] = useState<Side[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const waits = !!loading && !given.length && !givenTools.length;
  const memories = withReplaced(once(given));
  const tools = once(givenTools);
  const newer = new Map(memories.flatMap((m) => (m.replaces !== undefined && m.replaces !== m.id ? [[m.replaces, m] as const] : [])));
  const using = usingProp.filter((id) => !newer.has(id) && !(memories.find((m) => m.id === id) ?? tools.find((t) => t.id === id))?.off);
  const shown = {
    memory: waits ? (bones(3) as GraphMemory[]) : !wide && all.includes("memory") ? memories : inPlaces(memories, using),
    tool: waits ? (bones(3) as GraphTool[]) : !wide && all.includes("tool") ? tools : inPlaces(tools, using),
  };
  const nodeId = (kind: Side, id: string) => `${kind} ${id}`;

  /* ---- Places ---- */
  const rows = Math.max(1, shown.memory.length, shown.tool.length);
  const card = Math.min(212, 160 + (width - RING_FROM) * 0.3);
  const spots = (n: number) => (wide ? halfRing(n, { width, card, rows }) : []);
  const more = { memory: memories.length - shown.memory.length, tool: tools.length - shown.tool.length };
  const height = rows * STEP - NODE_GAP;
  useGlide(canvas, { enabled: wide });

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${width}|${waits}|${shown.memory.map((m) => m.id).join("\n")}|${shown.tool.map((t) => t.id).join("\n")}|${rows}`);
  // What belongs to the card under the pointer: the tool it came through, what it replaced, what replaced it
  const kin = (node: string) => {
    const [kind, id] = [node.slice(0, node.indexOf(" ")), node.slice(node.indexOf(" ") + 1)];
    if (kind === "tool") return memories.filter((m) => m.via === id).map((m) => nodeId("memory", m.id));
    const m = memories.find((x) => x.id === id);
    return [...(m?.via ? [nodeId("tool", m.via)] : []), ...(m?.replaces ? [nodeId("memory", m.replaces)] : []), ...(newer.has(id) ? [nodeId("memory", newer.get(id)!.id)] : [])];
  };
  // An open card holds it
  const at = over ?? (openId === null ? undefined : [nodeId("memory", openId), nodeId("tool", openId)].find((id) => boxes.has(id)));
  const lit = at ? new Set([at, ...kin(at)]) : null;
  const state = (x: { id: string; off?: boolean }): RunStatus => (x.off ? "skipped" : using.includes(x.id) ? "running" : "done");
  const wire = (kind: Side, x: GraphMemory | GraphTool): WireLink => {
    const id = nodeId(kind, x.id);
    const active = !!lit?.has(id);
    return { id, from: kind === "memory" ? id : "agent", to: kind === "memory" ? "agent" : id, status: state(x), active, muted: x.off || (!!lit && !active) || undefined };
  };
  const links = [...shown.memory.filter((m) => !newer.has(m.id)).map((m) => wire("memory", m)), ...shown.tool.map((t) => wire("tool", t))];
  const replaced = shown.memory.filter((m) => newer.has(m.id) && shown.memory.includes(newer.get(m.id)!)).map((m): WireLink => {
    const [from, to] = [nodeId("memory", newer.get(m.id)!.id), nodeId("memory", m.id)];
    return { id: to, from, to, status: "queued", active: !!lit?.has(from) && lit.has(to) };
  });
  // Straight down between the two, although one stands further out than the other
  const plumb = new Map(boxes);
  for (const l of replaced) if (plumb.has(l.from) && plumb.has(l.to)) plumb.set(l.to, { ...plumb.get(l.to)!, x: plumb.get(l.from)!.x });
  // A light for each time something is taken up, also when the same one comes back
  const [turns, setTurns] = useState<{ was: string[]; count: Record<string, number> }>({ was: using, count: {} });
  if (using.length !== turns.was.length || using.some((id) => !turns.was.includes(id))) {
    const count = { ...turns.count };
    for (const id of using) if (!turns.was.includes(id)) count[id] = (count[id] ?? 0) + 1;
    setTurns({ was: using, count });
  }
  const isTool = (id?: string) => shown.tool.some((t) => t.id === id);
  const lights = waits ? [] : [
    ...shown.memory.map((m) => ({ id: `learned ${m.id}`, through: [...(isTool(m.via) ? [nodeId("tool", m.via!)] : []), "agent", nodeId("memory", m.id)] })),
    ...using.map((id) => ({ id: `${id} ${turns.count[id] ?? 0}`, through: isTool(id) ? ["agent", nodeId("tool", id)] : [nodeId("memory", id), "agent"] })),
  ];

  /* ---- Keyboard: all cards are one stop ---- */
  const order = waits ? [] : [...shown.memory.map((m) => nodeId("memory", m.id)), ...shown.tool.map((t) => nodeId("tool", t.id))];
  const stop = focused && order.includes(focused) ? focused : order[0];
  const node = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) node(to)?.focus();
  }

  /* ---- Details ---- */
  const show = (id: string | null) => { clearError(); setAsking(false); setRest(null); setOpen(id); };
  // Another memory's details can only be opened from here, so the question must not come along
  const asked = useRef(openId);
  useLayoutEffect(() => { if (asked.current !== openId) { asked.current = openId; setAsking(false); } });
  const memory = memories.find((m) => m.id === openId);
  const tool = memory ? undefined : tools.find((t) => t.id === openId);
  const current = memory ?? tool;
  const kind: Side = memory ? "memory" : "tool";
  const ago = (t?: number) => (t === undefined || !Number.isFinite(t) ? undefined : formatAgo(t, now) === "now" ? "Just now" : `${formatAgo(t, now)} ago`);
  const go = (to: { id: string }, text: string) => <button type="button" className="ds-mgraph__go" onClick={() => show(to.id)}>{text}</button>;
  const memoryFacts = (m: GraphMemory): Fact[] => {
    const via = tools.find((t) => t.id === m.via);
    const before = memories.find((x) => x.id === m.replaces && x !== m);
    return [
      { label: "From", value: m.source ? (m.href ? <a className="ds-mgraph__go" href={m.href} target="_blank" rel="noreferrer">{m.source}</a> : m.source) : "Nobody knows" },
      ...(via ? [{ label: "Through", value: go(via, via.name) }] : []),
      ...(ago(m.learnedAt) ? [{ label: "Learned", value: ago(m.learnedAt) }] : []),
      ...(m.used !== undefined ? [{ label: "Used", value: m.used ? `${formatCount(m.used)}×` : "Never" }] : []),
      ...(m.tag ? [{ label: "Kind", value: m.tag }] : []),
      ...(before ? [{ label: "Replaces", value: go(before, before.text) }] : []),
      ...(newer.has(m.id) ? [{ label: "Replaced by", value: go(newer.get(m.id)!, newer.get(m.id)!.text) }] : []),
    ];
  };
  const toolFacts = (t: GraphTool): Fact[] => {
    const taught = memories.filter((m) => m.via === t.id);
    return [
      ...(t.access ? [{ label: "May", value: t.access }] : []),
      ...(t.scope ? [{ label: "Where", value: t.scope }] : []),
      ...(t.note || ago(t.usedAt) ? [{ label: "Last", value: [t.note, ago(t.usedAt)].filter(Boolean).join(", ") }] : []),
      ...(t.calls !== undefined ? [{ label: "Calls", value: formatCount(t.calls) }] : []),
      ...(taught.length ? [{ label: "Taught it", value: <span className="ds-mgraph__taught">{taught.map((m) => <span key={m.id}>{go(m, m.text)}</span>)}</span> }] : []),
    ];
  };
  const on = current && (busy === `toggle ${current.id}` ? !!current.off : !current.off);

  /* ---- Words ---- */
  const off = [...memories, ...tools].filter((x) => x.off).length;
  const old = memories.filter((m) => newer.has(m.id)).length;
  const summary = [memories.length > 0 && plural(memories.length - old, "memory", "memories"), old > 0 && `${old} replaced`, tools.length > 0 && plural(tools.length, "tool"), off > 0 && `${off} off`].filter(Boolean).join(", ");
  const uses = tools.filter((t) => using.includes(t.id)).map((t) => t.name);
  const recalls = memories.filter((m) => using.includes(m.id)).length;
  const does = uses.length ? `Uses ${listed(uses)}` : recalls ? `Recalls ${plural(recalls, "memory", "memories")}` : agent.role ?? "Uses nothing right now";
  const name = title ?? `What ${agent.name} knows`;

  const keys = (id: string, own: string) => ({
    as: "button" as const, node: id, open: openId === own, near: !!lit?.has(id) && lit.size > 1, tabIndex: id === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": openId === own,
    onClick: () => show(openId === own ? null : own), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id),
    onFocus: () => { setFocused(id); setOver(id); }, onBlur: () => setOver(null), onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null),
  });
  const end = (x: { id: string }, used: string) => (using.includes(x.id) ? <StatusGlyph status="running" title={used} /> : undefined);
  // In the second line and not as a tag: what it remembers needs all of the first
  const line = (word: string | false | undefined, rest: string) => (word ? <><b>{word}</b>{`, ${rest}`}</> : rest);
  const memoryCard = (m: GraphMemory) => {
    const by = newer.get(m.id);
    return (
      <NodeCard {...keys(nodeId("memory", m.id), m.id)} status={m.off || by ? "skipped" : undefined} className={cx("ds-mgraph__card", (m.off || !!by) && "ds-mgraph__flat")}
        lead={m.icon ?? icon(BookOpen01Icon)} name={m.text} end={end(m, "Recalled now")} line={line(by ? (wide ? "Replaced" : `Replaced by “${by.text}”`) : m.off && "Off", m.source ?? "Nobody knows where from")}>
        {by && wide && <Hidden>{`, replaced by ${by.text}`}</Hidden>}
      </NodeCard>
    );
  };
  const toolCard = (t: GraphTool) => (
    <NodeCard {...keys(nodeId("tool", t.id), t.id)} status={t.off ? "skipped" : undefined} className={cx("ds-mgraph__card", t.off && "ds-mgraph__flat")}
      lead={t.icon ?? icon(Wrench01Icon)} name={t.name} end={end(t, "In use")} line={line(t.off && "Off", [t.access, t.scope].filter(Boolean).join(", ") || t.note || "No calls yet")} />
  );
  const bone = (id: string) => <NodeCard node={id} className="ds-mgraph__card" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />} line={<Skeleton line="16px" width={72} height={8} />} />;

  const side = (which: Side) => {
    const list = shown[which];
    const at = spots(list.length);
    const label = which === "memory" ? "Remembers" : "Can use";
    const edge = which === "memory" ? "insetInlineStart" : "insetInlineEnd";
    const last = at[at.length - 1];
    return (
      <div className="ds-mgraph__side">
        {!wide && <h4>{label}</h4>}
        {list.length > 0 ? (
          <ul aria-label={waits ? undefined : label}>
            {list.map((x, i) => (
              <li key={x.id} data-glide={wide ? nodeId(which, x.id) : undefined} style={wide ? { [edge]: at[i].in, top: at[i].top, width: card } : undefined}>
                {waits ? bone(nodeId(which, x.id)) : which === "memory" ? memoryCard(x as GraphMemory) : toolCard(x as GraphTool)}
              </li>
            ))}
          </ul>
        ) : <p style={wide ? { [edge]: 0, width: card } : undefined}>{which === "memory" ? "Nothing remembered yet" : "No tools"}</p>}
        {more[which] > 0 && (
          <NodeMore data-rest={which} style={wide && last ? { [edge]: last.in, top: last.top + ROW + 8, width: card } : undefined} aria-haspopup={wide ? "dialog" : undefined} aria-expanded={wide ? rest === which : undefined}
            onClick={() => { if (wide) { setOpen(null); setRest(rest === which ? null : which); } else { setAll([...all, which]); node(nodeId(which, list[list.length - 1].id))?.focus(); } }}>{`${more[which]} more`}</NodeMore>
        )}
      </div>
    );
  };
  const hidden = rest === "memory" ? memories.filter((m) => !shown.memory.includes(m)).map((m) => ({ id: m.id, name: m.text, line: m.source ?? "Nobody knows", off: m.off || newer.has(m.id) })) : tools.filter((t) => !shown.tool.includes(t)).map((t) => ({ id: t.id, name: t.name, line: t.access ?? "", off: t.off }));
  const button = (which: Side) => canvas.current?.querySelector<HTMLElement>(`[data-rest="${which}"]`) ?? null;

  return (
    <section className={cx("ds-mgraph", className)} ref={root} aria-label={name} aria-busy={loading || undefined}>
      <Style name="memory-graph">{css}</Style>
      <DiagramHead title={name} summary={waits ? "" : summary} headingRef={heading} />
      {!waits && !memories.length && !tools.length ? <p className="ds-diagram__none">{agent.name} knows nothing yet. What it learns shows up here with where it came from, next to the tools it gets.</p> : (
        <div className="ds-mgraph__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { height: height + (more.memory > 0 || more.tool > 0 ? 36 : 0) } : undefined}>
          {wide && <><Wires boxes={plumb} links={replaced} glide /><Wires boxes={boxes} links={links} lights={lights} axis="right" shape="curve" glide /></>}
          <div className="ds-mgraph__agent" style={wide ? { height } : undefined}>
            <div data-glide={wide ? "agent" : undefined} style={wide ? { width: card - 28 } : undefined}>
              {waits ? <NodeCard node="agent" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={72} height={10} />} line={<Skeleton line="16px" width={104} height={8} />} />
                : <NodeCard node="agent" near={!!lit} lead={<AgentMark id={agent.id} color={agent.color} working={agent.status === "running" || using.length > 0} />} name={agent.name} aside={agent.model} end={agent.status && agent.status !== "done" && agent.status !== "running" && agent.status !== "queued" ? <StatusTag status={agent.status} /> : undefined} line={does} />}
            </div>
          </div>
          {side("memory")}
          {side("tool")}
        </div>
      )}
      <NodeDetails title={memory?.text ?? tool?.name ?? ""} open={!!current} onClose={() => show(null)} rows={memory ? memoryFacts(memory) : tool && toolFacts(tool)}
        anchor={{ get current() { return current ? node(nodeId(kind, current.id)) ?? button(kind) : null; } }}>
        {current && (onToggle || (memory && onForget)) && (
          <div className="ds-mgraph__foot">
            {asking && memory ? (
              <>
                <p>{agent.name} forgets it for good.{newer.has(memory.id) || !memory.used ? "" : ` It was used ${formatCount(memory.used)}×.`}</p>
                {/* Cancel is where Forget was: a double click forgets nothing */}
                <div className="ds-node__actions">
                  <Button key="yes" size="sm" variant="destructive" loading={busy === `forget ${memory.id}`} onClick={() => run(`forget ${memory.id}`, () => onForget!(memory.id), { fallback: "It couldn't be forgotten. It is still there.", done: () => { show(null); heading.current?.focus(); } })}>Forget it</Button>
                  <Button key="no" size="sm" variant="secondary" autoFocus disabled={!!busy} onClick={() => setAsking(false)}>Cancel</Button>
                </div>
              </>
            ) : (
              <div className="ds-mgraph__row">
                {onToggle && !(memory && newer.has(memory.id)) && <Switch size="sm" label={memory ? "Use this memory" : "May use this tool"} checked={on} disabled={!!busy} onChange={() => run(`toggle ${current.id}`, () => onToggle(kind, current.id, !!current.off), { fallback: "It couldn't be switched. Nothing was changed." })} />}
                {memory && onForget && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => { clearError(); setAsking(true); }}>Forget</Button>}
              </div>
            )}
            {error && <span className="ds-node__error" role="alert">{error.text}</span>}
          </div>
        )}
      </NodeDetails>
      <NodeDetails title={rest === "memory" ? "More memories" : "More tools"} open={!!rest && wide && hidden.length > 0} onClose={() => setRest(null)} width={300} anchor={{ get current() { return rest ? button(rest) : null; } }}>
        <ul className="ds-mgraph__list">{hidden.map((h) => <li key={h.id}><button type="button" onClick={() => show(h.id)} data-off={h.off || undefined}><span title={h.name}>{h.name}</span><em title={h.line}>{h.line}</em></button></li>)}</ul>
      </NodeDetails>
      <Announce>{waits ? "" : uses.length || recalls ? `${agent.name}: ${does}` : summary}</Announce>
    </section>
  );
}

const css = `
.ds-mgraph { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-mgraph__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 480px; }
.ds-mgraph__canvas[data-wide] { display: block; max-width: none; }
.ds-mgraph ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-mgraph__canvas[data-wide] li, .ds-mgraph__canvas[data-wide] .ds-nodemore { position: absolute; margin: 0; }
/* Centered with a grid and not a transform: the wires are measured without transforms */
.ds-mgraph__canvas[data-wide] > .ds-mgraph__agent, .ds-mgraph__canvas[data-wide] .ds-mgraph__side > p { position: absolute; inset-inline: 0; display: grid; place-items: center; }
.ds-mgraph__canvas[data-wide] > .ds-mgraph__agent { top: 0; }
.ds-mgraph__canvas[data-wide] .ds-mgraph__side > p { inset-inline: auto; top: 0; height: 100%; }
.ds-mgraph__canvas:not([data-wide]) > .ds-mgraph__side { margin-inline-start: ${NODE_INDENT}px; }
.ds-mgraph__side > h4 { margin: 0 0 8px; color: var(--ds-muted); font: 500 12px/16px var(--ds-font); }
.ds-mgraph__side > p { margin: 0; color: var(--ds-muted); }
/* One line each on the ring, so all cards are as high as their places */
.ds-mgraph .ds-node__line { display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-mgraph .ds-node__line b { font-weight: 500; }
.ds-mgraph__canvas:not([data-wide]) .ds-mgraph__card :is(.ds-node__name, .ds-node__line) { white-space: normal; overflow-wrap: anywhere; }
.ds-mgraph .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
/* Off or replaced: it lies flat, with nothing in it that is in use */
.ds-mgraph .ds-mgraph__flat { background: var(--ds-page); box-shadow: 0 0 0 0.5px var(--ds-border-strong); }
.ds-mgraph__flat .ds-node__lead { opacity: 0.6; }
.ds-mgraph__go { all: unset; color: var(--ds-accent-ink); cursor: pointer; border-radius: 3px; overflow-wrap: anywhere; }
.ds-mgraph__go:hover { text-decoration: underline; }
.ds-mgraph__go:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mgraph__taught { display: grid; gap: 4px; max-height: 120px; overflow-y: auto; }
.ds-mgraph__foot { padding-top: 12px; border-top: 1px solid var(--ds-border); }
.ds-mgraph__foot > p { margin: 0; font-size: 12px; line-height: 16px; }
.ds-mgraph__foot .ds-node__actions { flex-direction: row-reverse; justify-content: flex-end; }
.ds-mgraph__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 28px; }
.ds-mgraph__row > .ui-btnc, .ds-mgraph__row > button { margin-inline: auto -8px; }
.ds-mgraph .ds-mgraph__list { gap: 0; margin: 0 -8px; max-height: 280px; overflow-y: auto; }
.ds-mgraph__list button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-mgraph__list button:hover { background: var(--ds-subtle); }
.ds-mgraph__list button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-mgraph__list button[data-off] { color: var(--ds-muted); }
.ds-mgraph__list span, .ds-mgraph__list em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mgraph__list em { flex: 0 1000 auto; margin-inline-start: auto; font-style: normal; color: var(--ds-muted); }
@media (prefers-reduced-motion: reduce) { .ds-mgraph .ds-node { transition: none; } }
`;
