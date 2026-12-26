"use client";

import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Announce, cx, formatNumber, formatCost, formatDuration, formatPercent, plural, STATUS, StatusTag, Style, useAction, useControllable, useNow, useSize, waitInWords } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { Popover } from "./popover-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Fan-out Grid – one big job handed to many workers, one cell per task.
 * Built for this kit from specs/components/fan-out-grid.md.
 *
 * Up to 600 tasks are elements, more are painted on one canvas that is only as large as the part in sight. Either way
 * the thing with the focus is a single grid laid over them, holding one real cell: the one you are on. So five
 * thousand tasks cost React the same as five, and a screen reader hears one cell at a time.
 */

export type FanOutStatus = "queued" | "running" | "retrying" | "done" | "failed";
export type FanOutTask = {
  /** Stays the same for as long as the task exists, also when it is tried again */
  id: string;
  label: string;
  status: FanOutStatus;
  worker?: string;
  /** Ms since the start of the job */
  start?: number;
  end?: number;
  /** US dollars */
  cost?: number;
  /** 1 for the first try */
  attempt?: number;
  result?: string;
  error?: string;
};

export type FanOutGridProps = {
  /** In the order the cells should have. Pass all of them every time */
  tasks: FanOutTask[];
  /** What the whole job does: "Translate 240 product pages" */
  title?: string;
  /** How many run at once. Left out: as many as are running now */
  workers?: number;
  /** Ms since the start of the job, for a replay or a clock of your own */
  now?: number;
  /** Epoch ms. Without `now`, the clock runs from here */
  startedAt?: number;
  /** Shows Retry failed, with the ids of all of them. Return a promise and the button waits for it */
  onRetry?: (ids: string[]) => void | Promise<unknown>;
  /** Id of the task whose details stay open */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  loading?: boolean;
  className?: string;
};

const GAP = 2;
const MANY = 600;
/** Px. From here on the grid scrolls inside the card */
const VIEW = 320;
const ORDER: FanOutStatus[] = ["done", "running", "retrying", "queued", "failed"];
const LOOK: Record<FanOutStatus, { label: string; tone: BadgeTone }> = {
  done: STATUS.done, running: STATUS.running, queued: STATUS.queued, failed: STATUS.failed,
  // Not one of the kernel's words: it runs again, and nobody has to do anything
  retrying: { label: "Retrying", tone: "warning" },
};
/** Token per state, for the elements and for the canvas alike */
const COLOR: Record<FanOutStatus, string> = { done: "--ds-green", running: "--ds-accent", retrying: "--ds-amber", queued: "--ds-subtle-strong", failed: "--ds-red" };

export type Tally = Record<FanOutStatus, number> & { cost: number; took: number; timed: number };
/** Everything the card says in numbers, in one pass over the tasks */
export function tally(tasks: FanOutTask[]): Tally {
  const t: Tally = { queued: 0, running: 0, retrying: 0, done: 0, failed: 0, cost: 0, took: 0, timed: 0 };
  for (const k of tasks) {
    t[k.status]++;
    if (k.cost && Number.isFinite(k.cost)) t.cost += k.cost;
    if ((k.status === "done" || k.status === "failed") && k.start !== undefined && k.end !== undefined && k.end >= k.start) {
      t.took += k.end - k.start;
      t.timed++;
    }
  }
  return t;
}

/**
 * Ms until all are through, from what finished tasks took and how many run side by side. null while too few are
 * finished: the first ones back are the short ones, so an early guess is always too good.
 */
export function timeLeft(tasks: FanOutTask[], workers: number, now: number, t = tally(tasks)): number | null {
  const live = t.running + t.retrying;
  const side = Math.max(1, workers || live);
  if (!live && !t.queued) return null;
  if (t.timed < Math.max(3, Math.min(side, Math.ceil(tasks.length / 4)))) return null;
  const mean = t.took / t.timed;
  let work = t.queued * mean;
  let longest = 0;
  for (const k of tasks) {
    if (k.status !== "running" && k.status !== "retrying") continue;
    const rest = Math.max(0, mean - (now - (k.start ?? now)));
    work += rest;
    longest = Math.max(longest, rest);
  }
  return Math.max(work / side, longest);
}

