"use client"; // check-ok: catalog – kernel? the page that Mission Timeline and Mission Control share

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type CSSProperties, type ReactNode } from "react";
import { agentColor, ChartError, cx, formatRough, isLive, needsYou, Style, useControllable, useNow, useRowActions, useSize, type Agent, type Approval, type Run, type RunStatus, type Span } from "@/kernel";
import { AgentFleet } from "@/components/ui/agent-fleet";
import { AgentInbox, type InboxTask, type InboxView } from "@/components/ui/agent-inbox";
import { AgentLanes } from "@/components/ui/agent-lanes";
import { AgentRecap, tasksOf } from "@/components/ui/agent-recap";
import { buildAgentTree } from "@/components/ui/agent-tree";
import { Button } from "@/components/ui/button-clean";
import { Card, CardHeader } from "@/components/ui/card-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";

/*
 * Mission Frame – all agents on one page: what happened on top, who does what in the middle, what needs you beside it.
 * Built for this kit from specs/blocks/mission-timeline.md and mission-control.md; the two differ in how they start.
 *
 * The parts come with their own ways to count: the tree counts agents, the lanes bars, the inbox tasks. So nobody gets
 * the run as it came in. `settleRun` first makes it say one thing (an agent asks one question at a time, a question is
 * a span that waits, an answer counts at once), and every part is a cut of that same result, made in the same render.
 */

export type MissionRun = Pick<Run, "startedAt" | "agents" | "spans"> & Partial<Pick<Run, "approvals" | "handoffs">>;
export type MissionView = "tree" | "clock";
/** The groups of the inbox. "finished" has the failed ones on top */
export type MissionFilter = InboxView;
export type MissionAnswer = { status: "approved" | "denied"; /** Ms since the run started */ at: number };

export type MissionFrameProps = {
  /** An agent without a parent leads a branch. Its job is its latest span of kind "agent"; what it asks is an approval, or a span that waits */
  run: MissionRun;
  /** Ms since the run started. Without it the page keeps one clock for all parts */
  now?: number;
  /** When the person last looked, epoch ms. The curve begins there. Left out: the start of the run */
  since?: number;
  /** How much time the clock shows, in ms. Left out: since the person looked, rounded up */
  span?: number;
  /** Who runs under whom, or who did what when */
  view?: MissionView;
  defaultView?: MissionView;
  onViewChange?: (view: MissionView) => void;
  filter?: MissionFilter;
  defaultFilter?: MissionFilter;
  onFilterChange?: (filter: MissionFilter) => void;
  /** The agent that is marked in all parts */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (agentId: string | null) => void;
  /** With the approval's id, or the span's for one that waits without an approval. Return a promise and all buttons for it wait; if it rejects, the reason is shown */
  onDecide?: (id: string, decision: "approved" | "denied") => unknown;
  /** Takes the answer back: the approval is pending again */
  onUndo?: (id: string) => unknown;
  /** Resolve it once `run` shows the agent at work again: a job that failed stays failed in all parts until then */
  onRetry?: (agentId: string) => unknown;
  title?: string;
  loading?: boolean;
  /** What couldn't be loaded, as a sentence. What is still known stays */
  error?: string;
  onReload?: () => void;
  className?: string;
};

const HAS: Record<MissionFilter, (s: RunStatus) => boolean> = {
  all: () => true,
  you: (s) => s === "waiting",
  working: (s) => s === "running" || s === "paused" || s === "queued",
  finished: (s) => s === "done" || s === "failed" || s === "stopped" || s === "skipped",
};
const FILTERS: [MissionFilter, string][] = [["all", "All"], ["you", "Needs you"], ["working", "Working"], ["finished", "Finished"]];
/** From this width on the inbox stands beside the rest. Below, inbox, tree and clock are tabs */
const BESIDE = 720;
/** Room the lanes keep right of now: 132px for labels and 16px to the edge */
const AFTER = 148;

/* ---------- One truth ---------- */

