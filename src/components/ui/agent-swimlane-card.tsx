"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { agentColor, AgentMark, Announce, axisSpan, Chevron, cx, fits, Fold, formatClock, formatDuration, Hidden, isLive, isOver, lanePlaces, packRows, pickLanes, plural, STATUS, StatusTag, stretch, Style, TimeBar, TimeCard, TimeLanes, TimeMore, TimeNow, TimeTicks, timeTicks, useControllable, useNow, useReducedMotion, useRoving, useSize, TimeWires, type Agent, type Run, type RunStatus, type Span, type TimeLane, type TimeLink } from "@/kernel";
import { handoffEnds } from "./agent-lanes";
import { DropdownMenu, type DropdownMenuItem } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Swimlane Card – a task that agents pass between them, as two lines that open into its lanes.
 * Built for this kit from specs/components/agent-swimlane-card.md, on the lanes and handoffs of agent-lanes.
 *
 * A pixel is always the same stretch of time, so no bar ever shrinks. What doesn't fit is reached by scrolling: a real
 * scroll box, which follows now by itself until someone looks back, and which touch, wheel and focus know how to use.
 * The first two lines are the same folded and open. The strip in them shows the whole run and the lanes a part of it.
 */

export type AgentSwimlaneCardProps = {
  /** Steps are the spans of kind "agent" and "human"; what happens inside of them is left out. A queued one has its planned `start` and `end`. `dependsOn` and `handoffs` draw the lines */
  run: Pick<Run, "title" | "status" | "agents" | "spans" | "startedAt"> & Partial<Pick<Run, "handoffs" | "endedAt">>;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Ms of the run in one px of the lanes. 60 suits a run of a minute, 4000 one of an hour */
  scale?: number;
  /** Ms since the run started. Without it the card keeps its own clock while the run goes on */
  now?: number;
  /** What the menu at the end offers. Without it there is no menu */
  menu?: DropdownMenuItem[];
  /** Shows Open in the card of a step */
  onOpenStep?: (step: Span) => void;
  /** Lanes before the rest folds away. One at work, waiting or failed is always there */
  limit?: number;
  loading?: boolean;
  className?: string;
};

type Step = { span: Span; start: number; end: number; row: number; goesOn: boolean };
export type SwimLane = { agent: Agent; color: string; steps: Step[]; rows: number };

/**
 * A lane per agent, with what is still planned. A planned step that is overdue waits at now, and pushes the ones behind
 * it. The number of rows doesn't depend on now, so the card is as high as it will ever be before it opens.
 */
export function swimLanes(run: Pick<Run, "agents" | "spans">, now: number): SwimLane[] {
  const steps = run.spans.filter((s) => (s.kind === "agent" || s.kind === "human") && s.status !== "skipped").sort((a, b) => a.start - b.start);
  const lane = (agent: Agent, color: string): SwimLane => {
    const mine = steps.filter((s) => s.agentId === agent.id);
    const goesOn = (s: Span) => s.end === undefined && !isOver(s.status) && s.status !== "queued";
    const pack = (some: Span[]) => {
      const items = some.map((span) => ({ span, start: span.start, end: span.end ?? (goesOn(span) ? Infinity : span.start) }));
      const { row, rows } = packRows(items);
      return { rows, of: new Map(items.map((i) => [i.span, row.get(i)!])) };
    };
    const began = pack(mine.filter((s) => s.status !== "queued"));
    const ahead = pack(mine.filter((s) => s.status === "queued"));
    const free: number[] = [];
    return {
      agent, color, rows: Math.max(1, began.rows, ahead.rows),
      steps: mine.map((span) => {
        if (span.status !== "queued") return { span, start: span.start, end: Math.max(span.start, span.end ?? (goesOn(span) ? now : span.start)), row: began.of.get(span)!, goesOn: goesOn(span) };
        const row = ahead.of.get(span)!;
        const start = Math.max(span.start, now, free[row] ?? 0);
        free[row] = start + Math.max(0, (span.end ?? span.start) - span.start);
        return { span, start, end: free[row], row, goesOn: false };
      }),
    };
  };
  return run.agents.map((a, i) => lane(a, a.color ?? agentColor(i)));
}

