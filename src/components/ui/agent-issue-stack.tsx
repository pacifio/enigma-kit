"use client";

import { ArrowLeft01Icon, ArrowRight01Icon, BookOpen01Icon, Bug01Icon, GitBranchIcon, GitMergeIcon, GitPullRequestIcon, Package01Icon, PauseIcon, PlayIcon, PlusSignSquareIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { AgentMark, Announce, cx, Deck, formatNumber, formatAgo, formatCount, plural, StatusTag, Style, useDeck, useNow, useAutoplay, AutoNext, type Agent, type RunStatus } from "@/kernel";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Issue Stack – what the agents found or are working on, one issue at a time, in a corner of a page.
 * Built for this kit from specs/components/agent-issue-stack.md. The stack itself is the kernel's Deck.
 *
 * It goes on by itself, and that is what was hard: it must never take away what somebody reads, and never push the page
 * below it around. So every card has the same height whatever is in it, the room for the cards behind is kept even
 * when there are none, and nothing moves under a pointer, with the focus inside, in a hidden tab or with reduced motion.
 */

/* ---------- Agent Issue Stack ---------- */

export type AgentIssue = {
  id: string;
  title: string;
  /** What happened and what the agent does about it. Two lines are shown */
  text?: string;
  kind?: "bug" | "feature" | "upgrade" | "docs";
  /** Where the work lives */
  ref?: { kind: "pr" | "merged" | "branch"; label: string };
  priority?: "urgent" | "high" | "medium" | "low";
  /** How many users it touches */
  users?: number;
  /** Lines added and removed */
  diff?: { add: number; del: number };
  /** Epoch ms when it was found */
  at?: number;
  /** Nobody is on it without one */
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** How the agent stands with it. Running if it is left out */
  status?: RunStatus;
};

export type AgentIssueStackProps = {
  /** In the order they come up, the most urgent first */
  issues: AgentIssue[];
  /** stack: the next two peek out behind. cycle: the one before and the one after are strips above and below */
  variant?: "stack" | "cycle";
  /** Goes on by itself. A pointer, the focus, a hidden tab and reduced motion stop it */
  autoPlay?: boolean;
  /** Ms in front, at least 2000 */
  interval?: number;
  /** Id of the issue in front. Leave it out and the stack keeps track itself */
  front?: string;
  /** Another issue came to the front, by itself or by hand */
  onFrontChange?: (id: string) => void;
  /** Makes the title a button */
  onOpen?: (issue: AgentIssue) => void;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const KIND = { bug: { icon: Bug01Icon, label: "Bug" }, feature: { icon: PlusSignSquareIcon, label: "Feature" }, upgrade: { icon: Package01Icon, label: "Upgrade" }, docs: { icon: BookOpen01Icon, label: "Docs" } } as const;
const REF = { pr: { icon: GitPullRequestIcon, label: "Pull request" }, merged: { icon: GitMergeIcon, label: "Merged pull request" }, branch: { icon: GitBranchIcon, label: "Branch" } } as const;
const LEVEL = { low: 1, medium: 2, high: 3, urgent: 3 } as const;

export type CyclePlace = { id: string; /** 0 is open, -1 the strip above, 1 the one below. 2 and -2 wait unseen behind those */ at: number };
/** Where each issue stands in the cycle. It goes round at the ends; with two there is only a strip below */
export function cyclePlaces(ids: readonly string[], front: number, forward = true): CyclePlace[] {
  const n = ids.length;
  return ids.flatMap((id, i) => {
    const after = (i - front + n) % n;
    if (after <= 1) return { id, at: after };
    if (after === n - 1) return { id, at: -1 };
    // Of four, one is two steps away on both sides. It waits where the last step came from
    if (after === 2 && (n !== 4 || !forward)) return { id, at: 2 };
    return after === n - 2 ? { id, at: -2 } : [];
  });
}

export function AgentIssueStack({ issues, variant = "stack", autoPlay = true, interval = 5000, front: frontProp, onFrontChange, onOpen, now: nowProp, loading, title = "Issues", className }: AgentIssueStackProps) {
  const now = useNow(issues.some((i) => i.at !== undefined), 30_000, nowProp);
  const ids = issues.map((i) => i.id);
  const deck = useDeck(ids);
  if (frontProp !== undefined && frontProp !== deck.front && ids.includes(frontProp)) deck.go(frontProp);
  const auto = useAutoplay(autoPlay && issues.length > 1);
  const [forward, setForward] = useState(true);
  const [said, setSaid] = useState("");

  // The focus was in the card that went, so it goes along to the title of the next one
  const heading = useRef<HTMLHeadingElement>(null);
  const follow = useRef(false);
  useLayoutEffect(() => {
    if (follow.current) heading.current?.focus();
    follow.current = false;
  });

  const n = issues.length;
  function go(to: number, byHand: boolean) {
    const place = ((to % n) + n) % n;
    if (n < 2 || place === deck.place) return;
    setForward(to > deck.place);
    if (frontProp === undefined) deck.go(ids[place]);
    onFrontChange?.(ids[place]);
    // By itself it is quiet: nobody asked
    if (byHand) setSaid(`${place + 1} of ${n}: ${issues[place].title}`);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const to: Record<string, number | undefined> = {
      ArrowRight: deck.place + rtl, ArrowLeft: deck.place - rtl, Home: 0, End: n - 1,
      ...(variant === "cycle" && { ArrowDown: deck.place + 1, ArrowUp: deck.place - 1 }),
    };
    const place = to[e.key];
    if (place === undefined || n < 2) return;
    e.preventDefault();
    follow.current = !(e.target as HTMLElement).closest("[data-pager]");
    go(place, true);
  }

  const face = (issue: AgentIssue, inFront: boolean) => <Issue issue={issue} now={now} place={ids.indexOf(issue.id)} of={n} heading={inFront ? heading : undefined} onOpen={onOpen} />;
  return (
    <section className={cx("ds-issues", className)} aria-label={title} aria-roledescription={n > 1 ? "carousel" : undefined} aria-busy={loading || undefined} onKeyDown={onKeyDown} {...auto.hold}>
      <Style name="agent-issue-stack">{css}</Style>
      <header className="ds-issues__head">
        <h3>{title}</h3>
        {n > 1 && (
          <div className="ds-issues__pager" data-pager="">
            {auto.moves && <IconButton size="sm" icon={auto.paused ? PlayIcon : PauseIcon} label={auto.paused ? "Go on by itself" : "Stand still"} onClick={auto.toggle} />}
            <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous issue" onClick={() => go(deck.place - 1, true)} />
            <span>{deck.place + 1} of {n}</span>
            <IconButton size="sm" icon={ArrowRight01Icon} label="Next issue" onClick={() => go(deck.place + 1, true)} />
          </div>
        )}
      </header>
      <div className="ds-issues__room" data-variant={variant}>
        {!n ? (
          loading ? <Outline /> : <p className="ds-issues__none">No issues yet. What your agents find or work on shows up here.</p>
        ) : variant === "cycle" ? (
          <Cycle issues={issues} front={deck.place} forward={forward} onGo={(i) => ((follow.current = true), go(i, true))}>{face}</Cycle>
        ) : (
          <Deck cards={issues} front={deck.front} label={`${plural(n, "issue")}, one at a time`}>{face}</Deck>
        )}
      </div>
      {deck.front !== null && <AutoNext on={auto.playing} id={deck.front} every={interval} onNext={() => go(deck.place + 1, false)} />}
      <Announce wait={300}>{said || plural(n, "issue")}</Announce>
    </section>
  );
}

/** One list of cards with a place each: the strip below opens into the card while the open one folds into the strip above */
function Cycle({ issues, front, forward, onGo, children }: { issues: AgentIssue[]; front: number; forward: boolean; onGo: (index: number) => void; children: (issue: AgentIssue, inFront: boolean) => React.ReactNode }) {
  const places = cyclePlaces(issues.map((i) => i.id), front, forward);
  const key = places.map((p) => `${p.id}:${p.at}`).join("\n");
  // Who comes from the other end, or from nowhere, fades in where it belongs instead of flying across the open card
  const [seen, setSeen] = useState({ key, places, jumped: [] as string[] });
  let { jumped } = seen;
  if (seen.key !== key) {
    const before = new Map(seen.places.map((p) => [p.id, p.at]));
    jumped = places.filter((p) => Math.abs((before.get(p.id) ?? 9) - p.at) > 1).map((p) => p.id);
    setSeen({ key, places, jumped });
  }
  const at = new Map(places.map((p) => [p.id, p.at]));
  return (
    <div className="ds-issues__cycle" role="group" aria-label={`${plural(issues.length, "issue")}, one at a time`} data-few={issues.length < 3 || undefined}>
      {issues.map((issue, i) => {
        const place = at.get(issue.id);
        if (place === undefined) return null;
        return (
          <div key={issue.id} className="ds-issues__card" data-at={place} data-jumped={jumped.includes(issue.id) || undefined} aria-hidden={place !== 0 || undefined}>
            <div inert={place !== 0}>{children(issue, place === 0)}</div>
            {/* For the pointer. Arrows and the two buttons above do the same, in an order that makes sense to read */}
            {Math.abs(place) === 1 && <button type="button" tabIndex={-1} className="ds-issues__strip" aria-label={`Show: ${issue.title}`} onClick={() => onGo(i)} />}
          </div>
        );
      })}
    </div>
  );
}

function Issue({ issue, now, place, of, heading, onOpen }: { issue: AgentIssue; now: number; place: number; of: number; heading?: Ref<HTMLHeadingElement>; onOpen?: (issue: AgentIssue) => void }) {
  const { title, text, kind = "bug", ref, priority = "medium", users, diff, at, agent } = issue;
  const status = issue.status ?? "running";
  return (
    <article className="ds-issue" aria-label={`${place + 1} of ${of}: ${title}`}>
      <div className="ds-issue__top">
        <span className="ds-issue__kind" role="img" aria-label={KIND[kind].label} title={KIND[kind].label}><HugeiconsIcon icon={KIND[kind].icon} size={16} strokeWidth={1.6} /></span>
        <h4 ref={heading} tabIndex={-1} title={title}>{onOpen ? <button type="button" onClick={() => onOpen(issue)}>{title}</button> : title}</h4>
        {/* On a strip this is all there is to see, so whoever is stuck shows here */}
        {agent && (status === "waiting" || status === "failed") ? <StatusTag status={status} /> : at !== undefined && <time dateTime={new Date(at).toISOString()} title="Found">{formatAgo(at, now)}</time>}
      </div>
      <p className="ds-issue__text" title={text}>{text}</p>
      <ul className="ds-issue__facts">
        <li data-urgent={priority === "urgent" || undefined}><Bars lit={LEVEL[priority]} />{priority[0].toUpperCase() + priority.slice(1)}{priority !== "urgent" && " priority"}</li>
        {users !== undefined && <li title={`${formatNumber(users)} users`}>{formatCount(users)} {users === 1 ? "user" : "users"}</li>}
        {diff && <li title={`${plural(diff.add, "line")} added, ${diff.del} removed`}>+{formatCount(diff.add)} −{formatCount(diff.del)}</li>}
      </ul>
      <div className="ds-issue__foot">
        {agent ? <><AgentMark id={agent.id} color={agent.color} working={status === "running"} /><span title={agent.name}>{agent.name}{SAYS[status]}</span></> : <span>Nobody is on it yet</span>}
        {ref && <span className="ds-issue__ref" title={`${REF[ref.kind].label} ${ref.label}`}><HugeiconsIcon icon={REF[ref.kind].icon} size={14} strokeWidth={1.6} aria-hidden="true" /><span>{ref.label}</span></span>}
      </div>
    </article>
  );
}
// The tag above says the two that are left out
const SAYS: Record<RunStatus, string> = { queued: " will take it", running: " is on it", waiting: "", paused: " is paused", done: " is done", failed: "", stopped: " was stopped", skipped: " left it out" };

const Bars = ({ lit }: { lit: number }) => <svg width={12} height={12} viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">{[0, 1, 2].map((i) => <rect key={i} x={1 + i * 3.8} y={7.5 - i * 3} width={2.6} height={3.5 + i * 3} rx={0.8} opacity={i < lit ? 1 : 0.25} />)}</svg>;

const Outline = () => (
  <Loading className="ds-issue ds-issues__outline" label="Loading issues">
    <div className="ds-issue__top"><Skeleton width={16} height={16} radius={4} /><div style={{ flex: 1 }}><Skeleton line width="56%" /></div></div>
    <div className="ds-issue__text"><Skeleton line width="92%" /><Skeleton line width="64%" /></div>
    <div className="ds-issue__facts"><Skeleton line={16} width={140} /></div>
    <div className="ds-issue__foot"><Skeleton width={16} height={16} radius={4} /><Skeleton line={16} width={96} /></div>
  </Loading>
);

const css = `
.ds-issues { container-type: inline-size; --card: 160px; --strip: 40px; --gap: 8px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-issues :is(h3, h4, p) { margin: 0; font-size: 13px; line-height: 20px; }
.ds-issues h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-issues__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 28px; padding: 0 12px 4px 16px; }
.ds-issues__pager { flex: none; display: flex; align-items: center; gap: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* As high as it ever gets, so nothing below it moves: two cards peek out by 8px each, or a strip on either side */
.ds-issues__room { display: grid; grid-template-columns: minmax(0, 1fr); align-content: end; height: calc(var(--card) + 16px); }
.ds-issues__room[data-variant="cycle"] { align-content: start; height: calc(var(--card) + 2 * (var(--strip) + var(--gap))); }
.ds-issues__none { display: grid; place-items: center; box-sizing: border-box; height: var(--card); padding: 16px 24px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; color: var(--ds-muted); text-align: center; text-wrap: balance; }
.ds-issues__outline { display: block; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); }

.ds-issue { box-sizing: border-box; height: var(--card); overflow: hidden; }
.ds-issue__top { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 16px; }
.ds-issue__top > * { flex: none; }
.ds-issue__kind { display: block; color: var(--ds-muted); }
.ds-issue__kind svg { display: block; }
.ds-issue h4 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-issue h4 button { all: unset; cursor: pointer; }
.ds-issue h4 button:hover { text-decoration: underline; text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
.ds-issue h4:focus-visible, .ds-issue h4:has(:focus-visible) { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-issue time { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-issue .ds-issue__text { box-sizing: border-box; height: 40px; margin: 0 16px; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-issue__facts { list-style: none; display: flex; gap: 14px; height: 16px; margin: 0; padding: 12px 16px; font-size: 12px; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-issue__facts li { display: flex; align-items: center; gap: 6px; }
.ds-issue__facts li svg { color: var(--ds-muted); }
.ds-issue__facts li[data-urgent] { color: var(--ds-danger); }
.ds-issue__facts li[data-urgent] svg { color: var(--ds-red); }
.ds-issue__foot { display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 40px; padding: 0 16px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.ds-issue__foot > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* The branch gives way before the agent does */
.ds-issue__foot > span:not(.ds-issue__ref) { flex: 0 1 auto; max-width: 60%; }
.ds-issue__ref { flex: 1 1 0; display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.ds-issue__ref > svg { flex: none; }
.ds-issue__ref > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

.ds-issues__cycle { position: relative; }
.ds-issues__card {
  --y: calc(var(--strip) + var(--gap)); position: absolute; inset-inline: 0; top: 0; height: var(--strip); overflow: hidden; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transform: translateY(var(--y));
  transition: transform var(--ds-dur-4) var(--ds-ease), height var(--ds-dur-4) var(--ds-ease), opacity var(--ds-dur-3) ease;
}
.ds-issues__card[data-at="0"] { height: var(--card); }
.ds-issues__card[data-at="-1"] { --y: 0px; }
.ds-issues__card[data-at="-2"] { --y: -8px; opacity: 0; pointer-events: none; }
.ds-issues__card[data-at="1"] { --y: calc(var(--strip) + var(--card) + 2 * var(--gap)); }
.ds-issues__card[data-at="2"] { --y: calc(var(--strip) + var(--card) + 2 * var(--gap) + 8px); opacity: 0; pointer-events: none; }
/* One or two: no strip above, so the open one stands at the top */
.ds-issues__cycle[data-few] > [data-at="0"] { --y: 0px; }
.ds-issues__cycle[data-few] > [data-at="1"] { --y: calc(var(--card) + var(--gap)); }
.ds-issues__card h4 { transition: color var(--ds-dur-3) ease; }
.ds-issues__card:not([data-at="0"]) h4 { color: var(--ds-muted); }
.ds-issues__card[data-jumped] { transition: none; }
.ds-issues__card[data-jumped]:is([data-at="1"], [data-at="-1"]) { animation: ds-issues-fade var(--ds-dur-4) ease; }
@keyframes ds-issues-fade { from { opacity: 0; } }
.ds-issues__strip { all: unset; position: absolute; inset: 0; cursor: pointer; }
.ds-issues__card:has(> .ds-issues__strip:hover) h4 { color: var(--ds-ink); }
.ds-issues__strip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-lg); }
@media (prefers-reduced-motion: reduce) { .ds-issues__card { transition: none; } .ds-issues__card[data-jumped][data-at] { animation: none; } }
`;
