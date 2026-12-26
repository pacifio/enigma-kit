"use client";

import { ArrowUpDoubleIcon, Cancel01Icon, DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, formatDuration, formatRough, plural, Rolling, stackPlaces, StatusGlyph, StatusTag, Style, useControllable, useDrag, useGlide, useLanding, useNow, type Agent, type RunStatus, type StackPlace } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Task Queue – the jobs waiting for one agent: a small stack at rest, a list to put in order when it is opened.
 * Built for this kit from specs/components/agent-task-queue.md, on the same places as Toaster (stackPlaces).
 *
 * Stack and list are the same cards with two sets of places, so opening it moves them and makes nothing anew. What was
 * hard is that the queue goes on by itself: a job could start just as somebody reaches for it. While they look at the
 * open list the component says so with onHoldChange, and what they drag is known by its id, not by its number.
 */

export type QueueJob = {
  id: string;
  /** A short action: "Refund order 4821" */
  title: string;
  /** Who it is for and what the agent will do. Shown while it is worked on, two lines */
  text?: string;
  /** Ms it will take, a guess */
  eta?: number;
  /** Tool calls it will take */
  tools?: number;
};
export type QueueChange = { type: "move" | "remove" | "undo"; id: string };

export type AgentTaskQueueProps = {
  agent: Pick<Agent, "id" | "name" | "color">;
  /** In the order they run. The first is the one the agent is on */
  jobs: QueueJob[];
  /** How the agent stands with the first job */
  status?: RunStatus;
  /** How far the first job is, 0 to 1. Without it the ring only turns. Leave it at 1 for a second, so the check is seen */
  progress?: number;
  /** Epoch ms when the first job began */
  startedAt?: number;
  /** Jobs done today */
  done?: number;
  /** As a list instead of a stack */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The new order. Without it the list can only be read */
  onJobsChange?: (jobs: QueueJob[], change: QueueChange) => void;
  /** True while someone looks at the open list. Don't start another job then */
  onHoldChange?: (held: boolean) => void;
  /** Jobs in the open list before "Show more" */
  limit?: number;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  loading?: boolean;
  className?: string;
};

const GAP = 6;
const PEEK = 8;

/** The job with this id at another place. The first place belongs to the job the agent is on */
export function moveJob(jobs: QueueJob[], id: string, to: number): QueueJob[] {
  const job = jobs.find((j) => j.id === id);
  if (!job || jobs[0] === job) return jobs;
  const rest = jobs.filter((j) => j !== job);
  const at = Math.min(rest.length, Math.max(1, to));
  return jobs[at] === job ? jobs : [...rest.slice(0, at), job, ...rest.slice(at)];
}

/** Where a card that is dragged to `y` would land among the others, whose heights are given in order */
export function dropPlace(others: readonly number[], y: number, height: number, gap = GAP): number {
  let top = 0;
  let to = 0;
  for (const h of others) {
    // The middle of the dragged card against the middle of the space the other one would have
    if (y + height / 2 > top + (h + height + gap) / 2) to++;
    top += h + gap;
  }
  return Math.max(1, to);
}

/** How long it will still take, and whether some jobs don't say */
export function timeLeft(jobs: readonly QueueJob[], elapsed: number): { ms: number; partly: boolean } {
  const known = jobs.filter((j) => j.eta !== undefined);
  return { ms: known.reduce((sum, j) => sum + (j === jobs[0] ? Math.max(0, j.eta! - elapsed) : j.eta!), 0), partly: known.length < jobs.length };
}

type Ghost = { job: QueueJob; place: StackPlace; first: boolean };

