"use client";

import { Note01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useRef, useState } from "react";
import {
  agentColor, AgentMark, Announce, Chevron, cx, DIAGRAM_FROM, DiagramHead, formatCount, formatPercent, isOver, LEVEL_GAP, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, NodeMeta, NodeMore, pickLanes, plural, StatusGlyph, StatusTag, Style, useGlide, useNodeBoxes, useSize, Wires,
  type Agent, type RunStatus, type WireLink,
} from "@/kernel";
import { Badge } from "./badge-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Context Relay – an agent that outgrows its memory, and hands what is left to a fresh one.
 * Built for this kit from specs/components/context-relay.md, on the cards and wires of agent-handoff.
 *
 * There is always the same number of columns. The last one is an empty slot as long as there is work, so when the next
 * instance starts it fills a place that was there already and nothing makes room for it. When there are more instances
 * than columns, the oldest leave on the left and wait behind a button.
 */

export type RelayStatus = "working" | "handing-off" | "retired" | "idle" | "done";
export type RelayInstance = Pick<Agent, "id" | "name" | "model" | "color"> & {
  status: RelayStatus;
  /** One line: "Reading the orders of March" */
  activity?: string;
  /** Tokens in its window, and how many fit */
  used: number;
  limit: number;
};
export type RelayTask = {
  id: string;
  title: string;
  /** A quiet second line: where it comes from, or what came out of it */
  detail?: string;
  /** What it adds to the window */
  tokens?: number;
  /** The instance that has it, or did it. Change it on a handover, but only for tasks that aren't over: see passOn */
  owner: string;
  status: RunStatus;
};
export type RelayHandoff = {
  from: string;
  to: string;
  /** What the old instance knew, in one sentence. Left out, the card says that nothing was written down */
  note?: string;
  /** What the note itself takes in the new window */
  tokens?: number;
};

