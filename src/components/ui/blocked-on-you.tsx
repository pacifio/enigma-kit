"use client";

import { useMemo, useRef, useState } from "react";
import { agentColor, AgentMark, Announce, axisSpan, clockAxis, cx, Hidden, isLive, linear, packRows, plural, StatusTag, Style, unionLength, useAction, useNow, useRoving, useSize, waitInWords, lanePlaces, pickLanes, TimeLanes, TimeTicks, TimeNow, TimeBar, TimeCard, TimeMore, TimeWait, fits, stretch, type Run, type Span, type TimeLane } from "@/kernel";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Blocked on You – where the agents stood still today because a person hadn't answered.
 * Built for this kit from specs/components/blocked-on-you.md, with the axis, lanes and bars of trace-waterfall.
 *
 * A wait is a span of kind "human", so nothing has to be reported twice. The sum counts a minute once, however many
 * agents waited in it: it is the time of the day this person held things up, not a bill per agent. All bars lie in
 * one layer over the lanes. That is what lets the open waits come first in the tab order, whatever lane they are in.
 */

/* ---------- Blocked on you ---------- */

export type BlockedOnYouProps = {
  /** One day, or any stretch: `startedAt` is where it begins. Spans of kind "human" are the waits, everything else is work */
  run: Pick<Run, "agents" | "spans" | "startedAt">;
  /** The answer to a wait that is still open. Return a promise and the card waits for it; if it rejects, the reason is shown */
  onApprove?: (wait: Span) => void | Promise<unknown>;
  onReject?: (wait: Span) => void | Promise<unknown>;
  /** Ms since `startedAt`. Without it the component keeps its own clock while something is open */
  now?: number;
  /** Where the axis starts, in ms since `startedAt`. Left out: with the first span */
  from?: number;
  /** The end of the sentence on top */
  period?: string;
  /** Lanes before the rest folds away. One with an open wait is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

export type Stretch = { start: number; end: number; name: string; live: boolean };
export type Wait = { span: Span; start: number; end: number; open: boolean };

/**
 * Work and waits per agent between `from` and `now`, and the time a person held anyone up, counted once. Steps closer
 * together than `join` become one stretch. An agent's own span is the frame around its steps: it only counts as work
 * when there are none, and then not while it waits.
 */
export function blocked(spans: Span[], now: number, { from = 0, join = 0, ended = {} }: { from?: number; join?: number; ended?: Record<string, number> } = {}): { lanes: Map<string, { work: Stretch[]; waits: Wait[] }>; total: number } {
  const parents = new Set(spans.filter((s) => s.kind !== "human").map((s) => s.parentId));
  const lanes = new Map<string, { work: Stretch[]; waits: Wait[] }>();
  const laneOf = (id: string) => lanes.get(id) ?? lanes.set(id, { work: [], waits: [] }).get(id)!;
  const seen = spans.filter((s) => Number.isFinite(s.start) && s.start <= now && s.status !== "queued" && s.status !== "skipped").sort((a, b) => a.start - b.start);
  const cut = (s: Span) => {
    const until = s.end ?? ended[s.id];
    const open = until === undefined && isLive(s.status);
    return { start: Math.max(from, s.start), end: Math.min(now, until ?? (open ? now : s.start)), open };
  };
  for (const s of seen) {
    if (s.kind !== "human") continue;
    const c = cut(s);
    if (c.end >= from) laneOf(s.agentId).waits.push({ span: s, ...c });
  }
  for (const s of seen) {
    if (s.kind === "human" || (s.kind === "agent" && parents.has(s.id))) continue;
    const c = cut(s);
    if (c.end <= from && !c.open) continue;
    const lane = laneOf(s.agentId);
    let parts = [{ start: c.start, end: c.end, name: s.name, live: c.open }];
    if (s.kind === "agent") {
      for (const w of lane.waits) {
        parts = parts.flatMap((p) => (w.end <= p.start || w.start >= p.end ? [p] : [{ ...p, end: w.start, live: false }, { ...p, start: w.end, live: p.live && !w.open }].filter((x) => x.end > x.start)));
      }
    }
    for (const p of parts) {
      const last = lane.work[lane.work.length - 1];
      if (last && p.start - last.end <= join) {
        last.end = Math.max(last.end, p.end);
        last.live ||= p.live;
        if (!last.name.split(", ").includes(p.name)) last.name += `, ${p.name}`;
      } else lane.work.push(p);
    }
  }
  return { lanes, total: unionLength([...lanes.values()].flatMap((l) => l.waits.map((w): [number, number] => [w.start, w.end]))) };
}

export function BlockedOnYou({ run, onApprove, onReject, now: nowProp, from: fromProp, period = "today", limit = 8, loading, title = "Blocked on you", className }: BlockedOnYouProps) {
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  // An answered wait ends when the button was pressed, also while the data doesn't know it yet
  const [ended, setEnded] = useState<Record<string, number>>({});
  const { busy, error, run: act, clearError } = useAction<`approve:${string}` | `reject:${string}`>(root, anchor);

  const live = run.spans.some((s) => s.end === undefined && ended[s.id] === undefined && isLive(s.status));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const last = useMemo(() => run.spans.reduce((m, s) => Math.max(m, s.end ?? s.start), 0), [run.spans]);
  const now = nowProp ?? (live ? wall - run.startedAt : Math.max(last, ...Object.values(ended)));

  /* The axis grows in round steps, with room for "Needs you 12m" behind what is still open */
  const px = width || 500;
  const from = fromProp ?? run.spans.reduce((m, s) => Math.min(m, s.start), Infinity);
  const since = Number.isFinite(from) ? from : 0;
  const length = Math.max(1, now - since);
  const span = live ? axisSpan(length * (px / Math.max(px / 2, px - 96))) : length * 1.02;
  const x = linear([since, since + span], [0, 100]);
  const axis = clockAxis(run.startedAt + since, run.startedAt + since + span, px, 64);

  const data = useMemo(() => blocked(run.spans, now, { from: since, join: span / 250, ended }), [run.spans, now, since, span, ended]);
  const colorOf = (id: string) => run.agents.find((a) => a.id === id)?.color ?? agentColor(Math.max(0, run.agents.findIndex((a) => a.id === id)));
  const nameOf = (id: string) => run.agents.find((a) => a.id === id)?.name ?? id;
  const known = [...run.agents.map((a) => a.id).filter((id) => data.lanes.has(id)), ...[...data.lanes.keys()].filter((id) => !run.agents.some((a) => a.id === id))];
  const all = known.map((id) => {
    const { work, waits } = data.lanes.get(id)!;
    const { row, rows } = packRows<Stretch | Wait>([...work, ...waits]);
    return { id, work, waits, row, rows };
  });
  const shown = whole ? all : pickLanes(all, limit, (l) => l.waits.some((w) => w.open));
  const lanes: TimeLane[] = shown.map((l) => {
    const sum = unionLength(l.waits.map((w) => [w.start, w.end]));
    return {
      id: l.id, rows: l.rows,
      label: <><AgentMark id={l.id} color={colorOf(l.id)} working={l.work.some((w) => w.live) && !l.waits.some((w) => w.open)} /><span title={nameOf(l.id)}>{nameOf(l.id)}</span><Hidden>{l.waits.length ? `, waited ${plural(l.waits.length, "time")}, ${waitInWords(sum)}` : ", never waited"}</Hidden></>,
    };
  });
  const places = lanePlaces(lanes);

  // Who still waits comes first, longest first. The ones that are over share one tab stop
  const waits = shown.flatMap((l) => l.waits.map((w) => ({ w, lane: l })));
  const open = waits.filter((x) => x.w.open).sort((a, b) => a.w.start - b.w.start);
  const over = waits.filter((x) => !x.w.open);
  const keys = useRoving(over.length, { orientation: "both" });
  const picked = waits.find((x) => x.w.span.id === openId);

  function answer(kind: "approve" | "reject", wait: Span) {
    clearError();
    const at = now;
    void act(`${kind}:${wait.id}`, () => (kind === "approve" ? onApprove : onReject)?.(wait), { done: () => { setEnded((e) => ({ ...e, [wait.id]: at })); setOpenId(null); }, fallback: "Your answer didn't arrive. The agent still waits." });
  }
  const openWait = (id: string) => (bar: HTMLButtonElement) => {
    anchor.current = bar;
    clearError();
    setOpenId(openId === id ? null : id);
  };
  const count = open.length;
  return (
    <section ref={root} className={cx("ds-block", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="blocked-on-you">{css}</Style>
      <header>
        <h3>{title}</h3>
        {count > 0 && <StatusTag status="waiting" label={count > 1 ? `${count} need you` : undefined} />}
      </header>
      {loading && !all.length ? (
        <>
          <p className="ds-block__sum"><Skeleton line="20px" width={168} height={10} /></p>
          <TimeWait label="Loading the day" />
        </>
      ) : !all.length ? (
        <p className="ds-block__empty">No agent has worked yet. Their work and every wait for you show up here.</p>
      ) : (
        <>
          <p className="ds-block__sum">{data.total > 0 ? <>You cost them <strong>{stretch(data.total)}</strong> {period}</> : `Nobody had to wait for you ${period}`}</p>
          <TimeLanes lanes={lanes} field={field}>
            <TimeTicks ticks={axis.ticks.map((t) => t - run.startedAt)} place={x} label={(t) => axis.label(run.startedAt + t)} />
            {shown.map((l) => l.work.map((w) => <TimeBar key={`${l.id}/${w.start}`} id={`${l.id}/${w.start}`} place={places.get(l.id)!} row={l.row.get(w)} start={x(w.start)} end={x(w.end)} color="var(--ds-kind-agent)" open={w.live} title={w.name} />))}
            <ul className="ds-block__waits" aria-label="Waits for you">
              {[...open, ...over].map(({ w, lane }, i) => {
                const took = stretch(w.end - w.start);
                const row = lane.row.get(w)!;
                // Up to whatever comes next in this row
                const next = [...lane.work, ...lane.waits].reduce((m, o) => (o !== w && lane.row.get(o) === row && o.start >= w.end ? Math.min(m, o.start) : m), since + span);
                return (
                  <li key={w.span.id}>
                    <TimeBar
                      id={w.span.id} place={places.get(lane.id)!} row={row} start={x(w.start)} end={x(w.end)} color="var(--ds-orange)" hatched open={w.open} title={w.span.name}
                      name={`${nameOf(lane.id)} ${w.open ? "needs you" : "waited"}: ${w.span.name}, ${waitInWords(w.end - w.start)}`} expanded={openId === w.span.id} onOpen={openWait(w.span.id)} keys={w.open ? undefined : keys.item(i - count)}
                      label={w.open ? <><em data-ask="">Needs you</em>{took}</> : fits(took, ((next - w.end) / span) * px) ? took : undefined}
                    />
                  </li>
                );
              })}
            </ul>
            {live && <TimeNow at={`${x(now)}%`} />}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} onToggle={() => setWhole(!whole)} />}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.w.span.name ?? ""} who={picked && <><AgentMark id={picked.lane.id} color={colorOf(picked.lane.id)} />{nameOf(picked.lane.id)}</>} text={picked?.w.span.detail}
        facts={picked && [["Asked", axis.label(run.startedAt + picked.w.span.start, true)], ["Waited", stretch(picked.w.end - picked.w.span.start)], ["Answered", picked.w.open ? "Not yet" : axis.label(run.startedAt + picked.w.end, true)]]}
        busy={busy ? (busy.startsWith("approve") ? "approve" : "reject") : null} error={error?.text}
        onApprove={picked?.w.open && onApprove ? () => answer("approve", picked.w.span) : undefined} onReject={picked?.w.open && onReject ? () => answer("reject", picked.w.span) : undefined}
      />
      <Announce>{loading ? "" : count ? `${plural(count, "wait")} for your answer` : "Nobody is waiting for you"}</Announce>
    </section>
  );
}

const css = `
.ds-block { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-block header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-block h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-block__sum { margin: 0; padding: 2px 16px 12px; color: var(--ds-muted); }
.ds-block__sum strong { font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-block__waits { list-style: none; margin: 0; padding: 0; }
.ds-block__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
`;
