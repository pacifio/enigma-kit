"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, fits, isLive, isOver, kindColor, lanePlaces, linear, pickLanes, plural, STATUS, StatusGlyph, StatusTag, stretch, Style, TimeBar, TimeCard, TimeLanes, TimeNow, TimeTicks, TimeWait, useAction, useControllable, useNow, useRoving, useSize, calendarAxis, TimeGhost, type Run, type RunStatus, type Span, type SpanKind, type TimeLane, formatDate } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";

/*
 * Workflow Run Timeline – the runs of an automation next to each other on a calendar, with what is planned next.
 * Built for this kit from specs/components/workflow-run-timeline.md, on the lanes shared with blocked-on-you.
 *
 * The axis never looks at the runs. It shows a length of time that somebody chose, and cuts off what reaches out of
 * it, so a run that has waited for days fades out at the edge instead of squeezing the others. Everything that is text
 * asks first whether there is room: a label goes behind its run, else before it, else it is only in the card.
 */

/** A run that is still planned has the status "queued". `startedAt` is then the planned time, and `endedAt` when it should be over */
export type WorkflowRun = Pick<Run, "id" | "title" | "status" | "startedAt"> & Partial<Pick<Run, "endedAt" | "spans">> & {
  /** Who or what it is about */
  subject?: string;
};
export type TimeRange = [from: number, to: number];

export type WorkflowRunTimelineProps = {
  /** Phases are the steps right below the root of the spans, or the roots if there are several */
  runs: WorkflowRun[];
  /** Epoch ms. null, or left out, follows now */
  range?: TimeRange | null;
  defaultRange?: TimeRange | null;
  onRangeChange?: (range: TimeRange | null) => void;
  /** How much time it shows while it follows now, in ms. A day unless you say so */
  span?: number;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  /** Shows Open in the card of a run */
  onOpen?: (run: WorkflowRun) => void;
  /** The answer to a run that waits. Return a promise and the card waits for it; if it rejects, the reason is shown */
  onApprove?: (run: WorkflowRun) => void | Promise<unknown>;
  onReject?: (run: WorkflowRun) => void | Promise<unknown>;
  /** Runs before the rest folds away. One at work, waiting or failed is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const [MIN, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const say = (at: number, how: Intl.DateTimeFormatOptions) => formatDate(at, how);

/** "Dec 3, 9:15 AM", and for less than ten minutes the seconds too */
const moment = (at: number, near = false) => say(at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(near && { second: "2-digit" }) });
function rangeInWords([a, b]: TimeRange): string {
  if (b - a >= 2 * DAY) return `${say(a, { month: "short", day: "numeric" })} – ${say(b, { month: "short", day: "numeric" })}`;
  if (b - a >= HOUR * 12) return [a, b].map((t) => say(t, { month: "short", day: "numeric", hour: "numeric" })).join(" – ");
  const near = b - a < 10 * MIN;
  const same = new Date(a).toDateString() === new Date(b).toDateString();
  return `${moment(a, near)} – ${same ? say(b, { hour: "numeric", minute: "2-digit", ...(near && { second: "2-digit" }) }) : moment(b, near)}`;
}

/** The phases of a run: the steps right below its root, or the roots if there are several */
export function phasesOf(spans: Span[] = []): Span[] {
  const known = new Set(spans.map((s) => s.id));
  const roots = spans.filter((s) => !s.parentId || !known.has(s.parentId));
  const below = roots.length === 1 ? spans.filter((s) => s.parentId === roots[0].id) : [];
  return (below.length ? below : roots).filter((s) => s.status !== "queued" && s.status !== "skipped").sort((a, b) => a.start - b.start);
}

/** Where a run lies, epoch ms. One that goes on reaches to now; a planned one that is overdue waits at now */
export function runSpan(run: WorkflowRun, now: number): TimeRange {
  if (run.status === "queued") {
    const start = Math.max(now, run.startedAt);
    return [start, start + Math.max(0, (run.endedAt ?? run.startedAt) - run.startedAt)];
  }
  const last = (run.spans ?? []).reduce((m, s) => Math.max(m, s.end ?? s.start), 0);
  const end = run.endedAt ?? (isOver(run.status) ? run.startedAt + last : now);
  return [run.startedAt, Math.max(run.startedAt, end)];
}

