"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, formatClock, formatDuration, inWords, isLive, NODE_INDENT, NodeCard, NodeMeta, plural, STATUS, StatusGlyph, StatusTag, Style, useAction, useControllable, useNodeBoxes, useRoving, useSize, Wires, NodeMore, NodeDetails, listed, type Agent, type RunStatus, type Span, type WireLink } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Tool Access Map – an agent in the middle and every tool of the run around it: what it may use, what it did use, and
 * what it could have done without.
 * Built for this kit from specs/components/tool-access-map.md.
 *
 * The finding is what didn't happen: a right nobody used. So those cards say it, their wires are dashed, and a line
 * below names them and takes them away. A tool the agent can't reach has no wire at all, but keeps its place, so the
 * map stands still when you switch agents. Any call can be sent again by itself; one that changes something asks first.
 */

export type AccessTool = {
  /** What its calls are called: the `name` of their spans */
  id: string;
  name: string;
  /** 16px */
  icon?: ReactNode;
  /** One line: "Reads and changes the code" */
  what?: string;
  /** Whether a call changes something. Left out it isn't known, and sending a call again asks first as well */
  writes?: boolean;
};
export type MapAgent = Agent & {
  status?: RunStatus;
  /** What it does, in a sentence */
  task?: string;
  /** Ids of the tools it may use */
  tools: string[];
};
export type ToolCall = Span & { /** The call it repeats */ replayOf?: string };

export type ToolAccessMapProps = {
  /** Spans that aren't tool calls are left out */
  run: { agents: MapAgent[]; spans: ToolCall[] };
  /** Every tool of the run, in the order they are laid out: the first half on the left */
  tools: AccessTool[];
  /** Whose tools it shows */
  agent?: string;
  defaultAgent?: string;
  onAgentChange?: (id: string) => void;
  /** The tool whose calls are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (toolId: string | null) => void;
  /** Shows Replay on a call that is over. `input` is the call's own or the changed one, parsed if the original wasn't text */
  onReplay?: (call: ToolCall, input: unknown) => void | Promise<unknown>;
  /** Shows Remove on rights that were never used */
  onRevoke?: (agentId: string, toolIds: string[]) => void | Promise<unknown>;
  title?: string;
  /** Tools shown at once. Those that were called stay visible */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/** The calls of one agent by tool, oldest first */
export function callsByTool(spans: ToolCall[], agentId: string): Map<string, ToolCall[]> {
  const out = new Map<string, ToolCall[]>();
  for (const s of spans) if (s.kind === "tool" && s.agentId === agentId) out.set(s.name, [...(out.get(s.name) ?? []), s]);
  for (const list of out.values()) list.sort((a, b) => a.start - b.start);
  return out;
}

/** What a person typed, back into what the tool takes. Text stays text, everything else has to be JSON */
export function parseInput(text: string, original: unknown): { input: unknown } | { error: string } {
  if (typeof original === "string") return { input: text };
  if (original === undefined && !text.trim()) return { input: undefined };
  try {
    return { input: JSON.parse(text) };
  } catch {
    return { error: "This isn't valid JSON. Check the quotes and commas." };
  }
}
const asText = (v: unknown) => (v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v, null, 2) ?? "");

