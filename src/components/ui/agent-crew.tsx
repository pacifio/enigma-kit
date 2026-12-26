"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, cx, Fill, formatCost, formatCount, formatDuration, formatPercent, Hidden, isLive, layoutTree, plural, STATUS, StatusTag, Style, useControllable, useGlide, useNodeBoxes, useNow, useSize, DIAGRAM_FROM, DiagramHead, LEVEL_GAP, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, NodeDetails, NodeMeta, treeStep, Wires, type Agent, type Box, type Handoff, type RunStatus, type Span, type TreeInput, type Fact } from "@/kernel";
import { Badge } from "./badge-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Crew – a lead and its sub-agents, with what each one does right now and how full its context is.
 * Built for this kit from specs/components/agent-crew.md.
 *
 * Every card has the same height whatever happens in it, so the tree stands still while the agents work. What moves
 * is a handoff: a new id sends one light along the wires, up to the agent both have in common and down again. The
 * details open as a second card in the top layer. When the tree is wider than its place, it becomes an indented list.
 */

export type CrewAgent = Agent & Partial<Pick<Span, "start" | "end" | "cost">> & {
  /** queued is an agent that rests until it gets work */
  status: RunStatus;
  /** One line, in the present: "Editing cart.ts". Once it rests, what it did last */
  activity?: string;
  /** How full its context is, 0 to 1 */
  context?: number;
  /** The context's size in tokens */
  contextLimit?: number;
  /** What it was asked to do */
  task?: string;
  tools?: string[];
};