/** The run with approvals and spans that agree. `later` counts the questions an agent has after its first */
export function settleRun(run: MissionRun, answers: ReadonlyMap<string, MissionAnswer>, now: number): { run: MissionRun & { approvals: Approval[] }; later: Map<string, number> } {
  const given = run.approvals ?? [];
  const known = new Set(given.map((a) => a.spanId));
  const loose = given.filter((a) => a.status === "pending" && !a.spanId);
  // A step that waits and has no approval is a question as well
  const own = run.spans.filter((s) => s.status === "waiting" && !known.has(s.id) && !loose.some((a) => a.agentId === s.agentId))
    .map((s): Approval => ({ id: s.id, agentId: s.agentId, spanId: s.id, title: s.name, detail: s.detail, risk: "low", status: "pending", at: s.start }));
  const all = [...given, ...own].map((a): Approval => {
    const answer = a.status === "pending" ? answers.get(a.id) : undefined;
    return answer ? { ...a, status: answer.status, decidedAt: answer.at } : a;
  });

  const asks = new Map<string, Approval>();
  const later = new Map<string, number>();
  for (const a of needsYou({ ...run, id: "", title: "", status: "running", approvals: all })) {
    if (asks.has(a.agentId)) later.set(a.agentId, (later.get(a.agentId) ?? 0) + 1);
    else asks.set(a.agentId, a);
  }

  const shown = new Set<string>();
  const spans = run.spans.flatMap((s): Span[] => {
    if (s.status !== "waiting") return [s];
    const ask = asks.get(s.agentId);
    if (ask && (ask.spanId ? ask.spanId === s.id : !shown.has(ask.id))) {
      shown.add(ask.id);
      return [s];
    }
    if (s.kind === "agent") return [{ ...s, status: "running" }];
    const was = all.find((a) => a.spanId === s.id) ?? all.findLast((a) => !a.spanId && a.agentId === s.agentId);
    return !was || was.status === "pending" ? [] : [{ ...s, status: was.status === "approved" ? "done" : "stopped", end: Math.max(s.start, was.decidedAt ?? now) }];
  });
  for (const a of asks.values()) if (!shown.has(a.id)) spans.push({ id: a.id, agentId: a.agentId, kind: "human", name: a.title, detail: a.detail, status: "waiting", start: a.at });
  // The tree takes an agent's first job for its job, so the latest one goes first
  const rank = (s: Span) => (s.kind !== "agent" ? Infinity : s.end === undefined && s.status !== "queued" ? -1e15 - s.start : -s.start);
  const order = spans.map((s) => ({ s, r: rank(s) })).sort((a, b) => (a.r === b.r ? 0 : a.r - b.r)).map((x) => x.s);
  return {
    // Colors go by place, and places change with every filter
    run: { ...run, agents: run.agents.map((a, i) => ({ ...a, color: a.color ?? agentColor(i) })), spans: order, approvals: all.filter((a) => a.status !== "pending" || asks.get(a.agentId) === a) },
    later,
  };
}

type State = { agent: Agent; status: RunStatus; job?: Span; ask?: Approval; root: string };
/** Every agent with the state that the tree gives it, in reading order */
export function agentStates(run: MissionRun): Map<string, State> {
  const out = new Map<string, State>();
  const asks = new Map((run.approvals ?? []).filter((a) => a.status === "pending").map((a) => [a.agentId, a]));
  const walk = (nodes: ReturnType<typeof buildAgentTree>, root?: string) => nodes.forEach((n) => {
    out.set(n.agent.id, { agent: n.agent, status: n.status, job: run.spans.find((s) => s.agentId === n.agent.id && s.kind === "agent"), ask: asks.get(n.agent.id), root: root ?? n.agent.id });
    walk(n.kids, root ?? n.agent.id);
  });
  walk(buildAgentTree(run.agents, run.spans));
  return out;
}

/** The run of some of its agents. One whose parent isn't among them goes to the next one above that is, or stands alone */
export function onlyAgents<R extends MissionRun>(run: R, keep: ReadonlySet<string>): R {
  if (run.agents.every((a) => keep.has(a.id))) return run;
  const parent = new Map(run.agents.map((a) => [a.id, a.parentId]));
  const above = (id: string | undefined, seen = new Set<string>()): string | undefined => (!id || seen.has(id) ? undefined : keep.has(id) ? id : above(parent.get(id), seen.add(id)));
  const spans = run.spans.filter((s) => keep.has(s.agentId));
  return {
    ...run, spans, agents: run.agents.filter((a) => keep.has(a.id)).map((a) => ({ ...a, parentId: above(a.parentId) })),
    approvals: run.approvals?.filter((a) => keep.has(a.agentId)), handoffs: run.handoffs?.filter((h) => keep.has(h.from) && keep.has(h.to)),
  };
}

