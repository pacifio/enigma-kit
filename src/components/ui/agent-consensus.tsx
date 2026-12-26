"use client";

import { useRef, useState, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, cx, DIAGRAM_FROM, DiagramHead, Hidden, NodeCard, NodeMeta, NodeMore, plural, StatusTag, Style, useNodeBoxes, useSize, Wire, wirePath, WireLayer, type Agent, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Consensus – several agents answer the same question, and you see where they agree and who doesn't.
 * Built for this kit from specs/components/agent-consensus.md.
 *
 * People follow a debate by position. So nothing is sorted, every card has its full height from the start, and a
 * changed mind swings the end of the same line over to the other answer. The line belongs to the agent, not to the
 * vote. A reason shows only for who still disagrees once the others agree; its place is kept free until then.
 */

export type ConsensusAgent = Agent & {
  /** Only needed when it can't answer: failed, stopped, waiting. Without a vote it counts as thinking */
  status?: RunStatus;
};
export type ConsensusOption = {
  id: string;
  /** The answer, in a few words */
  label: string;
  detail?: string;
  /** 16px */
  icon?: ReactNode;
};
/** An agent's latest pick. Without an option it still thinks */
export type ConsensusVote = { agentId: string; optionId?: string; /** Why. Shown if it ends up alone with it */ reason?: string };

export type AgentConsensusProps = {
  agents: ConsensusAgent[];
  options: ConsensusOption[];
  /** One per agent, its latest. A second one for the same agent replaces the first; unknown ids are left out */
  votes: ConsensusVote[];
  /** What they answer. The heading */
  question?: string;
  /** More than this share of all agents has to agree, 0 to 1 */
  quorum?: number;
  /** Which round of the debate it is */
  round?: number;
  /** Agents shown at once. The rest is behind a button, whatever they vote, so no row comes or goes */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/** How many votes each answer has, how many it takes, and the answer that got there */
export function tally(agents: { id: string }[], options: { id: string }[], votes: ConsensusVote[], quorum = 0.5) {
  const known = new Set(agents.map((a) => a.id));
  const picks = new Map<string, ConsensusVote>();
  for (const v of votes) if (known.has(v.agentId)) picks.set(v.agentId, v.optionId !== undefined && options.some((o) => o.id === v.optionId) ? v : { ...v, optionId: undefined });
  const counts = new Map(options.map((o) => [o.id, [...picks.values()].filter((v) => v.optionId === o.id).length]));
  // More than the share, so half of four is not enough. The small number is for shares like 2/3 that aren't exact
  const needed = Math.max(1, Math.min(agents.length, Math.floor(Math.min(1, Math.max(0, quorum)) * agents.length + 1e-9) + 1));
  // Below a half two answers can both get there. Then the one ahead counts, and with a tie none
  const most = Math.max(0, ...counts.values());
  const ahead = options.filter((o) => counts.get(o.id) === most);
  return { picks, counts, needed, answered: [...picks.values()].filter((v) => v.optionId !== undefined).length, agreed: most >= needed && ahead.length === 1 ? ahead[0].id : undefined };
}

/** Answers shown at once, and the one they agree on */
const FEW = 6;
const BONES = [104, 76, 92];

export function AgentConsensus({ agents, options, votes, question = "Consensus", quorum = 0.5, round, limit = 8, loading, className }: AgentConsensusProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [over, setOver] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [allOptions, setAllOptions] = useState(false);

  const bones = !!loading && !agents.length;
  const { picks, counts, needed, answered, agreed } = tally(agents, options, votes, quorum);
  const labelOf = (id?: string) => options.find((o) => o.id === id)?.label ?? "";
  const team = all || agents.length <= limit + 1 ? agents : agents.slice(0, limit);
  const answers = allOptions || options.length <= FEW + 1 ? options : options.filter((o, i) => i < FEW || o.id === agreed);
  const disagrees = (a: ConsensusAgent) => !!agreed && !!picks.get(a.id)?.optionId && picks.get(a.id)!.optionId !== agreed;
  const out = (a: ConsensusAgent) => !picks.get(a.id)?.optionId && !!a.status && ["failed", "stopped", "skipped"].includes(a.status);

  /* ---- Wires: one per agent, for as long as it has an answer ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${team.map((a) => a.id).join("\n")}|${answers.map((o) => o.id).join("\n")}`);
  const [early] = useState(() => new Set(votes.filter((v) => v.optionId !== undefined).map((v) => v.agentId)));
  const goalOf = (id: string) => (answers.some((o) => o.id === id) ? `to ${id}` : "to more");
  // Always in the order of the agents. Sorted by color, a line would be taken out of the page and put back while it swings, and jump
  const wires = team.flatMap((a) => {
    const to = picks.get(a.id)?.optionId;
    const [from, goal] = [boxes.get(`from ${a.id}`), to === undefined ? undefined : boxes.get(goalOf(to))];
    if (!from || !goal || to === undefined) return [];
    const near = over === `from ${a.id}` || over === goalOf(to);
    return [{ id: a.id, d: wirePath(from, goal, { axis: "right", shape: "curve" }), active: over ? near : to === agreed, dashed: disagrees(a), muted: !!over && !near }];
  });

  // Lines swing when somebody changes their mind. When the cards move, as with the first measure or a new width, they jump along
  const mind = team.map((a) => picks.get(a.id)?.optionId).join("\n");
  const [drawn, setDrawn] = useState({ mind, boxes, still: true });
  if (drawn.mind !== mind || drawn.boxes !== boxes) setDrawn({ mind, boxes, still: drawn.boxes !== boxes });

  const left = agents.filter((a) => !picks.get(a.id)?.optionId && !out(a)).length;
  const summary = !agents.length ? "" : agreed
    ? `${counts.get(agreed)} of ${agents.length} agree, ${needed} needed`
    : [round !== undefined && `Round ${round}`, left > 0 ? `${answered} of ${agents.length} answered` : "no agreement", `${needed} have to agree`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase());

  const says = (a: ConsensusAgent) => {
    const pick = picks.get(a.id);
    if (!pick?.optionId) return out(a) ? "Gave no answer" : a.status === "waiting" ? "Waits for an answer from you" : "Thinking";
    const picked = `Picks “${labelOf(pick.optionId)}”`;
    if (disagrees(a)) return wide ? pick.reason ?? "Gave no reason" : `${picked}: ${pick.reason ?? "no reason given"}`;
    return wide ? a.role : picked;
  };
  const hiddenAgainst = agents.slice(team.length).filter(disagrees).length;

  return (
    <section className={cx("ds-consensus", className)} ref={root} aria-label={question} aria-busy={loading || undefined}>
      <Style name="agent-consensus">{css}</Style>
      <DiagramHead title={question} summary={summary} />
      {!agents.length && !bones ? <p className="ds-diagram__none">Nobody was asked yet. Each agent shows up here with a line to its answer.</p> : (
        <div className="ds-consensus__canvas" ref={canvas} data-wide={wide || undefined}>
          {wide && (
            <div className="ds-consensus__wires" data-still={drawn.still || undefined} aria-hidden="true"><WireLayer width={1} height={1}>
              {wires.map((w) => <Wire key={w.id} d={w.d} active={w.active} dashed={w.dashed} muted={w.muted} light={!early.has(w.id)} lightKey="first" />)}
            </WireLayer></div>
          )}
          <div className="ds-consensus__column">
            <ul aria-label="Agents">
              {bones && BONES.map((w) => <li key={w}><NodeCard node={`from ${w}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={w} height={10} />} line={<Skeleton line="16px" width={w + 60} height={8} />} /></li>)}
              {team.map((a) => {
                const pick = picks.get(a.id)?.optionId;
                const thinks = !pick && !out(a) && a.status !== "waiting";
                return (
                  <li key={a.id}>
                    <NodeCard
                      node={`from ${a.id}`} status={out(a) ? "stopped" : undefined} near={!!over && pick !== undefined && over === goalOf(pick)} onPointerEnter={() => setOver(`from ${a.id}`)} onPointerLeave={() => setOver(null)}
                      lead={<AgentMark id={a.id} color={a.color ?? agentColor(agents.indexOf(a))} working={thinks} />} name={a.name} aside={a.model}
                      end={disagrees(a) ? <Badge>Disagrees</Badge> : !pick && a.status && !["running", "queued", "done"].includes(a.status) ? <StatusTag status={a.status} /> : undefined} line={says(a)}
                    >
                      {wide && pick && <Hidden>{`Picks “${labelOf(pick)}”`}</Hidden>}
                    </NodeCard>
                  </li>
                );
              })}
            </ul>
            {agents.length > team.length && <NodeMore onClick={() => setAll(true)}>{`${agents.length - team.length} more${hiddenAgainst ? `, ${hiddenAgainst} ${hiddenAgainst === 1 ? "disagrees" : "disagree"}` : ""}`}</NodeMore>}
          </div>
          <div className="ds-consensus__column">
            <ul aria-label="Answers">
              {bones && !options.length && BONES.slice(1).map((w) => <li key={w}><NodeCard node={`to ${w}`} name={<Skeleton line="20px" width={w + 20} height={10} />}><NodeMeta><Skeleton line="16px" height={3} style={{ flex: 1 }} /></NodeMeta></NodeCard></li>)}
              {answers.map((o) => {
                const n = counts.get(o.id) ?? 0;
                const share = (v: number) => `${(agents.length ? v / agents.length : 0) * 100}%`;
                return (
                  <li key={o.id}>
                    <NodeCard
                      node={`to ${o.id}`} near={!!over && picks.get(over.slice(5))?.optionId === o.id && over.startsWith("from ")} onPointerEnter={() => setOver(`to ${o.id}`)} onPointerLeave={() => setOver(null)}
                      lead={o.icon} name={o.label} end={o.id === agreed ? <Badge tone="success">Consensus</Badge> : undefined} line={o.detail}
                    >
                      <NodeMeta>
                        {/* The mark is where the bar has to get */}
                        <span className="ds-consensus__bar" aria-hidden="true"><i style={{ width: share(n) }} />{agents.length > 0 && needed < agents.length && <b style={{ insetInlineStart: share(needed) }} />}</span>
                        <span className="ds-consensus__count">{plural(n, "vote")}</span>
                      </NodeMeta>
                    </NodeCard>
                  </li>
                );
              })}
            </ul>
            {options.length > answers.length && <NodeMore data-node="to more" near={over === "to more"} onPointerEnter={() => setOver("to more")} onPointerLeave={() => setOver(null)} onClick={() => { setAllOptions(true); setOver(null); }}>{`${plural(options.length - answers.length, "more answer")}, ${plural(options.filter((o) => !answers.includes(o)).reduce((sum, o) => sum + (counts.get(o.id) ?? 0), 0), "vote")}`}</NodeMore>}
            {!options.length && !bones && <p className="ds-consensus__none">No answers yet to choose from.</p>}
          </div>
        </div>
      )}
      {/* The card says which answer it is. Whoever only listens needs it in the sentence */}
      <Announce>{agreed ? `${summary}: ${labelOf(agreed)}` : summary}</Announce>
    </section>
  );
}

