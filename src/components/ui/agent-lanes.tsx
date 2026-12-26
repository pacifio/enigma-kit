"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { agentColor, AgentMark, Announce, cx, elbow, Hidden, isLive, packRows, plural, STATUS, StatusTag, Style, useAction, useNodeBoxes, useNow, useRoving, useSize, waitInWords, Wire, WireLayer, lanePlaces, pickLanes, TimeLanes, TimeTicks, TimeNow, TimeSpot, TimeBar, TimeCard, TimeMore, TimeWait, fits, stretch, slidingTicks, TimeSlide, type Agent, type Handoff, type Run, type RunStatus, type Span, type TimeLane, type LanePlace } from "@/kernel";
import { Button } from "./button-clean";

/*
 * Agent Lanes – where every agent is right now: a lane each, and time that slides to the left under a "now" that stays.
 * Built for this kit from specs/components/agent-lanes.md, on the lanes shared with blocked-on-you.
 *
 * A second passes by moving two layers, the axis and the bars, and nothing inside them. A task at work doesn't grow:
 * its bar runs on into the future, and the layer is cut off at now. Only once a step (a thirtieth of the window) are
 * the bars drawn again, to let go of what has left and to make room for new labels.
 */

export type AgentLanesProps = {
  /** Tasks are the spans of kind "agent", questions to a person those of kind "human". Steps inside a task are left out */
  run: Pick<Run, "agents" | "spans" | "startedAt" | "handoffs">;
  /** How much time the lanes show, in ms */
  span?: number;
  /** Ms since the run started. Without it the lanes follow the clock */
  now?: number;
  /** The answer to a task that waits. Return a promise and the buttons wait for it; if it rejects, the card says why */
  onApprove?: (task: Span) => void | Promise<unknown>;
  onReject?: (task: Span) => void | Promise<unknown>;
  /** Shows Open in the card of a task */
  onOpen?: (task: Span) => void;
  /** Lanes before the rest folds away. One that needs a person is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/** Room right of now for what every agent is doing, in px */
const AFTER = 132;
/** From this width on, a waiting bar has room for both answers */
const ROOMY = 144;

const goesOn = (s: Pick<Span, "status" | "end">) => s.end === undefined && (isLive(s.status) || s.status === "paused");
const endOf = (s: Span) => s.end ?? (goesOn(s) ? Infinity : s.start);
const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };

export type LaneRow = { agent: Agent; color: string; tasks: { span: Span; row: number }[]; rows: number; state: "waiting" | "running" | "paused" | "free" };

/** A lane per agent with what it did since `since`. Rows are given out over all tasks, so none changes its row when an old one leaves */
export function agentLanes(agents: Agent[], spans: Span[], since: number, until: number): LaneRow[] {
  return agents.map((agent, i) => {
    const tasks = spans.filter((s) => s.agentId === agent.id && (s.kind === "agent" || s.kind === "human") && s.status !== "queued" && s.status !== "skipped" && s.start <= until).sort((a, b) => a.start - b.start);
    const packed = tasks.map((span) => ({ span, start: span.start, end: endOf(span) }));
    const { row } = packRows(packed);
    const seen = packed.filter((t) => t.end >= since).map((t) => ({ span: t.span, row: row.get(t)! }));
    const has = (status: RunStatus) => seen.some((t) => goesOn(t.span) && t.span.status === status);
    return { agent, color: agent.color ?? agentColor(i), tasks: seen, rows: seen.reduce((m, t) => Math.max(m, t.row + 1), 1), state: has("waiting") ? "waiting" : has("running") ? "running" : has("paused") ? "paused" : "free" };
  });
}