export function FanOutGrid(props: FanOutGridProps) {
  const { tasks, title = "Tasks", loading, className } = props;
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useAction(root, heading);
  const t = useMemo(() => tally(tasks), [tasks]);
  const live = t.running + t.retrying;
  const open = live + t.queued;
  const finished = t.done + t.failed;
  const share = tasks.length ? finished / tasks.length : 0;
  const state = live ? "running" : open ? "queued" : t.failed ? "failed" : "done";
  const first = loading && !tasks.length;

  return (
    <section ref={root} className={cx("ds-fan", className)} aria-labelledby={uid} aria-busy={first || undefined}>
      <Style name="fan-out-grid">{css}</Style>
      <header>
        <h3 id={uid} ref={heading} tabIndex={-1} title={title}>{title}</h3>
        {tasks.length > 0 && <StatusTag status={state} label={state === "failed" ? `${formatNumber(t.failed)} failed` : undefined} />}
      </header>
      {first ? (
        <div className="ds-fan__wait"><Skeleton line={24} height={18} width={150} /><Skeleton height={78} radius={2} /><Skeleton line={16} width={180} /><Skeleton line={28} width={260} /></div>
      ) : !tasks.length ? <p className="ds-fan__empty">No tasks yet. Each one becomes a cell as soon as it is handed out.</p> : <Job {...props} title={title} t={t} share={share} action={action} />}
      <Announce>{!tasks.length ? "" : open ? `${title}: ${Math.floor(share * 10) * 10}% through${t.failed ? ", some failed" : ""}` : `${title}: ${plural(finished, "task")} finished${t.failed ? `, ${t.failed} failed` : ""}`}</Announce>
    </section>
  );
}