export type ContextRelayProps = {
  /** From the first to the newest. The old ones stay in the list as retired */
  instances: RelayInstance[];
  /** In the order they are worked on */
  tasks: RelayTask[];
  handoffs?: RelayHandoff[];
  /** Share of the window from which it hands over. Marked on every bar */
  handoverAt?: number;
  /** Columns side by side, the empty slot included. Fewer when there is no room for them */
  slots?: number;
  /** Tasks in a column before "more". Running and failed ones, and those that need somebody, are always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/** The tasks after a handover: what is over stays with the one that did it, the rest goes on in the same order */
export const passOn = (tasks: RelayTask[], from: string, to: string): RelayTask[] => tasks.map((t) => (t.owner === from && !isOver(t.status) ? { ...t, owner: to, status: t.status === "running" ? "queued" : t.status } : t));

/** How many instances to leave out on the left, and whether an empty slot follows the last one */
export function relayWindow(instances: Pick<RelayInstance, "status">[], columns: number, whole = false): { hidden: number; slot: boolean } {
  const slot = instances.length > 0 && instances[instances.length - 1].status !== "done" && instances[instances.length - 1].status !== "retired";
  return { hidden: whole ? 0 : Math.max(0, instances.length + (slot ? 1 : 0) - Math.max(slot ? 2 : 1, columns)), slot };
}

const SLOT = "\0slot";
const WORD: Record<RelayStatus, string> = { working: "Running", "handing-off": "Handing over", retired: "Retired", idle: "Idle", done: "Done" };
const LOOK: Record<RelayStatus, RunStatus> = { working: "running", "handing-off": "running", retired: "stopped", idle: "queued", done: "done" };
const Tag = ({ status }: { status: RelayStatus }) => (status === "working" || status === "done" ? <StatusTag status={LOOK[status]} /> : <Badge tone={status === "handing-off" ? "info" : "neutral"} live={status === "handing-off"}>{WORD[status]}</Badge>);
const share = (i: RelayInstance) => (i.limit > 0 && Number.isFinite(i.used) ? Math.max(0, i.used) / i.limit : 0);

export function ContextRelay({ instances: given, tasks, handoffs = [], handoverAt = 0.8, slots = 3, limit = 6, loading, title = "Context relay", className }: ContextRelayProps) {
  const root = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const [whole, setWhole] = useState(false);
  const [all, setAll] = useState<readonly string[]>([]);
  const wide = width >= DIAGRAM_FROM;
  const bones = !!loading && !given.length;

  const columns = Math.max(2, Math.min(slots, Math.floor((width + LEVEL_GAP.right) / (NODE_WIDTH + LEVEL_GAP.right))));
  const { hidden, slot } = relayWindow(given, wide ? columns : slots, whole);
  const shown = given.slice(hidden);
  const count = bones ? 2 : Math.max(wide && !whole ? columns : 0, shown.length + (slot ? 1 : 0));
  const least = count * (NODE_WIDTH + LEVEL_GAP.right) - LEVEL_GAP.right;

  useGlide(flow);
  const tasksOf = (id: string) => tasks.filter((t) => t.owner === id);
  const [boxes] = useNodeBoxes(flow, `${shown.map((i) => i.id).join()} ${slot} ${wide}`);
  const links = shown.flatMap((a, i): WireLink[] => {
    const b = shown[i + 1];
    if (!b && !slot) return [];
    return [{ id: `${a.id} next`, from: a.id, to: b?.id ?? SLOT, status: a.status === "handing-off" ? "running" : b ? "done" : "queued" }];
  });
  // Those that were there from the start don't drop in
  const [old] = useState(() => new Set(handoffs.map((h) => h.to)));

  const nameOf = (id: string) => given.find((i) => i.id === id)?.name ?? id;
  const done = tasks.filter((t) => t.status === "done").length;
  const lost = tasks.filter((t) => !given.some((i) => i.id === t.owner)).length;
  const last = handoffs[handoffs.length - 1];
  const passing = given.find((i) => i.status === "handing-off");
  const over = given.length > 0 && given[given.length - 1].status === "done";

  const bone = (id: string, i: number) => (
    <div key={id} className="ds-crelay__col">
      <NodeCard node={id} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={136} height={8} />}><span className="ds-crelay__bar" /><NodeMeta><Skeleton line="16px" width={70} height={8} /></NodeMeta></NodeCard>
      <div className="ds-crelay__tasks">{[64, 48].map((w) => <div key={w} className="ds-crelay__task"><Skeleton width={16} height={16} radius={8} /><span className="ds-crelay__text"><Skeleton line="20px" width={`${w - i * 6}%`} height={10} /></span></div>)}</div>
    </div>
  );

  const grid = (
    <div ref={flow} className="ds-crelay__grid" data-wide={wide || undefined} style={wide ? { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`, minWidth: least } : undefined}>
      {wide && !bones && <Wires axis="right" glide boxes={boxes} links={links} lights={handoffs.map((h) => ({ id: `${h.from} ${h.to}`, through: [h.from, h.to] }))} />}
      {bones ? ["a", "b"].map(bone) : shown.map((a, i) => {
        const mine = tasksOf(a.id);
        const list = all.includes(a.id) ? mine : pickLanes(mine, limit, (t) => t.status === "running" || t.status === "failed" || t.status === "waiting");
        const from = handoffs.filter((h) => h.to === a.id);
        const part = share(a);
        const live = a.status === "working" || a.status === "handing-off";
        return (
          <div key={a.id} className="ds-crelay__col" data-passing={a.status === "handing-off" || undefined}>
            <div className="ds-crelay__head" data-glide={`instance ${a.id}`}>
              <NodeCard
                node={a.id} status={LOOK[a.status]} role="group" aria-label={`${a.name}, ${WORD[a.status]}, ${formatCount(a.used)} of ${formatCount(a.limit)} tokens used`}
                // A task that runs has its own turning glyph, and one of the two is enough
                lead={<AgentMark id={a.id} color={live ? (a.color ?? agentColor(hidden + i)) : "var(--ds-muted)"} working={live && !list.some((t) => t.status === "running")} />} name={a.name} aside={a.model} end={<Tag status={a.status} />}
                line={<span className="ds-crelay__does">{a.activity ?? (a.status === "retired" ? "Handed over the rest" : a.status === "idle" ? "Waits for work" : a.status === "done" ? "Everything is done" : "Works through its tasks")}</span>}
              >
                <span className="ds-crelay__bar" aria-hidden="true" data-look={!live ? undefined : part >= 0.95 ? "full" : part >= handoverAt ? "late" : "live"}>
                  <i style={{ width: `${Math.min(1, part) * 100}%` }} /><b style={{ insetInlineStart: `${Math.min(1, Math.max(0, handoverAt)) * 100}%` }} />
                </span>
                <NodeMeta><span>{formatCount(a.used)} of {formatCount(a.limit)}</span><span>{a.limit > 0 ? formatPercent(part) : "–"}</span></NodeMeta>
              </NodeCard>
            </div>
            <div className="ds-crelay__tasks">
              {from.map((h) => <Note key={h.from} handoff={h} name={nameOf(h.from)} fresh={!old.has(h.to)} />)}
              {mine.length > 0 ? (
                <ul aria-label={`Tasks of ${a.name}`}>
                  {list.map((t) => (
                    <li key={t.id} className="ds-crelay__task" data-glide={t.id} data-quiet={isOver(t.status) || undefined}>
                      <StatusGlyph status={t.status} title={t.status === "running" ? "Running" : t.status === "waiting" ? "Needs you" : t.status.charAt(0).toUpperCase() + t.status.slice(1)} />
                      <span className="ds-crelay__text"><span title={t.title}>{t.title}</span>{t.detail && <span title={t.detail} data-wrong={t.status === "failed" || undefined}>{t.detail}</span>}</span>
                      {t.status === "waiting" ? <StatusTag status="waiting" /> : t.tokens !== undefined && <span className="ds-crelay__tokens">{formatCount(t.tokens)}</span>}
                    </li>
                  ))}
                </ul>
              ) : !from.length && <p className="ds-crelay__none">{a.status === "retired" ? "It finished nothing" : "No tasks yet"}</p>}
              {list.length < mine.length && <NodeMore onClick={() => setAll([...all, a.id])}>{mine.length - list.length} more</NodeMore>}
            </div>
          </div>
        );
      })}
      {slot && !bones && <div className="ds-crelay__col"><p className="ds-crelay__slot" data-node={SLOT}>{passing ? "The next one is about to start" : `Room for the next one${share(given[given.length - 1]) < handoverAt ? `, at ${formatPercent(handoverAt)}` : ""}`}</p></div>}
    </div>
  );

  return (
    <section ref={root} className={cx("ds-crelay", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="context-relay">{css}</Style>
      <DiagramHead title={title} summary={tasks.length > 0 && `${done} of ${plural(tasks.length, "task")} done`}>
        {(hidden > 0 || whole) && <button type="button" className="ds-crelay__earlier" onClick={() => setWhole(!whole)}>{whole ? "Show fewer" : `${hidden} earlier`}</button>}
      </DiagramHead>
      {!given.length && !bones ? <p className="ds-diagram__none">Nobody works on it yet. The first instance shows up here with its tasks, and a new one follows when its window is nearly full.</p>
        : wide && least > width ? <ScrollArea orientation="horizontal" fade className="ds-crelay__scroll" aria-label={`${title}, scrolls sideways`}>{grid}</ScrollArea> : grid}
      {lost > 0 && !bones && <p className="ds-crelay__none">{lost > 1 ? `${lost} tasks belong` : "1 task belongs"} to nobody in this list</p>}
      <Announce>{bones || !given.length ? "" : passing ? `${passing.name} is handing over` : over ? `Everything is done, by ${plural(given.length, "instance")}` : last ? `${nameOf(last.to)} goes on with what ${nameOf(last.from)} left` : `${given[0].name} has started`}</Announce>
    </section>
  );
}

/** One line, and all of it when pressed if there is more: a note that is cut off can't be checked */
function Note({ handoff, name, fresh }: { handoff: RelayHandoff; name: string; fresh: boolean }) {
  const text = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const { width } = useSize(text);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => { if (text.current && !open) setCut(text.current.scrollWidth > text.current.clientWidth); }, [width, open, handoff.note]);
  const body = (
    <>
      <span className="ds-crelay__from">
        <HugeiconsIcon icon={Note01Icon} size={16} strokeWidth={1.5} /><span>Note from {name}</span>
        {cut && <Chevron open={open} />}{handoff.tokens !== undefined && <span className="ds-crelay__tokens">{formatCount(handoff.tokens)}</span>}
      </span>
      <span ref={text} className="ds-crelay__knew">{handoff.note || "Nothing was written down"}</span>
    </>
  );
  // The same element either way would be simpler, but a button that does nothing is a promise that isn't kept
  return cut ? <button type="button" className="ds-crelay__note" aria-expanded={open} onClick={() => setOpen(!open)}>{body}</button> : <div className="ds-crelay__note" data-fresh={fresh || undefined}>{body}</div>;
}

const css = `
.ds-crelay { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-crelay__scroll { margin: -4px; }
.ds-crelay__scroll .ds-crelay__grid { margin: 4px; }
.ds-crelay__grid { position: relative; display: grid; gap: ${NODE_GAP}px; }
.ds-crelay__grid[data-wide] { gap: 0 ${LEVEL_GAP.right}px; }
/* The cards of all instances share one row, so the wires between them are straight */
.ds-crelay__grid[data-wide] > .ds-crelay__col { display: grid; grid-row: span 2; grid-template-rows: subgrid; }
.ds-crelay__col { position: relative; min-width: 0; }
.ds-crelay__head { position: relative; z-index: 1; min-width: 0; }
.ds-crelay__head .ds-node { height: 100%; }
.ds-crelay__does { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crelay__bar { position: relative; display: block; height: 6px; margin-top: 10px; border-radius: 3px; background: var(--ds-subtle-strong); }
.ds-crelay__bar i { position: absolute; inset-block: 0; inset-inline-start: 0; border-radius: 3px; background: var(--ds-slate); transition: width var(--ds-dur-5) var(--ds-ease), background-color var(--ds-dur-3) ease; }
.ds-crelay__bar[data-look="live"] i { background: var(--ds-accent); }
.ds-crelay__bar[data-look="late"] i { background: var(--ds-orange); }
.ds-crelay__bar[data-look="full"] i { background: var(--ds-red); }
/* Where it hands over */
.ds-crelay__bar b { position: absolute; inset-block: -3px; width: 2px; margin-inline-start: -1px; border-radius: 1px; background: var(--ds-ink); box-shadow: 0 0 0 1.5px var(--ds-surface); }
.ds-crelay .ds-node__meta { justify-content: space-between; }
.ds-crelay__tasks { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 6px; padding-top: 10px; min-width: 0; }
.ds-crelay ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; list-style: none; margin: 0; padding: 0; }
.ds-crelay__task { box-sizing: border-box; display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 6px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-crelay__task[data-quiet] { color: var(--ds-muted); }
.ds-crelay__text { flex: 1; min-width: 0; display: grid; }
.ds-crelay__text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crelay__task .ds-crelay__text > :nth-child(2) { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-crelay__task .ds-crelay__text > [data-wrong] { color: var(--ds-danger); }
.ds-crelay__tokens { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-crelay__note { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; padding: 6px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-subtle-strong); }
button.ds-crelay__note { cursor: pointer; }
.ds-crelay__note:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-crelay__from { display: flex; align-items: center; gap: 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-crelay__from > svg { flex: none; }
.ds-crelay__from > span:first-of-type { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crelay__from > .ds-crelay__tokens { margin-inline-start: auto; }
.ds-crelay__knew { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; overflow-wrap: anywhere; }
.ds-crelay__note[aria-expanded="true"] .ds-crelay__knew { white-space: normal; }
.ds-crelay__note[data-fresh] { animation: ds-crelay-land var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-crelay-land { from { opacity: 0; transform: translateY(-8px); } }
.ds-crelay__tasks > .ds-nodemore { margin-top: -2px; }
.ds-crelay__none { margin: 0; padding: 4px 12px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-crelay__slot { box-sizing: border-box; display: grid; place-items: center; height: 100%; min-height: 60px; margin: 0; padding: 10px 12px; border: 1px dashed var(--ds-border-strong); border-radius: var(--ds-radius-lg); color: var(--ds-muted); font-size: 12px; line-height: 16px; text-align: center; text-wrap: balance; }
.ds-crelay__earlier { all: unset; padding: 2px 6px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); font-weight: 400; cursor: pointer; }
.ds-crelay__earlier:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-crelay__earlier:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-crelay__grid:not([data-wide]) .ds-crelay__tasks { padding-inline-start: ${NODE_INDENT}px; }
/* One under the other: the wire runs down in the indent, to the next card */
.ds-crelay__grid:not([data-wide]) .ds-crelay__col:not(:last-child)::before { content: ""; position: absolute; inset-block: 40px -${NODE_GAP}px; inset-inline-start: ${NODE_INDENT / 2 - 1}px; border-inline-start: 1px solid var(--ds-wire); }
.ds-crelay__grid:not([data-wide]) .ds-crelay__col:has(+ .ds-crelay__col > .ds-crelay__slot)::before { border-inline-start-style: dashed; }
.ds-crelay__grid:not([data-wide]) .ds-crelay__col[data-passing]::before { border-color: var(--ds-wire-active); }
@media (prefers-reduced-motion: reduce) { .ds-crelay__bar i { transition: none; } .ds-crelay__note[data-fresh] { animation: none; } }
`;
