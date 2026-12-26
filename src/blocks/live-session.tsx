"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { agentColor, ChartError, cx, isOver, StatusTag, Style, useControllable, useNow, useSize, type Agent, type ContextPart, type Run, type Span } from "@/kernel";
import { AgentSteering, type AgentSteeringProps, type SteerNote, type SteerStatus, type SteerStep } from "@/components/ui/agent-steering";
import { Card } from "@/components/ui/card-clean";
import { CollaborationStream, type CollaborationStreamProps, type StreamMessage } from "@/components/ui/collaboration-stream";
import { ContextWindow } from "@/components/ui/context-window";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";

/*
 * Live Session – a team of agents at work and a person in the room: their conversation, the plan, the shared context.
 * Built for this kit from specs/blocks/live-session.md.
 *
 * All three read one run, and the chosen agent lives here. What was hard is that somebody writes while everything
 * moves. The conversation is one element from phone to desktop, so a draft survives a turned phone and a dragged edge,
 * and it is only drawn again when a message comes, not with every second of the clock beside it.
 */

type Context = NonNullable<Run["context"]>;
/** Who a step belongs to. "you" for one that a person has to do */
export type SessionStep = SteerStep & { agentId?: string };
export type SessionPart = "chat" | "plan" | "context";

export type LiveSessionProps = {
  /** Messages count from the start of the run like everything in it. They may still be written and carry files, see StreamMessage */
  run: Pick<Run, "title" | "status" | "startedAt" | "endedAt" | "agents" | "spans" | "context"> & { messages?: StreamMessage[] };
  /** Ms since the run started. Without it the session keeps one clock for all parts */
  now?: number;
  /** The plan, times in epoch ms. Left out: the jobs of the agents and what waits for a person, from the spans. Queued ones are planned */
  steps?: SessionStep[];
  /** The windows of single agents, by id. Whoever is chosen shows its own, otherwise it is the shared one of the run */
  contexts?: Record<string, Context>;
  model?: string;
  /** The chosen agent, in all parts */
  agent?: string | null;
  defaultAgent?: string | null;
  onAgentChange?: (id: string | null) => void;
  /** Which part a phone shows */
  part?: SessionPart;
  defaultPart?: SessionPart;
  onPartChange?: (part: SessionPart) => void;
  /** Resolves once the message is safe; reject, and the text stays where it is. Add your message to the run yourself */
  onSend?: CollaborationStreamProps["onSend"];
  onOpenFile?: CollaborationStreamProps["onOpenFile"];
  onPause?: () => void;
  onResume?: () => void;
  /** Notes for the next step that nobody has read yet */
  queue?: SteerNote[];
  /** Shows a field under the plan for notes to the next step. Without it the conversation is the only place to write */
  onQueue?: AgentSteeringProps["onQueue"];
  onRemoveNote?: AgentSteeringProps["onRemove"];
  onRemovePart?: (part: ContextPart) => void | Promise<unknown>;
  onCompact?: () => void | Promise<unknown>;
  loading?: boolean;
  /** What couldn't be loaded, as a sentence. What is still known stays */
  error?: string;
  onReload?: () => void;
  className?: string;
};

const YOU = "you";
/** From this width on, the parts stand side by side. Below they are tabs */
const BESIDE = 720;

/** The plan in the spans: what each agent was asked to do, and what waits for a person. The job that holds all others is the run itself */
export function planOf(spans: Span[], startedAt: number): SessionStep[] {
  const jobs = spans.filter((s) => s.kind === "agent");
  const steps = spans.filter((s) => s.kind === "human" || (s.kind === "agent" && (s.parentId || jobs.length === 1 || !spans.some((c) => c.parentId === s.id && c.kind === "agent"))));
  // What is only planned comes last, in the order it was given
  const at = (s: Span) => (s.status === "queued" ? Infinity : s.start);
  return steps.map((s, i) => ({ s, i })).sort((a, b) => (at(a.s) === at(b.s) ? a.i - b.i : at(a.s) - at(b.s))).map(({ s }) => ({
    id: s.id, title: s.name, status: s.status, agentId: s.kind === "human" ? YOU : s.agentId,
    startedAt: s.status === "queued" ? undefined : startedAt + s.start, endedAt: s.end === undefined || s.status === "queued" ? undefined : startedAt + s.end,
  }));
}