const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
const KIND: Record<SpanKind, string> = { agent: "Agent", llm: "Model", tool: "Tool", human: "Person" };

export function WorkflowRunTimeline({ runs, range: rangeProp, defaultRange = null, onRangeChange, span = DAY, now: nowProp, onOpen, onApprove, onReject, limit = 12, loading, title = "Runs", className }: WorkflowRunTimelineProps) {
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [fixed, setRange] = useControllable<TimeRange | null>(rangeProp, defaultRange, onRangeChange);
  const [openId, setOpenId] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const { busy, error, run: act, clearError } = useAction<"approve" | "reject">(root, anchor);
  const px = width || 500;

  // Once per px or so. A calendar of a week doesn't need a new picture every second
  const now = useNow(nowProp === undefined, Math.min(60_000, Math.max(1000, span / 600)), nowProp);
  // Behind now there is always room for "Needs you 12m"
  const ahead = Math.max(0.25, Math.min(0.5, 108 / px));
  const [from, to] = fixed ?? [now - span * (1 - ahead), now + span * ahead];
  const length = Math.max(1, to - from);
  const x = linear([from, from + length], [0, 100]);
  const wide = (a: number, b: number) => ((b - a) / length) * px;
  const axis = calendarAxis(from, to, px);

  const waiting = runs.filter((r) => r.status === "waiting");
  const seen = runs.map((run) => ({ run, span: runSpan(run, now) })).filter(({ span: [a, b] }) => b >= from && a <= to).sort((a, b) => b.span[0] - a.span[0]);
  const shown = whole ? seen : pickLanes(seen, limit, ({ run }) => isLive(run.status) || run.status === "failed");
  const lanes = shown.map(({ run }): TimeLane => ({ id: run.id, label: <><StatusGlyph status={run.status} /><span title={[run.title, run.subject].filter(Boolean).join(", ")}>{run.title}{run.subject && <small>{run.subject}</small>}</span></> }));
  const places = lanePlaces(lanes);
  const keys = useRoving(shown.length, { orientation: "both" });

  const picked = shown.find((s) => s.run.id === openId);
  const lit = picked ?? shown.find((s) => s.run.id === at);
  // Px that a bar reaches over the edges, where it fades. More would only make it slow
  const cut = (t: number) => Math.max(-20, Math.min(120, x(t)));

  const drawn = shown.map((s) => {
    const [a, b] = s.span;
    const planned = s.run.status === "queued";
    // Phases narrower than their edges would be a row of stripes. Then the run is one bar in the color of its status
    const phases = !planned && wide(a, b) >= 16 ? phasesOf(s.run.spans) : [];
    const word = s.run.status === "waiting" || s.run.status === "failed" ? STATUS[s.run.status].label : "";
    const more = planned ? say(s.run.startedAt, { ...(length >= 2 * DAY && { weekday: "short" }), hour: "numeric", minute: "2-digit" }) : stretch(b - a);
    const text = [word, more].filter(Boolean).join(" ");
    const end = planned ? Math.max(b, a + (length / px) * 12) : b;
    const side = b <= to && fits(text, wide(end, to) + 12) ? "after" as const : a >= from && fits(text, wide(from, a)) ? "before" as const : undefined;
    return { ...s, a, b, end, planned, phases, word, more, side };
  });
  const kinds = (["agent", "llm", "tool", "human"] as const).filter((k) => drawn.some((d) => d.phases.some((p) => p.kind === k && p.status !== "failed" && p.status !== "waiting")));
  const legend = !kinds.length ? [] : [...kinds.map((k) => [KIND[k], kindColor[k]]), ...(drawn.some((d) => d.planned) ? [["Planned", ""]] : [])];

  const move = (by: -1 | 1) => { setOpenId(null); setRange([from + (by * length) / 2, to + (by * length) / 2]); };
  const answer = (kind: "approve" | "reject", run: WorkflowRun) => void act(kind, () => (kind === "approve" ? onApprove : onReject)?.(run), { done: () => setOpenId(null), fallback: "Your answer didn't arrive. The run still waits." });
  const asks = picked?.run.status === "waiting";
  const human = asks ? picked.run.spans?.find((s) => s.status === "waiting") : undefined;
  const inside = picked ? phasesOf(picked.run.spans) : [];
  const words = rangeInWords([from, to]);

  return (
    <section ref={root} className={cx("ds-wrt", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="workflow-run-timeline">{css}</Style>
      <header>
        <h3>{title}</h3>
        {waiting.length > 0 && <StatusTag status="waiting" label={waiting.length > 1 ? `${waiting.length} need you` : undefined} />}
        {runs.length > 0 && (
          <div className="ds-wrt__range" role="group" aria-label="Range">
            <span>{words}</span>
            {/* Always there, so that the arrows don't jump away from the pointer */}
            <Button size="sm" variant="ghost" disabled={!fixed} onClick={() => { setOpenId(null); setRange(null); }}>Now</Button>
            <IconButton size="sm" icon={ArrowLeft01Icon} label="Earlier" onClick={() => move(-1)} />
            <IconButton size="sm" icon={ArrowRight01Icon} label="Later" onClick={() => move(1)} />
          </div>
        )}
      </header>
      {loading && !runs.length ? <TimeWait label="Loading the runs" head="Run" /> : !runs.length ? (
        <p className="ds-wrt__empty">It hasn't run yet. Every run shows up here, and the next one as soon as it is planned.</p>
      ) : (
        <>
          <TimeLanes lanes={lanes} head="Run" field={field}>
            {lit && <i className="ds-wrt__lit" aria-hidden="true" style={{ insetInlineStart: `${Math.max(0, x(lit.span[0]))}%`, insetInlineEnd: `${Math.max(0, 100 - x(lit.span[1]))}%` }} />}
            <TimeTicks ticks={axis.ticks} place={x} label={axis.label} />
            {now >= from && now <= to && <TimeNow at={`${x(now)}%`} />}
            <div className="ds-wrt__clip">
              <ul aria-label={title}>
                {drawn.map(({ run, a, end, b, planned, phases, word, more, side }, i) => {
                  const place = places.get(run.id)!;
                  const { ref, ...item } = keys.item(i) as { ref: unknown; onFocus?: () => void } & Record<string, unknown>;
                  const label = side && <>{word && <em data-ask={run.status === "waiting" ? "" : undefined} data-bad={run.status === "failed" ? "" : undefined}>{word}</em>}{more}</>;
                  return (
                    <li key={run.id} data-planned={planned || undefined} onPointerEnter={() => setAt(run.id)} onPointerLeave={() => setAt(null)}>
                      {planned && <TimeGhost id={run.id} place={place} start={cut(a)} end={cut(end)} />}
                      <TimeBar
                        id={run.id} place={place} start={cut(a)} end={cut(end)} color={phases.length ? "var(--ds-border-strong)" : COLOR[run.status] ?? "var(--ds-kind-agent)"} open={isLive(run.status)} hatched={run.status === "waiting" && !phases.length} title={run.title}
                        name={[run.title, run.subject, planned ? `planned for ${moment(run.startedAt)}` : `${STATUS[run.status].label}, ${moment(a)}, ${isOver(run.status) ? "took" : "for"} ${stretch(b - a)}`].filter(Boolean).join(", ")}
                        expanded={openId === run.id} onOpen={(el) => { anchor.current = el; clearError(); setOpenId(openId === run.id ? null : run.id); }}
                        keys={{ ...item, ref, onFocus: () => { item.onFocus?.(); setAt(run.id); }, onBlur: () => setAt(null) }} label={label} side={side}
                      />
                      {phases.map((p) => {
                        const waits = p.status === "waiting";
                        const until = a + (p.end ?? (isLive(p.status) ? b - a : p.start));
                        return a + p.start > to || until < from ? null : <TimeBar key={p.id} id={`${run.id}/${p.id}`} place={place} start={cut(a + p.start)} end={cut(until)} color={waits || p.status === "failed" ? COLOR[p.status]! : kindColor[p.kind]} hatched={waits} open={isLive(p.status)} />;
                      })}
                    </li>
                  );
                })}
              </ul>
            </div>
          </TimeLanes>
          {!shown.length && <p className="ds-wrt__empty">No run between {words.replace(" – ", " and ")}.</p>}
          {(shown.length < seen.length || whole) && <button type="button" className="ds-time__more" onClick={() => setWhole(!whole)}>{whole ? "Show fewer" : plural(seen.length - shown.length, "more run")}</button>}
          {legend.length > 0 && <ul className="ds-wrt__legend" aria-hidden="true">{legend.map(([name, color]) => <li key={name}><i data-planned={!color || undefined} style={{ background: color || undefined }} />{name}</li>)}</ul>}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.run.title ?? ""} who={picked && <>{picked.run.subject}<StatusTag status={picked.run.status} label={picked.run.status === "queued" ? "Planned" : undefined} /></>}
        text={human?.detail ?? human?.name} wrong={picked?.run.spans?.find((s) => s.status === "failed" && s.error)?.error}
        facts={picked && [
          [picked.run.status === "queued" ? "Planned for" : "Started", moment(picked.run.startedAt, length < 10 * MIN)],
          ...(picked.run.status === "queued" ? (picked.run.endedAt !== undefined ? [["Takes about", stretch(picked.run.endedAt - picked.run.startedAt)] as [string, string]] : []) : [[isOver(picked.run.status) ? "Took" : "So far", stretch(picked.span[1] - picked.span[0])] as [string, string]]),
          ...inside.slice(0, 6).map((p): [string, ReactNode] => [p.name, p.status === "failed" ? "Failed" : stretch((p.end ?? (isLive(p.status) ? picked.span[1] - picked.span[0] : p.start)) - p.start)]),
          ...(inside.length > 6 ? [["", plural(inside.length - 6, "more step")] as [string, string]] : []),
        ]}
        busy={busy} error={error?.text} onApprove={asks && onApprove ? () => answer("approve", picked.run) : undefined} onReject={asks && onReject ? () => answer("reject", picked.run) : undefined} onOpen={picked && onOpen ? () => onOpen(picked.run) : undefined}
      />
      <Announce>{loading || !runs.length ? "" : `${fixed ? `${words}, ${plural(seen.length, "run")}. ` : ""}${waiting.length ? `${plural(waiting.length, "run")} ${waiting.length === 1 ? "needs" : "need"} you` : ""}`}</Announce>
    </section>
  );
}

const css = `
.ds-wrt { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-wrt header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 8px 8px 8px 16px; min-height: 28px; }
.ds-wrt h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-wrt__range { display: flex; align-items: center; gap: 2px; margin-inline-start: auto; }
.ds-wrt__range > button { flex: none; }
.ds-wrt__range > span { margin-inline-end: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-wrt .ds-time__names small { margin-inline-start: 6px; }
.ds-wrt ul { list-style: none; margin: 0; padding: 0; }
/* As wide as the space around the field, where bars that reach out of it fade away */
.ds-wrt__clip { position: absolute; inset-block: 0; inset-inline: -12px -16px; overflow-x: clip; mask-image: linear-gradient(to right, transparent, var(--ds-ink) 12px calc(100% - 16px), transparent); mask-mode: alpha; }
.ds-wrt__clip:dir(rtl) { mask-image: linear-gradient(to left, transparent, var(--ds-ink) 12px calc(100% - 16px), transparent); }
.ds-wrt__clip > ul { position: absolute; inset-block: 0; inset-inline: 12px 16px; }
.ds-wrt__clip .ds-time__bar[data-bar*="/"] { pointer-events: none; }
/* What waits for a person stands out of the track */
.ds-wrt__clip .ds-time__bar[data-hatched]::before { top: calc(var(--bar, 8px) - 3px); height: 18px; }
.ds-wrt__clip li[data-planned] .ds-time__bar::before { background: none; box-shadow: none; }
.ds-wrt__clip li[data-planned]:hover .ds-ghost { border-color: var(--ds-ink); }
.ds-wrt__lit { position: absolute; inset-block: 24px 0; background: var(--ds-subtle); }
.ds-wrt__legend { display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 8px 16px 12px !important; border-top: 0.5px solid var(--ds-border); font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-wrt__legend li { display: flex; align-items: center; gap: 6px; }
.ds-wrt__legend i { box-sizing: border-box; width: 8px; height: 8px; border-radius: 2.5px; }
.ds-wrt__legend i[data-planned] { border: 1px dashed var(--ds-muted); }
.ds-wrt .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-wrt .ds-time__card dt { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; }
.ds-wrt .ds-time__card dd { flex: none; text-align: end; }
.ds-wrt__empty { margin: 0; padding: 20px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
@container (max-width: 520px) {
  .ds-wrt__range { flex: 1 0 100%; margin: 0; }
  .ds-wrt__range > span { margin-inline-end: auto; }
}
`;
