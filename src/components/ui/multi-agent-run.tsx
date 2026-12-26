"use client";

import { useRef, useState } from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { agentColor, AgentMark, Announce, Chevron, cx, Fold, formatClock, formatCost, formatCount, formatDuration, Hidden, isOver, nestSpans, plural, spanEnd, STATUS, StatusGlyph, StatusTag, Style, toggled, useAction, useFollow, useNow, useRoving, type Agent, type Run, type RunStatus, type SpanNode } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Multi-Agent Run – several leads work on one goal at once, each with its own agents on short lines below it.
 * Built for this kit from specs/components/multi-agent-run.md.
 *
 * Work only ever gets more, the card doesn't: whatever comes in, is asked or goes wrong finds its place inside the same
 * frame. The list follows its end while the reader is there. A group that is done folds to its result, but not under
 * a pointer. Stop names who would be cut off before it does anything, and the button that was pressed turns into
 * "Keep going", so a double click changes nothing.
 */

export type MultiAgentRunProps = {
  /** Leads are the agent spans without a parent, or the ones a single agent on top of everything has started */
  run: Pick<Run, "title" | "status" | "startedAt" | "endedAt" | "agents" | "spans">;
  /** Shows Stop. Return a promise and the button waits for it; if it rejects, the card says why */
  onStop?: () => void | Promise<unknown>;
  /** Shows "Run again" once the run is over */
  onRestart?: () => void | Promise<unknown>;
  /** What stopping does to the work in progress, if you know more than "it is lost" */
  stopNote?: string;
  /** Height of the list in px. The rest scrolls inside */
  height?: number;
  /** Epoch ms. Without it the card keeps its own clock while the run goes on */
  now?: number;
  loading?: boolean;
  className?: string;
};

export type RunGroup = { id: string; title: string; agent: Agent; status: RunStatus; result?: string; node: SpanNode; under: { node: SpanNode; agent: Agent; status: RunStatus }[] };

const isAgent = (n: SpanNode) => n.kind === "agent";
const below = (n: SpanNode): SpanNode[] => n.children.flatMap((c) => [c, ...below(c)]);

/**
 * How an agent stands. Its own word counts once it is over: a failed test it recovered from is not its result.
 * Until then a wait anywhere below it is its wait. In a run that was ended, nobody is at work any more
 */
function stand(n: SpanNode, run: RunStatus): RunStatus {
  if (isOver(n.status)) return n.status;
  if (isOver(run)) return n.status === "queued" ? "skipped" : "stopped";
  return below(n).some((c) => c.status === "waiting") ? "waiting" : n.status;
}

/** Leads in the order they started, each with every agent below it */
export function groupsOf(run: Pick<Run, "status" | "agents" | "spans">): RunGroup[] {
  const top = nestSpans(run.spans).roots.filter(isAgent);
  const started = top.length === 1 ? top[0].children.filter(isAgent) : [];
  const leads = started.some((n) => below(n).some(isAgent)) ? started : top;
  const agentOf = (id: string) => run.agents.find((a) => a.id === id) ?? { id, name: id };
  return leads.map((node) => ({
    id: node.id, title: node.name, agent: agentOf(node.agentId), status: stand(node, run.status), node,
    result: typeof node.output === "string" ? node.output : node.detail,
    under: below(node).filter(isAgent).map((n) => ({ node: n, agent: agentOf(n.agentId), status: stand(n, run.status) })),
  }));
}