export type AgentCrewProps = {
  /** Flat, joined by parentId. `start` and `end` are ms from the start of the run, `cost` is the agent's own */
  agents: CrewAgent[];
  /** Oldest first. Each new id runs a light along the wires; the ones there from the start don't */
  handoffs?: Handoff[];
  title?: string;
  /** Epoch ms of the run's start. Times in the details need it, or `now` */
  startedAt?: number;
  /** Ms since the run started. Without it the crew keeps its own clock while the details are open */
  now?: number;
  /** The agent whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Below the facts in the details, e.g. Pause and Message */
  renderDetails?: (agent: CrewAgent) => ReactNode;
  /** Cards shown at once; the rest is behind a button */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/** Cards in reading order: a lead, then its first sub-agent with everyone under that, and so on. Loops are left out */
export function crewOrder<T extends Agent>(agents: T[]): { agent: T; depth: number }[] {
  const ids = new Set(agents.map((a) => a.id));
  const out: { agent: T; depth: number }[] = [];
  const walk = (agent: T, depth: number) => {
    out.push({ agent, depth });
    agents.filter((a) => a.parentId === agent.id).forEach((a) => walk(a, depth + 1));
  };
  // Nobody in a loop is reached from a root, so this ends
  agents.filter((a) => !a.parentId || !ids.has(a.parentId)).forEach((a) => walk(a, 0));
  return out;
}

/** The agents a handoff passes, from one to the other through the closest one above both. Empty if nothing joins them */
export function handoffRoute(agents: Agent[], from: string, to: string): string[] {
  const parents = new Map(agents.map((a) => [a.id, a.parentId]));
  const up = (id: string) => {
    const line: string[] = [];
    for (let at: string | undefined = id; at && parents.has(at) && !line.includes(at); at = parents.get(at)) line.push(at);
    return line;
  };
  const [a, b] = [up(from), up(to)];
  const meet = a.find((id) => b.includes(id));
  if (!meet || from === to) return [];
  return [...a.slice(0, a.indexOf(meet) + 1), ...b.slice(0, b.indexOf(meet)).reverse()];
}

const share = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
const BONES: CrewAgent[] = ["", "a", "b", "c"].map((id) => ({ id: `bone-${id}`, name: "", status: "queued", parentId: id ? "bone-" : undefined }));

export function AgentCrew({ agents, handoffs, title = "Crew", startedAt, now: nowProp, open: openProp, defaultOpen = null, onOpenChange, renderDetails, limit = 24, loading, className }: AgentCrewProps) {
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [all, setAll] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);

  const bones = !!loading && !agents.length;
  const everyone = useMemo(() => crewOrder(bones ? BONES : agents), [agents, bones]);
  // Whoever is cut off comes after its parent, so what stays is still a tree
  const cut = !all && everyone.length > limit + 1;
  const shown = useMemo(() => (cut ? everyone.slice(0, limit) : everyone), [everyone, cut, limit]);
  const more = everyone.slice(shown.length);
  const order = shown.map(({ agent }) => ({ id: agent.id, parentId: agent.parentId }));

  // Widths don't depend on what is measured, so whether the tree fits is known before it is drawn
  const [measured] = useNodeBoxes(canvas, order.map((o) => o.id).join());
  const layout = useMemo(() => {
    const input = (id: string): TreeInput<never> => ({ id, children: shown.filter((n) => n.agent.parentId === id && n.depth > 0).map((n) => input(n.agent.id)) });
    const at = new Map<string, Box>();
    let x = 0;
    let height = 0;
    for (const top of shown.filter((n) => n.depth === 0)) {
      const t = layoutTree(input(top.agent.id), { size: (id) => ({ width: NODE_WIDTH, height: measured.get(id)?.height || 80 }), gapX: NODE_GAP, gapY: LEVEL_GAP.down });
      for (const n of t.nodes) at.set(n.id, { x: n.x + x, y: n.y, width: n.width, height: n.height });
      x += t.width + NODE_GAP * 2;
      height = Math.max(height, t.height);
    }
    return { at, width: Math.max(0, x - NODE_GAP * 2), height };
  }, [shown, measured]);
  const wide = width >= DIAGRAM_FROM && layout.width <= width;
  useGlide(canvas, { enabled: wide && measured.size > 0 });

  const current = agents.find((a) => a.id === openId);
  const wall = useNow(!!current && isLive(current.status) && startedAt !== undefined, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? (startedAt === undefined ? NaN : wall - startedAt);
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const last = handoffs?.[handoffs.length - 1];
  const lights = (handoffs ?? []).map((h) => ({ id: h.id, through: handoffRoute(agents, h.from, h.to) }));

  const count = (s: RunStatus, of = agents) => of.filter((a) => a.status === s).length;
  const needs = count("waiting");
  const summary = [plural(agents.length, "agent"), count("running") > 0 && `${count("running")} running`, needs > 0 && `${needs} ${needs === 1 ? "needs" : "need"} you`, count("failed") > 0 && `${count("failed")} failed`].filter(Boolean).join(", ");
  const hiddenNeeds = count("waiting", more.map((n) => n.agent));

  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(openId === id ? null : id);
      return;
    }
    const to = treeStep(e.key, id, order);
    if (/^(Arrow|Home|End)/.test(e.key)) e.preventDefault();
    if (to) card(to)?.focus();
  }
  // One tab stop: where the focus was last, or the lead
  const stop = order.some((o) => o.id === focused) ? focused : order[0]?.id;

  // The card cuts a long activity, the details show it whole
  const facts = (a: CrewAgent): Fact[] => {
    const got = handoffs?.filter((h) => h.to === a.id).at(-1);
    const full = share(a.context);
    const took = a.start === undefined ? NaN : (a.end ?? now) - a.start;
    const rows: (Fact | false)[] = [
      !!a.task && { label: "Task", value: a.task },
      full !== null && !!a.contextLimit && { label: "Context", value: `${formatCount(full * a.contextLimit)} of ${formatCount(a.contextLimit)} tokens` },
      Number.isFinite(took) && { label: "Time", value: formatDuration(took, a.end === undefined) },
      Number.isFinite(a.cost) && { label: "Cost", value: formatCost(a.cost!) },
      !!a.tools?.length && { label: "Tools", value: <span className="ds-crew__tools">{a.tools.map((t) => <Badge key={t}>{t}</Badge>)}</span> },
      !!got && { label: "Handed over", value: `${got.task ? `${got.task} ` : ""}(${nameOf(got.from)})` },
    ];
    return rows.filter((r) => r !== false);
  };

  return (
    <section className={cx("ds-crew", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-crew">{css}</Style>
      <DiagramHead title={title} summary={agents.length ? summary : ""} />
      {!shown.length ? <p className="ds-diagram__none">No agents yet. The lead shows up here as soon as the run starts, and its sub-agents under it.</p> : (
        <div className="ds-crew__canvas" ref={canvas} role={bones ? undefined : "tree"} aria-label={bones ? undefined : title} data-wide={wide || undefined} style={wide ? { width: layout.width, height: layout.height } : undefined}>
          {wide && <Wires boxes={layout.at} links={shown.filter((n) => n.depth > 0).map(({ agent: a }) => ({ id: a.id, from: a.parentId!, to: a.id, status: bones ? "done" : a.status }))} lights={lights} glide />}
          {shown.map(({ agent: a, depth }) => {
            const p = layout.at.get(a.id);
            const place = wide && p ? { left: p.x, top: p.y, width: NODE_WIDTH } : { marginInlineStart: depth * NODE_INDENT };
            if (bones) return <NodeCard key={a.id} node={a.id} style={place} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={136} height={8} />}><NodeMeta><Skeleton line="16px" height={3} style={{ flex: 1 }} /></NodeMeta></NodeCard>;
            const full = share(a.context);
            const level = full === null || full < 0.8 ? undefined : full < 0.95 ? "high" : "full";
            return (
              <NodeCard
                key={a.id} node={a.id} status={a.status} press open={openId === a.id} style={place} data-glide={wide ? a.id : undefined}
                role="treeitem" aria-level={depth + 1} aria-haspopup="dialog" tabIndex={a.id === stop ? 0 : -1}
                onFocus={() => setFocused(a.id)} onKeyDown={(e) => onKeyDown(e, a.id)} onClick={() => setOpen(openId === a.id ? null : a.id)}
                lead={<AgentMark id={a.id} color={a.color ?? agentColor(agents.indexOf(a))} working={a.status === "running"} />}
                name={a.name} aside={a.model} end={a.status === "done" ? <Hidden>Done</Hidden> : <StatusTag status={a.status} />} line={a.activity ?? a.role ?? (a.status === "queued" ? "Waits for work" : STATUS[a.status].label)}
              >
                <NodeMeta>
                  <span className="ds-crew__label">Context</span>
                  <span className="ds-crew__bar" data-level={level}><Fill share={full ?? 0} /></span>
                  <span className="ds-crew__share" data-level={level}>{full === null ? "–" : formatPercent(full)}</span>
                </NodeMeta>
              </NodeCard>
            );
          })}
        </div>
      )}
      {cut && <button type="button" className="ds-crew__more" onClick={() => setAll(true)}>{`${more.length} more${hiddenNeeds ? `, ${hiddenNeeds} ${hiddenNeeds === 1 ? "needs" : "need"} you` : ""}`}</button>}
      {/* The light is gone after a second, and there is none in the list or with reduced motion. This stays */}
      {handoffs && agents.length > 0 && <p className="ds-crew__last" title={last?.task}>{last ? `${nameOf(last.from)} handed over to ${nameOf(last.to)}${last.task ? `: ${last.task}` : ""}` : "Nothing was handed over yet"}</p>}
      {/* Always there, closed or open: it moves the focus inside only when it sees itself open */}
      <NodeDetails title={current?.name ?? ""} note={current?.activity ?? current?.role} open={!!current} onClose={() => setOpen(null)} anchor={{ get current() { return openId ? card(openId) : null; } }} rows={current && facts(current)}>
        {current && renderDetails?.(current)}
      </NodeDetails>
      <Announce>{agents.length ? summary : ""}</Announce>
      <Announce>{last ? `${nameOf(last.from)} handed over to ${nameOf(last.to)}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-crew { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-crew__canvas { position: relative; display: grid; gap: 8px; max-width: 480px; }
.ds-crew__canvas[data-wide] { display: block; max-width: none; margin-inline: auto; }
.ds-crew__canvas .ds-node { min-width: 0; width: auto; }
.ds-crew__canvas[data-wide] > .ds-node { position: absolute; }
/* One line, whatever the agent does, so no card grows and nothing in the tree moves */
.ds-crew .ds-node__line { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crew__bar { flex: 1; height: 3px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-crew__bar .ds-fill { background: var(--ds-slate); }
.ds-crew__bar[data-level="high"] .ds-fill { background: var(--ds-orange); }
.ds-crew__bar[data-level="full"] .ds-fill { background: var(--ds-red); }
.ds-crew__share { min-width: 28px; text-align: end; }
.ds-crew__share[data-level="high"] { color: var(--ds-warning); }
.ds-crew__share[data-level="full"] { color: var(--ds-danger); }
.ds-crew__tools { display: flex; flex-wrap: wrap; gap: 4px; }
.ds-crew__last { margin: 12px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crew__more { all: unset; box-sizing: border-box; display: block; margin-top: 8px; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; line-height: 28px; cursor: pointer; }
.ds-crew__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-crew__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
`;
