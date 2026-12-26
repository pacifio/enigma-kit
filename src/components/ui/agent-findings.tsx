"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { agentColor, AgentMark, Announce, cx, formatAgo, Hidden, isLive, isOver, plural, StatusTag, Style, useControllable, useGlide, useNow, useRoving, type Agent, type RunStatus } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Findings – several agents check something at once, and what they find runs into one short feed.
 * Built for this kit from specs/components/agent-findings.md.
 *
 * The hard part is a feed that is always getting longer in a card that isn't. It grows until its rows are full and
 * keeps that height from then on, also when one agent's findings are looked at alone. New findings go on top, except
 * while someone is in the feed: then they wait behind a button, so nobody opens the wrong one.
 */

export type Severity = "critical" | "warning" | "note";

export type FindingAgent = Agent & {
  /** Left out, it runs until `done` reaches `total` */
  status?: RunStatus;
  /** What it does right now: "Reading the refund path" */
  step?: string;
  /** Checks done, of how many */
  done?: number;
  total?: number;
  error?: string;
};

export type Finding = {
  id: string;
  agentId: string;
  /** What is wrong, in one sentence without a full stop */
  title: string;
  severity: Severity;
  /** Where: "src/cart/total.ts:88" */
  location?: string;
  /** Epoch ms */
  at: number;
};

