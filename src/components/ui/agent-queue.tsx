"use client";

import { MinusSignIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { useId, useMemo, useRef, useState } from "react";
import { AgentMark, Announce, areaPath, cx, DiagramHead, formatNumber, formatClock, formatDuration, formatRough, Hidden, linear, niceTicks, NodeDetails, plural, STATUS, StatusGlyph, Style, useAction, useControllable, useGlide, useNow, useRoving, useSize, BoardColumn, BoardColumns, useKeptFocus, type Agent, type Fact, type Point, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Queue – the work that waits for your agents, what is in their slots, and whether the backlog grows or drains.
 * Built for this kit from specs/components/agent-queue.md, on the columns of delegate-board.
 *
 * The list and the chart are both counted from the same jobs, so they can't disagree, not even when the clocks of a
 * server and a browser do. A slot belongs to a worker, but it is the job that decides how long it stays: take a worker
 * away and its slot is still there, marked as closing, until the job in it is over.
 */

export type WorkJob = {
  id: string;
  name: string;
  status: Extract<RunStatus, "queued" | "running" | "done" | "failed">;
  /** Epoch ms, like every time here. A retry is the same id, queued again with a new enqueuedAt and attempt + 1 */
  enqueuedAt: number;
  startedAt?: number;
  endedAt?: number;
  /** Id of the worker that has it */
  worker?: string;
  /** 0 to 1. Without it the bar follows `estimate`, without both there is none */
  progress?: number;
  /** Ms it will probably take */
  estimate?: number;
  /** Goes before all others that wait */
  urgent?: boolean;
  /** 1 for the first try */
  attempt?: number;
  /** What it is about, in the details */
  detail?: string;
  error?: string;
};
export type QueueWorker = Pick<Agent, "id" | "name" | "color">;
/** The provider lets nothing through. Past ones stay on the chart */
export type RateLimit = { from: number; until: number };

export type AgentQueueProps = {
  /** All that wait and run, and those that ended within `span` */
  jobs: WorkJob[];
  /** One slot each. Leave out a worker that is still busy and its slot closes after the job */
  workers: QueueWorker[];
  rateLimits?: RateLimit[];
  /** Nothing new starts, what runs goes on */
  paused?: boolean;
  defaultPaused?: boolean;
  /** Shows Pause */
  onPausedChange?: (paused: boolean) => void;
  /** Shows a minus and a plus for the number of slots */
  onSlotsChange?: (slots: number) => void;
  minSlots?: number;
  maxSlots?: number;
  /** More waiting jobs than this mean trouble. A dashed line on the chart */
  overload?: number;
  /** Ms the chart looks back */
  span?: number;
  /** Counts since the start of the day, when `jobs` holds only the recent ones */
  totals?: { done?: number; failed?: number };
  /** The job whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Buttons in the details: Move to front, Cancel, Try again. Return a promise and they wait for it */
  onPromote?: (id: string) => void | Promise<unknown>;
  onCancel?: (id: string) => void | Promise<unknown>;
  onRetry?: (id: string) => void | Promise<unknown>;
  /** Waiting jobs before "more" */
  limit?: number;
  title?: string;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** Who is next: the urgent ones, then whoever came first */
export function inLine(jobs: readonly WorkJob[]): WorkJob[] {
  return jobs.filter((j) => j.status === "queued").sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || a.enqueuedAt - b.enqueuedAt);
}

export type Slot = { id: string; worker: QueueWorker; job?: WorkJob; /** Its worker was taken away and it ends with this job */ closing?: boolean };

/**
 * One slot per worker, in their order. Every running job gets one, whatever the list of workers says: the slot of a
 * worker that is gone stays at the end until its job is over. `known` has the names of the ones that left
 */
export function slotsOf(workers: readonly QueueWorker[], jobs: readonly WorkJob[], known: ReadonlyMap<string, QueueWorker> = new Map()): Slot[] {
  const running = jobs.filter((j) => j.status === "running").sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const taken = new Set<string>();
  const slots: Slot[] = workers.map((worker) => {
    const job = running.find((j) => j.worker === worker.id);
    if (job) taken.add(job.id);
    return { id: worker.id, worker, job };
  });
  for (const job of running) {
    if (taken.has(job.id)) continue;
    const free = job.worker === undefined ? slots.find((s) => !s.job) : undefined;
    if (free) free.job = job;
    else slots.push({ id: `${job.worker} ${job.id}`, worker: known.get(job.worker ?? "") ?? { id: job.worker ?? job.id, name: job.worker ?? "Another worker" }, job, closing: !workers.some((w) => w.id === job.worker) });
  }
  return slots;
}

/** How many waited from `since` until now, a step per change. The last one is always as many as wait in the list */
export function depthOver(jobs: readonly WorkJob[], since: number, now: number): { at: number; depth: number }[] {
  const change = new Map<number, number>();
  const add = (at: number, by: number) => change.set(at, (change.get(at) ?? 0) + by);
  let last = 0;
  for (const j of jobs) {
    const from = Math.min(now, Math.max(since, j.enqueuedAt));
    if (j.status === "queued") {
      last++;
      add(from, 1);
      continue;
    }
    // A start in the future is a clock that runs ahead. The list says it no longer waits, so it doesn't
    const to = Math.min(now, j.startedAt ?? j.endedAt ?? j.enqueuedAt);
    if (to > from) (add(from, 1), add(to, -1));
  }
  const out: { at: number; depth: number }[] = [{ at: since, depth: change.get(since) ?? 0 }];
  for (const at of [...change.keys()].filter((t) => t > since).sort((a, b) => a - b)) {
    const depth = out[out.length - 1].depth + change.get(at)!;
    if (depth !== out[out.length - 1].depth) out.push({ at, depth });
  }
  out.push({ at: now, depth: last });
  return out;
}

const DONE = 3;
/** Exact, because the chart says it too. None is said in words below */
const many = (n: number) => (n ? formatNumber(n) : undefined);
const latest = (jobs: readonly WorkJob[], status: WorkJob["status"]) => jobs.filter((j) => j.status === status).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
const tries = (j: WorkJob) => (j.attempt ?? 1) > 1 && <Badge>Try {j.attempt}</Badge>;

export function AgentQueue({
  jobs, workers, rateLimits = [], paused: pausedProp, defaultPaused = false, onPausedChange, onSlotsChange, minSlots = 1, maxSlots = 8, overload, span = 120_000, totals,
  open: openProp, defaultOpen = null, onOpenChange, onPromote, onCancel, onRetry, limit = 5, title = "Queue", now: nowProp, loading, className,
}: AgentQueueProps) {
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [paused, setPaused] = useControllable(pausedProp, defaultPaused, onPausedChange);
  const [all, setAll] = useState(false);
  const root = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const now = useNow(jobs.length > 0, 1000, nowProp);
  const { busy, error, run, clearError } = useAction<"front" | "cancel" | "retry">(root, heading);
  // Their names, for the slots that are still closing
  const known = useRef(new Map<string, QueueWorker>());
  for (const w of workers) known.current.set(w.id, w);

  const line = inLine(jobs);
  const waiting = all ? line : line.slice(0, limit);
  const more = line.length - waiting.length;
  const slots = slotsOf(workers, jobs, known.current);
  const [done, failed] = [latest(jobs, "done"), latest(jobs, "failed")];
  const block = rateLimits.find((r) => r.from <= now && now < r.until);
  const over = overload !== undefined && line.length > overload;
  const free = slots.filter((s) => !s.job).length;
  useGlide(flow);
  useKeptFocus(flow, () => heading.current);

  const shown = [...waiting, ...slots.flatMap((s) => (s.job ? [s.job] : [])), ...done.slice(0, DONE), ...failed.slice(0, DONE)];
  const roving = useRoving(shown.length, { orientation: "both" });
  const open = jobs.find((j) => j.id === openId);
  const props = (job: WorkJob) => ({
    ...roving.item(shown.indexOf(job)), "data-card": job.id, "data-glide": job.id, "aria-haspopup": "dialog" as const, "aria-expanded": openId === job.id,
    onClick: () => (clearError(), setOpen(openId === job.id ? null : job.id)),
  });
  const act = (what: "front" | "cancel" | "retry", id: string, call: (id: string) => unknown) => void run(what, () => call(id), { done: () => setOpen(null) });

  const state = loading ? "" : block ? `Rate limited, goes on in ${formatClock(block.until - now + 999)}` : paused ? "Paused, nothing new starts" : over ? `Overloaded, more than ${overload} wait` : !slots.length ? "No slots, nothing can start" : free === slots.length ? "Nothing is running" : free ? `${plural(free, "slot")} free` : "Every slot is busy";
  const news = [block ? "Rate limited" : paused ? "Paused" : "", over && "Overloaded", failed.length > 0 && `${totals?.failed ?? failed.length} failed`, plural(workers.length, "slot")].filter(Boolean).join(", ");

  return (
    <section ref={root} className={cx("ds-agq", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-queue">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={<span className="ds-agq__state" data-warn={!!block || (over && !paused) || undefined}>{state}</span>}>
        {onPausedChange && <Button size="sm" variant="secondary" aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</Button>}
      </DiagramHead>
      <BoardColumns ref={flow} template="minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1fr)">
        <BoardColumn id="waiting" title="Waiting" count={loading ? undefined : many(line.length)}>
          {loading ? <Bones rows={4} height={36} /> : !line.length ? <p className="ds-agq__none">Nothing waits. New jobs line up here.</p> : (
            <ol className="ds-agq__list" aria-label="Waiting, next first">
              {waiting.map((job) => (
                <li key={job.id}>
                  <button type="button" {...props(job)} className="ds-agq__job">
                    <span className="ds-agq__name" title={job.name}>{job.name}</span>
                    {job.urgent && <Badge>Urgent</Badge>}{tries(job)}
                    <Hidden>, waiting for</Hidden><span className="ds-agq__time">{formatDuration(now - job.enqueuedAt, true)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {(more > 0 || (all && line.length > limit)) && <Button size="sm" variant="ghost" className="ds-agq__more" onClick={() => setAll(!all)}>{all ? "Show less" : `${many(more)} more`}</Button>}
        </BoardColumn>
        <BoardColumn
          id="slots" title="Slots" count={loading ? undefined : workers.length}
          end={onSlotsChange && !loading && (
            <>
              <IconButton size="sm" icon={MinusSignIcon} label="One slot less" disabled={workers.length <= minSlots} onClick={() => onSlotsChange(workers.length - 1)} />
              <IconButton size="sm" icon={PlusSignIcon} label="One slot more" disabled={workers.length >= maxSlots} onClick={() => onSlotsChange(workers.length + 1)} />
            </>
          )}
        >
          {loading ? <Bones rows={3} height={52} /> : !slots.length ? <p className="ds-agq__none">No slots. The jobs wait until there is one.</p> : (
            <ul className="ds-agq__list" aria-label="Slots">
              {slots.map(({ id, worker, job, closing }) => (
                <li key={id}>
                  {!job ? <div className="ds-agq__free"><AgentMark id={worker.id} color="var(--ds-placeholder)" /><span className="ds-agq__text"><span className="ds-agq__name">{worker.name}</span><span>{block ? "Waits for the limit" : paused ? "Paused" : "Free"}</span></span></div> : (
                    <button type="button" {...props(job)} className="ds-agq__job" data-slot="">
                      <AgentMark id={worker.id} color={worker.color} working={!block} />
                      <span className="ds-agq__text"><span className="ds-agq__name" title={job.name}>{job.name}</span><Hidden>, running on </Hidden><span>{worker.name}{closing && ", closes after this job"}</span></span>
                      {tries(job)}
                      <span className="ds-agq__time">{formatDuration(now - (job.startedAt ?? now), true)}</span>
                      <Bar job={job} now={now} blocked={!!block} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </BoardColumn>
        <div className="ds-agq__over">
          <BoardColumn id="done" title="Done" count={loading ? undefined : many(totals?.done ?? done.length)}>
            {loading ? <Bones rows={2} height={32} /> : !done.length ? <p className="ds-agq__none">None yet</p> : (
              <ul className="ds-agq__list" aria-label="Done, latest first">
                {done.slice(0, DONE).map((job) => (
                  <li key={job.id}><button type="button" {...props(job)} className="ds-agq__job" data-over=""><StatusGlyph status="done" /><span className="ds-agq__name" title={job.name}>{job.name}</span><Hidden>, took</Hidden><span className="ds-agq__time">{took(job)}</span></button></li>
                ))}
              </ul>
            )}
          </BoardColumn>
          {(failed.length > 0 || !!totals?.failed) && (
            <BoardColumn id="failed" title="Failed" count={many(totals?.failed ?? failed.length)}>
              <ul className="ds-agq__list" aria-label="Failed, latest first">
                {failed.slice(0, DONE).map((job) => (
                  <li key={job.id}><button type="button" {...props(job)} className="ds-agq__job" data-over="" data-tall=""><StatusGlyph status="failed" /><span className="ds-agq__text"><span className="ds-agq__name" title={job.name}>{job.name}</span><span data-wrong="">{job.error ?? "It didn't say why"}</span></span></button></li>
                ))}
              </ul>
            </BoardColumn>
          )}
        </div>
      </BoardColumns>
      <Depth jobs={jobs} now={now} span={span} overload={overload} limits={rateLimits} loading={loading} />
      <NodeDetails
        title={open?.name ?? ""} note={open?.detail} open={!!open} onClose={() => setOpen(null)} rows={open && facts(open, now, line, slots)}
        anchor={{ get current() { return openId === null ? null : (flow.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(openId)}"]`) ?? heading.current); } }}
      >
        {open && (
          <div className="ds-agq__acts">
            {onPromote && open.status === "queued" && line[0] !== open && <Button size="sm" variant="secondary" loading={busy === "front"} disabled={!!busy} onClick={() => act("front", open.id, onPromote)}>Move to front</Button>}
            {onCancel && (open.status === "queued" || open.status === "running") && <Button size="sm" variant="secondary" loading={busy === "cancel"} disabled={!!busy} onClick={() => act("cancel", open.id, onCancel)}>{open.status === "running" ? "Stop it" : "Cancel"}</Button>}
            {onRetry && open.status === "failed" && <Button size="sm" variant="secondary" loading={busy === "retry"} disabled={!!busy} onClick={() => act("retry", open.id, onRetry)}>Try again</Button>}
            {error && <p role="alert">{error.text}</p>}
          </div>
        )}
      </NodeDetails>
      <Announce>{jobs.length ? news : ""}</Announce>
    </section>
  );
}

const took = (j: WorkJob) => (j.startedAt === undefined || j.endedAt === undefined ? "–" : formatDuration(j.endedAt - j.startedAt));

function facts(job: WorkJob, now: number, line: WorkJob[], slots: Slot[]): Fact[] {
  const place = line.indexOf(job) + 1;
  const worker = slots.find((s) => s.job === job)?.worker.name;
  const rows: (Fact | false)[] = [
    { label: "Status", value: STATUS[job.status].label },
    place > 0 && { label: "In line", value: place === 1 ? "Next" : `${place} of ${line.length}` },
    { label: "Waited", value: formatDuration((job.startedAt ?? job.endedAt ?? now) - job.enqueuedAt, true) },
    !!worker && { label: "Slot", value: worker },
    job.startedAt !== undefined && { label: job.endedAt === undefined ? "Runs for" : "Took", value: job.endedAt === undefined ? formatDuration(now - job.startedAt, true) : took(job) },
    job.estimate !== undefined && job.endedAt === undefined && { label: "Expected", value: `about ${formatDuration(job.estimate, true)}` },
    (job.attempt ?? 1) > 1 && { label: "Try", value: String(job.attempt) },
    !!job.error && { label: "Error", value: job.error },
  ];
  return rows.filter((r) => r !== false);
}

/** How far a job is. A guess never fills the bar: only the end does */
function Bar({ job, now, blocked }: { job: WorkJob; now: number; blocked: boolean }) {
  const guess = job.estimate ? Math.min(0.95, Math.max(0, now - (job.startedAt ?? now)) / job.estimate) : undefined;
  const share = job.progress === undefined ? guess : Math.min(1, Math.max(0, job.progress));
  if (share === undefined) return null;
  return <span className="ds-agq__bar" data-blocked={blocked || undefined} aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></span>;
}

const HEIGHT = 104;
const PAD = { left: 28, right: 1, top: 18, bottom: 20 };

/** The backlog over time: a step for each job that came or went */
function Depth({ jobs, now, span, overload, limits, loading }: { jobs: WorkJob[]; now: number; span: number; overload?: number; limits: RateLimit[]; loading?: boolean }) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const since = now - span;
  const steps = useMemo(() => depthOver(jobs, since, now), [jobs, since, now]);
  const peak = Math.max(...steps.map((s) => s.depth));
  const ticks = niceTicks(0, Math.max(4, peak, overload ? overload * 1.15 : 0), 3).filter(Number.isInteger);
  const x = linear([since, now], [PAD.left, width - PAD.right], true);
  const y = linear([0, ticks[ticks.length - 1]], [HEIGHT - PAD.bottom, PAD.top]);
  const points: Point[] = steps.flatMap((s, i) => (i ? [{ x: x(s.at), y: y(steps[i - 1].depth) }, { x: x(s.at), y: y(s.depth) }] : [{ x: x(s.at), y: y(s.depth) }]));
  const d = points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  const blocks = limits.filter((l) => l.until > since && l.from < now);
  const said = `${steps[steps.length - 1].depth} waiting now, at most ${peak} in the last ${formatRough(span)}${overload === undefined ? "" : `, overloaded above ${overload}`}${blocks.length ? `, rate limited ${blocks.length === 1 ? "once" : `${blocks.length} times`}` : ""}`;
  return (
    <figure className="ds-agq__depth">
      <figcaption>Waiting over time</figcaption>
      <div ref={box} role={loading ? undefined : "img"} aria-label={loading ? undefined : said} style={{ height: HEIGHT }}>
        {loading ? <Skeleton width="100%" height={HEIGHT} /> : width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true">
            <defs>
              <pattern id={`${uid}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="var(--ds-orange)" strokeWidth="2" opacity="0.35" /></pattern>
              {overload !== undefined && <clipPath id={`${uid}o`}><rect x={0} y={0} width={width} height={Math.max(0, y(overload) - 1)} /></clipPath>}
            </defs>
            {ticks.map((t) => <g key={t}><line x1={PAD.left} x2={width} y1={y(t)} y2={y(t)} stroke={t ? "var(--ds-grid-line)" : "var(--ds-border-strong)"} /><text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
            {blocks.map((l) => {
              const [a, b] = [x(l.from), x(Math.min(now, l.until))];
              return <g key={l.from}><rect x={a} width={Math.max(2, b - a)} y={PAD.top} height={HEIGHT - PAD.top - PAD.bottom} fill={`url(#${uid}h)`} /><text className="ds-agq__warn" x={Math.min(a, width - 76)} y={12}>Rate limited</text></g>;
            })}
            <path d={areaPath(d, points[0], points[points.length - 1], y(0))} fill="var(--ds-slate)" opacity={0.14} />
            <path d={d} fill="none" stroke="var(--ds-slate)" strokeWidth={1.5} strokeLinejoin="round" />
            {overload !== undefined && (
              <>
                <path d={d} fill="none" stroke="var(--ds-orange)" strokeWidth={1.5} strokeLinejoin="round" clipPath={`url(#${uid}o)`} />
                <line x1={PAD.left} x2={width} y1={y(overload)} y2={y(overload)} stroke="var(--ds-muted)" strokeDasharray="3 4" />
                <text className="ds-agq__halo" x={PAD.left + 4} y={y(overload) - 5}>Overloaded above {overload}</text>
              </>
            )}
            {[0, 0.5, 1].map((s) => <text key={s} x={x(since + s * span)} y={HEIGHT - 4} textAnchor={s === 0 ? "start" : s === 1 ? "end" : "middle"}>{s === 1 ? "Now" : `${formatRough(span * (1 - s))} ago`}</text>)}
          </svg>
        )}
      </div>
    </figure>
  );
}

const Bones = ({ rows, height }: { rows: number; height: number }) => (
  <Loading className="ds-agq__list" label="Loading jobs">{Array.from({ length: rows }, (_, i) => <div key={i} className="ds-agq__bone" style={{ height }}><Skeleton width={`${72 - i * 9}%`} height={10} /></div>)}</Loading>
);

const css = `
.ds-agq { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-agq__state { font-variant-numeric: tabular-nums; }
.ds-agq__state[data-warn] { color: var(--ds-warning); }
.ds-agq__none { margin: 0; padding: 8px 0; color: var(--ds-muted); }
.ds-agq__list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.ds-agq__job, .ds-agq__free, .ds-agq__bone { position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; margin: 0; padding: 0 12px; border: 0; border-radius: var(--ds-radius-lg); }
.ds-agq__job { appearance: none; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.ds-agq__job:hover { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
.ds-agq__job[aria-expanded="true"] { background: linear-gradient(var(--ds-subtle-strong), var(--ds-subtle-strong)), var(--ds-surface); }
.ds-agq__job:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-agq__job[data-slot], .ds-agq__free { height: 52px; }
.ds-agq__free { border: 1px dashed var(--ds-border-strong); padding: 0 11px; color: var(--ds-muted); }
.ds-agq__bone { background: var(--ds-surface); box-shadow: var(--ds-shadow-card); }
/* What is over lies flat, without a card */
.ds-agq__job[data-over] { height: 32px; padding: 0 8px; margin-inline: -8px; width: calc(100% + 16px); background: none; box-shadow: none; color: var(--ds-muted); }
.ds-agq__job[data-over][data-tall] { height: 44px; }
.ds-agq__job[data-over]:hover { background: var(--ds-subtle); }
.ds-agq__job[data-over][aria-expanded="true"] { background: var(--ds-subtle-strong); }
.ds-agq__over .ds-agq__list { gap: 0; }
.ds-agq__over { display: grid; align-content: start; gap: 16px; min-width: 0; }
.ds-agq__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-agq__text { flex: 1; min-width: 0; display: grid; }
.ds-agq__text > :last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-agq__text > [data-wrong] { color: var(--ds-danger); }
.ds-agq__job[data-tall] .ds-agq__name { color: var(--ds-ink); }
.ds-agq__time { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-agq__bar { position: absolute; inset-inline: 12px; bottom: 0; height: 2px; border-radius: 1px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-agq__bar i { display: block; height: 100%; background: var(--ds-accent); }
.ds-agq__bar[data-blocked] i { background: var(--ds-orange); }
.ds-agq .ds-column__end { margin-inline-end: -5px; }
.ds-agq .ds-agq__more { margin-top: 6px; }
.ds-agq__depth { margin: 20px 0 0; padding: 12px 16px 10px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-agq__depth figcaption { margin-bottom: 4px; font-weight: 500; }
.ds-agq__depth svg { display: block; }
.ds-agq__depth text { font: 400 11px/16px var(--ds-font); fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-agq__depth text.ds-agq__warn { fill: var(--ds-warning); }
.ds-agq__depth text.ds-agq__halo { paint-order: stroke; stroke: var(--ds-surface); stroke-width: 4px; }
.ds-agq__acts { display: flex; flex-wrap: wrap; gap: 6px; }
.ds-agq__acts:empty { display: none; }
.ds-agq__acts p { flex-basis: 100%; margin: 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; }
`;
