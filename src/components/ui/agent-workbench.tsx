"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { File01Icon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, Hidden, isLive, NODE_INDENT, NodeCard, NodeDetails, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useNodeBoxes, useSize, Wires, type Agent, type Fact, type RunStatus, type WireLink } from "@/kernel";
import { Popover } from "./popover-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Workbench – one agent at work: who asked and what it was given on one side, its tools on the other, and in
 * the middle what it does right now.
 * Built for this kit from specs/components/agent-workbench.md.
 *
 * The one question is what it has its hands on at this moment. So of all wires at most one is lit, the sentence on top
 * says the same in words, and everything else is gray. Four things per side stay in sight, always at the same height:
 * if it reaches for something from further down the list, that takes the last of the four places.
 */

export type WorkbenchThing = {
  id: string;
  name: string;
  /** 16px */
  icon?: ReactNode;
  /** One line. A file: "48 KB". A tool: "Reads and books, work calendar" */
  about?: string;
  /** Shown when the card is opened */
  details?: Fact[];
};
export type WorkbenchStep = {
  id: string;
  /** In the present while it runs: "Checking the calendar". What it did, once it is over */
  text: string;
  /** The id of the file, tool or person it is about. Left out when the agent only thinks */
  at?: string;
  status: RunStatus;
};

