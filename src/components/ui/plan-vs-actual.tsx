"use client";

import { useRef, useState, type ReactNode } from "react";
import { Announce, axisSpan, cx, fits, formatClock, formatDuration, isLive, isOver, lanePlaces, linear, pickLanes, plural, STATUS, StatusGlyph, StatusTag, Style, TimeBar, TimeCard, TimeLanes, TimeNow, TimeSpot, TimeTicks, TimeWait, timeTicks, useControllable, useNow, useRoving, useSize, TimeMore, TimeWires, TimeGhost, type LanePlace, type Run, type RunStatus, type Span, type TimeLane, type TimeLink } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Plan vs Actual – whether a run keeps to its plan, and if not, which step made it late.
 * Built for this kit from specs/components/plan-vs-actual.md, on the lanes shared with blocked-on-you.
 *
 * Two schedules are worked out from the same steps. The plan knows only planned lengths and what waits for what, so
 * nothing that happens can move an outline. The forecast takes what is known and lets the rest slide after it. Amber
 * is only the time a step itself took too long: a step that merely started late stays gray, or everything behind one
 * slow step would look guilty.
 */

export type PlanStep = {
  /** The id of its span, once there is one */
  id: string;
  name: string;
  /** How long it was planned to take, in ms */
  length: number;
  /** Ids of the steps that have to finish first. Without any it was planned to start at 0 */
  dependsOn?: string[];
};

export type PlanVsActualProps = {
  plan: PlanStep[];
  /** What happened. A span belongs to the step with the same id; the others are left out */
  run: Pick<Run, "spans" | "startedAt" | "status" | "endedAt">;
  /** Ms since the run started. Without it the component keeps its own clock while the run goes on */
  now?: number;
  /** The step whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a step */
  onOpen?: (step: PlanStep) => void;
  /** Steps before the rest folds away. One at work, waiting, failed or too long is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

export type Forecast = {
  step: PlanStep;
  planned: { start: number; end: number };
  /** What happened, or what is expected. Null while nobody can say: a step before it failed, or the run is over */
  start: number | null;
  end: number | null;
  status: RunStatus;
  span?: Span;
  /** Ms it took longer than planned; below zero it was faster */
  over: number;
};

/** Both schedules, step by step. `finish.expected` is null when it can't be known */
export function forecast(plan: PlanStep[], run: Pick<Run, "spans" | "status">, now: number): { rows: Forecast[]; finish: { planned: number; expected: number | null } } {
  const byId = new Map(plan.map((s) => [s.id, s]));
  const spans = new Map(run.spans.map((s) => [s.id, s]));
  const before = (s: PlanStep) => (s.dependsOn ?? []).flatMap((id) => byId.get(id) ?? []);
  const done = new Map<string, Forecast>();
  const open = new Set<string>();
  const visit = (step: PlanStep): Forecast => {
    const known = done.get(step.id);
    if (known) return known;
    open.add(step.id);
    // A loop is cut where it closes
    const deps = before(step).filter((d) => !open.has(d.id)).map(visit);
    open.delete(step.id);
    const start = deps.reduce((m, d) => Math.max(m, d.planned.end), 0);
    const length = Math.max(0, step.length || 0);
    const base = { step, planned: { start, end: start + length } };
    const span = spans.get(step.id);
    let row: Forecast;
    if (span && span.status !== "queued" && span.status !== "skipped") {
      const over = isOver(span.status);
      const to = Math.max(span.start, span.end ?? (over ? span.start : now));
      const took = to - span.start;
      row = { ...base, span, status: span.status, start: span.start, end: over ? to : Math.max(to, span.start + length), over: over ? took - length : Math.max(0, took - length) };
    } else {
      const status = span?.status === "skipped" ? "skipped" : "queued";
      const stuck = isOver(run.status) || deps.some((d) => d.end === null || d.status === "failed" || d.status === "stopped");
      const from = stuck ? null : deps.reduce((m, d) => Math.max(m, d.end ?? 0), status === "skipped" ? 0 : now);
      row = { ...base, span, status, start: from, end: from === null ? null : from + (status === "skipped" ? 0 : length), over: 0 };
    }
    done.set(step.id, row);
    return row;
  };
  const rows = plan.map(visit);
  // A run that is over ended with its last step. One that goes on has no end as long as a step can't say its own
  const ended = isOver(run.status);
  const unknown = !ended && rows.some((r) => r.end === null || r.status === "failed" || r.status === "stopped") && !rows.every((r) => isOver(r.status));
  return {
    rows,
    finish: { planned: rows.reduce((m, r) => Math.max(m, r.planned.end), 0), expected: unknown || !rows.length ? null : rows.reduce((m, r) => Math.max(m, r.end ?? 0), 0) },
  };
}

