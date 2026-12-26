"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, assignLanes, cx, Fold, formatDate, formatAgo, isLive, LANE, plural, Rail, RailDot, STATUS, StatusGlyph, StatusTag, Style, useAction, useFollow, useNow, type Agent, type LaneNode, type RailLink, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Activity Log – everything a run did, one sentence per step, to be read like a story.
 * Built for this kit from specs/components/agent-activity-log.md, on the family's Rail.
 *
 * A sub-agent's steps branch off onto a lane of their own and come back in where the main run takes them over. A lane
 * is kept until that very row, so a branch that starts right after can use it again without crossing it. The other
 * hard part is standing still: an answered question keeps its height, and nothing moves under a pointer or a reader.
 * What arrives is the one thing that moves: its line grows out of the step before, and its dot lands at the end of it.
 */

export type LogEntry = {
  id: string;
  /** Who did it: an id from `agents` */
  agentId: string;
  /** What happened, as the rest of a sentence that starts with the name: "searched the code for" */
  text: string;
  /** What it was done to: a file, a tool, a pull request. Ends the sentence as a chip, a link if there is an `href` */
  object?: { label: string; href?: string; /** 12px, before the label: a file, a product's logo */ icon?: ReactNode };
  /** A short fact after the chip: "+6 −9" */
  after?: string;
  /** What came out, as a badge at the end: "12 of 12 passed". Red on a failed entry, green on a finished one */
  result?: string;
  /** The chapter it belongs to: "Plan", "Build". A heading stands where it changes */
  group?: string;
  /** Somebody's own words, or the question in full. "@mara" stands out if that is one of `agents` */
  quote?: string;
  /** Left out: done. "waiting" is a question to a person */
  status?: RunStatus;
  /** What Approve does, if there is a better word: "Merge" */
  action?: string;
  /** What the person said. Set it together with the new status */
  answer?: "approved" | "denied";
  error?: string;
  /** Epoch ms */
  at?: number;
  /** The branch this belongs to. Left out: the main run. It starts from the main entry before its first one */
  thread?: string;
  /** On a main entry: the branches that come back in here. One that nobody takes over keeps its lane */
  merges?: string[];
};
export type LogAgent = Agent & {
  /** A person among the agents: all nine squares, in ink */
  person?: boolean;
};