/** One row of the inbox per agent. Its id is the question's, or the job's: what a person did to a row must not stick to the next question, or to the next failure */
function rowOf(s: State, run: MissionRun, later: number): InboxTask {
  const last = s.ask ?? run.approvals?.findLast((a) => a.agentId === s.agent.id && a.status !== "pending" && a.at >= (s.job?.start ?? 0));
  const at = (ms: number | undefined) => (ms === undefined ? undefined : run.startedAt + ms);
  return {
    id: last?.id ?? (s.job ? (s.status === "failed" ? `${s.job.id}@${s.job.end}` : s.job.id) : s.agent.id), agent: s.agent, status: s.status, title: s.ask?.title ?? s.job?.name ?? s.agent.role ?? "No task yet",
    detail: [s.ask ? s.ask.detail : s.job?.detail ?? (typeof s.job?.output === "string" ? s.job.output : undefined), later > 0 && `${later} more after this one`].filter(Boolean).join(". ") || undefined,
    startedAt: at(s.ask?.at ?? s.job?.start), endedAt: at(s.job?.end), error: s.status === "failed" ? s.job?.error ?? run.spans.findLast((x) => x.agentId === s.agent.id && x.error)?.error : undefined,
  };
}

const [MIN, HOUR] = [60_000, 3_600_000];
/** A round length of time that has room for `ms` */
export const windowFor = (ms: number) => [5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 4 * HOUR, 8 * HOUR, 12 * HOUR].find((w) => w >= ms) ?? Math.ceil(ms / (24 * HOUR)) * 24 * HOUR;

/* ---------- The page ---------- */

