"use client";

import { useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import {
  agentColor, AgentMark, Announce, Chevron, cx, elbow, formatCost, formatDuration, isLive, layoutTree, plural, StatusTag, Style, toggled, useControllable, useGlide, useNodeBoxes, useNow, useSize, Wire, WireLayer,
  type Agent, type Run, type RunStatus, type Span, type TreeInput,
} from "@/kernel";

/*
 * Agent Tree – who started whom, how each one is doing and what every branch costs.
 * Built for this kit from specs/components/agent-tree.md; the worked example for the "Cards and wires" family.
 *
 * How the parts fit: cards have one width and their natural height. layoutTree places them, one SVG behind them
 * draws the wires from the same numbers, and useGlide moves cards when the tree changes. Below 560px there is no
 * diagram at all but an indented list – same data, same keyboard.
 */

export type AgentTreeProps = {
  /** Agents (with parentId) and spans. Each span's cost is its own; branches are added up here */
  run: Pick<Run, "agents" | "spans" | "startedAt">;
  /** Ms since the run started. Without it the tree keeps its own clock while something runs */
  now?: number;
  folded?: string[];
  defaultFolded?: string[];
  onFoldedChange?: (ids: string[]) => void;
  selected?: string | null;
  onSelect?: (agentId: string) => void;
  /** Extra content per card, e.g. an Approve button for an agent that waits */
  renderExtra?: (agent: Agent, status: RunStatus) => ReactNode;
  title?: string;
  className?: string;
};

type Node = { agent: Agent; color: string; status: RunStatus; task?: string; start?: number; end?: number; own: number; branch: number; below: number; kids: Node[]; depth: number };
const CARD = 212;

/** Agents and their spans → nested nodes with own and branch cost */
export function buildAgentTree(agents: Agent[], spans: Span[]): Node[] {
  const ids = new Set(agents.map((a) => a.id));
  const make = (agent: Agent, depth: number, path: Set<string>): Node => {
    const mine = spans.filter((s) => s.agentId === agent.id);
    // The span that stands for the agent's whole job; its state is the agent's, unless a step waits for a person.
    // An agent that was started again has several: the one that goes on counts, otherwise the latest
    const jobs = mine.filter((s) => s.kind === "agent").sort((a, b) => a.start - b.start);
    const job = jobs.findLast((s) => isLive(s.status)) ?? jobs.at(-1);
    const status: RunStatus = mine.some((s) => s.status === "waiting") ? "waiting" : (job?.status ?? "queued");
    const own = mine.reduce((sum, s) => sum + (Number.isFinite(s.cost) ? s.cost! : 0), 0);
    const seen = new Set(path).add(agent.id);
    const kids = agents.filter((a) => a.parentId === agent.id && !seen.has(a.id)).map((a) => make(a, depth + 1, seen));
    return {
      agent, status, own, depth, kids, task: job?.name, start: job?.start, end: job?.end,
      color: agent.color ?? agentColor(agents.indexOf(agent)),
      branch: own + kids.reduce((sum, k) => sum + k.branch, 0),
      below: kids.reduce((sum, k) => sum + 1 + k.below, 0),
    };
  };
  return agents.filter((a) => !a.parentId || !ids.has(a.parentId)).map((a) => make(a, 0, new Set()));
}

export function AgentTree({ run, now: controlledNow, folded: foldedProp, defaultFolded = [], onFoldedChange, selected, onSelect, renderExtra, title = "Agents", className }: AgentTreeProps) {
  const [folded, setFolded] = useControllable(foldedProp, defaultFolded, onFoldedChange);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const wide = width >= 560;

  const roots = useMemo(() => buildAgentTree(run.agents, run.spans), [run.agents, run.spans]);
  const visible = useMemo(() => {
    const out: Node[] = [];
    const walk = (n: Node) => (out.push(n), !folded.includes(n.agent.id) && n.kids.forEach(walk));
    roots.forEach(walk);
    return out;
  }, [roots, folded]);
  const active = visible.some((n) => isLive(n.status));
  const wall = useNow(active, 1000, controlledNow === undefined ? undefined : 0);
  const now = controlledNow ?? wall - run.startedAt;

  // Heights come from the real cards, so a long task that wraps pushes its children down
  const [boxes] = useNodeBoxes(canvas, `${visible.map((n) => n.agent.id).join()}|${wide}`);
  const layout = useMemo(() => {
    const input = (n: Node): TreeInput<Node> => ({ id: n.agent.id, children: folded.includes(n.agent.id) ? [] : n.kids.map(input) });
    let x = 0;
    let height = 0;
    const at = new Map<string, { x: number; y: number; width: number; height: number; parent?: string }>();
    for (const root of roots) {
      const t = layoutTree(input(root), { size: (id) => ({ width: CARD, height: boxes.get(id)?.height || 76 }), gapX: 16, gapY: 36 });
      for (const n of t.nodes) at.set(n.id, { ...n, x: n.x + x });
      x += t.width + 32;
      height = Math.max(height, t.height);
    }
    return { at, width: Math.max(0, x - 32), height };
  }, [roots, folded, boxes]);
  useGlide(canvas, { enabled: wide && boxes.size > 0 });

  const total = roots.reduce((sum, r) => sum + r.branch, 0);
  const count = (s: RunStatus) => run.agents.filter((a) => allNodes(roots).find((n) => n.agent.id === a.id)?.status === s).length;
  const summary = [plural(run.agents.length, "agent"), count("running") && `${count("running")} running`, count("waiting") && `${count("waiting")} ${count("waiting") === 1 ? "needs" : "need"} you`, count("failed") && `${count("failed")} failed`].filter(Boolean).join(", ");

  const focusCard = (id: string | undefined) => id && canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  function onKeyDown(e: KeyboardEvent, n: Node) {
    if (e.target !== e.currentTarget) return;
    const i = visible.indexOf(n);
    const shut = folded.includes(n.agent.id);
    const go: Record<string, () => void> = {
      ArrowDown: () => focusCard(visible[i + 1]?.agent.id),
      ArrowUp: () => focusCard(visible[i - 1]?.agent.id),
      Home: () => focusCard(visible[0]?.agent.id),
      End: () => focusCard(visible[visible.length - 1]?.agent.id),
      ArrowRight: () => (n.kids.length && shut ? setFolded(toggled(folded, n.agent.id)) : focusCard(n.kids[0]?.agent.id)),
      ArrowLeft: () => (n.kids.length && !shut ? setFolded(toggled(folded, n.agent.id)) : focusCard(n.agent.parentId)),
      Enter: () => onSelect?.(n.agent.id),
      " ": () => onSelect?.(n.agent.id),
    };
    if (!go[e.key]) return;
    e.preventDefault();
    go[e.key]();
  }
  // One tab stop: the selected card, or the first
  const stop = visible.some((n) => n.agent.id === selected) ? selected : visible[0]?.agent.id;

  return (
    <section className={cx("ds-tree", className)} ref={box} aria-label={title}>
      <Style name="agent-tree">{css}</Style>
      <header className="ds-tree__bar">
        <h3>{title}</h3>
        <span className="ds-tree__sum">{summary}</span>
        <span className="ds-tree__total">{formatCost(total)}</span>
      </header>
      <div className="ds-tree__scroll">
        <div className="ds-tree__canvas" ref={canvas} role="tree" aria-label={title} data-wide={wide || undefined} style={wide ? { width: layout.width, height: layout.height } : undefined}>
          {wide && (
            <WireLayer width={layout.width} height={layout.height}>
              {/* Active wires last, so the way to running work is never covered by a resting one */}
              {[...visible].sort((a, b) => Number(isLive(a.status)) - Number(isLive(b.status))).map((n) => {
                const to = layout.at.get(n.agent.id);
                const from = to?.parent ? layout.at.get(to.parent) : undefined;
                if (!to || !from) return null;
                return <Wire key={n.agent.id} d={elbow({ x: from.x + from.width / 2, y: from.y + from.height }, { x: to.x + to.width / 2, y: to.y })} active={n.status === "running"} color={n.status === "waiting" ? "var(--ds-orange)" : undefined} dashed={n.status === "queued"} />;
              })}
            </WireLayer>
          )}
          {visible.map((n) => {
            const p = layout.at.get(n.agent.id);
            const shut = folded.includes(n.agent.id);
            const time = n.start !== undefined ? formatDuration((n.end ?? now) - n.start, n.end === undefined) : null;
            return (
              <div
                key={n.agent.id} className="ds-tree__card" role="treeitem" data-node={n.agent.id} data-glide={wide ? n.agent.id : undefined} data-status={n.status} data-click={onSelect ? "" : undefined}
                aria-level={n.depth + 1} aria-expanded={n.kids.length ? !shut : undefined} aria-selected={selected === n.agent.id} tabIndex={n.agent.id === stop ? 0 : -1}
                style={wide && p ? { left: p.x, top: p.y, width: CARD } : { marginInlineStart: n.depth * 18 }}
                onKeyDown={(e) => onKeyDown(e, n)} onClick={onSelect ? () => onSelect(n.agent.id) : undefined}
              >
                <div className="ds-tree__who">
                  <AgentMark id={n.agent.id} color={n.color} working={n.status === "running"} />
                  <strong>{n.agent.name}</strong>
                  {n.agent.model && <span>{n.agent.model}</span>}
                  {n.status !== "done" && <StatusTag status={n.status} />}
                </div>
                <p className="ds-tree__task">{n.task ?? n.agent.role}</p>
                <div className="ds-tree__meta">
                  {time && <span>{time}</span>}
                  <span title={n.kids.length ? `${formatCost(n.own)} of its own` : undefined}>{formatCost(n.branch)}</span>
                  {!!n.kids.length && (
                    <button type="button" tabIndex={-1} aria-label={`${shut ? "Show" : "Hide"} ${plural(n.below, "agent")} under ${n.agent.name}`} onClick={(e) => { e.stopPropagation(); setFolded(toggled(folded, n.agent.id)); }}>
                      <Chevron open={!shut} />
                      {n.below}
                    </button>
                  )}
                </div>
                {renderExtra?.(n.agent, n.status)}
              </div>
            );
          })}
        </div>
      </div>
      <Announce>{summary}</Announce>
    </section>
  );
}

const allNodes = (roots: Node[]): Node[] => roots.flatMap((r) => [r, ...allNodes(r.kids)]);

const css = `
.ds-tree { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-tree__bar { display: flex; align-items: baseline; gap: 8px; margin-bottom: 12px; }
.ds-tree h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-tree__sum { flex: 1; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-tree__total { font-weight: 500; font-variant-numeric: tabular-nums; }
/* Room for shadows and focus rings, which a scroller would cut off */
.ds-tree__scroll { overflow: auto; margin: -4px; padding: 4px; }
.ds-tree__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-tree__canvas[data-wide] { display: block; margin-inline: auto; }
.ds-tree__card { box-sizing: border-box; padding: 10px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: none; animation: ds-tree-in var(--ds-dur-4) var(--ds-ease) both; }
.ds-tree__canvas[data-wide] > .ds-tree__card { position: absolute; }
.ds-tree__card[data-click] { cursor: pointer; }
.ds-tree__card[aria-selected="true"] { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
.ds-tree__card:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-tree__card[data-status="queued"], .ds-tree__card[data-status="stopped"] { color: var(--ds-muted); }
.ds-tree__who { display: flex; align-items: center; gap: 6px; }
.ds-tree__who strong { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-tree__who > span:not([data-tone]) { color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.ds-tree__who > [data-tone] { margin-inline-start: auto; flex: none; }
.ds-tree__task { margin: 2px 0 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ds-tree__meta { display: flex; align-items: center; gap: 10px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-tree__meta button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 4px; margin-inline-start: auto; height: 20px; padding: 0 6px 0 4px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-tree__meta button:hover { background: var(--ds-subtle-strong); color: var(--ds-ink); }
@media (pointer: coarse) { .ds-tree__meta button { height: 32px; padding-inline: 10px; } }
@keyframes ds-tree-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-tree__card { animation: none; } }
`;