const RANK: RunStatus[] = ["waiting", "failed", "running", "paused", "done", "stopped", "queued", "skipped"];
/** The same steps in one line: where several ran at once, the state that matters most */
export function flattenSteps(steps: { start: number; end: number; status: RunStatus }[]): { start: number; end: number; status: RunStatus }[] {
  const cuts = [...new Set(steps.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b);
  const out: { start: number; end: number; status: RunStatus }[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const here = steps.filter((s) => s.start < cuts[i] && s.end > cuts[i - 1]).map((s) => RANK.indexOf(s.status));
    if (!here.length) continue;
    const status = RANK[Math.min(...here)];
    const last = out[out.length - 1];
    if (last && last.status === status && last.end === cuts[i - 1]) last.end = cuts[i];
    else out.push({ start: cuts[i - 1], end: cuts[i], status });
  }
  return out;
}

const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)", queued: "var(--ds-border-strong)" };
const colorOf = (s: RunStatus) => COLOR[s] ?? "var(--ds-kind-agent)";
/** Px before the first step and behind the last one, for its label and the soft edge */
const LEAD = 14;
const TAIL = 124;
/** Where now comes to rest */
const REST = 0.6;

export function AgentSwimlaneCard({ run, open: openProp, defaultOpen = false, onOpenChange, scale: scaleProp = 60, now: nowProp, menu, onOpenStep, limit = 8, loading, className }: AgentSwimlaneCardProps) {
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(scroll);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const [follows, setFollows] = useState(true);
  const still = useReducedMotion();

  const live = isLive(run.status);
  // The lanes move by a pixel or two at a time. Folded, or on a coarse scale, a second is enough
  const wall = useNow(live, open && !still && scaleProp < 500 ? 100 : 1000, nowProp === undefined ? undefined : 0);
  const last = useMemo(() => run.spans.reduce((m, s) => (s.status === "queued" ? m : Math.max(m, s.end ?? s.start)), 0), [run.spans]);
  const now = Math.max(0, nowProp ?? (live ? wall - run.startedAt : run.endedAt !== undefined ? run.endedAt - run.startedAt : last));

  const lanes = swimLanes(run, now);
  const steps = lanes.flatMap((l) => l.steps.map((s) => ({ ...s, lane: l })));
  const total = steps.reduce((m, s) => Math.max(m, s.end), now);
  const over = steps.filter((s) => isOver(s.span.status)).length;
  const busy = steps.filter((s) => s.goesOn).sort((a, b) => Number(b.span.status === "waiting") - Number(a.span.status === "waiting"));
  const next = steps.filter((s) => s.span.status === "queued").sort((a, b) => a.start - b.start)[0];

  /* The strip: the whole run. While nobody knows the end, it grows in round steps like any axis */
  const reach = Math.max(1, live && !next ? axisSpan(total) : total);
  const strip = flattenSteps(steps.map((s) => ({ start: s.start, end: s.end, status: s.span.status })));

  /* The lanes: px of time, in a box that scrolls. A scale far too fine for a run this long is doubled, or there would be miles of ticks */
  let scale = scaleProp;
  while (total / scale > 30_000) scale *= 2;
  const box = width || 400;
  const inner = Math.max(box, LEAD + total / scale + TAIL);
  const px = (t: number) => LEAD + t / scale;
  const x = (t: number) => (px(t) / inner) * 100;
  const goal = Math.max(0, Math.min(inner - box, px(now) - box * REST));
  const set = useRef(0);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !follows) return;
    el.scrollLeft = (getComputedStyle(el).direction === "rtl" ? -1 : 1) * goal;
    set.current = Math.abs(el.scrollLeft);
  }, [goal, follows, open]);
  const onScroll = () => {
    const at = Math.abs(scroll.current?.scrollLeft ?? 0);
    // Moved by a person, not by the line above. Back near now, it follows again
    if (Math.abs(at - set.current) > 2) setFollows(Math.abs(at - goal) < 8);
  };

  const shown = whole ? lanes : pickLanes(lanes, limit, (l) => l.steps.some((s) => s.goesOn || s.span.status === "failed"));
  const names = shown.map((l): TimeLane => {
    const status = l.steps.find((s) => s.goesOn)?.span.status;
    return { id: l.agent.id, rows: l.rows, label: <><AgentMark id={l.agent.id} color={l.color} working={status === "running"} /><span title={l.agent.name}>{l.agent.name}</span>{status && <Hidden>, {STATUS[status].label}</Hidden>}</> };
  });
  const places = lanePlaces(names);
  const drawn = shown.flatMap((l) => l.steps.map((s) => ({ ...s, lane: l })));
  const keys = useRoving(drawn.length, { orientation: "both" });
  const byId = new Map(drawn.map((s) => [s.span.id, s]));
  const pairs = new Map<string, [string, string]>();
  for (const s of drawn) for (const d of s.span.dependsOn ?? []) if (byId.get(d) && byId.get(d)!.lane !== s.lane) pairs.set(`${d}>${s.span.id}`, [d, s.span.id]);
  for (const h of handoffEnds(run.handoffs ?? [], drawn.filter((s) => s.span.status !== "queued").map((s) => s.span), 12 * scale)) pairs.set(`${h.from.id}>${h.to.id}`, [h.from.id, h.to.id]);
  const links = [...pairs].map(([key, [a, b]]): TimeLink => {
    const [from, to] = [byId.get(a)!, byId.get(b)!];
    return { id: key, from: a, to: b, start: x(Math.min(from.end, to.start)), end: x(to.start), active: to.goesOn, dashed: to.span.status === "queued" };
  });
  const from = (s: Span) => [...pairs.values()].filter(([, b]) => b === s.id).map(([a]) => byId.get(a)!.lane.agent.name);
  const picked = steps.find((s) => s.span.id === pickedId);

  const doing = busy[0] ?? next;
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented || (e.target as Element).closest("[popover]")) return;
    setOpen(false);
    toggle.current?.focus();
  }

  if (loading && !steps.length) {
    return (
      <section className={cx("ds-swim", className)} aria-label={run.title || "Task"} aria-busy="true">
        <Style name="agent-swimlane-card">{css}</Style>
        <header><p className="ds-swim__top"><Skeleton line="20px" width={150} height={10} /></p><p className="ds-swim__sub"><Skeleton line="16px" width={210} height={8} /></p></header>
      </section>
    );
  }
  return (
    // check-ok: keyboard – only Escape, for whatever has the focus inside
    <section className={cx("ds-swim", className)} aria-label={run.title} onKeyDown={onKeyDown}>
      <Style name="agent-swimlane-card">{css}</Style>
      <header>
        <div className="ds-swim__top">
          {steps.length ? (
            <h3><button type="button" ref={toggle} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><Chevron open={open} /><span title={run.title}>{run.title}</span></button></h3>
          ) : <h3><span>{run.title}</span></h3>}
          <StatusTag status={run.status} />
          <span className="ds-swim__time">{steps.length > 0 && formatDuration(now, live)}</span>
          {!!menu?.length && <DropdownMenu align="end" aria-label={`Actions for ${run.title}`} items={menu} trigger={({ triggerProps }) => <IconButton {...triggerProps} icon={MoreHorizontalIcon} label={`Actions for ${run.title}`} size="sm" />} />}
        </div>
        <div className="ds-swim__sub">
          {!steps.length ? <span className="ds-swim__who">No steps yet. The first one shows up here as soon as an agent starts.</span> : (
            <>
              <span className="ds-swim__who">
                {(busy.length ? [...new Map(busy.map((s) => [s.lane.agent.id, s.lane])).values()].slice(0, 3) : doing ? [doing.lane] : []).map((l) => <AgentMark key={l.agent.id} id={l.agent.id} color={busy.length ? l.color : "var(--ds-muted)"} working={!open && busy.some((b) => b.lane.agent.id === l.agent.id && b.span.status === "running")} />)}
                <span>{busy.length > 1 ? `${busy[0].span.name}, and ${busy.length - 1} more` : busy.length ? busy[0].span.name : next && !isOver(run.status) ? `Next: ${next.span.name}` : plural(lanes.filter((l) => l.steps.length).length, "agent")}</span>
              </span>
              <span className="ds-swim__strip" aria-hidden="true">
                {strip.map((s) => <i key={s.start} style={{ insetInlineStart: `${(s.start / reach) * 100}%`, width: `max(2px, ${((s.end - s.start) / reach) * 100}%)`, background: s.status === "queued" ? "var(--ds-border-strong)" : colorOf(s.status) }} />)}
              </span>
              <span className="ds-swim__count">{over} of {plural(steps.length, "step")}</span>
            </>
          )}
        </div>
      </header>
      {steps.length > 0 && (
        <Fold open={open} id={id}>
          <div className="ds-swim__lanes">
            <TimeLanes lanes={names}>
              <div className="ds-swim__scroll" ref={scroll} onScroll={onScroll}>
                <div className="ds-swim__in" style={{ width: inner }}>
                  <TimeTicks ticks={timeTicks(total + (TAIL - 40) * scale, inner, 72)} place={x} label={formatClock} sliding />
                  {live && <TimeNow at={`${x(now)}%`} />}
                  <TimeWires links={links} layout={drawn.map((s) => `${s.span.id}:${s.row}`).join()}>
                    {shown.map((l) => (
                      <ul key={l.agent.id} aria-label={l.agent.name}>
                        {l.steps.map((s) => {
                          const { status, name } = s.span;
                          const { ref, ...item } = keys.item(drawn.findIndex((d) => d.span === s.span));
                          const ahead = l.steps.reduce((m, o) => (o.row === s.row && o !== s && o.start >= s.end ? Math.min(m, px(o.start)) : m), inner);
                          const word = status === "waiting" || status === "failed" ? STATUS[status].label : name;
                          return (
                            <li key={s.span.id}>
                              <TimeBar
                                id={s.span.id} place={places.get(l.agent.id)!} row={s.row} start={x(s.start)} end={x(s.end)} open={s.goesOn} hatched={status === "waiting" && s.goesOn} color={colorOf(status)} title={name}
                                name={`${name}, ${l.agent.name}, ${STATUS[status].label}`} expanded={pickedId === s.span.id} onOpen={(el) => { anchor.current = el; setPickedId(pickedId === s.span.id ? null : s.span.id); }} keys={{ ...item, ref }}
                                label={fits(word, ahead - px(s.end) - 4) ? (status === "waiting" ? <em data-ask="">{word}</em> : status === "failed" ? <em data-bad="">{word}</em> : s.goesOn ? <em>{word}</em> : word) : undefined}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    ))}
                  </TimeWires>
                </div>
              </div>
            </TimeLanes>
            {live && !follows && <button type="button" className="ds-swim__back" onClick={() => setFollows(true)}>Back to now</button>}
            {(shown.length < lanes.length || whole) && <TimeMore hidden={lanes.length - shown.length} onToggle={() => setWhole(!whole)} />}
          </div>
        </Fold>
      )}
      <TimeCard
        open={open && !!picked} anchor={anchor} onClose={() => setPickedId(null)} title={picked?.span.name ?? ""} who={picked && <><AgentMark id={picked.lane.agent.id} color={picked.lane.color} />{picked.lane.agent.name}<StatusTag status={picked.span.status} /></>}
        text={picked?.span.detail} wrong={picked?.span.error}
        facts={picked && [
          [picked.span.status === "queued" ? "Planned for" : "Started", formatClock(picked.start)],
          [picked.span.status === "queued" ? "Planned to take" : picked.goesOn ? "So far" : "Took", stretch(picked.end - picked.start)],
          ...(from(picked.span).length ? [["Handed over by", from(picked.span).join(", ")] as [string, string]] : []),
        ]}
        onOpen={picked && onOpenStep ? () => onOpenStep(picked.span) : undefined}
      />
      <Announce>{loading ? "" : `${run.title}: ${STATUS[run.status].label}, ${over} of ${plural(steps.length, "step")}`}</Announce>
    </section>
  );
}

const css = `
.ds-swim { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-swim header { position: relative; padding: 10px 12px 12px; }
.ds-swim__top { display: flex; align-items: center; gap: 8px; min-height: 24px; margin: 0; }
.ds-swim h3 { flex: 0 1 auto; display: flex; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-swim h3 > span { padding-inline-start: 4px; overflow-wrap: anywhere; }
.ds-swim h3 button { all: unset; display: flex; align-items: center; gap: 6px; min-width: 0; cursor: pointer; }
.ds-swim h3 button svg { color: var(--ds-muted); }
.ds-swim h3 button > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The two lines are the button. The menu lies above it */
.ds-swim h3 button::after { content: ""; position: absolute; inset: 0; border-radius: var(--ds-radius-lg); }
.ds-swim h3 button:hover::after { background: var(--ds-subtle); }
.ds-swim h3 button:focus-visible::after { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-swim__top > :last-child:not(.ds-swim__time) { position: relative; z-index: 1; }
.ds-swim__time { flex: none; margin-inline-start: auto; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-swim__time:last-child { margin-inline-end: 4px; }
.ds-swim__sub { display: grid; grid-template-columns: minmax(0, 1fr) minmax(60px, 34%) auto; align-items: center; gap: 12px; min-height: 16px; margin: 4px 0 0; padding-inline: 18px 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-swim__who { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ds-swim__who:only-child { grid-column: 1 / -1; margin-inline-start: -14px; }
.ds-swim__who > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-swim__who:only-child { white-space: normal; }
.ds-swim__strip { position: relative; height: 6px; border-radius: 3px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-swim__strip i { position: absolute; inset-block: 0; box-shadow: 0.5px 0 0 var(--ds-surface); }
.ds-swim__count { white-space: nowrap; }
.ds-swim[aria-busy] :is(.ds-swim__top, .ds-swim__sub) { padding-inline-start: 4px; }
.ds-swim__lanes { position: relative; }
/* The lines begin at the bars. Without this a stub of them stands between bar and label */
.ds-swim .ds-time__label[data-side="after"] { margin-inline-start: -6px; padding-inline-start: 6px; }
.ds-swim__scroll { position: absolute; inset-block: 0; inset-inline: 0 -16px; overflow: auto hidden; scrollbar-width: none; mask-image: linear-gradient(to right, transparent, var(--ds-surface) 14px calc(100% - 24px), transparent); }
.ds-swim__in { position: relative; height: 100%; }
/* Above the now line, which would cut the time in two */
.ds-swim__back { all: unset; position: absolute; top: 1px; inset-inline-end: 8px; z-index: 1; padding: 1px 8px; border-radius: var(--ds-radius-sm); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); color: var(--ds-accent-ink); font-size: 12px; line-height: 20px; cursor: pointer; }
.ds-swim__back:hover { background: var(--ds-subtle-solid); }
.ds-swim__back:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
@container (max-width: 420px) {
  .ds-swim__sub { grid-template-columns: minmax(0, 1fr) auto; row-gap: 8px; }
  .ds-swim__strip { grid-area: 2 / 1 / 3 / -1; }
}
`;