export function MissionFrame({
  run: raw, now: nowProp, since: sinceProp, span: spanProp, view: viewProp, defaultView = "tree", onViewChange, filter: filterProp, defaultFilter = "all", onFilterChange,
  selected: selectedProp, defaultSelected = null, onSelectedChange, onDecide, onUndo, onRetry, title = "Agents", loading, error, onReload, className,
}: MissionFrameProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { width } = useSize(root);
  const narrow = width > 0 && width < BESIDE;
  const [view, setView] = useControllable(viewProp, defaultView, onViewChange);
  const [filter, setFilter] = useControllable(filterProp, defaultFilter, onFilterChange);
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const [inboxTab, setInboxTab] = useState(true);

  const wall = useNow(raw.agents.length > 0, raw.spans.some((s) => isLive(s.status)) ? 1000 : 30_000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - raw.startedAt;
  const today = raw.startedAt + now;

  /* ---- Answers count at once, in all parts, until the run says so itself ---- */
  const [answers, setAnswers] = useState<ReadonlyMap<string, MissionAnswer>>(() => new Map());
  const stale = [...answers.keys()].filter((id) => raw.approvals?.some((a) => a.id === id && a.status !== "pending"));
  if (stale.length) setAnswers(new Map([...answers].filter(([id]) => !stale.includes(id))));
  const sent = useRef(new Map<string, Promise<unknown>>());
  const clock = useRef(now);
  clock.current = now;
  /** The inbox, the tree and the lanes can all send the same answer. Whoever comes second waits for the first */
  function decide(ask: Approval, status: MissionAnswer["status"]): Promise<unknown> {
    const under = sent.current.get(ask.id);
    if (under) return under;
    const call = (async () => onDecide!(ask.id, status))().then(() => setAnswers((all) => new Map(all).set(ask.id, { status, at: clock.current }))).finally(() => sent.current.delete(ask.id));
    sent.current.set(ask.id, call);
    return call;
  }
  const undo = async (id: string) => {
    await onUndo!(id);
    setAnswers((all) => new Map([...all].filter(([x]) => x !== id)));
  };
  const cards = useRowActions();

  /* ---- One run, cut for every part ---- */
  // The time only fills in for an answer that came without one, so a new second is no reason to do it all again
  const settled = useMemo(() => settleRun(raw, answers, clock.current), [raw, answers]);
  const states = useMemo(() => agentStates(settled.run), [settled]);
  const count = (f: MissionFilter) => [...states.values()].filter((s) => HAS[f](s.status)).length;
  const inFilter = useMemo(() => new Set([...states.values()].filter((s) => HAS[filter](s.status)).map((s) => s.agent.id)), [states, filter]);
  const shown = useMemo(() => onlyAgents(settled.run, inFilter), [settled, inFilter]);
  const events = useMemo(() => tasksOf(shown), [shown]);
  // An answered row keeps its words and stays for Undo, also when its agent has left the filter. Another filter lets go of it
  const [acted, setActed] = useState<{ id: string; title: string; filter: MissionFilter }[]>([]);
  const rows = [...states.values()].flatMap((state) => {
    const task = rowOf(state, settled.run, settled.later.get(state.agent.id) ?? 0);
    const did = acted.findLast((a) => a.id === task.id);
    return inFilter.has(state.agent.id) || did?.filter === filter ? [{ state, task: did && state.status !== "waiting" ? { ...task, title: did.title } : task }] : [];
  });
  const stateOf = (task: InboxTask) => rows.find((r) => r.task.id === task.id)?.state;
  const askOf = (task: InboxTask) => stateOf(task)?.ask;
  const answer = onDecide && ((status: MissionAnswer["status"]) => (t: InboxTask) => decide(askOf(t)!, status).then(() => setActed((all) => [...all, { id: t.id, title: t.title, filter }])));

  /* ---- The open branch and the marked agent ---- */
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  // The one that needs somebody first, and settled then: a tree doesn't turn its pages by itself
  if (open === undefined && states.size) setOpen([...states.values()].find((s) => s.status === "waiting")?.root ?? [...states.values()][0].root);
  // A filter can take the leader away, and its people then stand on their own
  const lead = useMemo(() => {
    const here = agentStates(shown);
    return open && here.has(open) ? open : null;
  }, [shown, open]);
  // One that the filter leaves out isn't marked, or everything else would step back for nobody
  const picked = selected !== null && inFilter.has(selected) ? states.get(selected) : undefined;
  const pick = (id: string | null) => {
    setSelected(id);
    if (id && states.has(id)) setOpen(states.get(id)!.root);
  };
  const spanAgent = useMemo(() => new Map(settled.run.spans.map((s) => [s.id, s.agentId])), [settled]);
  /** The agent an element of one of the parts stands for */
  const agentAt = (el: HTMLElement): string | undefined => {
    if (el.dataset.bar !== undefined) return spanAgent.get(el.dataset.bar);
    if (el.closest("[data-part='inbox']")) return rows.find((r) => r.task.id === el.dataset.glide)?.state.agent.id;
    return el.dataset.node;
  };
  const PLACES = "[data-bar], [data-part='inbox'] [data-glide], .ds-node";
  useMark(root, PLACES, picked ? (el) => agentAt(el) === picked.agent.id : null, `${picked?.agent.id}|${rows.map((r) => r.task.id).join()}`);
  // The tree says itself what was clicked. The rows of the inbox and the bars of the lanes only open, so it is seen here
  function onPick(e: MouseEvent) {
    const button = (e.target as Element).closest<HTMLElement>("button[aria-expanded]:not(.ds-node)");
    const at = button?.closest<HTMLElement>(PLACES);
    const id = at && agentAt(at);
    // This runs before the button itself does: what is open now is about to close
    if (id) pick(button!.getAttribute("aria-expanded") === "true" ? null : id);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented || !selected) return;
    e.preventDefault();
    pick(null);
  }

  // What had the focus can leave with an answer or a filter. The focus then goes to the same agent, or to the title
  const held = useRef<{ el: Element; part: HTMLElement; agent?: string } | null>(null);
  useLayoutEffect(() => {
    const was = held.current;
    if (!was || (document.activeElement && document.activeElement !== document.body)) return;
    held.current = null;
    // Still there: then somebody clicked next to it, and that is where they want to be
    if (was.el.isConnected && !was.el.matches(":disabled") && !was.el.closest("[inert]")) return;
    const same = was.agent && [...was.part.querySelectorAll<HTMLElement>(PLACES)].find((el) => agentAt(el) === was.agent);
    const next = same || (was.part.matches("[data-part='inbox']") && was.part);
    (next ? (next.matches("button, [tabindex]") ? next : next.querySelector<HTMLElement>("button")) : null)?.focus();
    if (document.activeElement === document.body) heading.current?.focus();
  });

  /* ---- Time ---- */
  const looked = Math.min(sinceProp ?? raw.startedAt, today - 1);
  const span = spanProp ?? windowFor(today - looked);
  const from = view === "clock" ? today - span : looked;

  const empty = !raw.agents.length;
  const wait = !!loading && empty;
  const buttons = (agent: Agent) => {
    const ask = states.get(agent.id)?.ask;
    if (!ask || !onDecide) return null;
    const failed = cards.errors[ask.id];
    const send = (status: MissionAnswer["status"]) => cards.run(ask.id, status, () => decide(ask, status), { fallback: "Your answer didn't arrive. The agent still waits." });
    return (
      <>
        {(["approved", "denied"] as const).map((s) => <Button key={s} size="sm" variant="secondary" aria-label={`${s === "approved" ? "Approve" : "Reject"}: ${ask.title}`} loading={cards.busy[ask.id] === s} disabled={!!cards.busy[ask.id] && cards.busy[ask.id] !== s} onClick={() => send(s)}>{s === "approved" ? "Approve" : "Reject"}</Button>)}
        {failed && <p className="ds-mission__error" role="alert">{failed.text}</p>}
      </>
    );
  };
  const spanAsk = (s: Span) => settled.run.approvals.find((a) => a.status === "pending" && (a.spanId === s.id || a.id === s.id || (!a.spanId && a.agentId === s.agentId)))!;
  const approve = onDecide && ((s: Span) => decide(spanAsk(s), "approved"));
  const reject = onDecide && ((s: Span) => decide(spanAsk(s), "denied"));

  const inbox = (
    <div id={`${uid}-inbox`} data-part="inbox" className="ds-mission__side" role={narrow ? "tabpanel" : undefined} aria-label={narrow ? "Inbox" : undefined} hidden={narrow && !inboxTab}>
      {wait ? (
        <Card><Loading label="Loading what needs you" className="ds-mission__wait">{[150, 112, 172, 96].map((w) => <span key={w}><Skeleton width={16} height={16} radius={4} /><Skeleton line="20px" width={w} height={10} /></span>)}</Loading></Card>
      ) : (
        <AgentInbox
          title="Inbox" tasks={rows.map((r) => r.task)} view={filter} now={today}
          onApprove={answer?.("approved")} onReject={answer?.("denied")}
          onRetry={onRetry && (async (t) => { await onRetry(stateOf(t)!.agent.id); })} onUndo={onUndo && onDecide && ((t) => undo(t.id))}
        />
      )}
    </div>
  );
  const middle = view === "clock" ? (
    <AgentLanes run={shown} span={span} now={now} onApprove={approve} onReject={reject} loading={wait} />
  ) : (
    <AgentFleet run={shown} now={now} open={lead} onOpenChange={(id) => { setOpen(id); setSelected(id); }} onSelect={(id) => setSelected(id)} renderExtra={buttons} loading={wait} />
  );
  return (
    <section
      ref={root} className={cx("ds-mission", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined} data-view={view} data-narrow={narrow || undefined} data-picked={picked ? "" : undefined} data-old={(loading && !empty) || undefined} onKeyDown={onKeyDown}
      onClickCapture={onPick} onFocus={(e) => { const part = e.target.closest<HTMLElement>("[data-part]"); const at = e.target.closest<HTMLElement>(PLACES); held.current = part && { el: e.target, part, agent: at ? agentAt(at) : undefined }; }} onBlur={(e) => { if (e.relatedTarget) held.current = null; }}
    >
      <Style name="mission-frame">{css}</Style>
      <h2 ref={heading} tabIndex={-1} id={`${uid}-t`} title={title}>{title}</h2>
      {error && <ChartError text={error} onRetry={onReload} />}
      {empty && !wait ? !error && <EmptyState className="ds-mission__none" title="No agents yet" text="Each one you start shows up here, with what it does and what it needs from you." /> : (
        <>
          {narrow && (
            <SegmentedControl
              className="ds-mission__tabs" kind="tabs" variant="underline" aria-label="Part" value={inboxTab ? "inbox" : view} onChange={(v) => { setInboxTab(v === "inbox"); if (v !== "inbox") setView(v as MissionView); }}
              options={[{ value: "inbox", label: "Inbox", controls: `${uid}-inbox` }, { value: "tree", label: "Tree", controls: `${uid}-main` }, { value: "clock", label: "Clock", controls: `${uid}-main` }]}
            />
          )}
          {/* First for the keyboard, wherever it stands */}
          {inbox}
          <div className="ds-mission__tools">
            <SegmentedControl size="sm" aria-label="Show agents" value={filter} onChange={setFilter} options={FILTERS.map(([value, label]) => ({ value, label, count: wait || !count(value) ? undefined : count(value) }))} />
            {!narrow && <SegmentedControl size="sm" variant="tray" aria-label="Shown as" value={view} onChange={setView} options={[{ value: "tree", label: "Tree" }, { value: "clock", label: "Clock" }]} />}
          </div>
          <div id={`${uid}-main`} data-part="main" className="ds-mission__main" role={narrow ? "tabpanel" : undefined} aria-label={narrow ? (view === "clock" ? "Clock" : "Tree") : undefined} hidden={narrow && inboxTab}>
            <Moments events={events} from={from} until={today} loading={wait} label={view === "clock" ? "What happened in the last" : "Since you looked"} lit={picked?.agent.id} lanes={view === "clock"}>{middle}</Moments>
          </div>
        </>
      )}
    </section>
  );
}

const whenOf = (e: { at?: number; endedAt?: number }) => e.at ?? e.endedAt ?? 0;

/** The curve and what is under it, with one moment under the pointer. A part of its own, so that a pointer on its way draws only this again */
function Moments({ events, from, until, loading, label, lit, lanes, children }: { events: ReturnType<typeof tasksOf>; from: number; until: number; loading: boolean; label: string; lit?: string; lanes: boolean; children: ReactNode }) {
  const [cursor, setCursor] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Without a pointer the line stands where the marked agent was last heard of
  const mine = lit && cursor === null ? events.filter((e) => e.agent.id === lit && whenOf(e) >= from && whenOf(e) <= until) : [];
  const last = mine.find((e) => e.status === "waiting") ?? mine.reduce<(typeof mine)[number] | undefined>((a, b) => (a && whenOf(a) >= whenOf(b) ? a : b), undefined);
  const at = cursor ?? (last ? whenOf(last) : null);
  function onMove(e: PointerEvent) {
    const plot = root.current?.querySelector(".ds-recap__chart")?.getBoundingClientRect();
    if (!lanes || !plot?.width) return;
    const x = (e.clientX - plot.left) / plot.width;
    setCursor(x < 0 || x > 1 ? null : Math.round(from + x * (until - from)));
  }
  // The curve keeps an answered question where it was, and here nothing would say that it is answered
  const asked = events.filter((e) => e.status === "waiting").map((e) => e.id).join();
  return (
    <div ref={root} className="ds-mission__moments">
      {!events.length && !loading ? <Card><CardHeader title={`${label} ${formatRough(until - from)}`} description="Nothing has finished yet, and nobody has asked for anything." /></Card> : <AgentRecap key={asked} title={label} tasks={events} since={from} until={until} now={until} lanes={false} loading={loading} cursor={at} onCursorChange={setCursor} />}
      <div className="ds-mission__under" onPointerMove={onMove} onPointerLeave={() => lanes && setCursor(null)}>
        {children}
        {lanes && at !== null && <i className="ds-mission__moment" aria-hidden="true" style={{ "--at": (at - from) / (until - from) } as CSSProperties} />}
      </div>
    </div>
  );
}

/** Marks elements inside finished parts that have no word for "chosen" yet. kernel? Better: `selected` on the fleet, the lanes and the inbox */
function useMark(root: { current: HTMLElement | null }, places: string, isIt: ((el: HTMLElement) => boolean) | null, key: string) {
  const test = useRef(isIt);
  test.current = isIt;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mark = () => el.querySelectorAll<HTMLElement>(places).forEach((x) => x.toggleAttribute("data-lit", !!test.current?.(x)));
    mark();
    if (!test.current) return;
    const seen = new MutationObserver(mark);
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, [root, places, key, !isIt]);
}