/** Which two bars a handoff joins: what the sender was on at that moment, and what the receiver began with */
export function handoffEnds(handoffs: Handoff[], tasks: Span[], slack: number): { id: string; from: Span; to: Span; at: number }[] {
  return handoffs.flatMap((h) => {
    const from = tasks.filter((t) => t.agentId === h.from && t.start <= h.at).reduce<Span | undefined>((a, b) => (!a || Math.min(endOf(b), h.at) >= Math.min(endOf(a), h.at) ? b : a), undefined);
    const to = tasks.filter((t) => t.agentId === h.to && t.start >= h.at - slack).reduce<Span | undefined>((a, b) => (!a || b.start < a.start ? b : a), undefined);
    return from && to ? [{ id: h.id, from, to, at: Math.min(h.at, endOf(from)) }] : [];
  });
}

export function AgentLanes({ run, span = 1_800_000, now: nowProp, onApprove, onReject, onOpen, limit = 12, loading, title = "Agents", className }: AgentLanesProps) {
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const px = Math.max(80, (width || 480) - AFTER);
  const [rtl, setRtl] = useState(false);
  useLayoutEffect(() => setRtl(!!field.current && getComputedStyle(field.current).direction === "rtl"), []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const { busy, error, run: act, clearError } = useAction<`approve:${string}` | `reject:${string}`>(root, bar);

  const wall = useNow(!loading, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;
  // Everything inside the layers is placed from this moment, which moves on once a window, together with a step
  const zero = Math.floor(now / span) * span;
  const step = span / 30;
  const drawn = zero + Math.floor((now - zero) / step) * step;
  const place = useCallback((t: number) => 100 + ((t - zero) / span) * 100, [zero, span]);

  const all = useMemo(() => agentLanes(run.agents, run.spans, drawn - span, drawn + step), [run.agents, run.spans, drawn, span, step]);
  const shown = useMemo(() => (whole ? all : pickLanes(all, limit, (l) => l.state === "waiting")), [all, whole, limit]);
  const lanes = useMemo(() => shown.map((l): TimeLane => ({
    id: l.agent.id, rows: l.rows,
    label: <><AgentMark id={l.agent.id} color={l.color} working={l.state === "running"} /><span title={l.agent.name}>{l.agent.name}</span>{l.state === "free" ? <small>Free</small> : <Hidden>, {STATUS[l.state].label}</Hidden>}</>,
  })), [shown]);
  const places = useMemo(() => lanePlaces(lanes), [lanes]);
  const axis = useMemo(() => {
    const to = drawn + step + (AFTER / px) * span;
    return slidingTicks(run.startedAt, drawn - span, to, px * ((to - drawn + span) / span));
  }, [run.startedAt, drawn, step, span, px]);

  const pick = useCallback((id: string, el: HTMLElement) => {
    bar.current = el;
    // A bar at work reaches far into the future. Its card stands by the label at now
    anchor.current = [...(root.current?.querySelectorAll<HTMLElement>("[data-now]") ?? [])].find((n) => n.dataset.now === id) ?? el;
    clearError();
    setOpenId((was) => (was === id ? null : id));
  }, [clearError]);
  // The card stands by a label that can't take the focus, so it is given back here
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !openId && document.activeElement === document.body) bar.current?.focus();
    wasOpen.current = !!openId;
  }, [openId]);
  function answer(kind: "approve" | "reject", task: Span) {
    if (!openId) bar.current = [...(root.current?.querySelectorAll<HTMLElement>("[data-bar]") ?? [])].find((n) => n.dataset.bar === task.id) ?? null;
    clearError();
    void act(`${kind}:${task.id}`, () => (kind === "approve" ? onApprove : onReject)?.(task), { done: () => setOpenId(null), fallback: "Your answer didn't arrive. The agent still waits." }).then((ok) => {
      // From the bar there is no place for a reason, so the card opens with it
      if (!ok && bar.current) {
        anchor.current = [...(root.current?.querySelectorAll<HTMLElement>("[data-now]") ?? [])].find((n) => n.dataset.now === task.id) ?? bar.current;
        setOpenId(task.id);
      }
    });
  }

  const live = shown.flatMap((l) => l.tasks.filter((t) => goesOn(t.span)).map((t) => ({ ...t, lane: l })));
  const waiting = all.flatMap((l) => l.tasks.filter((t) => goesOn(t.span) && t.span.status === "waiting"));
  const picked = shown.flatMap((l) => l.tasks.map((t) => ({ task: t.span, lane: l }))).find((x) => x.task.id === openId);
  const asks = picked?.task.status === "waiting" && goesOn(picked.task);
  const by = (rtl ? 1 : -1) * ((now - zero) / span) * 100;
  return (
    <section ref={root} className={cx("ds-lanes", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-lanes">{css}</Style>
      <header>
        <h3>{title}</h3>
        {waiting.length > 0 && <StatusTag status="waiting" label={waiting.length > 1 ? `${waiting.length} need you` : undefined} />}
      </header>
      {loading && !run.agents.length ? <TimeWait label="Loading the agents" /> : !run.agents.length ? (
        <p className="ds-lanes__empty">No agents yet. Each one gets a lane here as soon as it starts.</p>
      ) : (
        <>
          <TimeLanes lanes={lanes} field={field}>
            <TimeSlide by={by} after={AFTER} ahead><Ticks ticks={axis.ticks} place={place} label={axis.label} sliding /></TimeSlide>
            <TimeSlide by={by} after={AFTER}><Bars shown={shown} places={places} place={place} pxPerMs={px / span} drawn={drawn} handoffs={run.handoffs} openId={openId} onPick={pick} /></TimeSlide>
            <TimeNow at={`calc(100% - ${AFTER}px)`} />
            {live.map(({ span: t, row, lane }) => {
              const at = places.get(lane.agent.id)!;
              const long = now - t.start;
              const asking = t.status === "waiting";
              return (
                <span key={t.id}>
                  <TimeSpot place={at} row={row} className="ds-lanes__now" style={{ width: AFTER - 6 }}>
                    <span className="ds-lanes__what" data-now={t.id} title={t.name} aria-hidden="true">{asking ? <em data-ask="">Needs you</em> : <em>{t.status === "paused" ? STATUS.paused.label : t.name}</em>}{stretch(long)}</span>
                  </TimeSpot>
                  {asking && (onApprove || onReject) && px >= 260 && Math.min(long, span) * (px / span) >= ROOMY && (
                    <TimeSpot place={at} row={row} className="ds-lanes__acts" style={{ insetInlineEnd: AFTER + 6 }}>
                      {onApprove && <Button size="sm" variant="secondary" aria-label={`Approve: ${t.name}`} loading={busy === `approve:${t.id}`} disabled={!!busy && busy !== `approve:${t.id}`} onClick={() => answer("approve", t)}>Approve</Button>}
                      {onReject && <Button size="sm" variant="secondary" aria-label={`Reject: ${t.name}`} loading={busy === `reject:${t.id}`} disabled={!!busy && busy !== `reject:${t.id}`} onClick={() => answer("reject", t)}>Reject</Button>}
                    </TimeSpot>
                  )}
                </span>
              );
            })}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} onToggle={() => setWhole(!whole)} />}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.task.name ?? ""}
        who={picked && <><AgentMark id={picked.lane.agent.id} color={picked.lane.color} />{picked.lane.agent.name}<StatusTag status={picked.task.status} /></>}
        text={picked?.task.detail ?? (typeof picked?.task.output === "string" ? picked.task.output : undefined)} wrong={picked?.task.error}
        facts={picked && [["Started", axis.label(picked.task.start, true)], [asks ? "Waiting for" : goesOn(picked.task) ? "So far" : "Took", stretch((picked.task.end ?? (goesOn(picked.task) ? now : picked.task.start)) - picked.task.start)]]}
        busy={busy ? (busy.startsWith("approve") ? "approve" : "reject") : null} error={error?.text}
        onApprove={asks && onApprove ? () => answer("approve", picked.task) : undefined} onReject={asks && onReject ? () => answer("reject", picked.task) : undefined} onOpen={picked && onOpen ? () => onOpen(picked.task) : undefined}
      />
      <Announce>{loading ? "" : waiting.length ? `${plural(waiting.length, "task")} ${waiting.length === 1 ? "needs" : "need"} you` : "No task needs you"}</Announce>
    </section>
  );
}

