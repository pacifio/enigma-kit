"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, listed, NodeCard, NodeDetails, NodeMore, plural, Style, useControllable, useNodeBoxes, useSize, Wires, type WireLink } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Overlap Map – where the work of several people's agents collides: agents left and right, each conflict as a
 * badge between those it involves, and everyone without one in a line below.
 * Built for this kit from specs/components/agent-overlap-map.md.
 *
 * All wires are gray, or fifteen conflicts would be fifteen loud ones: the badge says how bad it is, pointing says who
 * is in it. The worst conflicts pick the places of their agents first, so they stand at the top with the shortest wires.
 */

export type OverlapSeverity = "high" | "medium" | "low";
export type OverlapPerson = { id: string; name: string; avatar?: string; /** What they work on: "Pricing page" */ note?: string };
export type OverlapConflict = {
  id: string;
  /** One or two words: "Contradicts", "Same files" */
  label: string;
  /** The whole sentence */
  title: string;
  /** high has to be decided now, medium is good to know, low is small */
  severity: OverlapSeverity;
  /** Whose agents collide. The same person and agent name is the same agent in every conflict */
  sides: { personId: string; agentName: string }[];
};

export type AgentOverlapMapProps = {
  /** Everyone, also those without a conflict */
  people: OverlapPerson[];
  conflicts: OverlapConflict[];
  /** The conflict whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (conflictId: string | null) => void;
  /** The conflict pointed at, e.g. from a list next to the map */
  highlighted?: string | null;
  onHighlight?: (conflictId: string | null) => void;
  /** Conflicts shown at once, the worst first */
  limit?: number;
  title?: string;
  loading?: boolean;
  className?: string;
};

const SEVERITIES: Record<OverlapSeverity, { label: string; tone: "danger" | "warning" | "neutral" }> = {
  high: { label: "High", tone: "danger" },
  medium: { label: "Medium", tone: "warning" },
  low: { label: "Low", tone: "neutral" },
};
const RANK: OverlapSeverity[] = ["high", "medium", "low"];

export type MapAgent = { id: string; person: OverlapPerson; name: string };
export type MapConflict = Omit<OverlapConflict, "sides"> & { agents: MapAgent[] };

/** Worst first. Sides of people nobody knows are left out, and so is a conflict with nobody left in it */
export function sortConflicts(people: OverlapPerson[], conflicts: OverlapConflict[]): MapConflict[] {
  const who = new Map(people.map((p) => [p.id, p]));
  const agents = new Map<string, MapAgent>();
  return conflicts.map(({ sides, ...c }) => {
    const mine = sides.flatMap((s) => {
      const person = who.get(s.personId);
      if (!person) return [];
      const id = `agent ${s.personId} ${s.agentName}`;
      if (!agents.has(id)) agents.set(id, { id, person, name: s.agentName });
      return [agents.get(id)!];
    });
    return { ...c, agents: [...new Set(mine)] };
  }).filter((c) => c.agents.length).sort((a, b) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity));
}

/**
 * kernel? Moves items along one axis until they are `step` apart, as little as possible and in the order they come in:
 * what pushes each other becomes a block around the middle of what its members wanted.
 */
export function pushApart(wanted: number[], step: number): number[] {
  const blocks: { sum: number; n: number }[] = [];
  wanted.forEach((w, i) => {
    // Without the steps between them, items are apart as soon as they don't go down
    let block = { sum: w - i * step, n: 1 };
    while (blocks.length && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n > block.sum / block.n) {
      const above = blocks.pop()!;
      block = { sum: above.sum + block.sum, n: above.n + block.n };
    }
    blocks.push(block);
  });
  return blocks.flatMap((b) => Array.from({ length: b.n }, () => b.sum / b.n)).map((y, i) => y + i * step);
}