export function AgentTaskQueue({ agent, jobs, status = "running", progress, startedAt, done, open: openProp, defaultOpen = false, onOpenChange, onJobsChange, onHoldChange, limit = 6, now: nowProp, loading, className }: AgentTaskQueueProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [all, setAll] = useState(false);
  const [drag, setDrag] = useState<{ id: string; from: number; y: number; to: number } | null>(null);
  const [removed, setRemoved] = useState<{ job: QueueJob; before?: string; during: string } | null>(null);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const measured = useCallback((id: string, height: number) => setHeights((h) => (h[id] === height ? h : { ...h, [id]: height })), []);
  const now = useNow(startedAt !== undefined && status === "running" && jobs.length > 0, 1000, nowProp);
  const elapsed = startedAt === undefined || !now ? 0 : Math.max(0, now - startedAt);

  /* ---- Places ---- */
  // The job under the finger may have begun or gone meanwhile. Then there is nothing to drag any more
  const held = drag && jobs.findIndex((j) => j.id === drag.id) > 0 ? drag : null;
  const order = held ? moveJob(jobs, held.id, held.to) : jobs;
  const shown = order.slice(0, all && open ? undefined : limit);
  const more = jobs.length - shown.length;
  const { places, height } = stackPlaces(shown.map((j) => heights[j.id] ?? 0), { open, visible: open ? shown.length : 3, peek: PEEK, gap: GAP, shrink: 0.03 });
  useGlide(list);

  // A job that is over or was taken out stays as a picture of itself until it has faded
  const [seen, setSeen] = useState({ jobs: shown, places });
  const [ghosts, setGhosts] = useState<readonly Ghost[]>([]);
  if (seen.jobs.length !== shown.length || seen.jobs.some((j, i) => j !== shown[i])) {
    const gone = seen.jobs.flatMap((job, i): Ghost[] => (jobs.some((j) => j.id === job.id) || seen.places[i].hidden || !seen.places[i].height ? [] : [{ job, place: seen.places[i], first: i === 0 }]));
    setSeen({ jobs: shown, places });
    if (gone.length || ghosts.length) setGhosts([...ghosts, ...gone].filter((g) => !jobs.some((j) => j.id === g.job.id)).slice(-3));
  } else if (seen.places.some((p, i) => p.y !== places[i].y || p.height !== places[i].height)) setSeen({ jobs: shown, places });

  /* ---- Somebody looks ---- */
  const [over, setOver] = useState(false);
  const [inside, setInside] = useState(false);
  const looks = !!onHoldChange && open && jobs.length > 1 && (over || inside || !!held);
  const hold = useRef(onHoldChange);
  hold.current = onHoldChange;
  useEffect(() => {
    if (!looks) return;
    hold.current?.(true);
    return () => hold.current?.(false);
  }, [looks]);

  /* ---- Changes ---- */
  const target = useRef<{ id: string | null; part: "grip" | "remove" }>({ id: null, part: "grip" });
  const land = useLanding(() => {
    const row = [...(root.current?.querySelectorAll<HTMLElement>("[data-job]") ?? [])].find((el) => el.dataset.job === target.current.id);
    return row?.querySelector<HTMLElement>(`[data-part="${target.current.part}"]`) ?? root.current?.querySelector<HTMLElement>("[data-toggle], h3");
  });
  const focusOn = (id: string | null, part: "grip" | "remove") => {
    target.current = { id, part };
    land();
  };
  function move(id: string, to: number, focus = true) {
    const next = moveJob(jobs, id, to);
    if (next === jobs) return;
    onJobsChange?.(next, { type: "move", id });
    const place = next.findIndex((j) => j.id === id);
    setSaid(`${next[place].title} ${place === 1 ? "is next" : `is number ${place} of ${next.length - 1}`}`);
    // The row moves in the document as well, and takes the focus out with it
    if (focus) focusOn(id, "grip");
  }
  function remove(job: QueueJob) {
    const at = jobs.findIndex((j) => j.id === job.id);
    onJobsChange?.(jobs.filter((j) => j.id !== job.id), { type: "remove", id: job.id });
    setRemoved({ job, before: jobs[at + 1]?.id, during: jobs[0].id });
    setSaid(`Removed ${job.title}`);
    focusOn((jobs[at + 1] ?? (at > 1 ? jobs[at - 1] : undefined))?.id ?? null, "remove");
  }
  function undo() {
    if (!removed) return;
    const rest = jobs.filter((j) => j.id !== removed.job.id);
    const at = removed.before === undefined ? rest.length : rest.findIndex((j) => j.id === removed.before);
    // The one it stood before may have begun meanwhile, or be gone
    const to = Math.min(rest.length, Math.max(1, at < 0 ? 1 : at));
    onJobsChange?.([...rest.slice(0, to), removed.job, ...rest.slice(to)], { type: "undo", id: removed.job.id });
    setRemoved(null);
    setSaid(`${removed.job.title} is back`);
    focusOn(removed.job.id, "remove");
  }
  function onGrip(e: KeyboardEvent, id: string, at: number) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 1, End: jobs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    // Past the last one in sight it would vanish into "Show more"
    if (to >= shown.length) setAll(true);
    move(id, to);
  }
  const start = (id: string) => {
    const at = shown.findIndex((j) => j.id === id);
    if (at > 0) setDrag({ id, from: places[at].y, y: places[at].y, to: at });
  };
  const drop = (id: string, cancelled: boolean) => {
    if (!cancelled && held?.id === id) move(id, held.to, false);
    setDrag(null);
  };

  const left = timeLeft(jobs, elapsed);
  const first = jobs[0];
  const waiting = jobs.length - 1;
  // Until the agent goes on to the next job. After that it is old news
  const back = removed && removed.during === first?.id && !jobs.some((j) => j.id === removed.job.id) ? removed.job : null;
  return (
    <section ref={root} className={cx("ds-queue", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="agent-task-queue">{css}</Style>
      <header className="ds-queue__head">
        <AgentMark id={agent.id} color={agent.color} working={!!first && status === "running"} />
        <h3 id={uid} tabIndex={-1} title={agent.name}>{agent.name}</h3>
        {waiting > 0 && <span className="ds-queue__quiet">{waiting} waiting</span>}
        {waiting > 0 && <Button size="sm" variant="ghost" data-toggle="" aria-expanded={open} aria-controls={`${uid}-list`} onClick={() => setOpen(!open)}>{open ? "Stack" : "Show all"}</Button>}
      </header>
      {!first ? (
        loading ? <Outline /> : <p className="ds-queue__none">Nothing to do. New jobs for {agent.name} show up here.</p>
      ) : (
        <ol
          ref={list} id={`${uid}-list`} className="ds-queue__list" data-open={open || undefined} data-measured={!!height || undefined} style={{ height: height || undefined }}
          onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}
          onFocus={(e) => setInside(e.target.matches(":focus-visible"))} onBlur={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setInside(false); }}
        >
          {[...ghosts.map((g) => ({ ...g, ghost: true })), ...shown.map((job, i) => ({ job, place: places[i], first: i === 0, ghost: false }))].map(({ job, place, first, ghost }) => {
            const at = shown.indexOf(job);
            return (
              <Card
                key={job.id} job={job} place={place} open={open} ghost={ghost} first={first} next={at === 1} drag={held?.id === job.id ? held.y - place.y : undefined}
                status={status} progress={progress} elapsed={startedAt === undefined ? undefined : elapsed} editable={!!onJobsChange && !ghost}
                onHeight={measured} onFaded={() => setGhosts((g) => g.filter((x) => x.job.id !== job.id))}
                onGrip={(e) => onGrip(e, job.id, at)} onNext={() => move(job.id, 1)} onRemove={() => remove(job)}
                onDragStart={() => start(job.id)} onDrag={(dy) => setDrag((d) => d && { ...d, y: d.from + dy, to: Math.min(shown.length - 1, dropPlace(shown.filter((j) => j.id !== d.id).map((j) => heights[j.id] ?? 0), d.from + dy, heights[d.id] ?? 0)) })} onDrop={(cancelled) => drop(job.id, cancelled)}
              />
            );
          })}
        </ol>
      )}
      {open && (more > 0 || (all && jobs.length > limit)) && <div className="ds-queue__more"><Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show less" : `Show ${more} more`}</Button></div>}
      {(first || done !== undefined) && (
        <footer className="ds-queue__foot">
          {back ? (
            <><span>Removed “{back.title}”</span><Button size="sm" variant="secondary" onClick={undo}>Undo</Button></>
          ) : (
            <>
              <span>{looks ? "The next job waits while you look" : done !== undefined && <><Rolling value={done} format={(n) => String(Math.round(n))} /> done today</>}</span>
              {left.ms > 0 && jobs.length > 1 && <span>{left.partly ? "At least" : "About"} {formatRough(Math.max(left.ms, 1000)).replace("now", "a minute")} to go</span>}
            </>
          )}
        </footer>
      )}
      <Announce>{!first ? "Nothing to do" : `${agent.name} ${status === "running" ? "is on" : status === "waiting" ? "needs you for" : status === "failed" ? "failed at" : "stopped at"}: ${first.title}`}</Announce>
      <Announce wait={200}>{said}</Announce>
    </section>
  );
}