type JobProps = FanOutGridProps & { title: string; t: Tally; share: number; action: ReturnType<typeof useAction> };
/** Everything under the title. On its own so that it mounts with the first task, which is when there is a width to measure */
function Job({ tasks, title, t, share, action, workers, now: nowProp, startedAt, onRetry, selected: selectedProp, defaultSelected = null, onSelectedChange }: JobProps) {
  const uid = useId();
  const field = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useControllable(selectedProp, defaultSelected, onSelectedChange);
  const [at, setAt] = useState<string | null>(null);
  const [only, setOnly] = useState<FanOutStatus | null>(null);
  const live = t.running + t.retrying;
  const clock = useNow(live > 0 && startedAt !== undefined, 1000, nowProp);
  const now = nowProp ?? (startedAt !== undefined ? Math.max(0, clock - startedAt) : tasks.reduce((m, k) => Math.max(m, k.end ?? k.start ?? 0), 0));
  const left = useMemo(() => timeLeft(tasks, workers ?? live, now, t), [tasks, workers, live, now, t]);

  /* ---- Where the cells are ---- */
  const { width } = useSize(field);
  const many = tasks.length > MANY;
  const cell = many ? 6 : 8;
  // Whole columns that fill the width: the cells take up the pixels that are left over. 40 before the first layout
  const cols = width ? Math.max(1, Math.floor((width + GAP) / (cell + GAP))) : 40;
  const pitch = width ? (width + GAP) / cols : cell + GAP;
  const rows = Math.ceil(tasks.length / cols);
  const height = Math.max(0, rows * pitch - GAP);
  // Ends in the middle of a row, so that it shows that there is more
  const sight = height > VIEW ? (Math.floor(VIEW / pitch) - 0.5) * pitch : height;

  const indexOf = (id: string | null) => (id === null ? -1 : tasks.findIndex((k) => k.id === id));
  const atIndex = indexOf(at);
  const pinIndex = selected === at ? atIndex : indexOf(selected);
  const current = tasks[atIndex] ?? tasks[pinIndex];
  const pinned = tasks[pinIndex];

  function go(i: number) {
    const task = tasks[i];
    const box = view.current;
    if (!task || !box) return;
    setAt(task.id);
    // Details that are open come along
    if (pinned) setSelected(task.id);
    const top = Math.floor(i / cols) * pitch;
    if (top < box.scrollTop) box.scrollTop = Math.max(0, top - pitch);
    else if (top + pitch > box.scrollTop + sight) box.scrollTop = top + 2 * pitch - sight;
  }
  /** The next one from `i`. With a filter on, the next one it lets through */
  function next(i: number, step: number) {
    let k = i + step;
    while (only && tasks[k] && tasks[k].status !== only) k += step;
    return tasks[k] ? k : -1;
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || !tasks.length) return;
    const i = atIndex;
    const to: Record<string, number> = {
      ArrowRight: next(i, 1), ArrowLeft: next(i, -1), ArrowDown: i + cols, ArrowUp: i - cols, Home: next(-1, 1), End: next(tasks.length, -1),
    };
    if (e.key in to) {
      e.preventDefault();
      go(i < 0 ? next(-1, 1) : to[e.key]);
    } else if ((e.key === "Enter" || e.key === " ") && at !== null) {
      e.preventDefault();
      setSelected(selected === at ? null : at);
    }
  }
  function under(e: { clientX: number; clientY: number }): FanOutTask | undefined {
    const box = field.current!.getBoundingClientRect();
    const x = Math.floor((e.clientX - box.left) / pitch);
    const y = Math.floor((e.clientY - box.top) / pitch);
    return x < 0 || x >= cols ? undefined : tasks[y * cols + x];
  }
  const focused = () => view.current === document.activeElement;

  const { busy, error, run } = action;
  const facts = [now > 0 && formatDuration(now, live > 0), t.cost > 0 && formatCost(t.cost), workers !== undefined && plural(workers, "worker")].filter(Boolean).join(" · ");

  return (
    <>
      <p className="ds-fan__sum">
        <strong>{formatPercent(share)}</strong> of {plural(tasks.length, "task")}
        {left !== null && <span>{left < 60_000 ? "" : "about "}{waitInWords(left)} left</span>}
      </p>
      <div
        ref={view} className="ds-fan__view" style={{ maxHeight: sight }} role="grid" tabIndex={0} aria-label={`${title}, ${plural(tasks.length, "task")}`} aria-rowcount={rows} aria-colcount={cols}
        aria-activedescendant={current && atIndex >= 0 ? `${uid}-${at}` : undefined}
        onKeyDown={onKeyDown}
        onFocus={() => at === null && setAt(selected ?? tasks[Math.max(0, next(-1, 1))].id)}
        onBlur={() => setAt(null)}
        onPointerMove={(e: PointerEvent) => { const k = under(e); if (k && k.id !== at) setAt(k.id); }}
        onPointerLeave={() => !focused() && setAt(null)}
        onClick={(e) => { const k = under(e); if (k) { setAt(k.id); setSelected(k.id === selected ? null : k.id); } }}
      >
        <div ref={field} className="ds-fan__field" style={{ height, "--cols": cols } as CSSProperties}>
          {many ? <Painted tasks={tasks} cols={cols} pitch={pitch} width={width} height={sight} only={only} view={view} /> : <Cells tasks={tasks} only={only} />}
          {[...new Set([atIndex, pinIndex])].filter((i) => i >= 0).map((i) => (
            <div role="row" aria-rowindex={Math.floor(i / cols) + 1} key={tasks[i].id}>
              <div
                role="gridcell" id={`${uid}-${tasks[i].id}`} ref={i === pinIndex ? pin : undefined} className="ds-fan__at" aria-colindex={(i % cols) + 1} aria-selected={i === pinIndex}
                aria-label={say(tasks[i], now)} style={{ left: (i % cols) * pitch, top: Math.floor(i / cols) * pitch, width: pitch - GAP, height: pitch - GAP }}
              />
            </div>
          ))}
        </div>
      </div>
      {pinned && <Popover key={pinned.id} open onClose={() => setSelected(null)} anchor={pin} align="center" focusOnOpen={false} width={260} title={pinned.label}><Details task={pinned} now={now} /></Popover>}
      {/* Turns into the reading of the cell you are on, so that nothing below moves */}
      <p className="ds-fan__read" aria-hidden={current ? true : undefined}>{current ? <><b>{current.label}</b> {say(current, now, false)}</> : facts}</p>
      {error && <p className="ds-fan__error" role="alert">{error.text}</p>}
      <footer>
        <div role="group" aria-label="Show only">
          {ORDER.filter((s) => t[s] > 0 || only === s).map((s) => (
            <button type="button" key={s} aria-pressed={only === s} onClick={() => setOnly(only === s ? null : s)}>
              <i data-s={s} />{LOOK[s].label} <span>{formatNumber(t[s])}</span>
            </button>
          ))}
        </div>
        {onRetry && t.failed > 0 && <Button size="sm" variant="secondary" loading={busy === "retry"} onClick={() => run("retry", () => onRetry(tasks.filter((k) => k.status === "failed").map((k) => k.id)))}>Retry failed</Button>}
      </footer>
    </>
  );
}