const ROW = 44;
const BADGE = 28;
const GAP = 8;
/** Which side and row each agent gets, and the middle of each badge. Conflicts have to come sorted */
export function placeOverlaps(conflicts: MapConflict[]): { left: { agent: MapAgent; y: number }[]; right: { agent: MapAgent; y: number }[]; badges: { conflict: MapConflict; y: number }[]; height: number } {
  // Those who collide stand across from each other, as far as an earlier conflict hasn't placed them yet
  const left: MapAgent[] = [];
  const right: MapAgent[] = [];
  for (const c of conflicts) for (const a of c.agents) {
    if (left.includes(a) || right.includes(a)) continue;
    const [l, r] = [left, right].map((side) => c.agents.filter((b) => side.includes(b)).length);
    (l < r || (l === r && left.length <= right.length) ? left : right).push(a);
  }

  const step = ROW + GAP;
  const lay = (ls: MapAgent[], rs: MapAgent[]) => {
    const rows = Math.max(ls.length, rs.length);
    // The shorter column stands in the middle
    const at = new Map([ls, rs].flatMap((side) => side.map((a, i): [string, number] => [a.id, ((rows - side.length) / 2 + i) * step + ROW / 2])));
    const mean = (c: MapConflict) => c.agents.reduce((n, a) => n + at.get(a.id)!, 0) / c.agents.length;
    const sorted = conflicts.map((conflict) => ({ conflict, y: mean(conflict) })).sort((a, b) => a.y - b.y);
    const ys = pushApart(sorted.map((s) => s.y), BADGE + GAP);
    const badges = sorted.map((s, i) => ({ conflict: s.conflict, y: ys[i] }));
    return { ls, rs, at, badges, cost: badges.reduce((n, b) => n + b.conflict.agents.reduce((m, a) => m + Math.abs(at.get(a.id)! - b.y), 0), 0) };
  };
  // Each agent moves to the middle of its badges a few times. The shortest wires win, at a tie the first order
  let now = lay(left, right);
  let best = now;
  for (let i = 0; i < 8; i++) {
    const pull = (side: MapAgent[]) => side.map((a) => {
      const mine = now.badges.filter((b) => b.conflict.agents.includes(a));
      return { a, y: mine.reduce((n, b) => n + b.y, 0) / mine.length };
    }).sort((a, b) => a.y - b.y).map((s) => s.a);
    now = i % 2 ? lay(pull(now.ls), now.rs) : lay(now.ls, pull(now.rs));
    if (now.cost < best.cost - 1) best = now;
  }

  const ends = [...[...best.at.values()].flatMap((y) => [y - ROW / 2, y + ROW / 2]), ...best.badges.flatMap((b) => [b.y - BADGE / 2, b.y + BADGE / 2])];
  const top = ends.length ? Math.min(...ends) : 0;
  const put = (side: MapAgent[]) => side.map((agent) => ({ agent, y: best.at.get(agent.id)! - top }));
  return { left: put(best.ls), right: put(best.rs), badges: best.badges.map((b) => ({ ...b, y: b.y - top })), height: ends.length ? Math.max(...ends) - top : 0 };
}

/** The first word with a letter in it */
const first = (name: string) => name.split(/\s+/).find((w) => /\p{L}/u.test(w)) ?? name;
const ofPerson = (a: MapAgent) => `${first(a.person.name)}’s ${a.name}`;
const badgeId = (c: { id: string }) => `conflict ${c.id}`;
const face = (p: OverlapPerson) => <Avatar name={p.name} src={p.avatar} size={20} aria-hidden />;
const Severity = ({ of }: { of: OverlapSeverity }) => <Badge tone={SEVERITIES[of].tone}>{SEVERITIES[of].label}</Badge>;