function Card({ job, place, open, ghost, first, next, drag, status, progress, elapsed, editable, onHeight, onFaded, onGrip, onNext, onRemove, onDragStart, onDrag, onDrop }: {
  job: QueueJob; place: StackPlace; open: boolean; ghost: boolean; first: boolean; next: boolean; /** Px away from its place */ drag?: number; status: RunStatus; progress?: number; elapsed?: number; editable: boolean;
  onHeight: (id: string, height: number) => void; onFaded: () => void; onGrip: (e: KeyboardEvent) => void; onNext: () => void; onRemove: () => void; onDragStart: () => void; onDrag: (dy: number) => void; onDrop: (cancelled: boolean) => void;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const { handle } = useDrag({ onStart: onDragStart, onMove: ({ dy }) => onDrag(dy), onEnd: (_, cancelled) => onDrop(cancelled) });
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || ghost) return;
    const measure = () => onHeight(job.id, el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [job.id, ghost, onHeight]);
  const covered = !open && !first;
  const guess = [job.eta !== undefined && `about ${formatDuration(job.eta, true)}`, job.tools !== undefined && plural(job.tools, "tool call")].filter(Boolean).join(", ");
  return (
    <li
      className="ds-queue__card" data-job={job.id} data-glide={ghost || drag !== undefined ? undefined : job.id} data-first={first || undefined} data-covered={covered || undefined} data-gone={ghost || undefined} data-drag={drag !== undefined || undefined}
      inert={ghost || covered} aria-hidden={ghost || covered || undefined} aria-current={first && !ghost ? "step" : undefined}
      style={{ top: place.y, height: place.height || undefined, scale: String(place.scale), opacity: place.hidden ? 0 : undefined, zIndex: drag !== undefined ? 6 : Math.max(1, 5 - place.depth), translate: drag ? `0 ${drag}px` : undefined } as CSSProperties}
      onAnimationEnd={(e) => ghost && e.target === e.currentTarget && onFaded()}
    >
      <div ref={inner} className="ds-queue__in">
        {first ? (
          <div className="ds-queue__now">
            <div className="ds-queue__line">
              <Ring status={status} progress={progress} title={job.title} />
              <span className="ds-queue__title" title={job.title}>{job.title}</span>
              {status !== "running" && status !== "done" && <StatusTag status={status} />}
            </div>
            {job.text && <p title={job.text}>{job.text}</p>}
            {(elapsed !== undefined || guess) && (
              <p className="ds-queue__facts">
                {elapsed === undefined ? guess && <span>{guess[0].toUpperCase() + guess.slice(1)}</span> : (
                  <>
                    <span>{formatDuration(elapsed, true)}{job.eta !== undefined && (elapsed > job.eta ? `, expected ${formatDuration(job.eta, true)}` : ` of about ${formatDuration(job.eta, true)}`)}</span>
                    {job.tools !== undefined && <span>{plural(job.tools, "tool call")}</span>}
                  </>
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="ds-queue__row">
            {editable ? (
              <button type="button" className="ds-queue__grip" data-part="grip" aria-label={`Move ${job.title}`} title="Drag, or use the arrow keys" aria-keyshortcuts="ArrowUp ArrowDown" {...handle} onKeyDown={onGrip}><HugeiconsIcon icon={DragDropVerticalIcon} size={16} strokeWidth={1.8} /></button>
            ) : <StatusGlyph status="queued" />}
            <div className="ds-queue__text"><span className="ds-queue__title" title={job.title}>{job.title}</span><span>{guess ? guess[0].toUpperCase() + guess.slice(1) : "No guess how long"}</span></div>
            {editable && !next && <IconButton size="sm" icon={ArrowUpDoubleIcon} label={`Run next: ${job.title}`} onClick={onNext} />}
            {editable && <IconButton size="sm" icon={Cancel01Icon} label={`Remove ${job.title}`} data-part="remove" onClick={onRemove} />}
          </div>
        )}
      </div>
    </li>
  );
}

/** Fills as the job goes on. At the end it gives way to the check that Done has everywhere */
function Ring({ status, progress, title }: { status: RunStatus; progress?: number; title: string }) {
  if (status !== "running" || progress === undefined) return <StatusGlyph status={status} />;
  const share = Math.min(1, Math.max(0, progress));
  if (share === 1) return <StatusGlyph status="done" title="Done" />;
  return (
    <svg className="ds-queue__ring" width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.75} role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
      <circle cx="8" cy="8" r="5.75" opacity={0.22} />
      <circle cx="8" cy="8" r="5.75" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - share} transform="rotate(-90 8 8)" />
    </svg>
  );
}

const Outline = () => (
  <Loading className="ds-queue__card ds-queue__outline" label="Loading jobs">
    <div className="ds-queue__now"><div className="ds-queue__line"><Skeleton width={16} height={16} radius="50%" /><div style={{ flex: 1 }}><Skeleton line width="52%" /></div></div><Skeleton line width="94%" /><Skeleton line width="60%" /><div className="ds-queue__facts"><Skeleton line={16} width={120} /></div></div>
  </Loading>
);

const css = `
.ds-queue { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-queue__head { display: flex; align-items: center; gap: 10px; height: 28px; padding: 0 8px 8px 16px; }
.ds-queue__head > * { flex: none; }
.ds-queue h3 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-queue h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-queue__head > button { margin-inline-start: auto; }
.ds-queue__quiet { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-queue__none { box-sizing: border-box; margin: 0; padding: 32px 24px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; color: var(--ds-muted); text-align: center; text-wrap: balance; }

.ds-queue__list { position: relative; list-style: none; margin: 0; padding: 0; transition: height var(--ds-dur-4) var(--ds-ease); }
/* Its place is top, not transform: useGlide moves it there with one, also when it changed its place in the document */
.ds-queue__card {
  position: absolute; inset-inline: 0; box-sizing: border-box; overflow: hidden; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transform-origin: 50% 100%;
  transition: height var(--ds-dur-4) var(--ds-ease), scale var(--ds-dur-4) var(--ds-ease), translate var(--ds-dur-3) var(--ds-ease), opacity var(--ds-dur-3) ease;
}
/* Until it is measured (on the server, say) the first card holds the room */
.ds-queue__list:not([data-measured]) > .ds-queue__card[data-first], .ds-queue__outline { position: relative; }
.ds-queue__in { transition: opacity var(--ds-dur-3) ease; }
.ds-queue__card[data-covered] > .ds-queue__in { opacity: 0; }
.ds-queue__card[data-drag] { transition: none; box-shadow: var(--ds-shadow-popover); }
.ds-queue__card[data-gone] { pointer-events: none; transition: none; animation: ds-queue-out var(--ds-dur-3) ease forwards; }
.ds-queue__card[data-gone][data-first] { --out: 0 -16px; }
@keyframes ds-queue-out { to { opacity: 0; translate: var(--out, 0 0); } }

.ds-queue__now { padding: 12px 16px; }
.ds-queue__line { display: flex; align-items: center; gap: 10px; }
.ds-queue__line > * { flex: none; }
.ds-queue__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-queue__line > .ds-queue__title { flex: 1; font-weight: 500; }
.ds-queue__ring { display: block; color: var(--ds-accent); }
.ds-queue__ring circle { transition: stroke-dashoffset var(--ds-dur-4) linear; }
.ds-queue__now p { margin: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-queue__now p:not(.ds-queue__facts) { padding-top: 4px; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.ds-queue__now .ds-queue__facts { display: flex; gap: 14px; padding-top: 10px; font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-queue__row { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 12px 0 16px; }
.ds-queue__row > * { flex: none; }
.ds-queue__row > .ui-icbc { margin-inline-start: -6px; }
.ds-queue__text { flex: 1; min-width: 0; display: grid; }
.ds-queue__text > :last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-queue__grip { all: unset; display: grid; place-items: center; width: 24px; height: 24px; margin-inline: -4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: grab; }
.ds-queue__grip svg { display: block; }
.ds-queue__grip:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-queue__card[data-drag] .ds-queue__grip { cursor: grabbing; }
.ds-queue__grip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }

.ds-queue__more { padding: 6px 8px 0; }
.ds-queue__foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 24px; padding: 8px 16px 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-queue__foot > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-queue__foot > :is(button, span:last-child) { flex: none; }
.ds-queue__foot > span:first-child { flex: 0 1 auto; }
@media (pointer: coarse) { .ds-queue__grip { width: 32px; height: 32px; margin-inline: -8px; } }
@media (prefers-reduced-motion: reduce) {
  .ds-queue__list, .ds-queue__card { transition: none; }
  /* Not none: its end is what takes the card away */
  .ds-queue__card[data-gone] { --out: 0 0; animation-duration: 1ms; }
}
`;