const css = `
.ds-consensus { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-consensus__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 480px; }
.ds-consensus__canvas[data-wide] { grid-template-columns: minmax(0, 320px) minmax(0, 280px); justify-content: space-between; column-gap: 72px; align-items: center; max-width: none; }
.ds-consensus__wires { position: absolute; inset: 0; pointer-events: none; }
.ds-consensus__wires[data-still] .ds-wire > path:first-child { transition: none; }
.ds-consensus__column { min-width: 0; }
.ds-consensus__column > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-consensus__column li { min-width: 0; }
.ds-consensus .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
/* Room for a reason from the start, two lines of it, so no card grows when somebody disagrees */
.ds-consensus__canvas > .ds-consensus__column:first-of-type .ds-node { display: flex; flex-direction: column; justify-content: center; min-height: 74px; }
.ds-consensus__bar { position: relative; flex: 1; height: 3px; border-radius: 2px; background: var(--ds-subtle-strong); }
.ds-consensus__bar > i { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); transition: width var(--ds-dur-4) var(--ds-ease); }
.ds-consensus__bar > b { position: absolute; inset-block: -2px; width: 1px; background: var(--ds-muted); }
.ds-consensus__count { flex: none; min-width: 44px; text-align: end; }
.ds-consensus__none { margin: 0; color: var(--ds-muted); }
@media (prefers-reduced-motion: reduce) { .ds-consensus .ds-node, .ds-consensus__bar > i { transition: none; } }
`;