const BONES = Array.from({ length: 6 }, (_, i): AccessTool => ({ id: `bone-${i}`, name: "" }));
export function ToolAccessMap({ run: data, tools: given, agent: agentProp, defaultAgent, onAgentChange, open: openProp, defaultOpen = null, onOpenChange, onReplay, onRevoke, title = "Tool access", limit = 12, loading, className }: ToolAccessMapProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const { busy, error, run, clearError } = useAction<string>(root, heading);
  const [chosen, setChosen] = useControllable<string>(agentProp, defaultAgent ?? data.agents[0]?.id ?? "", onAgentChange);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // What was taken away here, until the data says so too
  const [gone, setGone] = useState<string[]>([]);

  const agent = data.agents.find((a) => a.id === chosen) ?? data.agents[0];
  const bones = !!loading && !data.agents.length;
  const tools = bones ? BONES : given;
  const calls = useMemo(() => callsByTool(data.spans, agent?.id ?? ""), [data.spans, agent?.id]);
  // Whatever it called it can reach, listed or not
  const reach = new Set(tools.filter((t) => calls.has(t.id) || (agent?.tools.includes(t.id) && !gone.includes(`${agent.id} ${t.id}`))).map((t) => t.id));
  const unused = tools.filter((t) => reach.has(t.id) && !calls.has(t.id));
  const ended = !agent?.status || !isLive(agent.status);
  const never = ended ? "Never used" : "Not used yet";

  // The same cards for every agent, or switching would move them
  const loud = useMemo(() => new Set(data.spans.filter((s) => s.kind === "tool").map((s) => s.name)), [data.spans]);
  const cut = !all && tools.length > limit + 1;
  const shown = cut ? tools.filter((t, i) => i < limit || loud.has(t.id)) : tools;
  const half = Math.ceil(shown.length / 2);
  const sides = [shown.slice(0, half), shown.slice(half)];

  /** How a tool stands: its last call decides, one that still runs or waits comes first */
  const stateOf = (id: string): RunStatus => {
    const mine = calls.get(id);
    if (!mine) return "queued";
    return (["waiting", "running"] as const).find((s) => mine.some((c) => c.status === s)) ?? (mine[mine.length - 1].status === "failed" ? "failed" : "done");
  };

  /* ---- Wires: none to what it can't reach ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${agent?.id}|${shown.map((t) => t.id).join("\n")}`);
  const links: WireLink[] = shown.filter((t) => bones || reach.has(t.id)).map((t) => ({ id: t.id, from: "agent", to: `tool ${t.id}`, status: bones ? "done" : stateOf(t.id), active: over === t.id, muted: !!over && over !== t.id }));
  const lights = data.spans.filter((s) => s.kind === "tool" && s.agentId === agent?.id).sort((a, b) => (a.end ?? a.start) - (b.end ?? b.start)).map((s) => ({ id: `${s.id} ${isLive(s.status) ? "to" : "back"}`, through: isLive(s.status) ? ["agent", `tool ${s.name}`] : [`tool ${s.name}`, "agent"] }));

  /* ---- Keyboard: the tools it can reach are one stop ---- */
  const order = bones ? [] : shown.filter((t) => reach.has(t.id)).map((t) => `tool ${t.id}`);
  const stop = focused && order.includes(focused) ? focused : order[0];
  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) card(to)?.focus();
  }

  const toggle = (id: string | null) => {
    clearError();
    setOpen(id);
  };
  const revoke = (ids: string[]) => agent && run(`revoke ${ids.join(" ")}`, () => onRevoke!(agent.id, ids), {
    fallback: "The access couldn't be removed. Nothing was changed.",
    done: () => { setGone((g) => [...g, ...ids.map((id) => `${agent.id} ${id}`)]); setOpen(null); },
  });

  const tool = (t: AccessTool) => {
    const node = `tool ${t.id}`;
    if (bones) return <NodeCard node={node} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />}><NodeMeta><Skeleton line="18px" width={52} height={8} /></NodeMeta></NodeCard>;
    const lead = t.icon ?? <HugeiconsIcon icon={Wrench01Icon} size={16} strokeWidth={1.8} />;
    if (!reach.has(t.id)) return <NodeCard node={node} status="skipped" className="ds-access__none" lead={lead} name={t.name}><NodeMeta><span>No access</span></NodeMeta></NodeCard>;
    const mine = calls.get(t.id) ?? [];
    const state = stateOf(t.id);
    const failed = mine.filter((c) => c.status === "failed").length;
    return (
      <NodeCard
        as="button" node={node} open={openId === t.id} tabIndex={node === stop ? 0 : -1} aria-haspopup="dialog" aria-expanded={openId === t.id}
        onClick={() => toggle(openId === t.id ? null : t.id)} onKeyDown={(e) => onKeyDown(e, node)}
        onFocus={() => { setFocused(node); setOver(t.id); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(t.id)} onPointerLeave={() => setOver(null)}
        lead={lead} name={t.name} end={mine.length > 0 && state !== "done" ? <StatusGlyph status={state} title={{ running: "In use", waiting: "Needs you", failed: "Failed" }[state as string]} /> : undefined}
      >
        <NodeMeta>{mine.length ? <span>{plural(mine.length, "call")}{failed > 0 && (failed < mine.length ? `, ${failed} failed` : failed > 1 ? ", all failed" : " failed")}</span> : <Badge tone={ended ? "warning" : "neutral"}>{never}</Badge>}</NodeMeta>
      </NodeCard>
    );
  };

  const current = openId && reach.has(openId) ? tools.find((t) => t.id === openId) : undefined;
  const mine = (current && calls.get(current.id)) ?? [];
  const busyNow = agent && shown.concat(tools).find((t) => reach.has(t.id) && stateOf(t.id) === "running");
  const idle = unused.map((t) => t.id);
  const hiddenIdle = unused.filter((t) => !shown.includes(t)).length;

  return (
    <section className={cx("ds-access", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="tool-access-map">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={agent && tools.length ? `${agent.name} can reach ${reach.size < tools.length ? `${reach.size} of ` : tools.length > 1 ? "all " : ""}${plural(tools.length, "tool")}, used ${reach.size - unused.length}` : ""} />
      {data.agents.length > 1 && (
        <div className="ds-access__tabs">
          <SegmentedControl kind="tabs" size="sm" aria-label="Agent" value={agent.id} onChange={(id) => { toggle(null); setChosen(id); }} options={data.agents.map((a) => ({ value: a.id, label: a.name, controls: `${uid}-map` }))} />
        </div>
      )}
      {!agent && !bones ? <p className="ds-diagram__none">No agents yet. As soon as one starts, it shows up here with every tool it can reach.</p> : (
        <div className="ds-access__canvas" id={`${uid}-map`} ref={canvas} role={data.agents.length > 1 ? "tabpanel" : undefined} aria-label={data.agents.length > 1 ? `Tools of ${agent.name}` : undefined} data-wide={wide || undefined} data-one={!sides[1].length || undefined}>
          {/* Another agent, another map: its calls are no news */}
          {wide && <Wires key={agent?.id} boxes={boxes} links={links} lights={lights} axis="right" shape="curve" />}
          <div className="ds-access__agent">
            {bones ? <NodeCard node="agent" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={140} height={8} />} /> : (
              <NodeCard node="agent" lead={<AgentMark id={agent.id} color={agent.color ?? agentColor(data.agents.indexOf(agent))} working={agent.status === "running"} />} name={agent.name} aside={agent.model}
                end={agent.status && agent.status !== "done" ? <StatusTag status={agent.status} /> : undefined} line={agent.task ?? agent.role} />
            )}
          </div>
          {sides.map((side, i) => side.length > 0 && <ul key={i} aria-label={bones ? undefined : i ? "More tools" : "Tools"}>{side.map((t) => <li key={t.id}>{tool(t)}</li>)}</ul>)}
          {!tools.length && <p className="ds-access__empty">This run has no tools.</p>}
        </div>
      )}
      {cut && <NodeMore onClick={() => setAll(true)}>{`${tools.length - shown.length} more${hiddenIdle ? `, ${hiddenIdle} ${never.toLowerCase()}` : ""}`}</NodeMore>}
      {agent && unused.length > 0 && (
        <div className="ds-access__finding">
          <p>{`${never}: ${listed(unused.map((t) => t.name))}.`}</p>
          {onRevoke && <Button size="sm" variant="secondary" loading={busy === `revoke ${idle.join(" ")}`} onClick={() => revoke(idle)}>{unused.length === 1 ? "Remove access" : `Remove all ${unused.length}`}</Button>}
          {error?.action.startsWith("revoke") && !current && <span className="ds-node__error" role="alert">{error.text}</span>}
        </div>
      )}
      <NodeDetails width={360} title={current?.name ?? ""} note={current?.what} open={!!current} onClose={() => toggle(null)} anchor={{ get current() { return openId ? card(`tool ${openId}`) : null; } }}>
        {current && (mine.length ? <Calls key={`${agent.id} ${current.id}`} tool={current} calls={mine} onReplay={onReplay} /> : (
          <>
            <p className="ds-access__quiet">{agent.name} {ended ? "could use it in this run but never did." : "can use it, but hasn't so far."}</p>
            {onRevoke && <div className="ds-node__actions"><Button size="sm" variant="secondary" loading={busy === `revoke ${current.id}`} onClick={() => revoke([current.id])}>Remove access</Button></div>}
            {error?.action === `revoke ${current.id}` && <span className="ds-node__error" role="alert">{error.text}</span>}
          </>
        ))}
      </NodeDetails>
      <Announce>{busyNow ? `${agent.name} uses ${busyNow.name}` : ""}</Announce>
    </section>
  );
}

