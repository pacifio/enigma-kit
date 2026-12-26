"use client";

import { useRef, useState } from "react";
import { agentColor, AgentMark, Announce, Chevron, cx, DIAGRAM_FROM, DiagramHead, Fold, formatClock, Hidden, LEVEL_GAP, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, plural, STATUS, StatusGlyph, StatusTag, Style, useAction, useGlide, useNodeBoxes, useSize, Wires, BoardCard, BoardGrip, BoardVoice, useBoard, type Agent, type Handoff, type RunStatus, type WireLink, type Board } from "@/kernel";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Handoff – a task on its way from agent to agent, and what got lost between two of them.
 * Built for this kit from specs/components/agent-handoff.md, on the board of delegate-board.
 *
 * The agents stand in a row, and what was passed on hangs in the gap between two of them. What didn't make it across
 * is always in sight, struck through and with a way back; what arrived is a number that opens. "Everything arrived"
 * is a sentence of its own, because an empty space could as well mean that nobody looked.
 */

export type HandoffItem = { id: string; label: string; /** Why it got lost: "Over the context limit" */ why?: string };
/** Leave out both `carried` and `lost` when nobody wrote down what was passed on: the card says so */
export type HandoffStep = Omit<Handoff, "carried" | "lost"> & { carried?: HandoffItem[]; lost?: HandoffItem[] };
export type HandoffAgent = Agent & { status?: RunStatus; /** One line: "Running the cart suite" */ activity?: string };