export type AgentFindingsProps = {
  /** Shown in this order; it never changes by itself */
  agents: FindingAgent[];
  /** All of them, in any order. The newest is shown first */
  findings: Finding[];
  /** The agent whose findings are shown alone, or null for all */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (agentId: string | null) => void;
  /** Makes the findings buttons */
  onOpen?: (finding: Finding) => void;
  /** Findings the feed has room for. More scroll inside */
  rows?: number;
  /** Agents before "Show more" */
  limit?: number;
  /** Epoch ms. Without it the card keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const SEVERITY: Record<Severity, { label: string; tone: BadgeTone }> = {
  critical: { label: "Critical", tone: "danger" },
  warning: { label: "Warning", tone: "warning" },
  note: { label: "Note", tone: "neutral" },
};
/** A feed is read from the top. Nobody scrolls to the 200th row, and drawing it costs everyone */
const MOST = 100;

export const checkStatus = (a: FindingAgent): RunStatus => a.status ?? (a.total && (a.done ?? 0) >= a.total ? "done" : "running");

/** The newest on top. Of two in the same moment, the one that was reported last */
export function newestFirst(findings: Finding[]): Finding[] {
  return findings.map((f, i) => [f, i] as const).sort(([a, i], [b, j]) => b.at - a.at || j - i).map(([f]) => f);
}

/** What an agent's row says. One that is done and found nothing says that, or its silence would read as "still at it" */
export function rowText(a: FindingAgent, found: number): string {
  const status = checkStatus(a);
  if (status === "failed") return a.error ?? "Ended without saying why";
  if (status !== "done") return a.step ?? (status === "running" ? "Checking" : (a.role ?? ""));
  return `${found ? plural(found, "finding") : "Found nothing"}${a.total ? ` in ${plural(a.total, "check")}` : ""}`;
}

export function AgentFindings({ agents, findings, selected: selectedProp, defaultSelected = null, onSelectedChange, onOpen, rows = 4, limit = 6, now: nowProp, loading, title = "Checks", className }: AgentFindingsProps) {
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const [more, setMore] = useState(false);
  const [inside, setInside] = useState(false);
  const [, redraw] = useState(0);
  const feed = useRef<HTMLUListElement>(null);
  const label = useRef<HTMLHeadingElement>(null);
  const clock = useNow(nowProp === undefined && findings.length > 0, 30_000);
  const now = nowProp ?? clock;

  const only = agents.find((a) => a.id === selected);
  const mine = (f: Finding) => !only || f.agentId === only.id;

  // Findings that have been let into the feed. `fresh` are the ones of the last batch: only those come in with a movement
  const known = useRef<Set<string> | null>(null);
  const fresh = useRef(new Set<string>());
  const letIn = () => {
    const before = known.current;
    const added = before ? findings.filter((f) => !before.has(f.id)).map((f) => f.id) : [];
    if (before && !added.length) return;
    known.current = new Set(findings.map((f) => f.id));
    fresh.current = new Set(added);
  };
  if (!loading && (!inside || !known.current)) letIn();
  const held = findings.filter((f) => mine(f) && known.current && !known.current.has(f.id)).length;
  const all = newestFirst(findings.filter((f) => mine(f) && known.current?.has(f.id)));
  const shown = all.slice(0, MOST);

  // It only ever grows, and only until the rows are full
  const slots = useRef(1);
  if (!loading) slots.current = Math.min(Math.max(1, rows), Math.max(slots.current, known.current?.size ?? 0));

  const visible = more ? agents : agents.slice(0, limit);
  const hidden = agents.slice(visible.length);
  const hiddenFailed = hidden.filter((a) => checkStatus(a) === "failed").length;
  const agentKeys = useRoving(visible.length);
  const feedKeys = useRoving(shown.length);
  useGlide(feed);

  // The button that was just pressed is gone. The focus goes to what it brought
  const goTo = useRef<"feed" | "agent" | null>(null);
  useLayoutEffect(() => {
    if (goTo.current === "agent") agentKeys.focus(limit);
    else if (goTo.current === "feed") (onOpen && shown.length ? () => feedKeys.focus(0) : () => label.current?.focus())();
    goTo.current = null;
  });

  const isolate = (id: string | null) => {
    fresh.current = new Set();
    setSelected(id);
  };
  const statuses = agents.map(checkStatus);
  const working = statuses.some((s) => isLive(s) || s === "queued" || s === "paused");
  const newest = newestFirst(findings)[0];
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const nothing = only
    ? isOver(checkStatus(only)) ? `${only.name} is done and reported nothing.` : `Nothing from ${only.name} so far.`
    : working ? "Nothing found so far. Findings show up here as soon as an agent reports one." : "The agents are done. Nothing was found.";
  return (
    <section className={cx("ds-find", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-findings">{css}</Style>
      <header><h3>{title}</h3></header>
      <ul className="ds-find__agents" aria-label="Agents">
        {loading && !agents.length && [88, 124, 72].map((w) => <li key={w} className="ds-find__agent"><Skeleton width={16} height={16} radius={4} /><Skeleton line="20px" width={w} height={10} /></li>)}
        {visible.map((a, i) => {
          const status = checkStatus(a);
          const count = findings.filter((f) => f.agentId === a.id).length;
          const text = rowText(a, count);
          const share = a.total ? Math.min(1, (a.done ?? 0) / a.total) : undefined;
          return (
            <li key={a.id}>
              <button type="button" className="ds-find__agent" aria-pressed={only?.id === a.id} onClick={() => isolate(only?.id === a.id ? null : a.id)} {...agentKeys.item(i)}>
                <AgentMark id={a.id} color={a.color ?? agentColor(agents.indexOf(a))} working={status === "running"} />
                <span className="ds-find__name" title={a.name}>{a.name}</span>
                <span className="ds-find__step" title={text}>{text}</span>
                {status === "running" && share !== undefined && <span className="ds-find__bar" aria-hidden="true"><i style={{ transform: `scaleX(${share})` }} /></span>}
                {status !== "running" && status !== "done" && <StatusTag status={status} />}
                {status === "done" ? <span className="ds-find__done">Done</span> : a.total ? <span className="ds-find__count"><span aria-hidden="true">{a.done ?? 0}/{a.total}</span><Hidden>{`${a.done ?? 0} of ${plural(a.total, "check")}`}</Hidden></span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {!loading && !agents.length && <p className="ds-find__none">No agent is checking anything yet. Each one gets a row here, and what they find is listed below.</p>}
      {hidden.length > 0 && <div className="ds-find__rest"><Button size="sm" variant="ghost" onClick={() => { goTo.current = "agent"; setMore(true); }}>{`Show ${hidden.length} more${hiddenFailed ? `, ${hiddenFailed} failed` : ""}`}</Button></div>}

      {(loading || agents.length > 0 || findings.length > 0) && <div
        className="ds-find__feed" onPointerEnter={() => setInside(true)} onPointerLeave={(e) => setInside(e.currentTarget.contains(document.activeElement))}
        onFocus={() => setInside(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setInside(false)}
      >
        <div className="ds-find__top">
          <h4 ref={label} tabIndex={-1}>{only ? `Findings of ${only.name}` : "Findings"}{all.length > slots.current && <span>{all.length}</span>}</h4>
          {held > 0 && <Button size="sm" variant="ghost" onClick={() => { letIn(); goTo.current = "feed"; redraw((n) => n + 1); }}>{`Show ${held} new`}</Button>}
          {only && <Button size="sm" variant="ghost" onClick={() => { goTo.current = "feed"; isolate(null); }}>Show all agents</Button>}
        </div>
        <ScrollArea className="ds-find__list" aria-label="Findings" style={{ height: (loading ? Math.min(2, rows) : slots.current) * 48 + 4 }}>
          <ul ref={feed}>
            {loading && [196, 148].map((w) => <li key={w} className="ds-find__row"><Skeleton width={16} height={16} radius={4} /><span className="ds-find__text"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.6} height={8} /></span></li>)}
            {!loading && shown.map((f, i) => {
              const agent = agents.find((a) => a.id === f.agentId);
              const where = [nameOf(f.agentId), f.location].filter(Boolean).join(": ");
              const inner = (
                <>
                  <AgentMark id={f.agentId} color={agent?.color ?? (agent ? agentColor(agents.indexOf(agent)) : "var(--ds-muted)")} />
                  <span className="ds-find__text">
                    <span className="ds-find__title" title={f.title}>{f.title}</span>
                    <span className="ds-find__sub" title={where}>{where}</span>
                  </span>
                  <Badge tone={SEVERITY[f.severity].tone}>{SEVERITY[f.severity].label}</Badge>
                  <time>{formatAgo(f.at, now)}</time>
                </>
              );
              return (
                <li key={f.id} data-glide={f.id}>
                  <div className="ds-find__in" data-new={fresh.current.has(f.id) || undefined}>
                    {onOpen ? <button type="button" className="ds-find__row" onClick={() => onOpen(f)} {...feedKeys.item(i)}>{inner}</button> : <div className="ds-find__row">{inner}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
          {!loading && all.length > shown.length && <p className="ds-find__none">{`The newest ${MOST} are shown. ${plural(all.length - shown.length, "older one is", "older ones are")} left out.`}</p>}
          {!loading && !shown.length && <p className="ds-find__none">{nothing}</p>}
        </ScrollArea>
      </div>}
      {loading && <Hidden>Loading the checks</Hidden>}
      <Announce>{[!working && agents.length > 0 && "The agents are done", findings.length ? plural(findings.length, "finding") : "Nothing found so far", newest && `Newest: ${SEVERITY[newest.severity].label}, ${newest.title}`].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

const css = `
.ds-find { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-find header { display: flex; align-items: center; height: 40px; padding: 2px 16px 0; }
.ds-find h3, .ds-find h4 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-find ul { position: relative; list-style: none; margin: 0; padding: 0 4px 4px; }
.ds-find__agent { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-find button.ds-find__agent { cursor: pointer; }
.ds-find button.ds-find__agent:hover, .ds-find button.ds-find__row:hover { background: var(--ds-subtle); }
.ds-find button.ds-find__agent[aria-pressed="true"] { background: var(--ds-subtle-strong); }
.ds-find button.ds-find__agent:focus-visible, .ds-find button.ds-find__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-find__name, .ds-find__step, .ds-find__title, .ds-find__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-find__name { flex: none; max-width: 40%; }
.ds-find__step { flex: 1; min-width: 0; color: var(--ds-muted); }
.ds-find__bar { flex: none; width: 56px; height: 4px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-find__bar i { display: block; height: 100%; border-radius: 2px; background: var(--ds-accent); transform-origin: left; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-find:dir(rtl) .ds-find__bar i { transform-origin: right; }
.ds-find__count, .ds-find__done { position: relative; flex: none; min-width: 40px; text-align: end; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-find__rest { padding: 0 8px 8px; }
.ds-find__feed { border-top: 0.5px solid var(--ds-border); }
.ds-find__top { display: flex; align-items: center; gap: 4px; height: 36px; padding: 2px 8px 0 16px; }
.ds-find h4 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: var(--ds-radius-sm); outline: none; }
.ds-find h4:focus-visible { box-shadow: inset 0 0 0 2px var(--ds-focus); }
.ds-find h4 span { margin-inline-start: 6px; font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-find__list { transition: height var(--ds-dur-4) var(--ds-ease); }
.ds-find__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-find button.ds-find__row { cursor: pointer; }
.ds-find__text { flex: 1; min-width: 0; display: grid; }
.ds-find__sub { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-find time { flex: none; width: 32px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-find__none { margin: 0; padding: 4px 16px 12px; color: var(--ds-muted); }
.ds-find__in[data-new] { animation: ds-find-in var(--ds-dur-5) var(--ds-ease); }
@keyframes ds-find-in { from { opacity: 0; transform: translateY(-8px); } }
/* Narrow: the severity moves in front of the second line, so the title keeps the room */
@container (max-width: 380px) {
  .ds-find__bar { width: 40px; }
  .ds-find__count { position: absolute; width: 1px; height: 1px; min-width: 0; overflow: hidden; clip-path: inset(50%); }
  .ds-find__in > .ds-find__row { display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr) auto; grid-template-rows: 20px 18px; align-content: center; gap: 0; }
  .ds-find__in .ds-find__text { display: contents; }
  .ds-find__in > .ds-find__row > :first-child { grid-area: 1 / 1 / 3 / 2; align-self: center; }
  .ds-find__title { grid-area: 1 / 3 / 2 / 6; }
  .ds-find__sub { grid-area: 2 / 4; line-height: 18px; }
  .ds-find__in .ds-find__text + * { grid-area: 2 / 3; margin-inline-end: 6px; }
  .ds-find time { grid-area: 2 / 5; width: auto; margin-inline-start: 8px; font-size: 12px; line-height: 18px; }
}
@media (prefers-reduced-motion: reduce) { .ds-find__in[data-new] { animation: none; } .ds-find__list, .ds-find__bar i { transition: none; } }
`;