const took = (k: FanOutTask, now: number) => (k.start === undefined || k.status === "queued" ? null : Math.max(0, (k.end ?? now) - k.start));

/** One task as a sentence, for the line under the grid and for screen readers */
function say(k: FanOutTask, now: number, name = true) {
  const ms = took(k, now);
  return [name && k.label, LOOK[k.status].label, ms !== null && formatDuration(ms, k.end === undefined), (k.attempt ?? 1) > 1 && `try ${k.attempt}`, k.status === "failed" && k.error].filter(Boolean).join(" · ");
}

function Details({ task: k, now }: { task: FanOutTask; now: number }) {
  const ms = took(k, now);
  const rows: [string, string | null | undefined][] = [
    ["Worker", k.worker],
    [k.end === undefined ? "Running for" : "Took", ms === null ? null : formatDuration(ms, k.end === undefined)],
    ["Cost", k.cost === undefined ? null : formatCost(k.cost)],
    ["Tries", (k.attempt ?? 1) > 1 ? String(k.attempt) : null],
  ];
  return (
    <div className="ds-fan__details">
      <Badge tone={LOOK[k.status].tone}>{LOOK[k.status].label}</Badge>
      {k.status === "failed" && k.error && <p data-failed="">{k.error}</p>}
      {k.result && <p>{k.result}</p>}
      <dl>{rows.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  );
}

/** Up to 600 cells as elements. Only a cell whose state changed is touched, and only that one fades over */
const Cells = memo(function Cells({ tasks, only }: { tasks: FanOutTask[]; only: FanOutStatus | null }) {
  return <div className="ds-fan__cells" aria-hidden="true">{tasks.map((k) => <i key={k.id} data-s={k.status} data-dim={(only && only !== k.status) || undefined} />)}</div>;
});

/** More than that on one canvas, as large as what is in sight. It sticks to the top and paints the rows that are scrolled to */
function Painted({ tasks, cols, pitch, width, height, only, view }: { tasks: FanOutTask[]; cols: number; pitch: number; width: number; height: number; only: FanOutStatus | null; view: RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paint = () => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !width) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const css = getComputedStyle(el);
    const scroll = view.current?.scrollTop ?? 0;
    const from = Math.floor(scroll / pitch) * cols;
    const to = Math.min(tasks.length, (Math.ceil((scroll + height) / pitch) + 1) * cols);
    // One path per state: five fills instead of five thousand. Edges sit on device pixels, or the gaps would blur
    const paths = Object.fromEntries(ORDER.map((s) => [s, new Path2D()])) as Record<FanOutStatus, Path2D>;
    const px = (v: number) => Math.round(v * dpr);
    const size = Math.max(1, Math.floor((pitch - GAP) * dpr));
    for (let i = from; i < to; i++) {
      const s = tasks[i].status;
      const x = px((i % cols) * pitch);
      const y = px(Math.floor(i / cols) * pitch - scroll);
      if (s === "failed") {
        // A ring: the hole is a second shape in the same path
        paths.failed.roundRect(x, y, size, size, 2 * dpr);
        paths.failed.rect(x + 2 * dpr, y + 2 * dpr, size - 4 * dpr, size - 4 * dpr);
      } else if (s === "retrying") {
        const half = Math.round(size / 2);
        paths.queued.rect(x, y, size, size - half);
        paths.retrying.rect(x, y + size - half, size, half);
      } else paths[s].roundRect(x, y, size, size, 2 * dpr);
    }
    for (const s of ORDER) {
      ctx.globalAlpha = only && only !== s ? 0.25 : 1;
      ctx.fillStyle = css.getPropertyValue(COLOR[s]).trim();
      ctx.fill(paths[s], "evenodd");
    }
  };
  const latest = useRef(paint);
  latest.current = paint;
  useLayoutEffect(paint);
  useLayoutEffect(() => {
    const box = view.current;
    const again = () => latest.current();
    box?.addEventListener("scroll", again, { passive: true });
    return () => box?.removeEventListener("scroll", again);
  }, [view]);
  // A canvas doesn't notice a new theme. Its text color does, and says so when its transition ends
  return <canvas ref={canvas} aria-hidden="true" className="ds-fan__canvas" style={{ width, height }} onTransitionEnd={() => latest.current()} />;
}