export type AgentHandoffProps = {
  /** In the order the work goes through them */
  agents: HandoffAgent[];
  /** `at` is ms from the start of the run. Each new id sends one light along its wires */
  handoffs: HandoffStep[];
  /** A card was dropped on another agent. Give the task to it: change `to`. A rejected promise puts the card back */
  onReassign?: (handoffId: string, agentId: string) => void | Promise<unknown>;
  /** Shows "Add back" at what got lost. Move the item to `carried`; until a promise settles the button waits */
  onRestore?: (handoffId: string, itemId: string) => void | Promise<unknown>;
  title?: string;
  /** Cards between two agents before "more" */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/**
 * Between which two agents a handoff hangs: gap 0 is the one after the first agent. It is the gap next to the
 * receiver, on the side the work comes from. Null if one of the two isn't there, or both are the same
 */
export function gapOf(agents: readonly Pick<Agent, "id">[], from: string, to: string): number | null {
  const [a, b] = [from, to].map((id) => agents.findIndex((x) => x.id === id));
  return a < 0 || b < 0 || a === b ? null : b > a ? b - 1 : b;
}

const lostIn = (list: readonly HandoffStep[]) => list.reduce((n, h) => n + (h.lost?.length ?? 0), 0);
const things = (n: number) => plural(n, "thing");
const taskOf = (h: HandoffStep) => h.task || "Untitled task";
const BONES: HandoffAgent[] = ["a", "b", "c"].map((id) => ({ id: `bone-${id}`, name: "" }));

export function AgentHandoff({ agents: given, handoffs, onReassign, onRestore, title = "Handoffs", limit = 3, loading, className }: AgentHandoffProps) {
  const bones = !!loading && !given.length;
  const agents = bones ? BONES : given;
  const root = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState<readonly number[]>([]);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  // As wide as the cards need. What is left over is shared, what is missing is scrolled to
  const least = agents.length * (NODE_WIDTH + NODE_GAP) - NODE_GAP;

  const nameOf = (id: string) => given.find((a) => a.id === id)?.name ?? id;
  const board = useBoard({
    root: flow, columns: given.map((a) => ({ id: a.id, title: a.name })), cards: handoffs.map((h) => ({ id: h.id, title: taskOf(h), column: h.to })),
    onMove: onReassign, can: (id, to) => handoffs.find((h) => h.id === id)?.from !== to,
    note: (_, to) => { const a = given.find((x) => x.id === to); return a?.status === "running" || a?.status === "waiting" ? `Busy${a.activity ? `: ${a.activity}` : ""}` : undefined; },
  });
  useGlide(flow, { enabled: board.held?.by !== "pointer" });
  const now = handoffs.map((h) => ({ ...h, to: board.columnOf(h.id) ?? h.to }));
  const gaps = agents.slice(1).map((_, i) => now.filter((h) => gapOf(agents, h.from, h.to) === i).sort((a, b) => b.at - a.at));
  const [boxes] = useNodeBoxes(flow, `${agents.map((a) => a.id).join()} ${gaps.map((g) => g.length)} ${wide}`);

  const links = gaps.flatMap((list, i): WireLink[] => {
    const status = (id: string) => (!list.length ? "queued" : agents.find((a) => a.id === id)?.status === "running" && list[0].to === id ? "running" : "done");
    return [{ id: `${i} out`, from: agents[i].id, to: `gap ${i}`, status: list.length && list[0].to === agents[i].id ? status(agents[i].id) : status(agents[i + 1].id) }, { id: `${i} in`, from: `gap ${i}`, to: agents[i + 1].id, status: status(agents[i + 1].id) }];
  });
  const lost = lostIn(handoffs);
  const last = handoffs.reduce<HandoffStep | null>((a, h) => (a && a.at > h.at ? a : h), null);

  const grid = (
    <div ref={flow} className="ds-relay__grid" data-wide={wide || undefined} style={wide ? { gridTemplateColumns: `repeat(${agents.length * 2}, minmax(0, 1fr))`, minWidth: least } : undefined}>
      {wide && agents.length > 1 && <Wires boxes={boxes} links={links} lights={now.flatMap((h) => { const g = gapOf(agents, h.from, h.to); return g === null ? [] : [{ id: h.id, through: [h.from, `gap ${g}`, h.to] }]; })} />}
      {agents.flatMap((a, i) => {
        const target = board.target === a.id;
        const list = gaps[i];
        const shown = list && (all.includes(i) ? list : list.slice(0, limit));
        const rest = list?.slice(shown.length) ?? [];
        return [
          <div key={a.id} className="ds-relay__agent" data-column={a.id} data-target={target || undefined} style={wide ? { gridColumn: `${i * 2 + 1} / span 2` } : undefined}>
            {bones ? <NodeCard node={a.id} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={136} height={8} />} /> : (
              <NodeCard
                node={a.id} status={a.status} role="group" aria-label={a.name} lead={<AgentMark id={a.id} color={a.color ?? agentColor(i)} working={a.status === "running"} />} name={a.name} aside={a.model}
                end={a.status && (a.status === "done" ? <Hidden>Done</Hidden> : <StatusTag status={a.status} />)}
                line={target && board.held ? <span className="ds-relay__gets">Would take over {board.titleOf(board.held.id)}</span> : a.activity ?? a.role ?? (a.status ? STATUS[a.status].label : "Waits for work")}
              />
            )}
          </div>,
          list && (
            <div key={`gap ${i}`} className="ds-relay__gap" data-node={`gap ${i}`} data-column={agents[i + 1].id} role="group" aria-label={bones ? undefined : `Between ${a.name} and ${agents[i + 1].name}`} style={wide ? { gridColumn: `${i * 2 + 2} / span 2` } : { marginInlineStart: NODE_INDENT }}>
              {bones ? <div className="ds-bcard ds-relay__card"><Skeleton line width="70%" height={10} /><Skeleton line="24px" width="45%" height={8} /></div> : !list.length ? <p className="ds-relay__none">Nothing passed on yet</p> : (
                shown.map((h) => <HandoffCard key={h.id} step={h} board={board} onRestore={onRestore} note={h.to === agents[i + 1].id && h.from === a.id ? undefined : h.to === a.id ? `From ${nameOf(h.from)} back to ${a.name}` : `From ${nameOf(h.from)}`} />)
              )}
              {rest.length > 0 && <Button size="sm" variant="ghost" onClick={() => setAll([...all, i])}>{rest.length} more{lostIn(rest) > 0 && `, ${things(lostIn(rest))} lost`}</Button>}
            </div>
          ),
        ];
      })}
    </div>
  );

  return (
    <section ref={root} className={cx("ds-relay", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-handoff">{css}</Style>
      <DiagramHead title={title} summary={!handoffs.length ? "" : `${plural(handoffs.length, "handoff")}, ${lost ? `${things(lost)} got lost` : handoffs.some((h) => !h.carried && !h.lost) ? "nothing known to be lost" : "nothing got lost"}`} />
      {!agents.length ? <p className="ds-diagram__none">No agents yet. When one hands its work to the next, what went along shows up between them.</p>
        : wide && least > width ? <ScrollArea orientation="horizontal" fade className="ds-relay__scroll" aria-label={`${title}, scrolls sideways`}>{grid}</ScrollArea> : grid}
      <BoardVoice board={board} />
      <Announce>{last ? `${nameOf(last.from)} handed ${taskOf(last)} to ${nameOf(last.to)}. ${last.lost?.length ? `${things(last.lost.length)} got lost` : "Everything arrived"}` : ""}</Announce>
    </section>
  );
}

const LOST = 3;

function HandoffCard({ step, note, board, onRestore }: { step: HandoffStep; /** Only when it isn't simply from the left to the right */ note?: string; board: Board; onRestore?: AgentHandoffProps["onRestore"] }) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { busy, error, run } = useAction(root, heading);
  const [open, setOpen] = useState(false);
  const [every, setEvery] = useState(false);
  const { carried = [], lost = [] } = step;
  const unknown = !step.carried && !step.lost;
  // The card in the air covers the agent it is held over, so it says itself where it would go
  const to = board.held?.id === step.id && board.target !== null ? board.placeOf(board.target) : null;
  return (
    <BoardCard board={board} id={step.id} className="ds-relay__card">
      <div ref={root}>
        <div className="ds-relay__top">
          <BoardGrip board={board} id={step.id} verb="Reassign" menuTitle="Give it to" />
          <h4 ref={heading} tabIndex={-1} title={taskOf(step)}>{taskOf(step)}</h4>
          <span className="ds-relay__at" data-to={to !== null || undefined}>{to === null ? <><Hidden>at </Hidden>{formatClock(step.at)}</> : `to ${to}`}</span>
        </div>
        {note && <p className="ds-relay__quiet">{note}</p>}
        {lost.length > 0 && (
          <>
            <p className="ds-relay__lost">{lost.length} of {carried.length + lost.length} got lost</p>
            <ul aria-label="Got lost">
              {lost.slice(0, every ? undefined : LOST).map((item) => (
                <li key={item.id}>
                  <span className="ds-relay__item"><s title={item.label}>{item.label}</s>{item.why && <span title={item.why}>{item.why}</span>}</span>
                  {onRestore && <Button size="sm" variant="secondary" aria-label={`Add back ${item.label}`} loading={busy === item.id} disabled={!!busy} onClick={() => void run(item.id, () => onRestore(step.id, item.id))}>Add back</Button>}
                </li>
              ))}
            </ul>
            {lost.length > LOST && !every && <Button size="sm" variant="ghost" className="ds-relay__every" onClick={() => setEvery(true)}>{lost.length - LOST} more lost</Button>}
          </>
        )}
        {error && <p className="ds-relay__error" role="alert">{error.text}</p>}
        {unknown ? <p className="ds-relay__quiet">Nobody wrote down what went along</p> : carried.length > 0 ? (
          <>
            <button type="button" className="ds-relay__open" aria-expanded={open} onClick={() => setOpen(!open)}>
              {!lost.length && <StatusGlyph status="done" />}<span>{lost.length ? `${carried.length} arrived` : <>Everything arrived<Hidden>, {things(carried.length)}</Hidden></>}</span><Chevron open={open} />
            </button>
            <Fold open={open}><ul aria-label="Arrived">{carried.map((item) => <li key={item.id}><span className="ds-relay__item"><span title={item.label}>{item.label}</span></span></li>)}</ul></Fold>
          </>
        ) : !lost.length && <p className="ds-relay__quiet">There was nothing to pass on</p>}
      </div>
    </BoardCard>
  );
}

const css = `
.ds-relay { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-relay__scroll { margin: -4px; }
.ds-relay__scroll .ds-relay__grid { margin: 4px; }
.ds-relay__grid { position: relative; display: grid; gap: 8px; }
/* Two tracks per agent, so that what hangs between two of them stands exactly in their middle */
.ds-relay__grid[data-wide] { grid-template-rows: auto auto; gap: ${LEVEL_GAP.down}px 0; margin-inline: -${NODE_GAP / 2}px; }
.ds-relay__scroll .ds-relay__grid[data-wide] { margin-inline: ${4 - NODE_GAP / 2}px; }
.ds-relay__grid[data-wide] > .ds-relay__agent { grid-row: 1; margin-inline: ${NODE_GAP / 2}px; }
.ds-relay__grid[data-wide] > .ds-relay__gap { grid-row: 2; margin-inline: ${NODE_GAP / 2}px; }
.ds-relay__agent { position: relative; min-width: 0; border-radius: var(--ds-radius-lg); transition: box-shadow var(--ds-dur-1) ease; }
.ds-relay__agent[data-target] { box-shadow: 0 0 0 2px var(--ds-accent); }
.ds-relay__agent .ds-node { height: 100%; }
/* One line, or the row of agents would grow while a card is held over one */
.ds-relay__agent .ds-node__line { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-relay__gets { color: var(--ds-accent-ink); }
.ds-relay__gap { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; justify-items: start; gap: 8px; min-width: 0; }
.ds-relay__none { justify-self: center; margin: 0; padding-top: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-relay__grid:not([data-wide]) .ds-relay__none { justify-self: start; padding: 2px 12px 6px; }
.ds-relay__card { width: 100%; padding: 8px 12px; }
.ds-relay__top { display: flex; align-items: center; gap: 6px; }
.ds-relay__top > .ds-bgrip__menu { margin-inline-start: -6px; }
.ds-relay h4 { flex: 1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 24px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-relay h4:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-relay__at { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-relay__at[data-to] { flex: 0 1 auto; max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-accent-ink); font-weight: 500; }
.ds-relay__card p { margin: 0; font-size: 12px; line-height: 16px; }
.ds-relay__quiet { padding-block: 2px 4px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-relay__card .ds-relay__lost { padding-top: 4px; color: var(--ds-warning); font-weight: 500; }
.ds-relay__card .ds-relay__error { padding-top: 4px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-relay ul { list-style: none; margin: 0; padding: 0; }
.ds-relay li { display: flex; align-items: center; gap: 8px; min-height: 28px; padding-block: 2px; }
.ds-relay__item { flex: 1; min-width: 0; display: grid; }
.ds-relay__item > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-relay__item s { color: var(--ds-muted); white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.ds-relay__item > s + span { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-relay .ds-relay__every { margin-inline-start: -10px; }
.ds-relay__open { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 24px; margin-top: 2px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); font-size: 12px; line-height: 16px; cursor: pointer; user-select: none; }
.ds-relay__open:hover { color: var(--ds-ink); }
.ds-relay__open:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
@media (pointer: coarse) { .ds-relay__open { height: 32px; } }
@media (prefers-reduced-motion: reduce) { .ds-relay__agent { transition: none; } }
`;
