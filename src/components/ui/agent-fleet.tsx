"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { AgentMark, Announce, Chevron, cx, Fold, formatCost, formatDuration, Hidden, isLive, layoutTree, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useGlide, useNodeBoxes, useNow, useRoving, useSize, DIAGRAM_FROM, DiagramHead, LEVEL_GAP, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, NodeDetails, NodeMeta, treeStep, Wires, type Agent, type Box, type Run, type RunStatus, type Span, type TreeInput, type WireLink } from "@/kernel";
import { buildAgentTree } from "./agent-tree";
import { Badge } from "./badge-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Fleet – several agents side by side, each with sub-agents of its own. One of them is open at a time.
 * Built for this kit from specs/components/agent-fleet.md.
 *
 * A folded agent has to say enough that nobody opens it just to check: how many need you, failed or run, and what
 * the whole branch costs. Both columns scroll by themselves, so the wires are drawn on the box around them from where
 * the cards are right now, and cut off at its edge. Too narrow for both, the tree opens under its agent instead.
 */

export type AgentFleetProps = {
  /** An agent without a parent leads a branch; everyone under it belongs to it. Same data as agent-tree: each span's cost is its own */
  run: Pick<Run, "agents" | "spans" | "startedAt">;
  /** Ms since the run started. Without it the fleet keeps its own clock while something runs */
  now?: number;
  /** The agent whose tree is open; null folds them all. The first one, if you leave both out */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** A click on a sub-agent, or on an agent that has none. If it has steps, they open as well */
  onSelect?: (agentId: string) => void;
  /** Extra content per sub-agent, e.g. an Approve button for one that waits */
  renderExtra?: (agent: Agent, status: RunStatus) => ReactNode;
  title?: string;
  loading?: boolean;
  className?: string;
};

type Node = ReturnType<typeof buildAgentTree>[number];

/** A node and everyone under it, in reading order */
const branch = (n: Node): Node[] => [n, ...n.kids.flatMap(branch)];
const levels = (n: Node): number => (n.kids.length ? 1 + Math.max(...n.kids.map(levels)) : 0);

/** What a folded agent says about its branch, itself included: the most urgent first. Empty when nothing is live or wrong */
export function branchCounts(root: Node): { status: RunStatus; count: number }[] {
  const all = branch(root);
  return (["waiting", "failed", "running"] as const).map((status) => ({ status, count: all.filter((n) => n.status === status).length })).filter((c) => c.count > 0);
}
const inFull = ({ status, count }: { status: RunStatus; count: number }) => (status === "waiting" ? `${count} ${count === 1 ? "needs" : "need"} you` : `${count} ${STATUS[status].label.toLowerCase()}`);

/** Both columns scroll from this height on, px */
const TALL = 440;
/** Agents in the narrow list, which has no scroller of its own, before the rest goes behind a button */
const FEW = 8;
/** Steps shown in a sub-agent's details, the newest */
const STEPS = 8;

// The tree is laid out next to its agent as if nothing was scrolled, so the boxes stay unscrolled and this is added at the end
function useScroll(): [number, (e: { currentTarget: HTMLElement }) => void] {
  const [top, setTop] = useState(0);
  return [top, (e) => setTop(e.currentTarget.scrollTop)];
}