export function AgentOverlapMap({ people, conflicts: given, open: openProp, defaultOpen = null, onOpenChange, highlighted, onHighlight, limit = 15, title = "Agent overlaps", loading, className }: AgentOverlapMapProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [openAgent, setOpenAgent] = useState<string | null>(null);
  // An agent or a conflict, by the id of its node
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const bones = !!loading && !given.length;
  const sorted = useMemo(() => sortConflicts(people, given), [people, given]);
  const cut = !all && sorted.length > limit + 1;
  const shown = useMemo(() => (cut ? sorted.slice(0, limit) : sorted), [sorted, cut, limit]);
  const hidden = sorted.slice(shown.length);
  const hiddenHigh = hidden.filter((c) => c.severity === "high").length;
  const { left, right, badges, height } = useMemo(() => placeOverlaps(shown), [shown]);
  const agents = [...left, ...right].map((p) => p.agent);
  const quiet = people.filter((p) => !sorted.some((c) => c.agents.some((a) => a.person === p)));
  const of = (a: MapAgent) => sorted.filter((c) => c.agents.includes(a));

  const conflict = sorted.find((c) => c.id === openId);
  const agent = agents.find((a) => a.id === openAgent);
  /* ---- Pointing: what it touches comes up, the rest steps back. An open card holds it ---- */
  const lit = over ?? (highlighted ? badgeId({ id: highlighted }) : null) ?? (conflict ? badgeId(conflict) : agent?.id ?? null);
  const touched = shown.filter((c) => badgeId(c) === lit || c.agents.some((a) => a.id === lit));
  const near = new Set(touched.flatMap((c) => [badgeId(c), ...c.agents.map((a) => a.id)]));
  const far = (id: string) => (near.size && !near.has(id) ? "" : undefined);
  const point = (id: string | null) => {
    setOver(id);
    onHighlight?.(sorted.find((c) => badgeId(c) === id)?.id ?? null);
  };

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${width}|${badges.map((b) => `${b.conflict.id} ${b.y}`).join("\n")}|${[...left, ...right].map((p) => `${p.agent.id} ${p.y}`).join("\n")}`);
  const links = badges.flatMap(({ conflict: c }) => c.agents.map((a): WireLink => {
    const [from, to] = left.some((p) => p.agent === a) ? [a.id, badgeId(c)] : [badgeId(c), a.id];
    return { id: `${c.id} ${a.id}`, from, to, active: touched.includes(c), muted: near.size > 0 && !touched.includes(c) };
  }));

  /* ---- Keyboard: one stop, arrows go to what lies there ---- */
  const order = wide ? [...left.map((p) => p.agent.id), ...badges.map((b) => badgeId(b.conflict)), ...right.map((p) => p.agent.id)] : shown.map(badgeId);
  const stop = order.includes(focused ?? "") ? focused : wide ? badges[0] && badgeId(badges[0].conflict) : order[0];
  const nodeOf = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) nodeOf(to)?.focus();
  }
  const node = (id: string, isOpen: boolean) => ({
    "aria-haspopup": "dialog" as const, "aria-expanded": isOpen, tabIndex: id === stop ? 0 : -1, "data-far": far(id),
    onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id), onFocus: () => { setFocused(id); point(id); }, onBlur: () => point(null), onPointerEnter: () => point(id), onPointerLeave: () => point(null),
  });
  const openConflict = (id: string | null) => { setOpenAgent(null); setOpen(id); };

  const agentCard = (a: MapAgent) => {
    const n = of(a).length;
    return (
      <NodeCard as="button" node={a.id} open={openAgent === a.id} near={near.has(a.id)} {...node(a.id, openAgent === a.id)} aria-label={`${a.person.name}’s ${a.name}, ${plural(n, "overlap")}`}
        onClick={() => { setOpen(null); setOpenAgent(openAgent === a.id ? null : a.id); }} lead={face(a.person)} name={first(a.person.name)} aside={a.name} />
    );
  };
  const badge = (c: MapConflict) => (
    <button type="button" className="ds-overlap__badge" data-node={badgeId(c)} data-near={near.has(badgeId(c)) || undefined} {...node(badgeId(c), openId === c.id)} aria-label={`${SEVERITIES[c.severity].label}: ${c.label}. ${c.title}`} onClick={() => openConflict(openId === c.id ? null : c.id)}>
      <Severity of={c.severity} /><span>{c.label}</span>
    </button>
  );

  const counts = RANK.map((s) => ({ s, n: sorted.filter((c) => c.severity === s).length })).filter((c) => c.n);
  const summary = [sorted.length ? plural(sorted.length, "overlap") : "", ...(sorted.length > 1 ? counts.filter((c) => c.s !== "low").map((c) => `${c.n} ${c.s}`) : [])].filter(Boolean).join(", ");
  return (
    <section className={cx("ds-overlap", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-overlap-map">{css}</Style>
      <DiagramHead title={title} summary={summary} />
      {bones ? (
        <div className="ds-overlap__bones" data-wide={wide || undefined} aria-hidden="true">
          {Array.from({ length: wide ? 9 : 3 }, (_, i) => (wide && i % 3 === 1 ? <Skeleton key={i} width={132} height={BADGE} radius={14} /> : <NodeCard key={i} node={`bone ${i}`} lead={<Skeleton width={20} height={20} radius={10} />} name={<Skeleton line="20px" width={96} height={10} />} />))}
        </div>
      ) : !sorted.length ? <p className="ds-diagram__none">{people.length ? "No overlaps right now. Everyone's agents work on different things." : "Nobody is here yet. Agents that work on the same thing show up here with what they collide in."}</p> : wide ? (
        <div className="ds-overlap__canvas" ref={canvas} data-wide="" style={{ height }}>
          <Wires boxes={boxes} links={links} axis="right" shape="curve" />
          <ul aria-label="Agents">{left.map((p) => <li key={p.agent.id} style={{ top: p.y - ROW / 2 }}>{agentCard(p.agent)}</li>)}</ul>
          <ul aria-label="Overlaps">{badges.map((b) => <li key={b.conflict.id} style={{ top: b.y - BADGE / 2 }}>{badge(b.conflict)}</li>)}</ul>
          <ul aria-label="More agents">{right.map((p) => <li key={p.agent.id} style={{ top: p.y - ROW / 2 }}>{agentCard(p.agent)}</li>)}</ul>
        </div>
      ) : (
        <div className="ds-overlap__canvas" ref={canvas}>
          <ul aria-label="Overlaps">
            {shown.map((c) => (
              <li key={c.id}>
                <NodeCard as="button" node={badgeId(c)} open={openId === c.id} {...node(badgeId(c), openId === c.id)} data-far={undefined} onClick={() => openConflict(openId === c.id ? null : c.id)}
                  name={c.label} end={<Severity of={c.severity} />} line={listed(c.agents.map(ofPerson))} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {cut && <NodeMore onClick={() => setAll(true)}>{`${hidden.length} more${hiddenHigh ? `, ${hiddenHigh} high` : ""}`}</NodeMore>}
      {!bones && quiet.length > 0 && (
        <p className="ds-overlap__quiet">
          <span className="ds-overlap__faces" aria-hidden="true">{quiet.slice(0, 5).map((p) => <Avatar key={p.id} name={p.name} src={p.avatar} size={20} />)}</span>
          <span>{sorted.length ? "No overlaps: " : ""}{listed(quiet.map((p) => p.name))}</span>
        </p>
      )}
      <NodeDetails title={conflict?.label ?? ""} note={conflict && <><Severity of={conflict.severity} /> {conflict.title}</>} open={!!conflict && (wide || shown.includes(conflict))} onClose={() => openConflict(null)} anchor={{ get current() { return conflict ? nodeOf(badgeId(conflict)) : null; } }}
        rows={conflict?.agents.map((a) => ({ label: ofPerson(a), value: a.person.note ?? "–" }))} />
      <NodeDetails title={agent ? `${agent.person.name}’s ${agent.name}` : ""} note={agent?.person.note} open={!!agent && wide} onClose={() => setOpenAgent(null)} anchor={{ get current() { return openAgent ? nodeOf(openAgent) : null; } }}>
        {agent && <ul className="ds-overlap__of">{of(agent).map((c) => <li key={c.id}><Severity of={c.severity} /><span>{c.title}</span></li>)}</ul>}
      </NodeDetails>
      <Announce>{sorted.length ? summary : ""}</Announce>
    </section>
  );
}

const css = `
.ds-overlap { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-overlap__canvas { position: relative; max-width: 480px; }
.ds-overlap__canvas[data-wide] { max-width: none; }
.ds-overlap__canvas > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-overlap__canvas[data-wide] li { position: absolute; width: clamp(128px, 28%, 212px); }
.ds-overlap__canvas[data-wide] ul:last-of-type > li { inset-inline-end: 0; }
.ds-overlap__canvas[data-wide] ul:nth-of-type(2) > li { inset-inline: 34%; width: auto; display: flex; justify-content: center; }
/* Boxes are measured without transforms, so nothing here is centered with one */
.ds-overlap__canvas[data-wide] .ds-node { height: ${ROW}px; }
.ds-overlap .ds-node__lead:has(> :not(svg)) { width: 20px; height: 20px; }
.ds-overlap__badge { appearance: none; display: flex; align-items: center; gap: 6px; max-width: 100%; height: ${BADGE}px; margin: 0; padding: 0 12px 0 5px; border: 0; border-radius: 14px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); color: inherit; font: inherit; font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-overlap__badge > :first-child { flex: none; border-radius: 9px; }
.ds-overlap__badge > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-overlap__badge:hover, .ds-overlap__badge[aria-expanded="true"] { background: var(--ds-subtle-strong); }
.ds-overlap__badge[data-near] { box-shadow: 0 0 0 1px var(--ds-accent); }
.ds-overlap__badge:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-overlap [data-node] { transition: opacity var(--ds-dur-2) ease; }
.ds-overlap [data-far] { opacity: 0.45; }
.ds-overlap__quiet { display: flex; align-items: center; gap: 8px; margin: 16px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-overlap__quiet > span { min-width: 0; overflow-wrap: anywhere; }
.ds-overlap .ds-overlap__faces { flex: none; display: flex; gap: 4px; }
.ds-overlap__of { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-height: 240px; overflow-y: auto; font-size: 12px; line-height: 16px; }
.ds-overlap__of > li { display: flex; align-items: flex-start; gap: 8px; }
.ds-overlap__of > li > :first-child { flex: none; }
.ds-overlap__of > li > :last-child { min-width: 0; overflow-wrap: anywhere; }
.ds-overlap__bones { display: grid; gap: 8px; max-width: 480px; }
.ds-overlap__bones[data-wide] { grid-template-columns: 212px 1fr 212px; place-items: center stretch; max-width: none; }
.ds-overlap__bones[data-wide] > :nth-child(3n + 2) { justify-self: center; }
@media (prefers-reduced-motion: reduce) { .ds-overlap [data-node] { transition: none; } }
`;