export type AgentWorkbenchProps = {
  agent: Agent & { /** Without it, the last step decides */ status?: RunStatus; details?: Fact[] };
  /** Who asked, and for what */
  person?: { id: string; name: string; message: string };
  /** What it was given */
  files?: WorkbenchThing[];
  tools?: WorkbenchThing[];
  /** Oldest first. The last one that runs is what is in use */
  steps?: WorkbenchStep[];
  title?: string;
  /** The card whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  loading?: boolean;
  className?: string;
};

/** Files and tools shown at once, each */
const PLACES = 4;
/** Lines of the log */
const LINES = 3;

/** The first few, and whatever is in use in the last place that `held` doesn't need. So the column never gets taller */
export function inSight<T extends { id: string }>(list: T[], inUse?: string, held?: string | null, places = PLACES): T[] {
  const first = list.slice(0, places);
  const far = list.find((x) => x.id === inUse);
  if (!far || first.includes(far)) return first;
  const leaves = [...first].reverse().find((x) => x.id !== held);
  return [...first.filter((x) => x !== leaves), far];
}

const icon = (i: typeof File01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const BONES = ["a", "b", "c"];
const NONE: never[] = [];

export function AgentWorkbench({ agent, person, files = NONE, tools = NONE, steps = NONE, title = "Workbench", open: openProp, defaultOpen = null, onOpenChange, loading, className }: AgentWorkbenchProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [focused, setFocused] = useState<string | null>(null);
  const [list, setList] = useState<"file" | "tool" | null>(null);

  const bones = !!loading && !steps.length;
  const last = [...steps].reverse().find((s) => isLive(s.status)) ?? steps[steps.length - 1];
  const status: RunStatus = agent.status ?? last?.status ?? "queued";
  // One thing at a time: what it has its hands on, or what just went wrong
  const now = last && ((isLive(last.status) && isLive(status)) || (last.status === "failed" && status === "failed")) ? last : undefined;
  const inUse = now?.at;

  const held = focused?.replace(/^\w+ /, "") ?? openId;
  const shownFiles = inSight(files, inUse, held);
  const shownTools = inSight(tools, inUse, held);
  const given = !!person || files.length > 0;

  /* ---- Wires: gray, and one that isn't ---- */
  const at = { person: person && `person ${person.id}`, files: shownFiles.map((f) => `file ${f.id}`), tools: shownTools.map((t) => `tool ${t.id}`) };
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${at.person}|${at.files.join("\n")}|${at.tools.join("\n")}`);
  const state = (id: string): RunStatus => (now && id.replace(/^\w+ /, "") === inUse ? now.status : "done");
  const links: WireLink[] = bones ? [...BONES.map((b) => ({ id: `file ${b}`, from: `file ${b}`, to: "agent" })), ...BONES.map((b) => ({ id: `tool ${b}`, from: "agent", to: `tool ${b}` }))]
    : [...(at.person ? [at.person] : []), ...at.files].map((id): WireLink => ({ id, from: id, to: "agent", status: state(id) })).concat(at.tools.map((id) => ({ id, from: "agent", to: id, status: state(id) })));
  const lit = links.find((l) => l.status !== undefined && l.status !== "done");
  const lights = now && lit && isLive(now.status) ? [{ id: now.id, through: [lit.from, lit.to] }] : [];

  /* ---- Keyboard: every card, one stop ---- */
  const order = bones ? [] : [...(at.person ? [at.person] : []), ...at.files, "agent", ...at.tools];
  const stop = focused && order.includes(focused) ? focused : "agent";
  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) card(to)?.focus();
  }
  const keys = (id: string, own: string) => ({
    as: "button" as const, node: id, open: openId === own, tabIndex: id === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": openId === own,
    onClick: () => setOpen(openId === own ? null : own), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id), onFocus: () => setFocused(id), onBlur: () => setFocused(null),
  });

  /* ---- Words ---- */
  const file = files.find((f) => f.id === inUse);
  const tool = tools.find((t) => t.id === inUse);
  const said = bones ? "" : !now ? (status === "running" ? "Working, uses nothing right now" : status === "queued" ? "Waits for a request" : STATUS[status].label)
    : now.status === "failed" ? (file || tool ? `${(file ?? tool)!.name} failed` : "Failed")
    : now.status === "waiting" ? (file || tool ? `Needs you for ${(file ?? tool)!.name}` : "Needs you")
    : tool ? `Uses ${tool.name} right now` : file ? `Reads ${file.name} right now` : person && inUse === person.id ? `Reads what ${person.name} wrote` : "Thinking, uses nothing right now";
  const glyph = (id: string) => (now && inUse === id ? <StatusGlyph status={now.status} title={{ running: "In use", waiting: "Needs you", failed: "Failed" }[now.status as string]} /> : undefined);
  const did = (id: string) => steps.filter((s) => s.at === id).slice(-6).reverse();

  // Inside a card, which is a button, there can't be a list
  const log = (of: WorkbenchStep[], Line: "li" | "span" = "span") => of.map((s, i) => {
    const as = s.status === "running" && !isLive(status) ? "stopped" : s.status;
    return <Line key={s.id} data-new={i === 0 || undefined}><StatusGlyph status={as} size={14} title={STATUS[as].label} /><span title={s.text}>{s.text || STATUS[as].label}</span></Line>;
  });
  const thing = (kind: "file" | "tool", t: WorkbenchThing) => (
    <li key={t.id}>
      <NodeCard {...keys(`${kind} ${t.id}`, t.id)} lead={t.icon ?? icon(kind === "file" ? File01Icon : Wrench01Icon)} name={t.name} end={glyph(t.id)} line={t.about} />
    </li>
  );
  const rest = (kind: "file" | "tool", all: WorkbenchThing[], shown: WorkbenchThing[]) => {
    const hidden = all.filter((x) => !shown.includes(x));
    if (!hidden.length) return null;
    const label = `${plural(hidden.length, `more ${kind}`)}`;
    return (
      <div className="ds-bench__rest">
        <button type="button" aria-haspopup="dialog" aria-expanded={list === kind} onClick={() => setList(list === kind ? null : kind)}>{label}</button>
        <Popover open={list === kind} onClose={() => setList(null)} title={label} width={264} aria-label={label}>
          <ul className="ds-bench__list">{hidden.map((x) => <li key={x.id}>{x.icon ?? icon(kind === "file" ? File01Icon : Wrench01Icon)}<span title={x.name}>{x.name}</span>{x.about && <em title={x.about}>{x.about}</em>}</li>)}</ul>
        </Popover>
      </div>
    );
  };
  const bone = (kind: string) => BONES.map((b) => <li key={b}><NodeCard node={`${kind} ${b}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={110} height={8} />} /></li>);

  const openThing = [...files, ...tools].find((x) => x.id === openId);
  const openNode = openId === null ? null : openId === agent.id ? "agent" : `${person?.id === openId ? "person" : files.some((f) => f.id === openId) ? "file" : "tool"} ${openId}`;
  const history = openId === agent.id ? [...steps].reverse() : openId ? did(openId) : [];

  return (
    <section className={cx("ds-bench", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-workbench">{css}</Style>
      <DiagramHead title={title} summary={said} />
      <div className="ds-bench__canvas" ref={canvas} data-wide={wide || undefined} data-given={given || bones || undefined} data-tools={tools.length > 0 || bones || undefined}>
        {wide && <Wires boxes={boxes} links={links} lights={lights} axis="right" shape="curve" />}
        {(given || bones) && (
          <div className="ds-bench__side">
            <ul aria-label={bones ? undefined : "What it was given"}>
              {bones ? bone("file") : person && <li key={person.id}><NodeCard {...keys(`person ${person.id}`, person.id)} className="ds-bench__person" lead={<AgentMark id={person.id} person />} name={person.name} end={glyph(person.id)} line={person.message} /></li>}
              {!bones && shownFiles.map((f) => thing("file", f))}
            </ul>
            {!bones && rest("file", files, shownFiles)}
          </div>
        )}
        <div className="ds-bench__agent">
          {bones ? <NodeCard node="agent" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />}><span className="ds-bench__log">{[150, 120, 134].map((w) => <Skeleton key={w} line="20px" width={w} height={8} />)}</span></NodeCard> : (
            <NodeCard {...keys("agent", agent.id)} lead={<AgentMark id={agent.id} color={agent.color} working={status === "running"} />} name={agent.name} aside={agent.model} end={status === "queued" || status === "done" ? <Hidden>{STATUS[status].label}</Hidden> : <StatusTag status={status} />}>
              <span className="ds-bench__log">{steps.length ? log(steps.slice(-LINES).reverse()) : <span>What it does shows up here</span>}</span>
            </NodeCard>
          )}
        </div>
        {(tools.length > 0 || bones) && (
          <div className="ds-bench__side">
            <ul aria-label={bones ? undefined : "Its tools"}>{bones ? bone("tool") : shownTools.map((t) => thing("tool", t))}</ul>
            {!bones && rest("tool", tools, shownTools)}
          </div>
        )}
      </div>
      <NodeDetails title={openId === agent.id ? agent.name : openId && person?.id === openId ? person.name : openThing?.name ?? ""} note={openId === agent.id ? agent.role : openThing?.about}
        open={openNode === "agent" || !!openThing || (!!person && openId === person.id)} onClose={() => setOpen(null)} anchor={{ get current() { return openNode ? card(openNode) : null; } }}
        rows={openId === agent.id ? [...(agent.model ? [{ label: "Model", value: agent.model }] : []), ...(agent.details ?? [])] : openThing?.details}>
        {person && openId === person.id && <p className="ds-bench__message">{person.message}</p>}
        {history.length > 0 ? <ul className="ds-bench__log" data-all aria-label="What it did">{log(history, "li")}</ul> : (openId === agent.id || openThing) && <p className="ds-bench__quiet">{openThing ? "Not used for this request." : "Nothing done yet."}</p>}
      </NodeDetails>
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-bench { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-bench__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
/* A side with nothing on it takes no room */
.ds-bench__canvas[data-wide] { --side: minmax(140px, 200px); --agent: minmax(184px, 248px); grid-template-columns: var(--agent); justify-content: center; align-items: center; column-gap: 56px; max-width: none; }
.ds-bench__canvas[data-wide][data-given] { grid-template-columns: var(--side) var(--agent); }
.ds-bench__canvas[data-wide][data-tools] { grid-template-columns: var(--agent) var(--side); }
.ds-bench__canvas[data-wide][data-given][data-tools] { grid-template-columns: var(--side) var(--agent) var(--side); justify-content: space-between; column-gap: 40px; }
.ds-bench__side, .ds-bench__agent, .ds-bench li { min-width: 0; }
.ds-bench__side > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-bench__canvas:not([data-wide]) > .ds-bench__agent + .ds-bench__side { margin-inline-start: ${NODE_INDENT}px; }
.ds-bench__side .ds-node__line { display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-bench__person .ds-node__line { display: -webkit-box; white-space: normal; -webkit-line-clamp: 4; }
/* Three lines, filled or not, so the card never grows while it works */
.ds-bench__log { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; min-height: 60px; font-size: 12px; line-height: 20px; color: var(--ds-muted); }
.ds-bench__log > * { display: flex; align-items: center; gap: 7px; padding-inline-start: 1px; }
.ds-bench__log > * > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-bench__log > *[data-new] { color: var(--ds-ink); }
.ds-bench__agent .ds-bench__log > *[data-new] { animation: ds-bench-in var(--ds-dur-4) var(--ds-ease); }
.ds-bench__log[data-all] { min-height: 0; max-height: 200px; overflow-y: auto; }
.ds-bench__log[data-all] > * { align-items: flex-start; padding-block: 2px; line-height: 16px; }
.ds-bench__log[data-all] > * > :last-child { white-space: normal; overflow-wrap: anywhere; }
.ds-bench__log[data-all] .ds-glyph { margin-top: 1px; }
.ds-bench__message { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-bench__quiet { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-bench__message ~ .ds-bench__log { margin-top: 12px; }
.ds-bench__message ~ .ds-bench__quiet { display: none; }
.ds-bench__rest > button { all: unset; box-sizing: border-box; display: block; margin-top: 8px; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; line-height: 28px; cursor: pointer; }
.ds-bench__rest > button:hover, .ds-bench__rest > button[aria-expanded="true"] { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-bench__rest > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-bench__list { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; }
.ds-bench__list > li { display: flex; align-items: center; gap: 8px; height: 28px; font-size: 12px; line-height: 16px; }
.ds-bench__list svg { flex: none; color: var(--ds-muted); }
.ds-bench__list span, .ds-bench__list em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-bench__list em { flex: 0 1000 auto; margin-inline-start: auto; font-style: normal; color: var(--ds-muted); }
@keyframes ds-bench-in { from { opacity: 0; transform: translateY(-4px); } }
@media (prefers-reduced-motion: reduce) { .ds-bench__agent .ds-bench__log > *[data-new] { animation: none; } }
`;