const Ticks = memo(TimeTicks);

/** Drawn once a step, not once a second. Nothing in here may depend on now */
const Bars = memo(function Bars({ shown, places, place, pxPerMs, drawn, handoffs = NONE, openId, onPick }: { shown: LaneRow[]; places: Map<string, LanePlace>; place: (t: number) => number; pxPerMs: number; drawn: number; handoffs?: Handoff[]; openId: string | null; onPick: (id: string, el: HTMLElement) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const blocks = shown.flatMap((l) => l.tasks.map((t) => t.span));
  const [boxes] = useNodeBoxes(box, blocks.map((t) => t.id).join());
  const keys = useRoving(blocks.length, { orientation: "both" });
  const wires = handoffEnds(handoffs, blocks, 12 / pxPerMs);
  let index = -1;
  return (
    <div className="ds-lanes__bars" ref={box}>
      <WireLayer width={width} height={height}>
        {wires.map((w) => {
          const a = boxes.get(w.from.id);
          const b = boxes.get(w.to.id);
          if (!a || !b) return null;
          const to = { x: b.x, y: b.y + b.height / 2 };
          // At least 12px across, or the line would be a stroke without a bend
          return <Wire key={w.id} d={elbow({ x: Math.min((place(w.at) / 100) * width, to.x - 12), y: a.y + a.height / 2 }, to, 6, "right")} active={goesOn(w.to)} />;
        })}
      </WireLayer>
      {shown.map((l) => (
        <ul key={l.agent.id} aria-label={l.agent.name}>
          {l.tasks.map(({ span: t, row }) => {
            const open = goesOn(t);
            const { ref, ...item } = keys.item(++index);
            const next = l.tasks.reduce((m, o) => (o.row === row && o.span.start > t.start ? Math.min(m, o.span.start) : m), drawn);
            const label = t.status === "failed" ? STATUS.failed.label : t.name;
            const took = open ? "" : `, ${waitInWords(endOf(t) - t.start)}`;
            return (
              <li key={t.id}>
                <TimeBar
                  id={t.id} place={places.get(l.agent.id)!} row={row} start={place(t.start)} end={open ? undefined : place(endOf(t))} open={open} hatched={open && t.status === "waiting"} color={COLOR[open || t.status === "failed" ? t.status : "done"] ?? "var(--ds-kind-agent)"}
                  title={t.name} name={`${l.agent.name}, ${STATUS[t.status].label}: ${t.name}${took}`} expanded={openId === t.id} onOpen={(el) => onPick(t.id, el)} keys={{ ...item, ref }}
                  label={!open && fits(label, (next - endOf(t)) * pxPerMs) ? (t.status === "failed" ? <em data-bad="">{label}</em> : label) : undefined}
                />
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
});
const NONE: Handoff[] = [];

const css = `
.ds-lanes { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-lanes header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; }
.ds-lanes h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-lanes__empty { margin: 0; padding: 6px 16px 24px; text-align: center; color: var(--ds-muted); }
/* What slides out fades, instead of being cut through a digit */
.ds-lanes__bars { position: absolute; inset: 0; }
.ds-lanes__bars ul { list-style: none; margin: 0; padding: 0; }
.ds-lanes__bars button { pointer-events: auto; }
.ds-lanes__now { inset-inline-end: 0; pointer-events: none; }
.ds-lanes__what { position: absolute; top: calc(var(--bar, 8px) - 2px); display: flex; gap: 6px; box-sizing: border-box; max-width: 100%; margin-inline-start: -3px; padding-inline: 3px; background: var(--ds-surface); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-lanes__what em { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-lanes__acts { display: flex; align-items: center; gap: 4px; }
`;