/** The calls of one tool, newest first, with the chosen one below: what went in, what came out, and once more */
function Calls({ tool, calls, onReplay }: { tool: AccessTool; calls: ToolCall[]; onReplay?: ToolAccessMapProps["onReplay"] }) {
  const root = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const list = [...calls].reverse();
  // Without a choice of its own it follows the newest
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ text: string; wrong?: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  const { busy, error, run, clearError } = useAction<string>(root, foot);
  const at = Math.max(0, list.findIndex((c) => c.id === picked));
  const call = list[at];
  const roving = useRoving(list.length);

  const reset = () => { setDraft(null); setAsking(false); setSent(false); clearError(); };
  const pick = (id: string) => { if (id !== call.id) reset(); setPicked(id); };
  const read = () => (draft ? parseInput(draft.text, call.input) : { input: call.input });
  const send = () => {
    const made = read();
    if ("error" in made) return setDraft({ text: draft!.text, wrong: made.error });
    void run("replay", () => onReplay!(call, made.input), { fallback: "It couldn't be sent again.", done: () => { reset(); setSent(true); setPicked(null); } });
  };
  /** A write, or what might be one, is asked about first */
  const start = () => {
    const made = read();
    if ("error" in made) return setDraft({ text: draft!.text, wrong: made.error });
    if (tool.writes === false) send();
    else setAsking(true);
  };
  const says = (c: ToolCall) => (c.status === "done" ? (c.end === undefined ? "" : formatDuration(c.end - c.start)) : STATUS[c.status].label);

  return (
    <div className="ds-access__calls" ref={root}>
      {list.length > 1 && (
        <ul aria-label={`Calls of ${tool.name}`}>
          {list.map((c, i) => {
            const keys = roving.item(i);
            return (
              <li key={c.id}>
                <button type="button" {...keys} tabIndex={i === at ? 0 : -1} aria-current={i === at || undefined} onFocus={() => { keys.onFocus(); if (roving.current !== i) pick(c.id); }} onClick={() => pick(c.id)}>
                  <StatusGlyph status={c.status} />
                  <span>{c.replayOf && "Replay: "}{inWords(c.input) ?? "No input"}</span>
                  <em>{says(c)}</em>
                  <em>{formatClock(c.start)}</em>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length === 1 && <p className="ds-access__quiet">{[`Called at ${formatClock(call.start)}`, says(call).toLowerCase()].filter(Boolean).join(", ")}</p>}
      {draft ? (
        <TextArea label="Input" autoFocus minRows={3} maxRows={8} inputClassName="ds-access__input" spellCheck={false} value={draft.text} readOnly={!!busy} error={draft.wrong} onChange={(e) => { setDraft({ text: e.target.value }); setAsking(false); }} onSubmitShortcut={start} />
      ) : call.input !== undefined && <CodeBlock code={asText(call.input)} language={typeof call.input === "string" ? undefined : "json"} filename="Input" maxHeight={132} />}
      {!draft && call.error && <p className="ds-access__wrong">{call.error}</p>}
      {!draft && call.output !== undefined && <CodeBlock code={asText(call.output)} language={typeof call.output === "string" ? undefined : "json"} filename="Output" maxHeight={132} />}
      {onReplay && !isLive(call.status) && call.status !== "queued" && (
        <div ref={foot} tabIndex={-1} className="ds-access__foot">
          {asking && <p>{tool.writes ? "This changes something, and it will happen again." : "It isn't known whether this changes something."}</p>}
          <div className="ds-node__actions">
            {asking ? (
              // Cancel is where Replay was: a double click changes nothing
              <><Button key="no" size="sm" variant="secondary" autoFocus disabled={!!busy} onClick={() => setAsking(false)}>Cancel</Button><Button key="yes" size="sm" loading={busy === "replay"} onClick={send}>Replay anyway</Button></>
            ) : (
              <>
                <Button key="replay" size="sm" variant="secondary" loading={busy === "replay"} onClick={start}>{draft ? "Replay with this" : "Replay"}</Button>
                {call.input !== undefined && <Button key="edit" size="sm" variant="ghost" disabled={!!busy} onClick={() => { clearError(); setSent(false); setDraft(draft ? null : { text: asText(call.input) }); }}>{draft ? "Leave it" : "Edit input"}</Button>}
              </>
            )}
            {sent && <span className="ds-access__quiet" role="status">Sent again</span>}
          </div>
          {error && <span className="ds-node__error" role="alert">{error.text}</span>}
        </div>
      )}
    </div>
  );
}

const css = `
.ds-access { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-access__tabs { margin-bottom: 16px; }
.ds-access__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-access__canvas[data-wide] { grid-template-columns: minmax(140px, 200px) minmax(176px, 212px) minmax(140px, 200px); justify-content: space-between; align-items: center; max-width: none; }
.ds-access__canvas[data-wide][data-one] { grid-template-columns: minmax(140px, 200px) minmax(176px, 212px); justify-content: center; column-gap: 72px; }
.ds-access__canvas ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.ds-access__canvas li, .ds-access__agent { min-width: 0; }
.ds-access__canvas:not([data-wide]) > ul { margin-inline-start: ${NODE_INDENT}px; }
/* The agent comes first for whoever listens, and stands in the middle */
.ds-access__canvas[data-wide] > .ds-access__agent { grid-area: 1 / 2; }
.ds-access__canvas[data-wide] > .ds-access__agent + ul { grid-area: 1 / 1; }
.ds-access__canvas[data-wide] > .ds-access__agent + ul + ul { grid-area: 1 / 3; }
/* As high with a word as with a tag */
.ds-access__canvas li .ds-node__meta { min-height: 18px; margin-top: 4px; }
.ds-access__empty, .ds-access__quiet { margin: 0; color: var(--ds-muted); }
.ds-access__quiet { font-size: 12px; line-height: 16px; }
/* Nothing to press and nothing to join: it lies flat */
.ds-access .ds-access__none { background: none; box-shadow: 0 0 0 0.5px var(--ds-border-strong); }
.ds-access__finding { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 16px; }
.ds-access__finding > p { flex: 0 1 auto; margin: 0; min-width: 0; overflow-wrap: anywhere; }
.ds-access__finding > .ds-node__error { flex: 1 0 100%; margin: 0; }
.ds-access__calls { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-access__calls > ul { list-style: none; margin: 0 -8px; padding: 0; max-height: 144px; overflow-y: auto; }
.ds-access__calls li > button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-access__calls li > button:hover { background: var(--ds-subtle); }
.ds-access__calls li > button[aria-current] { background: var(--ds-subtle-strong); }
.ds-access__calls li > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-access__calls li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-access__calls li em { flex: none; font-style: normal; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-access__calls .ds-access__input { font-family: var(--ds-font-mono); font-size: 12px; }
.ds-access__wrong { margin: 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-access__foot { outline: none; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; }
.ds-access__foot:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 4px; }
.ds-access__foot > p { margin: 0 0 8px; }
.ds-access__foot .ds-node__actions { margin: 0; align-items: center; }
`;