export function LiveSession({
  run, now: nowProp, steps: stepsProp, contexts, model, agent: agentProp, defaultAgent = null, onAgentChange, part: partProp, defaultPart = "chat", onPartChange,
  onSend, onOpenFile, onPause, onResume, queue = NONE, onQueue, onRemoveNote, onRemovePart, onCompact, loading, error, onReload, className,
}: LiveSessionProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const { width } = useSize(root);
  const narrow = width > 0 && width < BESIDE;
  const [agent, setAgent] = useControllable<string | null>(agentProp, defaultAgent, onAgentChange);
  const [part, setPart] = useControllable<SessionPart>(partProp, defaultPart, onPartChange);
  const [picked, setPicked] = useState<string | null>(null);

  const over = isOver(run.status);
  const wall = useNow(!loading, over ? 30_000 : 1000, nowProp === undefined ? undefined : 0);
  const today = nowProp === undefined ? wall : run.startedAt + nowProp;
  const wait = !!loading && !run.agents.length;

  const agents = useMemo(() => run.agents.map((a, i): Agent => ({ ...a, color: a.color ?? agentColor(i) })), [run.agents]);
  const chosen = agents.find((a) => a.id === agent);
  const plan = useMemo(() => stepsProp ?? planOf(run.spans, run.startedAt), [stepsProp, run.spans, run.startedAt]);
  // A step for the person belongs to the agent that asks as well, or choosing that agent would hide what it waits for
  const asker = useMemo(() => new Map(run.spans.map((s) => [s.id, s.agentId])), [run.spans]);
  const steps = useMemo(() => {
    const name = (id?: string) => (id === YOU ? "You" : agents.find((a) => a.id === id)?.name);
    if (chosen) return plan.filter((s) => s.agentId === chosen.id || asker.get(s.id) === chosen.id);
    return plan.map((s) => (name(s.agentId) ? { ...s, title: `${name(s.agentId)}: ${s.title}` } : s));
  }, [plan, chosen, agents, asker]);
  const messages = useMemo(() => (run.messages ?? []).map((m): StreamMessage => ({ ...m, at: run.startedAt + m.at })), [run.messages, run.startedAt]);
  const own = chosen && contexts?.[chosen.id];
  const context = own ?? run.context;

  // Ages don't need seconds. With a rounded clock and handlers that stay the same, the conversation is only drawn again when it changes
  const send = useRef({ onSend, onOpenFile });
  send.current = { onSend, onOpenFile };
  const half = Math.floor(today / 30_000) * 30_000;
  const [sends, opens] = [!!onSend, !!onOpenFile];
  const chat = useMemo(() => (
    <CollaborationStream
      title="Conversation" agents={agents} messages={messages} now={half} loading={wait} agent={agent} onAgentChange={setAgent} selected={picked} onSelectedChange={setPicked}
      onSend={sends ? (r) => send.current.onSend!(r) : undefined} onOpenFile={opens ? (f, m) => send.current.onOpenFile!(f, m) : undefined}
    />
  ), [agents, messages, half, wait, agent, setAgent, picked, sends, opens]);

  function onKeyDown(e: KeyboardEvent) {
    // In the conversation Escape belongs to the draft and the picked message first, and comes out used if so
    if (e.key !== "Escape" || e.defaultPrevented || !agent || (e.target as Element).closest("input, textarea")) return;
    e.preventDefault();
    setAgent(null);
  }

  const status: SteerStatus = over ? "done" : run.status === "paused" ? "paused" : "running";
  const panel = (id: SessionPart, label: string) => ({ id: `${uid}-${id}`, role: narrow ? "tabpanel" : undefined, "aria-label": narrow ? label : undefined, "data-off": (narrow && part !== id) || undefined });
  return (
    <section ref={root} className={cx("ds-live", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined} data-narrow={narrow || undefined} data-old={(loading && !wait) || undefined} data-notes={onQueue ? "" : undefined} onKeyDown={onKeyDown}>
      <Style name="live-session">{css}</Style>
      <header>
        <h2 id={`${uid}-t`} title={run.title}>{run.title}</h2>
        {!wait && run.status !== "running" && <StatusTag status={run.status} />}
      </header>
      {error && <ChartError text={error} onRetry={onReload} />}
      {narrow && (
        <SegmentedControl
          kind="tabs" variant="underline" aria-label="Part" value={part} onChange={setPart}
          options={[{ value: "chat", label: "Conversation", controls: `${uid}-chat` }, { value: "plan", label: "Plan", controls: `${uid}-plan` }, { value: "context", label: "Context", controls: `${uid}-context` }]}
        />
      )}
      <ResizablePanelGroup className="ds-live__panes">
        <ResizablePanel defaultSize={62} minSize={42} maxSize={74} className="ds-live__chat" {...panel("chat", "Conversation")}>{chat}</ResizablePanel>
        <ResizableHandle aria-label="Resize the conversation" />
        <ResizablePanel defaultSize={38} minSize={26} className="ds-live__side" data-off={(narrow && part === "chat") || undefined}>
          <div {...panel("plan", "Plan")}>
            {chosen && !steps.length && !wait ? <Card><EmptyState bare icon={null} title={`Nothing for ${chosen.name}`} text="The plan has no step for this agent yet." /></Card> : (
              <AgentSteering
                title="Plan" agent={chosen} steps={steps} loading={wait} status={status} now={today} startedAt={wait ? undefined : run.startedAt} endedAt={run.endedAt} queue={queue}
                onQueue={onQueue ?? nothing} onRemove={onRemoveNote} onPause={onPause} onResume={onResume} placeholder="A note for the next step"
              />
            )}
          </div>
          <div {...panel("context", "Context")}>
            {context ? <ContextWindow key={own ? chosen!.id : ""} title={own ? `Context of ${chosen!.name}` : "Shared context"} context={context} model={own ? chosen!.model : model} onRemove={own ? undefined : onRemovePart} onCompact={own ? undefined : onCompact} /> : (
              <Card>{wait ? <Loading label="Loading the context" className="ds-live__wait"><Skeleton line="20px" width={96} height={10} /><Skeleton line="24px" width={150} height={16} /><Skeleton width="100%" height={64} radius={4} /></Loading> : <EmptyState bare icon={null} title="Context unknown" text="Nobody has said yet what the agents have in their window." />}</Card>
            )}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </section>
  );
}
const NONE: SteerNote[] = [];
const nothing = () => {};

const css = `
.ds-live { container-type: inline-size; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-live > header { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 28px; }
.ds-live h2 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-live > .ds-cherr { margin: 0; }
/* Fixed, so that the field to write in never moves away. 4px more than the cards, or their shadows and rings would be cut off */
.ds-live__panes.ds-live__panes { height: calc(var(--live-height, 640px) + 8px); margin: -4px; width: auto; }
.ds-live__panes > .ds-live__chat { padding: 4px 6px 4px 4px; overflow: clip; }
.ds-live__panes > .ds-live__side { display: flex; flex-direction: column; gap: 12px; padding: 4px 4px 4px 6px; scrollbar-width: thin; }
.ds-live__side > div { flex: none; min-width: 0; }
.ds-live__chat > .ds-stream { box-sizing: border-box; height: 100%; }
.ds-live__chat > .ds-stream > * { flex: none; }
.ds-live__chat > .ds-stream > .ds-stream__stage { flex: 1 1 0; }
.ds-live__chat > .ds-stream .ds-stream__view.ds-stream__view { height: 100%; max-height: none; }
/* Between two cards the gap is the handle. Its line shows when somebody reaches for it */
.ds-live__panes > .ui-rszc__handle:not(:hover, :focus-visible, [data-dragging]) { border-color: transparent; }
/* The page says once how the run is. The plan would repeat it, and call a failed one done */
.ds-live .ds-steer > header > [data-tone] { display: none; }
.ds-live:not([data-notes]) .ds-steer__write { display: none; }
.ds-live__wait { display: grid; gap: 12px; }
.ds-live__panes { transition: opacity var(--ds-dur-2) ease; }
.ds-live[data-old] .ds-live__panes { opacity: 0.5; }
/* A phone: the same elements, one at a time */
.ds-live[data-narrow] .ds-live__panes { display: block; height: auto; }
.ds-live[data-narrow] .ds-live__panes > .ui-rszc__handle { display: none; }
.ds-live[data-narrow] .ds-live__panes > .ui-rszc__panel { padding: 4px; overflow: visible; }
.ds-live[data-narrow] .ds-live__chat > .ds-stream { height: var(--live-phone-height, min(560px, 76svh)); }
.ds-live .ds-live__panes [data-off], .ds-live .ds-live__panes > [data-off] { display: none; }
`;