const css = `
.ds-fan { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-fan header { display: flex; align-items: center; gap: 8px; }
.ds-fan h3 { flex: 1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); }
.ds-fan p { margin: 0; }
.ds-fan .ds-fan__sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; margin-block: 4px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-fan__sum strong { font-size: 20px; line-height: 24px; font-weight: 500; color: var(--ds-ink); }
.ds-fan__sum span { margin-inline-start: auto; }
/* Reading order of the job, the same in every language. The padding leaves room for the ring around a cell at the edge */
.ds-fan__view { direction: ltr; overflow: hidden auto; overscroll-behavior: contain; box-sizing: content-box; margin: -4px; padding: 4px; border-radius: 4px; cursor: pointer; }
.ds-fan__view:focus-visible, .ds-fan h3:focus-visible { outline: 2px solid var(--ds-focus); }
.ds-fan__field { position: relative; }
.ds-fan__cells { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: ${GAP}px; }
.ds-fan__cells i { aspect-ratio: 1; }
.ds-fan i { border-radius: 2px; background: var(--ds-subtle-strong); transition: opacity var(--ds-dur-2) ease, background-color var(--ds-dur-4) ease; }
.ds-fan i[data-s="done"] { background: var(--ds-green); }
.ds-fan i[data-s="running"] { background: var(--ds-accent); }
/* Half full: it has to go through once more */
.ds-fan i[data-s="retrying"] { background: linear-gradient(to top, var(--ds-amber) 50%, var(--ds-subtle-strong) 50%); }
/* A ring, so that failed can be told apart without color */
.ds-fan i[data-s="failed"] { background: none; box-shadow: inset 0 0 0 2px var(--ds-red); }
.ds-fan i[data-dim] { opacity: 0.25; }
.ds-fan__canvas { position: sticky; top: 0; display: block; color: var(--ds-ink); transition: color 1ms; }
.ds-fan__at { position: absolute; border-radius: 2px; box-shadow: 0 0 0 1.5px var(--ds-surface), 0 0 0 3px var(--ds-ink); }
.ds-fan .ds-fan__read { height: 16px; margin-top: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-fan__read b { font-weight: 500; color: var(--ds-ink); }
.ds-fan footer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 0.5px solid var(--ds-border); }
.ds-fan footer > div { flex: 1 1 auto; display: flex; flex-wrap: wrap; gap: 2px; margin-inline-start: -8px; }
.ds-fan footer > div button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-fan footer > div button:hover { background: var(--ds-subtle); }
.ds-fan footer > div button[aria-pressed="true"] { background: var(--ds-subtle-strong); }
.ds-fan footer > div button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-fan footer i { flex: none; width: 8px; height: 8px; }
.ds-fan footer span { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-fan__details { display: grid; justify-items: start; gap: 6px; margin-top: 6px; font: 400 13px/20px var(--ds-font); }
.ds-fan__details p { margin: 0; overflow-wrap: anywhere; }
.ds-fan__details p[data-failed] { color: var(--ds-danger); }
.ds-fan__details dl { justify-self: stretch; margin: 0; }
.ds-fan__details dl > div { display: flex; justify-content: space-between; gap: 12px; }
.ds-fan__details dt { color: var(--ds-muted); }
.ds-fan__details dd { min-width: 0; margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-fan .ds-fan__empty { padding: 20px 0 12px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-fan .ds-fan__error { margin-top: 8px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-fan__wait { display: grid; gap: 10px; margin-top: 4px; }
@media (pointer: coarse) { .ds-fan footer > div button { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-fan i { transition: none; } }
`;