const css = `
.ds-mission { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start; align-content: start; }
.ds-mission > h2 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 28px; font-weight: 500; border-radius: var(--ds-radius-sm); }
.ds-mission > h2:focus { outline: none; }
.ds-mission > h2:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mission > .ds-cherr { margin: 0; }
.ds-mission > [hidden] { display: none; }
.ds-mission[data-narrow] > :is(.ds-mission__side, .ds-mission__main) { order: 1; }
.ds-mission__tools { display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 28px; }
.ds-mission__tools > * { min-width: 0; }
.ds-mission__main { min-width: 0; }
.ds-mission__moments { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-mission__under { position: relative; min-width: 0; container-type: inline-size; }
.ds-mission:not([data-narrow]) { grid-template-columns: minmax(0, 1fr) clamp(300px, 34%, 380px); grid-template-areas: "title tools" "main inbox"; grid-template-rows: auto auto; }
.ds-mission:not([data-narrow]) > h2 { grid-row: 1; grid-column: 1; }
.ds-mission:not([data-narrow]) > .ds-mission__tools { grid-row: 1; grid-column: 1 / -1; justify-self: end; max-width: calc(100% - 140px); }
.ds-mission:not([data-narrow]) > .ds-cherr { grid-row: 2; grid-column: 1 / -1; }
.ds-mission:not([data-narrow]) > .ds-mission__none { grid-row: 3; grid-column: 1 / -1; }
.ds-mission:not([data-narrow]) > .ds-mission__main { grid-row: 3; grid-column: 1; }
.ds-mission:not([data-narrow]) > .ds-mission__side { grid-row: 3; grid-column: 2; }
.ds-mission:not([data-narrow]):not(:has(> .ds-cherr)) > :is(.ds-mission__main, .ds-mission__side, .ds-mission__none) { grid-row: 2; }
/* One filter for the page: the inbox has the same one, with the same words, and gives it up here */
.ds-mission .ds-inbox__views { display: none; }
.ds-mission .ds-inbox header { padding-block-end: 2px; }
/* On its tab the word is there already */
.ds-mission[data-narrow] .ds-inbox h3 { position: absolute; clip-path: inset(50%); }
.ds-mission[data-narrow] .ds-inbox header { min-height: 0; padding: 0 8px; }
.ds-mission[data-narrow] .ds-inbox header > button { margin-block-start: 6px; }
/* The inbox leaves room for 48px of time, and 12m 05s is longer */
.ds-mission .ds-inbox time { width: auto; min-width: 48px; white-space: nowrap; }
.ds-mission__wait { display: grid; gap: 16px; padding: 4px 0; }
.ds-mission__wait > span { display: flex; align-items: center; gap: 10px; }
.ds-mission__error { flex-basis: 100%; margin: 0; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-mission .ds-node__actions { flex-wrap: wrap; }
/* The curve stands exactly over the lanes: the same left edge, now at the same place, and one axis for both */
.ds-mission[data-view="clock"] .ds-recap__chart { height: 56px; margin-bottom: 14px; }
.ds-mission[data-view="clock"] .ds-recap__chart text { display: none; }
.ds-mission[data-view="clock"] .ds-recap__chart { margin-inline: max(150px, 34%) ${AFTER}px; }
.ds-mission__moment { --name: max(150px, 34%); position: absolute; z-index: 2; inset-block: 68px 0; inset-inline-start: calc(var(--name) + var(--at) * (100% - var(--name) - ${AFTER}px)); width: 1px; background: var(--ds-border-strong); pointer-events: none; }
@container (max-width: 520px) { .ds-mission[data-view="clock"] .ds-recap__chart { margin-inline-start: 16px; } .ds-mission__moment { --name: 16px; } }
/* The marked agent: a ring in the tree, a ground in the inbox, and on the clock the others step back */
.ds-mission .ds-node[data-lit] { box-shadow: var(--ds-shadow-card), 0 0 0 1.5px var(--ds-ink); }
.ds-mission .ds-inbox li[data-lit] > .ds-inbox__row { background: var(--ds-subtle-strong); }
.ds-mission .ds-time__bar { transition: opacity var(--ds-dur-2) ease; }
.ds-mission[data-picked] :is(.ds-time__bar:not([data-lit]), .ds-lanes__bars > svg) { opacity: 0.35; }
.ds-mission__main, .ds-mission__side { transition: opacity var(--ds-dur-2) ease; }
.ds-mission[data-old] :is(.ds-mission__main, .ds-mission__side) { opacity: 0.5; }
`;