export type AgentActivityLogProps = {
  /** In the order they happened. Add new ones at the end, change old ones by id */
  entries: LogEntry[];
  agents: LogAgent[];
  /** Of the run as a whole. Left out, it follows from the entries – but between two steps they can't know that it goes on */
  status?: RunStatus;
  /** Shows Approve and Decline on a question. Return a promise and the row waits for it; if it rejects, the reason is shown */
  onAnswer?: (entry: LogEntry, answer: "approved" | "denied") => void | Promise<unknown>;
  /** What the run is for, next to the title */
  task?: string;
  /** Px before the log scrolls */
  maxHeight?: number;
  /** Rows drawn at first, counted from the end. The ones before come with a button */
  limit?: number;
  /** What stands at the end of a row: the time of day, or how long ago it was */
  time?: "clock" | "ago";
  /** Epoch ms, for `time="ago"`. Without it the log keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const ROOT = "\0root";
/** A line and the entry it leads to. A branch comes back in two pieces: down to a joint above the row, then into the row */
type LogLink = RailLink & { entry: string; last?: boolean };

/**
 * A lane for every entry, and the lines between them. The main run is always lane 0. A branch holds its lane from the
 * entry it forks from up to the one that takes it over, or to the end while nobody has. `active` is every line that led
 * to where the run is now: all but the branches that failed and that nobody took over.
 */
export function logLanes(entries: LogEntry[]): { lane: Map<string, number>; lanes: number; links: LogLink[]; joins: Map<string, { id: string; lane: number }[]> } {
  // assignLanes lets a first child carry on in its parent's lane. An unseen step after each main entry makes sure
  // that this is the main run, also when a branch has the next row
  const nodes: LaneNode[] = [{ id: ROOT }, { id: `${ROOT}+`, parentId: ROOT }];
  const lines: (LogLink & { of?: string })[] = [];
  // A name can be used again after a merge. Each branch counts by itself, by its first entry
  const branch = new Map<string, string>();
  const joined: { entry: string; id: string }[] = [];
  const open = new Map<string, LogEntry>();
  let main: LogEntry | undefined;
  let tail = `${ROOT}+`;
  for (const e of entries) {
    if (e.thread === undefined) {
      for (const t of e.merges ?? []) {
        const last = open.get(t);
        if (!last) continue;
        const id = `\0${last.id}>${e.id}`;
        nodes.push({ id, parentId: last.id });
        lines.push({ from: last.id, to: id, entry: e.id }, { from: id, to: e.id, entry: e.id, last: true });
        joined.push({ entry: e.id, id });
        open.delete(t);
        branch.delete(t);
      }
      nodes.push({ id: e.id, parentId: tail }, { id: (tail = `\0${e.id}+`), parentId: e.id });
      if (main) lines.push({ from: main.id, to: e.id, entry: e.id });
      main = e;
    } else {
      const before = open.get(e.thread) ?? main;
      nodes.push({ id: e.id, parentId: before?.id ?? ROOT });
      if (!branch.has(e.thread)) branch.set(e.thread, e.id);
      if (before) lines.push({ from: before.id, to: e.id, entry: e.id, of: branch.get(e.thread) });
      open.set(e.thread, e);
    }
  }
  // Nothing comes back from a branch that failed. Every other one may still go on
  const dead = new Set<string>();
  for (const [t, last] of open) {
    if (last.status === "failed" || last.status === "stopped") dead.add(branch.get(t)!);
    else nodes.push({ id: `\0${last.id}…`, parentId: last.id });
  }
  nodes.push({ id: `${ROOT}…`, parentId: tail });
  const { lane } = assignLanes(nodes);
  const joins = new Map<string, { id: string; lane: number }[]>();
  for (const j of joined) joins.set(j.entry, [...(joins.get(j.entry) ?? []), { id: j.id, lane: lane.get(j.id)! }]);
  return {
    lane, joins,
    lanes: entries.reduce((m, e) => Math.max(m, lane.get(e.id)! + 1), 1),
    links: lines.map(({ of, ...line }) => ({ ...line, active: of === undefined || !dead.has(of) })),
  };
}

const operates = (el: EventTarget | null) => el instanceof Element && el.matches("button, a");

export function AgentActivityLog({ entries, agents, status, onAnswer, task, maxHeight = 420, limit = 200, time = "clock", now: nowProp, loading, title = "Activity", className }: AgentActivityLogProps) {
  const view = useRef<HTMLDivElement | null>(null);
  const now = useNow(time === "ago" && entries.length > 0, 30_000, nowProp);

  // What arrives while someone is about to press something waits behind a button, or it would push the target away
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const inside = pointed || focused;
  const known = useRef(new Set<string>());
  if (!inside) known.current = new Set(entries.map((e) => e.id));
  const arrived = inside ? entries.filter((e) => known.current.has(e.id)) : entries;
  const held = entries.length - arrived.length;
  const { following, unseen, jump } = useFollow(view, arrived.length);
  const fresh = held + unseen;

  // Only the end of a very long log is drawn. That window moves on while nobody reads
  const [extra, setExtra] = useState(0);
  const start = useRef(0);
  if (following) start.current = Math.max(0, arrived.length - limit);
  const from = arrived.length <= limit + 1 ? 0 : Math.max(0, start.current - extra);
  const shown = arrived.slice(from);
  const grown = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = view.current;
    if (grown.current === null || !el) return;
    // Rows came in above. The ones being read stay where they are
    el.scrollTop += el.scrollHeight - grown.current;
    grown.current = null;
    if (!el.contains(document.activeElement)) el.focus();
  });

  const { lane, lanes, links, joins } = useMemo(() => logLanes(entries), [entries]);

  // What was there when the log appeared stands still. Only what comes later moves in
  const first = useRef<Set<string> | null>(null);
  if (!first.current && !loading) first.current = new Set(entries.map((e) => e.id));

  const who = (id: string) => agents.find((a) => a.id === id);
  const say = (e: LogEntry) => [who(e.agentId)?.name ?? e.agentId, e.text, e.object?.label, e.after, e.result].filter(Boolean).join(" ");
  const asks = entries.filter((e) => e.status === "waiting");
  const state = status ?? (asks.length ? "waiting" : entries.some((e) => e.status === "running") ? "running" : entries.findLast((e) => e.thread === undefined)?.status === "failed" ? "failed" : "done");

  // While the run goes on, the way to where it is now is lit. Once it is over nothing is live, and the rail goes quiet
  const live = isLive(state);
  const came = (id: string) => !!first.current && !first.current.has(id);
  const rail = links.map((l): RailLink => ({ from: l.from, to: l.to, active: live && l.active, fresh: came(l.entry) && !l.last, late: came(l.entry) && l.last }));

  return (
    <section className={cx("ds-log", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-activity-log">{css}</Style>
      <header>
        <h3>{title}</h3>
        {task && <span className="ds-log__task" title={task}>{task}</span>}
        {entries.length > 0 && <StatusTag status={state} />}
      </header>
      <div className="ds-log__frame">
        <ScrollArea
          viewportRef={view} fade maxHeight={maxHeight} aria-label={`${title}, ${plural(entries.length, "entry", "entries")}`}
          onPointerEnter={(e) => e.pointerType !== "touch" && setPointed(true)} onPointerLeave={() => setPointed(false)}
          onFocus={(e) => setFocused(operates(e.target))} onBlur={() => setFocused(false)}
        >
          {loading && !entries.length ? (
            <Loading className="ds-log__wait" label="Loading the log">{[74, 52, 63].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
          ) : (
            <Rail links={rail} lanes={lanes}>
              {from > 0 && <button type="button" className="ds-log__rest" onClick={() => { grown.current = view.current?.scrollHeight ?? null; setExtra((n) => n + limit); }}>{from} earlier</button>}
              <ol>
                {shown.map((e, i) => (
                  <Entry
                    key={e.id} entry={e} agent={who(e.agentId)} color={agentColor(Math.max(0, agents.findIndex((a) => a.id === e.agentId)))} sentence={say(e)} lane={lane.get(e.id) ?? 0} joins={joins.get(e.id)}
                    isNew={came(e.id)} lit={live} chapter={e.group !== shown[i - 1]?.group ? e.group : undefined} agents={agents} now={time === "ago" ? now : undefined} onAnswer={onAnswer}
                  />
                ))}
              </ol>
              {!entries.length && <p className="ds-log__empty">Nothing yet. Every step shows up here as the agents work.</p>}
            </Rail>
          )}
        </ScrollArea>
        {(fresh > 0 || !following) && (
          <Button size="sm" variant="secondary" className="ds-log__jump" onClick={() => { known.current = new Set(entries.map((e) => e.id)); jump(); view.current?.focus(); }}>{fresh ? `Show ${fresh} new` : "Show the newest"}</Button>
        )}
      </div>
      <Announce>{asks.length ? `Needs you: ${say(asks[0])}${asks.length > 1 ? `, and ${asks.length - 1} more` : ""}` : entries.length ? `${title}: ${STATUS[state].label}` : ""}</Announce>
    </section>
  );
}

function Entry({ entry: e, agent, color, sentence, lane, joins, isNew, lit, chapter, agents, now, onAnswer }: { entry: LogEntry; agent?: LogAgent; color: string; sentence: string; lane: number; joins?: { id: string; lane: number }[]; isNew: boolean; lit: boolean; chapter?: string; agents: LogAgent[]; now?: number; onAnswer?: AgentActivityLogProps["onAnswer"] }) {
  const root = useRef<HTMLLIElement>(null);
  // The buttons give way to the answer, which takes over their focus
  const reply = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction<"approved" | "denied">(root, reply);
  const status = e.status ?? "done";
  // A result that comes to a row already there fades in. One that came with its row moves with it
  const had = useRef(!!e.result);
  const answer = (a: "approved" | "denied") => void run(a, () => onAnswer?.(e, a), { fallback: "Your answer didn't arrive. The agent is still waiting." });
  // Only what a browser may open. The rest came from a model and stays text
  const href = e.object?.href && /^(https?:\/\/|\/(?!\/)|#)/i.test(e.object.href) ? e.object.href : undefined;
  const chip = e.object && <>{e.object.icon && <span className="ds-log__icon" aria-hidden="true">{e.object.icon}</span>}{e.object.label}</>;
  return (
    <li ref={root} data-entry={e.id} data-status={status} data-new={isNew || undefined}>
      {chapter && <h4>{chapter}</h4>}
      <div className="ds-rail__item">
        {/* Where a branch leaves its lane to come back in, just above this row */}
        {joins?.map((j) => <i key={j.id} className="ds-log__join" data-node={j.id} style={{ insetInlineStart: 12 + j.lane * LANE }} />)}
        <RailDot id={e.id} lane={lane}>
          {status === "done" ? <i className="ds-log__dot" data-lit={lit || undefined} />
            : status === "running" ? <i className="ds-log__dot" data-working role="img" aria-label={STATUS.running.label} />
            : <StatusGlyph status={status} title={STATUS[status].label} />}
        </RailDot>
        <div className="ds-rail__row">
          <AgentMark id={e.agentId} color={agent?.color ?? color} person={agent?.person} working={status === "running"} />
          <p className="ds-log__line">
            <b>{agent?.name ?? e.agentId}</b> {e.text}
            {e.object && <> {href ? <a className="ds-log__chip" data-icon={!!e.object.icon || undefined} href={href} target="_blank" rel="noreferrer">{chip}</a> : <span className="ds-log__chip" data-icon={!!e.object.icon || undefined}>{chip}</span>}</>}
            {e.after && <span className="ds-log__after"> {e.after}</span>}
            {e.result && <> <Badge className="ds-log__result" data-new={!had.current || undefined} tone={status === "failed" ? "danger" : status === "done" ? "success" : "neutral"}>{e.result}</Badge></>}
          </p>
          {e.at !== undefined && <time data-clock={now === undefined || undefined} dateTime={new Date(e.at).toISOString()} title={formatDate(e.at, { dateStyle: "medium", timeStyle: "short" })}>{now === undefined ? formatDate(e.at, { hour: "numeric", minute: "2-digit" }) : formatAgo(e.at, now)}</time>}
        </div>
        {e.quote && <p className="ds-log__quote" dir="auto">{mentions(e.quote, agents)}</p>}
        {e.error && status === "failed" && <p className="ds-log__error">{e.error}</p>}
        {/* The same box before and after, so an answer moves no row */}
        {((status === "waiting" && onAnswer) || e.answer) && (
          <div className="ds-log__reply" ref={reply} tabIndex={-1}>
            {e.answer ? (e.answer === "approved" ? "Approved" : "Declined") : (
              <>
                <Button size="sm" loading={busy === "approved"} disabled={busy === "denied"} aria-label={`${e.action ?? "Approve"}: ${sentence}`} onClick={() => answer("approved")}>{e.action ?? "Approve"}</Button>
                <Button size="sm" variant="ghost" loading={busy === "denied"} disabled={busy === "approved"} aria-label={`Decline: ${sentence}`} onClick={() => answer("denied")}>Decline</Button>
              </>
            )}
          </div>
        )}
        <Fold open={!!error}>{error && <p className="ds-log__error" role="alert">{error.text}</p>}</Fold>
      </div>
    </li>
  );
}

/** "@mara" in somebody's words, if there is a Mara. Everything else stays as it was written */
function mentions(text: string, agents: LogAgent[]): ReactNode {
  const known = new Set(agents.flatMap((a) => [a.id.toLowerCase(), a.name.toLowerCase()]));
  return text.split(/((?<![\w.])@[\p{L}\d_-]+)/u).map((part, i) => (i % 2 && known.has(part.slice(1).toLowerCase()) ? <b key={i}>{part}</b> : part));
}

const css = `
.ds-log { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-log header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-log h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-log__task { flex: 1; min-width: 0; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-log header > .ui-bdgc { margin-inline-start: auto; }
.ds-log__frame { position: relative; overflow: hidden; border-radius: 0 0 var(--ds-radius-lg) var(--ds-radius-lg); }
.ds-log__line { flex: 1; min-width: 0; margin: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
/* Who and what in ink, so the eye can run down the names and the files */
.ds-log__line b { font-weight: 500; color: var(--ds-ink); }
.ds-log h4 { margin: 0; padding: 14px 8px 2px; padding-inline-start: var(--rail-text, 28px); font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-log li:first-child > h4 { padding-top: 6px; }
.ds-log .ds-rail__row { gap: 12px; }
/* The mark stands beside the sentence, so everything a step says has one left edge */
.ds-log .ds-rail__row > .ds-mark { margin-top: 2px; margin-inline-end: -6px; }
.ds-log time { flex: none; min-width: 28px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-log__chip { padding: 1px 6px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); color: var(--ds-ink); font-size: 12px; line-height: 16px; text-decoration: none; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
/* The icon stands in the padding, so a long name that wraps can't leave it behind */
.ds-log__chip[data-icon] { position: relative; padding-inline-start: 22px; }
.ds-log__icon { position: absolute; inset-inline-start: 6px; top: 3px; width: 12px; height: 12px; color: var(--ds-muted); }
.ds-log__icon > svg { display: block; width: 12px; height: 12px; }
.ds-log .ds-log__result { vertical-align: 1px; }
.ds-log__result[data-new] { animation: ds-log-in var(--ds-dur-4) var(--ds-ease); }
.ds-log a.ds-log__chip { box-shadow: inset 0 0 0 0.5px var(--ds-border-strong); }
.ds-log a.ds-log__chip:hover { text-decoration: underline; text-underline-offset: 3px; }
.ds-log a.ds-log__chip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-log__after { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* Done is the rule in a log, so it is only a stop on the line. What runs, waits or failed has its glyph */
.ds-log__dot { display: block; box-sizing: border-box; width: 6px; height: 6px; margin: 5px; border-radius: 50%; background: var(--ds-slate); }
.ds-log__dot[data-lit], .ds-log__dot[data-working] { background: var(--ds-accent); }
/* A ring around it: another shape, not only another color. What moves is the agent's mark */
.ds-log__dot[data-working] { box-shadow: 0 0 0 3px var(--ds-surface), 0 0 0 4.5px color-mix(in srgb, var(--ds-accent) 45%, var(--ds-surface)); }
.ds-log__join { position: absolute; top: -8px; width: 0; height: 0; }
.ds-log__quote, .ds-log__error { margin: 0 8px 8px; margin-inline-start: calc(var(--rail-text, 28px) + 22px); overflow-wrap: anywhere; }
.ds-log__quote { width: fit-content; max-width: 56ch; padding: 6px 10px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-log__quote b { font-weight: 500; }
.ds-log__error { margin-top: -4px; color: var(--ds-danger); }
.ds-log__reply { box-sizing: border-box; display: flex; align-items: center; gap: 6px; width: fit-content; height: 36px; margin-inline-start: calc(var(--rail-text, 28px) + 22px); padding-bottom: 8px; color: var(--ds-muted); outline: none; }
.ds-log__reply:focus-visible { border-radius: var(--ds-radius-sm); box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-log__reply + .ds-fold .ds-log__error { margin-top: 0; }
.ds-log li[data-new] { animation: ds-log-in var(--ds-dur-4) var(--ds-ease); }
/* The dot lands when its line gets there */
.ds-log li[data-new] .ds-rail__dot { animation: ds-log-land var(--ds-dur-3) var(--ds-ease) var(--ds-dur-4) backwards; }
@keyframes ds-log-land { from { opacity: 0; transform: scale(0.4); } }
@keyframes ds-log-in { from { opacity: 0; transform: translateY(4px); } }
.ds-log .ds-log__jump { position: absolute; bottom: 8px; left: 50%; z-index: 2; transform: translateX(-50%); background: var(--ds-overlay); }
.ds-log__rest { all: unset; box-sizing: border-box; display: block; margin-block: 1px; margin-inline-start: calc(var(--rail-text, 28px) - 4px); padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-log__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-log__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-log__empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--ds-muted); }
.ds-log__wait { display: block; margin: 6px 12px; }
.ds-log__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
@container (max-width: 440px) {
  .ds-log__task { display: none; }
  /* A time of day goes under the sentence, which needs the width. "3h" fits beside it */
  .ds-log .ds-rail__row:has(> time[data-clock]) { flex-wrap: wrap; row-gap: 0; }
  .ds-log time[data-clock] { flex-basis: 100%; padding-inline-start: 22px; text-align: start; font-size: 12px; line-height: 16px; }
}
@media (prefers-reduced-motion: reduce) { .ds-log li[data-new], .ds-log li[data-new] .ds-rail__dot, .ds-log__result[data-new] { animation: none; } }
`;