/** Who is cut off, and what stays. Names two, counts the rest */
export function whatStops(groups: RunGroup[]): string {
  const names = [...new Set(groups.flatMap((g) => [g, ...g.under]).filter((x) => x.status === "running" || x.status === "waiting").map((x) => x.agent.name))];
  if (!names.length) return "Nobody is in the middle of something. What is finished stays.";
  const who = names.length < 3 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${plural(names.length - 2, "other")}`;
  return `${who} ${names.length === 1 ? "stops" : "stop"} in the middle of the work, and that part is lost. What is finished stays.`;
}

export function MultiAgentRun({ run, onStop, onRestart, stopNote, height = 336, now: nowProp, loading, className }: MultiAgentRunProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [turned, setTurned] = useState<string[]>([]);
  const [inside, setInside] = useState(false);
  const [asking, setAsking] = useState(false);
  const { busy, error, run: act, clearError } = useAction<"stop" | "restart">(root, heading);

  const over = isOver(run.status);
  const clock = useNow(nowProp === undefined && !over && run.status !== "queued" && !loading, 1000);
  const since = Math.max(0, (run.endedAt ?? nowProp ?? clock) - run.startedAt);
  const groups = groupsOf(run);
  const count = groups.reduce((n, g) => n + 1 + g.under.length, 0);
  const { following, unseen, jump } = useFollow(view, count);

  // A finished group folds by itself, but only while nobody points at the list or reads further up
  const folded = useRef(new Set<string>());
  if (following && !inside) for (const g of groups) if (g.status === "done") folded.current.add(g.id);
  const isOpen = (g: RunGroup) => folded.current.has(g.id) === turned.includes(g.id);

  // What was there when the card appeared stands still. Only what comes later moves in
  const first = useRef<Set<string> | null>(null);
  if (!first.current && !loading) first.current = new Set(run.spans.map((s) => s.id));
  const isNew = (id: string) => (first.current && !first.current.has(id)) || undefined;

  const folding = groups.filter((g) => g.under.length);
  const keys = useRoving(folding.length);
  const colorOf = (a: Agent) => a.color ?? agentColor(Math.max(0, run.agents.indexOf(a)));
  const took = (n: SpanNode, status: RunStatus) => (n.status === "queued" ? "" : formatDuration(spanEnd(n, since) - n.start, !isOver(status)));

  const priced = run.spans.filter((s) => Number.isFinite(s.cost));
  const tokens = run.spans.reduce((n, s) => n + (s.tokensIn ?? 0) + (s.tokensOut ?? 0), 0);
  const waiting = groups.filter((g) => g.status === "waiting").length;
  const ask = asking && !over && !!onStop;
  const note = stopNote ?? whatStops(groups);
  const strip = error ? error.text : ask ? note : "";
  const lastStrip = useRef("");
  if (strip) lastStrip.current = strip;
  return (
    <section
      ref={root} className={cx("ds-multi", className)} aria-label={run.title} aria-busy={loading || undefined}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !strip || busy) return;
        e.preventDefault();
        clearError();
        setAsking(false);
      }}
    >
      <Style name="multi-agent-run">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1} title={run.title}>{run.title}</h3>
        {!loading && <StatusTag status={run.status} />}
      </header>

      <div className="ds-multi__frame">
        <ScrollArea
          className="ds-multi__view" viewportRef={view} fade aria-label="Agents" style={{ height }} onPointerEnter={() => setInside(true)} onPointerLeave={(e) => setInside(e.currentTarget.contains(document.activeElement))}
          onFocus={() => setInside(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setInside(false)}
        >
          <ul className="ds-multi__leads">
            {loading && [152, 196, 120].map((w) => <li key={w} className="ds-multi__lead"><Skeleton width={16} height={16} radius={4} /><span className="ds-multi__text"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.7} height={8} /></span></li>)}
            {!loading && groups.map((g) => {
              const open = isOpen(g);
              const own = g.node.children.findLast((c) => !isAgent(c) && !isOver(c.status)) ?? g.node.children.findLast((c) => !isAgent(c));
              const asks = g.status === "waiting" ? below(g.node).find((c) => c.status === "waiting" && !isAgent(c))?.name : undefined;
              const failed = g.under.filter((u) => u.status === "failed").length;
              const line = asks ?? (g.status === "failed" ? (g.node.error ?? "Ended without saying why") : g.status === "done" ? (g.result ?? g.agent.name) : [g.agent.name, own?.name ?? g.node.detail].filter(Boolean).join(": "));
              const inner = (
                <>
                  <AgentMark id={g.agent.id} color={colorOf(g.agent)} working={g.status === "running"} />
                  <span className="ds-multi__text">
                    <span className="ds-multi__title" title={g.title}>{g.title}</span>
                    <span className="ds-multi__sub" title={line}>{line}</span>
                  </span>
                  {g.status === "running" ? <Hidden>{STATUS.running.label}</Hidden> : g.status === "done" ? (failed ? <Badge tone="danger">{`${failed} failed`}</Badge> : <span className="ds-multi__did">Done</span>) : <StatusTag status={g.status} />}
                  <time>{took(g.node, g.status)}</time>
                  <span className="ds-multi__end">{g.under.length > 0 && <Chevron open={open} />}</span>
                </>
              );
              return (
                <li key={g.id} data-new={isNew(g.id)}>
                  {g.under.length ? <button type="button" className="ds-multi__lead" aria-expanded={open} onClick={() => setTurned((ids) => toggled(ids, g.id))} {...keys.item(folding.indexOf(g))}>{inner}</button> : <div className="ds-multi__lead">{inner}</div>}
                  {g.under.length > 0 && (
                    <Fold open={open}>
                      <ul className="ds-multi__under">
                        {g.under.map(({ node, agent, status }) => {
                          const task = status === "failed" ? (node.error ?? node.name) : node.name;
                          return (
                            <li key={node.id} data-new={isNew(node.id)}>
                              <AgentMark id={agent.id} color={colorOf(agent)} working={status === "running"} />
                              <span className="ds-multi__name" title={agent.name}>{agent.name}</span>
                              <span className="ds-multi__task" title={task}>{task}</span>
                              <Hidden>{STATUS[status].label}</Hidden>
                              <time>{took(node, status)}</time>
                              <span className="ds-multi__end"><StatusGlyph status={status} /></span>
                            </li>
                          );
                        })}
                      </ul>
                    </Fold>
                  )}
                </li>
              );
            })}
          </ul>
          {!loading && !groups.length && <p className="ds-multi__empty">No agent has started yet. Each lead shows up here with the agents it hands work to.</p>}
        </ScrollArea>
        {!following && !strip && (
          <Button size="sm" variant="secondary" className="ds-multi__jump" onClick={() => { jump(); view.current?.focus(); }}>{unseen ? `Show ${plural(unseen, "new agent")}` : "Show the newest"}</Button>
        )}
        {/* Lies over the end of the list, so that a question or an error doesn't make the card taller */}
        <div className="ds-multi__strip" data-open={!!strip || undefined} inert={!strip}>
          <p data-wrong={error ? "" : undefined} role={error ? "alert" : undefined}>{strip || lastStrip.current}</p>
          {error && !ask && <IconButton size="sm" icon={Cancel01Icon} label="Close the message" onClick={() => { clearError(); heading.current?.focus(); }} />}
        </div>
      </div>

      <footer data-asking={ask || undefined}>
        <span className="ds-multi__numbers">
          {!loading && run.status !== "queued" && <span><Hidden>Time</Hidden>{formatClock(since)}</span>}
          {!loading && priced.length > 0 && <span><Hidden>Cost</Hidden>{formatCost(priced.reduce((n, s) => n + s.cost!, 0))}</span>}
          {!loading && tokens > 0 && <span>{`${formatCount(tokens)} tokens`}</span>}
        </span>
        {ask && <Button size="sm" variant="destructive" loading={busy === "stop"} onClick={() => act("stop", onStop, { done: () => setAsking(false), fallback: "It didn't stop. The agents are still at work." })}>Stop all</Button>}
        {!loading && onStop && !over && (
          <Button size="sm" variant="secondary" disabled={busy === "stop"} aria-expanded={ask} onClick={() => { clearError(); setAsking(!ask); }}>{ask ? "Keep going" : "Stop"}</Button>
        )}
        {!loading && onRestart && over && <Button size="sm" variant="secondary" loading={busy === "restart"} onClick={() => act("restart", onRestart, { fallback: "It didn't start. Nothing was changed." })}>Run again</Button>}
      </footer>
      <Announce>{ask ? note : `${run.title}: ${STATUS[run.status].label}${waiting ? `. ${plural(waiting, "group")} ${waiting === 1 ? "needs" : "need"} you` : ""}`}</Announce>
    </section>
  );
}

const css = `
.ds-multi { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-multi header { display: flex; align-items: center; gap: 10px; height: 40px; padding: 2px 16px 0; }
.ds-multi h3 { flex: 1; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: var(--ds-radius-sm); outline: none; }
.ds-multi h3:focus-visible { box-shadow: inset 0 0 0 2px var(--ds-focus); }
.ds-multi__frame { position: relative; overflow: hidden; }
.ds-multi ul { list-style: none; margin: 0; padding: 0; }
.ds-multi .ds-multi__leads { padding: 0 4px 4px; }
.ds-multi__lead { all: unset; position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-multi button.ds-multi__lead { cursor: pointer; }
.ds-multi button.ds-multi__lead:hover { background: var(--ds-subtle); }
.ds-multi button.ds-multi__lead:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-multi__text { flex: 1; min-width: 0; display: grid; }
.ds-multi__title, .ds-multi__sub, .ds-multi__name, .ds-multi__task { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-multi__sub, .ds-multi__did { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-multi time { flex: none; min-width: 48px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-multi__end { flex: none; display: grid; place-items: center; width: 16px; color: var(--ds-muted); }
/* The marks already show who is at work. A turning ring on every line would be one movement too many */
.ds-multi .ds-glyph[data-spin] { animation: none; }
.ds-multi__under { padding-bottom: 4px; }
.ds-multi__under > li { position: relative; display: flex; align-items: center; gap: 10px; height: 32px; padding-inline: 38px 12px; }
.ds-multi__name { flex: none; max-width: 40%; }
.ds-multi__task { flex: 1; min-width: 0; color: var(--ds-muted); }
/* From the lead's mark down, with a round corner to each of its agents */
.ds-multi__lead[aria-expanded="true"]::after, .ds-multi__under > li::before, .ds-multi__under > li:not(:last-child)::after { content: ""; position: absolute; inset-inline-start: 19.5px; border-inline-start: 1px solid var(--ds-wire); }
.ds-multi__lead[aria-expanded="true"]::after { top: 34px; bottom: 0; }
.ds-multi__under > li::before { top: 0; width: 12px; height: 16px; box-sizing: border-box; border-bottom: 1px solid var(--ds-wire); border-end-start-radius: 6px; }
.ds-multi__under > li:not(:last-child)::after { top: 0; bottom: 0; }
.ds-multi__empty { margin: 0; padding: 28px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-multi .ds-multi__jump { position: absolute; bottom: 8px; left: 50%; z-index: 1; transform: translateX(-50%); background: var(--ds-overlay); }
.ds-multi__strip { position: absolute; inset: auto 0 0; z-index: 2; background: var(--ds-surface); border-top: 0.5px solid var(--ds-border); opacity: 0; transform: translateY(8px); pointer-events: none; transition: opacity var(--ds-dur-2) ease, transform var(--ds-dur-3) var(--ds-ease); }
.ds-multi__strip[data-open] { opacity: 1; transform: none; pointer-events: auto; }
.ds-multi__strip > button { position: absolute; top: 8px; inset-inline-end: 12px; }
.ds-multi__strip p:not(:last-child) { padding-inline-end: 44px; }
.ds-multi__strip p { margin: 0; padding: 10px 16px; max-height: 120px; overflow-y: auto; overflow-wrap: anywhere; }
.ds-multi__strip p[data-wrong] { color: var(--ds-danger); }
.ds-multi footer { display: flex; align-items: center; gap: 6px; box-sizing: border-box; height: 41px; padding: 0 16px; border-top: 0.5px solid var(--ds-border); }
.ds-multi__numbers { flex: 1; min-width: 0; display: flex; gap: 12px; overflow: hidden; white-space: nowrap; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-multi li[data-new] { animation: ds-multi-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-multi-in { from { opacity: 0; transform: translateY(4px); } }
/* Narrow: the state moves in front of the second line, so the title keeps the room */
@container (max-width: 380px) {
  .ds-multi__leads > li > .ds-multi__lead { display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr) auto auto; grid-template-rows: 20px 18px; align-content: center; gap: 0; }
  .ds-multi__leads > li > .ds-multi__lead > .ds-multi__text { display: contents; }
  .ds-multi__leads > li > .ds-multi__lead > :first-child { grid-area: 1 / 1 / 3 / 2; align-self: center; }
  .ds-multi__title { grid-area: 1 / 3 / 2 / 5; }
  .ds-multi__sub { grid-area: 2 / 4 / 3 / 5; line-height: 18px; }
  .ds-multi__leads > li > .ds-multi__lead > .ds-multi__text + :not([style]) { grid-area: 2 / 3; line-height: 18px; margin-inline-end: 6px; }
  .ds-multi .ds-multi__did { margin-inline-end: 3px; }
  .ds-multi__did::after { content: ":"; }
  .ds-multi__lead > time { grid-area: 1 / 5 / 3 / 6; align-self: center; margin-inline-start: 8px; }
  .ds-multi__lead > .ds-multi__end { grid-area: 1 / 6 / 3 / 7; align-self: center; margin-inline-start: 10px; }
  .ds-multi time { min-width: 0; }
  .ds-multi footer[data-asking] .ds-multi__numbers > :not(:first-child) { display: none; }
}
@media (prefers-reduced-motion: reduce) { .ds-multi li[data-new] { animation: none; } .ds-multi__strip { transition: none; } }
`;