export function AgentFleet({ run, now: nowProp, open: openProp, defaultOpen, onOpenChange, onSelect, renderExtra, title = "Agents", loading, className }: AgentFleetProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);

  const mains = useMemo(() => buildAgentTree(run.agents, run.spans), [run.agents, run.spans]);
  const [chosen, setOpen] = useControllable<string | null | undefined>(openProp, defaultOpen, onOpenChange as (id: string | null | undefined) => void);
  const openId = chosen === undefined ? (mains[0]?.agent.id ?? null) : chosen;
  const opened = mains.find((m) => m.agent.id === openId && m.kids.length);
  const subs = useMemo(() => (opened ? branch(opened).slice(1) : []), [opened]);
  const [steps, setSteps] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const everyone = useMemo(() => mains.flatMap(branch), [mains]);
  const wall = useNow(everyone.some((n) => isLive(n.status)), 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;
  const deep = Math.max(0, ...mains.map(levels));
  // Decided by the deepest tree of all, not the open one: opening another agent must not turn the page around
  const wide = !loading && deep > 0 && width >= Math.max(DIAGRAM_FROM, NODE_WIDTH + deep * (LEVEL_GAP.right + NODE_WIDTH));

  /* ---- Where everything is ---- */
  const [measured] = useNodeBoxes(canvas, `${wide}|${openId}|${everyone.map((n) => n.agent.id).join()}`);
  const [mainsTop, onMainsScroll] = useScroll();
  const [treeTop, onTreeScroll] = useScroll();
  const from = opened && measured.get(opened.agent.id);
  const layout = useMemo(() => {
    if (!opened) return null;
    // The agent itself takes part without a width: its card stands in the other column
    const input = (n: Node): TreeInput<never> => ({ id: n.agent.id, children: n.kids.map(input) });
    return layoutTree(input(opened), { size: (id, depth) => ({ width: depth ? NODE_WIDTH : 0, height: measured.get(id)?.height || 80 }), gapX: LEVEL_GAP.right, gapY: NODE_GAP / 2, direction: "right" });
  }, [opened, measured]);
  const last = mains.length ? measured.get(mains[mains.length - 1].agent.id) : undefined;
  const height = Math.max(Math.min(TALL, last ? last.y + last.height : 0), Math.min(TALL, layout?.height ?? 0));
  // Next to its agent as far as there is room. Where the column stood when it opened counts: scrolling it later moves the wire, not the tree
  const [stood, setStood] = useState(0);
  useLayoutEffect(() => setStood(mainsNow.current), [openId]);
  const mainsNow = useRef(0);
  mainsNow.current = mainsTop;
  const lead = layout?.nodes[0];
  const offset = from && lead && layout ? Math.max(0, Math.min(height - layout.height, from.y - stood + from.height / 2 - (lead.y + lead.height / 2))) : 0;
  const at = useMemo(() => {
    const out = new Map<string, Box>();
    if (!layout || !opened || !from) return out;
    for (const n of layout.nodes) out.set(n.id, { ...n, x: NODE_WIDTH + n.x, y: n.y + offset - treeTop });
    out.set(opened.agent.id, { ...from, y: from.y - mainsTop });
    return out;
  }, [layout, opened, from, offset, treeTop, mainsTop]);
  // Wires ease along when cards glide, but have to stick to them while someone scrolls
  const scrolls = `${mainsTop}|${treeTop}`;
  const before = useRef(scrolls);
  const scrolling = before.current !== scrolls;
  useLayoutEffect(() => void (before.current = scrolls));
  useGlide(tree, { enabled: wide });

  // The open one is never hidden, and no button stands where the last card would fit
  const listed = all || mains.length <= FEW + 1 ? mains : mains.slice(0, Math.max(FEW, mains.findIndex((m) => m.agent.id === openId) + 1));
  const hidden = mains.slice(listed.length);
  const hiddenNeeds = hidden.flatMap(branch).filter((n) => n.status === "waiting").length;

  /* ---- By hand ---- */
  const card = (id: string | undefined) => (id ? canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) : null) ?? null;
  const roving = useRoving(wide ? mains.length : listed.length);
  const stepsOf = (id: string): Span[] => run.spans.filter((s) => s.agentId === id && s.kind !== "agent").sort((a, b) => a.start - b.start);
  const canPick = (n: Node) => !!onSelect || stepsOf(n.agent.id).length > 0;
  function pick(n: Node) {
    onSelect?.(n.agent.id);
    if (stepsOf(n.agent.id).length) setSteps((s) => (s === n.agent.id ? null : n.agent.id));
  }
  const press = (m: Node) => (m.kids.length ? setOpen(openId === m.agent.id ? null : m.agent.id) : pick(m));
  function onMainKey(e: KeyboardEvent, m: Node, i: number) {
    if (e.key === "ArrowRight" && m.kids.length && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (openId !== m.agent.id) setOpen(m.agent.id);
      else card(m.kids[0].agent.id)?.focus();
    } else roving.item(i).onKeyDown(e);
  }
  function onSubKey(e: KeyboardEvent, n: Node, list: Node[], lead: Node) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.key === "Enter" || e.key === " ") && canPick(n)) {
      e.preventDefault();
      pick(n);
      return;
    }
    if (!/^(Arrow|Home|End)/.test(e.key)) return;
    e.preventDefault();
    const to = treeStep(e.key, n.agent.id, list.map((s) => ({ id: s.agent.id, parentId: s.agent.parentId })));
    card(to ?? (e.key === "ArrowLeft" ? lead.agent.id : undefined))?.focus();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !opened || e.defaultPrevented) return;
    e.stopPropagation();
    // The focus first, or it would be lost with the card it is on
    if (canvas.current?.contains(document.activeElement)) card(opened.agent.id)?.focus();
    setOpen(null);
  }

  /* ---- Cards ---- */
  const mainCard = (m: Node, i: number) => {
    const counts = branchCounts(m);
    const [first, ...others] = counts;
    const mine = openId === m.agent.id && m.kids.length > 0;
    return (
      <NodeCard
        {...roving.item(i)} as="button" node={m.agent.id} status={counts.length ? undefined : m.status} open={mine || steps === m.agent.id} onKeyDown={(e) => onMainKey(e, m, i)} onClick={() => press(m)}
        aria-expanded={m.kids.length ? mine : undefined} aria-controls={mine ? `${uid}-${m.agent.id}` : undefined} aria-haspopup={!m.kids.length && canPick(m) ? "dialog" : undefined}
        lead={<AgentMark id={m.agent.id} color={m.color} working={m.status === "running"} />} name={m.agent.name} aside={m.agent.model} end={m.kids.length > 0 && <span className="ds-fleet__sign"><Chevron open={mine && !wide} /></span>} line={m.task ?? m.agent.role ?? "No task yet"}
      >
        <NodeMeta>
          {first ? <Badge tone={STATUS[first.status].tone} dot={first.status !== "failed"}>{inFull(first)}</Badge> : <span>{STATUS[m.status].label}</span>}
          {others.map((c) => <span key={c.status} className="ds-fleet__count" title={inFull(c)}><StatusGlyph status={c.status} size={12} /><span aria-hidden="true">{c.count}</span><Hidden>{inFull(c)}</Hidden></span>)}
          <span className="ds-fleet__cost" title={m.kids.length ? `${formatCost(m.own)} of its own, ${formatCost(m.branch - m.own)} for its sub-agents` : undefined}>{formatCost(m.branch)}</span>
        </NodeMeta>
      </NodeCard>
    );
  };
  const subCard = (n: Node, i: number, list: Node[], lead: Node, place: CSSProperties) => {
    const stop = list.some((s) => s.agent.id === focused) ? focused : list[0]?.agent.id;
    const extra = renderExtra?.(n.agent, n.status);
    return (
      <NodeCard
        key={n.agent.id} className="ds-fleet__sub" node={n.agent.id} status={n.status} style={{ ...place, animationDelay: `${Math.min(i, 8) * 30}ms` }} data-glide={wide ? n.agent.id : undefined}
        role="treeitem" aria-level={n.depth} tabIndex={n.agent.id === stop ? 0 : -1} press={canPick(n)} open={steps === n.agent.id} aria-haspopup={stepsOf(n.agent.id).length ? "dialog" : undefined}
        onFocus={() => setFocused(n.agent.id)} onKeyDown={(e) => onSubKey(e, n, list, lead)}
        onClick={(e: MouseEvent<HTMLElement>) => canPick(n) && (e.target as Element).closest("button, a, input, .ds-node") === e.currentTarget && pick(n)}
        lead={<AgentMark id={n.agent.id} color={n.color} working={n.status === "running"} />} name={n.agent.name} aside={n.agent.model} end={n.status === "done" ? <Hidden>Done</Hidden> : <StatusTag status={n.status} />} line={n.task ?? n.agent.role ?? "No task yet"}
      >
        <NodeMeta>{n.start !== undefined && n.status !== "queued" && <span>{formatDuration((n.end ?? now) - n.start, n.end === undefined)}</span>}<span>{formatCost(n.own)}</span></NodeMeta>
        {extra && <div className="ds-node__actions">{extra}</div>}
      </NodeCard>
    );
  };

  const count = (s: RunStatus) => everyone.filter((n) => n.status === s).length;
  const summary = everyone.length ? [plural(everyone.length, "agent"), ...(["running", "waiting", "failed"] as const).filter(count).map((status) => inFull({ status, count: count(status) }))].join(", ") : "";
  const links: WireLink[] = subs.map((n) => ({ id: n.agent.id, from: n.agent.parentId!, to: n.agent.id, status: n.status }));
  const shown = everyone.find((n) => n.agent.id === steps);
  const list = shown ? stepsOf(shown.agent.id) : [];
  const bones = loading && !mains.length;

  return (
    <section className={cx("ds-fleet", className)} ref={root} aria-label={title} aria-busy={loading || undefined} onKeyDown={onKeyDown}>
      <Style name="agent-fleet">{css}</Style>
      <DiagramHead title={title} summary={summary}>{everyone.length > 0 && <span>{formatCost(mains.reduce((sum, m) => sum + m.branch, 0))}</span>}</DiagramHead>
      {!mains.length && !bones && <p className="ds-diagram__none">No agents yet. Each one you start gets a card here, with its sub-agents behind it.</p>}
      <div className="ds-fleet__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { height } : undefined}>
        {bones && [96, 72, 112].map((w) => <NodeCard key={w} style={width >= DIAGRAM_FROM ? { width: NODE_WIDTH } : undefined} node={`bone-${w}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={w} height={10} />} line={<Skeleton line="16px" width={w + 40} height={8} />}><NodeMeta><Skeleton line="18px" width={64} height={8} /></NodeMeta></NodeCard>)}
        {wide && opened && <div key={openId} className="ds-fleet__wires"><Wires boxes={at} links={links} axis="right" glide={!scrolling} clip /></div>}
        {wide ? (
          <>
            <ScrollArea className="ds-fleet__mains" onScroll={onMainsScroll} fade>
              <ul>{mains.map((m, i) => <li key={m.agent.id}>{mainCard(m, i)}</li>)}</ul>
            </ScrollArea>
            {opened && layout && (
              <ScrollArea key={openId} className="ds-fleet__pane" onScroll={onTreeScroll} fade>
                <div ref={tree} id={`${uid}-${opened.agent.id}`} className="ds-fleet__tree" role="tree" aria-label={`Sub-agents of ${opened.agent.name}`} style={{ height: offset + layout.height }}>
                  {subs.map((n, i) => {
                    const p = layout.nodes.find((b) => b.id === n.agent.id);
                    return subCard(n, i, subs, opened, { left: (p?.x ?? 0) - LEVEL_GAP.right, top: (p?.y ?? 0) + offset, width: NODE_WIDTH });
                  })}
                </div>
              </ScrollArea>
            )}
          </>
        ) : !bones && (
          <ul>
            {listed.map((m, i) => {
              const under = branch(m).slice(1);
              return (
                <li key={m.agent.id}>
                  {mainCard(m, i)}
                  {under.length > 0 && (
                    <Fold open={openId === m.agent.id}>
                      <div id={`${uid}-${m.agent.id}`} className="ds-fleet__under" role="tree" aria-label={`Sub-agents of ${m.agent.name}`}>
                        {under.map((n, j) => subCard(n, j, under, m, { marginInlineStart: n.depth * NODE_INDENT }))}
                      </div>
                    </Fold>
                  )}
                </li>
              );
            })}
            {hidden.length > 0 && <li><button type="button" className="ds-fleet__more" onClick={() => setAll(true)}>{`${hidden.length} more${hiddenNeeds ? `, ${inFull({ status: "waiting", count: hiddenNeeds })}` : ""}`}</button></li>}
          </ul>
        )}
      </div>
      <NodeDetails title={shown?.agent.name ?? ""} note={shown?.task} open={!!shown && list.length > 0} onClose={() => setSteps(null)} anchor={{ get current() { return card(steps ?? undefined); } }}>
        <ul className="ds-fleet__steps">
          {list.slice(-STEPS).map((s) => (
            <li key={s.id}>
              <StatusGlyph status={s.status} title={STATUS[s.status].label} />
              <span>{s.name}{s.error && <small>{s.error}</small>}</span>
              {(s.end !== undefined || s.status === "running") && <time>{formatDuration((s.end ?? now) - s.start, s.end === undefined)}</time>}
            </li>
          ))}
        </ul>
        {list.length > STEPS && <p className="ds-fleet__older">{`${plural(list.length - STEPS, "earlier step")} not shown`}</p>}
      </NodeDetails>
      <Announce>{summary}</Announce>
    </section>
  );
}

const css = `
.ds-fleet { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-fleet__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-fleet__canvas[data-wide] { display: block; max-width: none; }
.ds-fleet__canvas ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-fleet__canvas li { min-width: 0; }
/* The scrollers are 4px larger than what they hold, or they would cut off shadows and focus rings */
.ds-fleet__mains.ds-fleet__mains, .ds-fleet__pane.ds-fleet__pane { position: absolute; inset-block: -4px; }
.ds-fleet__mains { inset-inline-start: -4px; width: 220px; }
.ds-fleet__pane { inset-inline: 256px -4px; }
.ds-fleet__mains ul { padding: 4px; }
.ds-fleet__tree { position: relative; margin: 4px; }
.ds-fleet__tree > .ds-node { position: absolute; }
/* Close to the card, so the ring stays whole at the edge of a scroller */
.ds-fleet__canvas .ds-node:focus-visible { outline-offset: 1px; }
.ds-fleet__under { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 8px 0 2px; }
.ds-fleet__under > .ds-node { width: auto; min-width: 0; }
.ds-fleet__wires, .ds-fleet__sub { animation: ds-fleet-in var(--ds-dur-4) var(--ds-ease) backwards; }
.ds-fleet__sign { display: grid; place-items: center; width: 16px; height: 16px; color: var(--ds-muted); }
.ds-fleet .ds-node__meta { gap: 6px; }
.ds-fleet__count { display: inline-flex; align-items: center; gap: 2px; }
/* The mark is what moves on this card */
.ds-fleet__count .ds-glyph[data-spin] { animation: none; }
.ds-fleet__cost { margin-inline-start: auto; }
.ds-fleet__more { all: unset; box-sizing: border-box; display: block; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; line-height: 28px; cursor: pointer; }
.ds-fleet__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-fleet__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-fleet__steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ds-fleet__steps li { display: flex; align-items: flex-start; gap: 8px; line-height: 16px; font-size: 12px; }
.ds-fleet__steps li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-fleet__steps small { display: block; font-size: 12px; color: var(--ds-danger); }
.ds-fleet__steps time { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-fleet__older { margin: 12px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
@keyframes ds-fleet-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-fleet__wires, .ds-fleet__sub { animation: none; } }
`;