/** A difference in words: "25 sec", "3 min", "1h 05m" */
export const gapInWords = (ms: number) => {
  const s = Math.round(Math.abs(ms) / 1000);
  return s < 60 ? `${s} sec` : s < 3570 ? `${Math.round(s / 60)} min` : formatDuration(Math.abs(ms));
};

export function PlanVsActual({ plan, run, now: nowProp, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, limit = 14, loading, title = "Plan vs actual", className }: PlanVsActualProps) {
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [near, setNear] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);

  const live = !isOver(run.status) && run.status !== "queued" && run.spans.length > 0;
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const last = run.spans.reduce((m, s) => Math.max(m, s.end ?? s.start), 0);
  const now = nowProp ?? (live ? wall - run.startedAt : run.endedAt !== undefined ? run.endedAt - run.startedAt : last);
  const { rows, finish } = forecast(plan, run, now);

  /* The axis starts out with room for the label behind the finish, so a small delay fits without moving anything */
  const px = width || 500;
  const need = Math.max(finish.planned, finish.expected ?? 0, live ? now : last);
  const span = axisSpan(need * (px / Math.max(px / 2, px - 100)));
  const x = linear([0, span], [0, 100]);

  const all = rows.map((r) => ({ ...r, id: r.step.id }));
  const slow = (r: Forecast) => r.over > Math.max(1000, r.step.length * 0.05);
  const shown = whole ? all : pickLanes(all, limit, (r) => isLive(r.status) || r.status === "failed" || slow(r));
  const lanes: TimeLane[] = [
    ...shown.map((r): TimeLane => ({ id: r.id, label: <><StatusGlyph status={r.status} title={STATUS[r.status].label} /><span title={r.step.name}>{r.step.name}</span></> })),
    { id: "\0finish", label: <span className="ds-plan__finish">Finish</span> },
  ];
  const places = lanePlaces(lanes);
  const end = places.get("\0finish")!;
  const keys = useRoving(shown.length);
  const nameOf = (id: string) => plan.find((s) => s.id === id)?.name ?? id;

  // Pointing at a step draws what it waits for and what waits for it
  const lit = near ?? openId;
  const links = shown.flatMap((r) => (r.step.dependsOn ?? []).flatMap((id): TimeLink[] => {
    const dep = shown.find((d) => d.id === id);
    if (!dep || (lit !== id && lit !== r.id)) return [];
    return [{ id: `${id}>${r.id}`, from: id, to: r.id, start: x(dep.end ?? dep.planned.end), end: x(r.start ?? r.planned.start), active: true }];
  }));

  const late = finish.expected === null ? 0 : finish.expected - finish.planned;
  const onPlan = Math.abs(late) < Math.max(1000, finish.planned * 0.01);
  const than = onPlan ? "on plan" : `${gapInWords(late)} ${late > 0 ? "later" : "earlier"} than planned`;
  const culprit = rows.find((r) => r.status === "failed" || r.status === "stopped");
  const started = run.spans.length > 0;
  const finished = run.status === "done";
  const sum = !started ? <>Planned to take <strong>{gapInWords(finish.planned)}</strong></>
    : isOver(run.status) && !finished ? <>{STATUS[run.status].label} with <strong>{rows.filter((r) => r.status === "done").length} of {plural(rows.length, "step")}</strong> done</>
    : finish.expected === null ? <>Nobody can say when it finishes{culprit && `, because “${culprit.step.name}” ${culprit.status === "failed" ? "failed" : "was stopped"}`}</>
    : <>{finished ? "Finished" : "Expected to finish"} <strong>{than}</strong></>;
  const picked = rows.find((r) => r.step.id === openId);
  const feeds = picked ? plan.filter((s) => s.dependsOn?.includes(picked.step.id)) : [];
  const clock = (a: number, b: number) => `${formatClock(a)} to ${formatClock(b)}`;

  return (
    <section className={cx("ds-plan", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="plan-vs-actual">{css}</Style>
      <header>
        <h3>{title}</h3>
        {!loading && started && <StatusTag status={run.status} />}
      </header>
      {loading && !plan.length ? (
        <>
          <p className="ds-plan__sum"><Skeleton line="20px" width={196} height={10} /></p>
          <TimeWait label="Loading the plan" head="Step" />
        </>
      ) : !plan.length ? (
        <p className="ds-plan__empty">No plan yet. Its steps show up here before the first one starts.</p>
      ) : (
        <>
          <p className="ds-plan__sum">{sum}</p>
          <TimeLanes lanes={lanes} head="Step" field={field}>
            <TimeTicks ticks={timeTicks(span, px)} place={x} label={formatClock} />
            <i className="ds-plan__line" style={{ insetInlineStart: `${x(finish.planned)}%` }} />
            {finish.expected !== null && started && <i className="ds-plan__line" data-expected="" data-late={(!onPlan && late > 0) || undefined} style={{ insetInlineStart: `${x(finish.expected)}%` }} />}
            {live && <TimeNow at={`${x(now)}%`} />}
            <TimeWires links={links} layout={shown.map((r) => r.id).join()}>
              {shown.map((r) => <TimeGhost key={r.id} id={r.id} place={places.get(r.id)!} start={x(r.planned.start)} end={x(r.planned.end)} />)}
              <ul aria-label="Steps">
                {shown.map((r, i) => {
                  const place = places.get(r.id)!;
                  const began = !!r.span && r.status !== "queued" && r.status !== "skipped";
                  const goesOn = began && !isOver(r.status);
                  const from = r.start ?? r.planned.start;
                  const to = goesOn ? Math.max(now, from) : (r.end ?? r.planned.end);
                  const tooLong = began && slow(r);
                  const { ref, ...item } = keys.item(i);
                  const word = r.status === "waiting" || r.status === "failed" || r.status === "stopped" ? STATUS[r.status].label : "";
                  const extra = tooLong ? `${gapInWords(r.over)} over` : "";
                  const took = began ? formatDuration(to - from, true) : r.status === "skipped" ? STATUS.skipped.label : "";
                  const text = [word, took, extra].filter(Boolean).join("  ");
                  // Outside of the outline too, or the label would cut a piece out of it
                  const right = Math.max(to, r.planned.end);
                  const left = Math.min(from, r.planned.start);
                  const side = fits(text, px * (1 - x(right) / 100)) ? "after" : fits(text, px * (x(left) / 100)) ? "before" : null;
                  return (
                    <li key={r.id}>
                      <TimeBar
                        id={r.id} place={place} start={x(from)} end={x(to)} open={goesOn} hatched={r.status === "waiting"}
                        color={r.start === null ? "transparent" : r.status === "failed" ? "var(--ds-red)" : r.status === "waiting" ? "var(--ds-orange)" : r.status === "running" ? "var(--ds-accent)" : began ? "var(--ds-kind-agent)" : "var(--ds-border-strong)"}
                        name={`${r.step.name}, ${STATUS[r.status].label}${began ? `, ${gapInWords(r.step.length)} planned${extra && `, ${extra}`}` : r.start === null ? "" : `, expected at ${formatClock(from)}`}`}
                        expanded={openId === r.id} onOpen={(el) => { anchor.current = el; setOpenId(openId === r.id ? null : r.id); }}
                        keys={{ ...item, ref, onFocus: () => { item.onFocus(); setNear(r.id); }, onBlur: () => setNear(null), onPointerEnter: () => setNear(r.id), onPointerLeave: () => setNear(null) }}
                      />
                      {tooLong && <TimeBar id={`${r.id}/over`} place={place} start={x(from + r.step.length)} end={x(to)} color="var(--ds-amber)" open={goesOn} />}
                      {text && side && <Beside place={place} at={x(side === "after" ? right : left)} side={side}>{word && <em {...(r.status === "waiting" ? { "data-ask": "" } : { "data-bad": "" })}>{word}</em>}{took}{extra && <em data-ask="">{extra}</em>}</Beside>}
                    </li>
                  );
                })}
              </ul>
            </TimeWires>
            {/* The two labels stand on the outer sides of the two lines, so they never meet */}
            <Beside place={end} at={x(finish.planned)} side={late < 0 && !onPlan ? "after" : "before"}>Planned {formatClock(finish.planned)}</Beside>
            {started && finish.expected !== null && <Beside place={end} at={x(finish.expected)} side={late < 0 && !onPlan ? "before" : "after"}>{isOver(run.status) ? "Ended" : "Expected"} <em {...(late > 0 && !onPlan ? { "data-ask": "" } : {})}>{formatClock(finish.expected)}</em></Beside>}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} what="step" onToggle={() => setWhole(!whole)} />}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.step.name ?? ""} who={picked && <StatusTag status={picked.status} />} text={picked?.span?.detail} wrong={picked?.span?.error}
        facts={picked && [
          ["Planned", clock(picked.planned.start, picked.planned.end)],
          ...(picked.start === null || picked.end === null ? [] : [[picked.status === "queued" ? "Expected" : isOver(picked.status) ? "Happened" : "So far", clock(picked.start, isOver(picked.status) || picked.status === "queued" ? picked.end : Math.max(now, picked.start))] as [string, ReactNode]]),
          ...(slow(picked) ? [["Too long by", gapInWords(picked.over)] as [string, ReactNode]] : []),
          ...(picked.step.dependsOn?.length ? [["Waits for", picked.step.dependsOn.map(nameOf).join(", ")] as [string, ReactNode]] : []),
          ...(feeds.length ? [["Holds up", feeds.map((s) => s.name).join(", ")] as [string, ReactNode]] : []),
        ]}
        onOpen={picked && onOpen ? () => onOpen(picked.step) : undefined}
      />
      <Announce>{loading || !started ? "" : `${STATUS[run.status].label}, ${finish.expected === null ? "finish not known" : onPlan ? "on plan" : late > 0 ? "later than planned" : "earlier than planned"}`}</Announce>
    </section>
  );
}

/** A label at a moment, not at a bar */
const Beside = ({ place, at, side, children }: { place: LanePlace; at: number; side: "before" | "after"; children: ReactNode }) => (
  <TimeSpot place={place} className="ds-plan__label" style={{ insetInlineStart: `${at}%` }}><span className="ds-time__label" data-side={side} aria-hidden="true">{children}</span></TimeSpot>
);

const css = `
.ds-plan { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-plan header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-plan h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-plan__sum { margin: 0; padding: 2px 16px 12px; color: var(--ds-muted); text-wrap: pretty; overflow-wrap: anywhere; }
.ds-plan__sum strong { font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-plan__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
.ds-plan__finish { color: var(--ds-muted); }
.ds-plan__label { pointer-events: none; }
.ds-plan__line { position: absolute; inset-block: 24px 0; width: 0; border-inline-start: 1px dashed var(--ds-placeholder); pointer-events: none; }
.ds-plan__line[data-expected] { border-inline-start: 1px solid var(--ds-muted); }
.ds-plan__line[data-late] { border-color: var(--ds-amber); }
.ds-plan .ds-time__more { margin-top: 4px; }
.ds-plan .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
`;
