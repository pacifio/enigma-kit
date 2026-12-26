"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown02Icon, Cursor01Icon, Globe02Icon, KeyboardIcon, UserIcon, ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, ChartError, cx, formatDate, formatRough, isLive, isOver, StatusGlyph, StatusTag, Style, stretch, useControllable, useFollow, useNow, useRoving, useSize, type Agent, type Run, type RunStatus } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { ComputerUse, type ComputerUseProps, type ScreenControl, type ScreenStep } from "@/components/ui/computer-use";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { WorkflowRunTimeline, type WorkflowRun } from "@/components/ui/workflow-run-timeline";

/*
 * Workflow Monitor – an agent in its browser, and under it a log of what it did there.
 * Built for this kit from specs/blocks/workflow-monitor.md.
 *
 * Both halves show one moment. Without a choice that is now; an entry in the log turns the screen back to its picture.
 * What was hard is that nobody may take an old picture for the present: the frame says the time in the picture itself,
 * and the line between the two halves is the one place that says "Live" or how far back you are. While somebody looks
 * back the log stops following, or the entry they chose would be pushed out from under them.
 */

export type MomentKind = "open" | "click" | "type" | "read" | "you";
/** One entry of the log, and the picture that belongs to it */
export type Moment = ScreenStep & {
  /** Ms since the run started */
  at: number;
  kind: MomentKind;
  /** The page it was on. Entries in a row with the same url are one page */
  url?: string;
  /** What the browser looked like: a picture, or anything that can be drawn */
  screen?: ReactNode;
  /** In percent of the page */
  cursor?: { x: number; y: number };
  /** Only if it went wrong or waits. The last entry of a run at work is running by itself */
  status?: RunStatus;
  /** What went wrong */
  error?: string;
};
export type MonitorView = "log" | "pages";

export type WorkflowMonitorProps = {
  run: Pick<Run, "id" | "title" | "status" | "startedAt" | "endedAt">;
  agent: Pick<Agent, "id" | "name" | "color">;
  /** Oldest first */
  moments: Moment[];
  /** The page as it is now: a video, a canvas or an iframe. Left out, the last picture stands for it */
  children?: ReactNode;
  /** What it needs or why it failed, and what to do */
  note?: string;
  cursor?: ComputerUseProps["cursor"];
  /** Ms since the run started. Without it the block keeps one clock for both halves */
  now?: number;
  /** The entry that is looked at. null is live */
  moment?: string | null;
  defaultMoment?: string | null;
  onMomentChange?: (id: string | null) => void;
  view?: MonitorView;
  defaultView?: MonitorView;
  onViewChange?: (view: MonitorView) => void;
  control?: ScreenControl;
  onControlChange?: (control: ScreenControl) => void;
  /** Return a promise: if it rejects, the agent has the screen again and the reason shows */
  onTakeOver?: () => void | Promise<unknown>;
  onHandBack?: () => void | Promise<unknown>;
  /** Entries in the log before older ones have to be asked for */
  limit?: number;
  loading?: boolean;
  /** What couldn't be loaded, as a sentence */
  error?: string;
  onReload?: () => void;
  className?: string;
};

const ICON = { open: Globe02Icon, click: Cursor01Icon, type: KeyboardIcon, read: ViewIcon, you: UserIcon };
const clock = (at: number) => formatDate(at, { hour: "numeric", minute: "2-digit", second: "2-digit" });
const bare = (url = "") => url.replace(/^\w+:\/\//, "") || "Browser";

/** The pages of a log as runs: what comes in a row on the same url is one, and each entry lasts until the next */
export function pagesOf(moments: Moment[], run: WorkflowMonitorProps["run"], now: number): WorkflowRun[] {
  const end = run.endedAt === undefined ? now : run.endedAt - run.startedAt;
  const pages: Moment[][] = [];
  moments.forEach((m, i) => (i && moments[i - 1].url === m.url ? pages.at(-1)!.push(m) : pages.push([m])));
  return pages.map((page, i) => {
    const [start, last] = [page[0].at, i === pages.length - 1];
    const until = pages[i + 1]?.[0].at ?? Math.max(end, page.at(-1)!.at);
    return {
      id: page[0].id, title: bare(page[0].url), startedAt: run.startedAt + start,
      status: last ? run.status : page.at(-1)!.status === "failed" ? "failed" : "done", endedAt: last && isLive(run.status) ? undefined : run.startedAt + until,
      spans: page.map((m, j) => ({ id: m.id, agentId: "", kind: m.kind === "you" ? "human" as const : "tool" as const, name: m.label, status: m.status ?? ("done" as const), error: m.error, start: m.at - start, end: (page[j + 1]?.at ?? until) - start })),
    };
  });
}

export function WorkflowMonitor({
  run, agent, moments, children, note, cursor, now: nowProp, moment: momentProp, defaultMoment = null, onMomentChange, view: viewProp, defaultView = "log", onViewChange,
  control: controlProp, onControlChange, onTakeOver, onHandBack, limit = 100, loading, error, onReload, className,
}: WorkflowMonitorProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const { width } = useSize(root);
  const [momentId, setMoment] = useControllable<string | null>(momentProp, defaultMoment, onMomentChange);
  const [view, setView] = useControllable<MonitorView>(viewProp, defaultView, onViewChange);
  const [control, setControl] = useControllable<ScreenControl>(controlProp, "agent", onControlChange);

  const over = isOver(run.status);
  const wall = useNow(!loading, 1000, nowProp === undefined ? undefined : 0);
  const today = nowProp === undefined ? wall : run.startedAt + nowProp;
  const wait = !!loading && !moments.length;
  const past = moments.find((m) => m.id === momentId);
  const last = moments.at(-1);
  // How many there were when somebody turned back, to say what they are missing
  const [left, setLeft] = useState({ id: past?.id, count: moments.length });
  if (!!left.id !== !!past) setLeft({ id: past?.id, count: moments.length });
  const missed = past && left.id ? Math.max(0, moments.length - left.count) : 0;

  /* The log. While somebody looks back it doesn't follow: the hook gets an empty box, and goes to the end once it has the list again */
  const list = useRef<HTMLDivElement>(null);
  const none = useRef<HTMLDivElement>(null);
  const { following, unseen, jump } = useFollow(past || view !== "log" ? none : list, moments.length);
  const chosen = past ? moments.indexOf(past) : Infinity;
  // Old entries leave at the top only while somebody follows. For anyone who reads further up they would pull the text away
  const tail = Math.max(0, moments.length - limit);
  const [from, setFrom] = useState(tail);
  const [older, setOlder] = useState(false);
  if (from !== tail && !past && following && !older) setFrom(tail);
  const first = Math.min(from, tail, chosen);
  const shown = moments.slice(first);
  const keys = useRoving(shown.length);
  // Tab comes to the entry somebody was on, else to the chosen one, else to the newest. Not to the oldest, which is far up
  const [on, setOn] = useState<string | null>(null);
  const stop = [on, momentId, last?.id].find((id) => shown.some((m) => m.id === id));
  // Older entries come in above. What was in view stays in view
  const height = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (height.current !== null && list.current) list.current.scrollTop += list.current.scrollHeight - height.current;
    height.current = null;
  }, [first]);

  const goLive = () => {
    setMoment(null);
    setOlder(false);
    // The button that did it is gone now
    if (root.current?.contains(document.activeElement)) (list.current?.querySelector<HTMLElement>("[data-last]") ?? root.current.querySelector("h2")!).focus({ preventScroll: true });
  };
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented || !past || (e.target as Element).closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    goLive();
  }
  // Whoever takes over wants the page as it is, so both hand over the present. ComputerUse shows a failure and undoes its own part
  const give = (to: ScreenControl, tell?: () => void | Promise<unknown>) => tell && (() => {
    setMoment(null);
    if (to === control) return;
    setControl(to);
    return Promise.resolve(tell()).catch((e) => { setControl(control); throw e; });
  });

  const pages = useMemo(() => pagesOf(moments, run, Math.max(last?.at ?? 0, today - run.startedAt)), [moments, run, last, today]);
  // What a person did is in the log, but it is no step of the agent: "Scout waits at You took the screen" would be nonsense
  const steps = moments.filter((m, i) => m === past || (m.kind !== "you" && i < chosen));
  const heads = new Map(pages.map((p) => [p.id, p]));
  const time = past && run.startedAt + past.at;
  const ago = time ? formatAgoWords(today - time) : "";
  const span = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 1440].map((m) => m * 60_000).find((m) => m >= (today - run.startedAt) * 1.5) ?? 7 * 86_400_000;
  const end = over ? run.endedAt ?? run.startedAt + (last?.at ?? 0) : today;
  const now = past ? null : over ? <><b>Ended</b> <span>{clock(end)}</span></> : run.status === "queued" ? <b>Not started yet</b> : <><b>Live</b> <span>{clock(today)}</span></>;

  return (
    <section ref={root} className={cx("ds-monitor", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined} data-past={past ? "" : undefined} data-old={(loading && !wait) || undefined} onKeyDown={onKeyDown}>
      <Style name="workflow-monitor">{css}</Style>
      <header>
        <h2 id={`${uid}-t`} tabIndex={-1} title={run.title}>{run.title}</h2>
        {!wait && run.status !== "running" && <StatusTag status={run.status} />}
      </header>
      {error && <ChartError text={error} onRetry={onReload} />}
      <ComputerUse
        agent={agent} ratio={width > 0 && width < 600 ? 1.6 : 2} control={past ? "agent" : control}
        url={past ? past.url : last?.url} steps={steps} cursor={past ? past.cursor : cursor ?? last?.cursor}
        // A picture is neither at work nor done. As "running" it keeps its pointer and the button, and the glyph is hidden below
        status={past ? "running" : run.status} note={past ? undefined : note}
        onTakeOver={over ? undefined : give("you", onTakeOver)} onHandBack={give("agent", onHandBack)}
      >
        {past ? (
          <div className="ds-monitor__then">
            {past.screen ?? <div className="ds-monitor__blank"><EmptyState bare icon={null} title="No picture of this moment" text="The log has only what was done." /></div>}
            <span className="ds-monitor__stamp"><b>Looking back</b>{clock(time!)}</span>
          </div>
        ) : children ?? last?.screen ?? (over ? <div className="ds-monitor__blank"><EmptyState bare icon={null} title="No picture left" text="The browser is closed. The log says what was done." /></div> : undefined)}
      </ComputerUse>
      <Card className="ds-monitor__card">
        <div className="ds-monitor__bar">
          <p className="ds-monitor__when">
            {past ? <><b>Looking back</b> <span>{ago}{control === "you" && ". You still have the screen"}</span></> : !wait && <>{!over && run.status !== "queued" && <i aria-hidden="true" data-still={run.status !== "running" || undefined} />}{now}</>}
          </p>
          {past && <Button size="sm" onClick={goLive}>{over ? "Back to the end" : "Back to live"}{missed > 0 && <span className="ds-monitor__new">{missed} new</span>}</Button>}
          <SegmentedControl size="sm" aria-label="Show as" value={view} onChange={setView} options={[{ value: "log", label: "Log" }, { value: "pages", label: "Pages" }]} />
        </div>
        {view === "pages" ? (
          <WorkflowRunTimeline key={over ? "over" : ""} className="ds-monitor__pages" title="Pages" runs={pages} now={end} span={span} defaultRange={over ? [run.startedAt, end + Math.max(1000, (end - run.startedAt) * 0.25)] : null} loading={wait} limit={8} onOpen={(p) => setMoment(p.id)} />
        ) : wait ? (
          <Loading className="ds-monitor__wait" label="Loading the log">{[140, 180, 110].map((w) => <div key={w}><Skeleton line="20px" width={60} height={10} /><Skeleton line="20px" width={w} height={10} /></div>)}</Loading>
        ) : !moments.length ? <div className="ds-monitor__none"><EmptyState bare tall icon={null} title="Nothing in the log yet" text={`Every page ${agent.name} opens and every click shows up here.`} /></div> : (
          <div className="ds-monitor__log">
            <div ref={list} className="ds-monitor__list">
              <div role="group" aria-label="Log">
                {first > 0 && <Button size="sm" variant="ghost" onClick={() => { height.current = list.current?.scrollHeight ?? null; setOlder(true); setFrom(Math.max(0, first - limit)); }}>{Math.min(limit, first)} earlier</Button>}
                {shown.map((m, i) => {
                  const page = heads.get(m.id);
                  const status = m.status ?? (m === last && !over ? (control === "you" ? "paused" : run.status) : undefined);
                  return (
                    <div key={m.id}>
                      {(page || i === 0) && <p className="ds-monitor__page"><span title={m.url}>{bare(m.url)}</span>{page && <small>{stretch((page.endedAt ?? end) - page.startedAt)}</small>}</p>}
                      <button type="button" {...keys.item(i)} tabIndex={m.id === stop ? 0 : -1} onFocus={() => setOn(m.id)} className="ds-monitor__entry" aria-pressed={m === past} data-last={m === last || undefined} data-bad={m.status === "failed" || undefined} onClick={() => (m === past ? goLive() : setMoment(m.id))}>
                        <time dateTime={new Date(run.startedAt + m.at).toISOString()}>{clock(run.startedAt + m.at)}</time>
                        {status && status !== "done" ? <StatusGlyph status={status} /> : <HugeiconsIcon icon={ICON[m.kind]} size={16} strokeWidth={1.6} aria-hidden="true" />}
                        <span className="ds-monitor__what">{m.label}{m.detail && <>{" "}<span>{m.detail}</span></>}{m.error && <>{" "}<em>{m.error}</em></>}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            {!past && unseen > 0 && <Button size="sm" variant="secondary" className="ds-monitor__jump" icon={<HugeiconsIcon icon={ArrowDown02Icon} />} onClick={() => { setOlder(false); jump(); }}>{`${unseen} new`}</Button>}
          </div>
        )}
      </Card>
      <Announce>{past ? `Looking back at ${clock(time!)}: ${past.label}` : over || wait ? "" : "Live"}</Announce>
    </section>
  );
}
/** "just now", "3m ago" */
const formatAgoWords = (ms: number) => (ms < 1000 ? "just now" : `${ms < 45_000 ? `${Math.round(ms / 1000)}s` : formatRough(ms)} ago`);

const css = `
.ds-monitor { container-type: inline-size; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-monitor > header { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 28px; }
.ds-monitor h2 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-monitor h2:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: var(--ds-radius-sm); }
.ds-monitor p { margin: 0; }
.ds-monitor b { font-weight: 500; }
.ds-monitor[data-old] > :is(.ds-screen, .ds-monitor__card) { opacity: 0.5; }
.ds-monitor > .ds-cherr { margin: 0; }

/* A picture from before: a dashed edge, the time in the picture, and no sign of work */
.ds-monitor__then { position: relative; }
.ds-monitor__then > :first-child { display: block; box-sizing: border-box; width: 100%; height: 100%; object-fit: cover; }
.ds-monitor .ds-screen__page .ds-monitor__blank { display: grid; place-items: center; box-sizing: border-box; padding: 16px; }
.ds-monitor[data-past] .ds-screen__page::after { box-shadow: none; border: 2px dashed var(--ds-muted); }
.ds-monitor[data-past] .ds-screen__foot > :first-child { display: none; }
.ds-monitor__stamp { position: absolute; z-index: 1; top: 12px; inset-inline-end: 12px; display: flex; gap: 6px; padding: 4px 10px; border-radius: var(--ds-radius); font: 400 12px/16px var(--ds-font); white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--ds-surface); background: var(--ds-ink); }

.ds-monitor__card.ds-monitor__card { padding: 0; overflow: hidden; }
.ds-monitor__bar { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 8px 8px 8px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-monitor__when { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; overflow: hidden; white-space: nowrap; }
.ds-monitor__when > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-monitor__when > i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--ds-red); }
.ds-monitor__when > i[data-still] { background: var(--ds-muted); }
.ds-monitor__new { margin-inline-start: 6px; opacity: 0.7; font-variant-numeric: tabular-nums; }

.ds-monitor__log { position: relative; }
.ds-monitor__list { height: var(--log-height, 264px); overflow: auto; overflow-anchor: none; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-monitor__list > div { padding: 4px 8px 8px; }
.ds-monitor__page { display: flex; align-items: baseline; gap: 8px; padding: 10px 8px 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-monitor__page > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-monitor__page > small { flex: none; margin-inline-start: auto; font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-monitor__entry { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 80px 16px minmax(0, 1fr); align-items: start; gap: 8px; width: 100%; padding: 4px 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-monitor__entry > :is(svg, .ds-glyph) { margin-top: 2px; color: var(--ds-muted); }
.ds-monitor__entry time { white-space: nowrap; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-monitor__what { min-width: 0; overflow-wrap: anywhere; }
.ds-monitor__what > span { margin-inline-start: 2px; color: var(--ds-muted); }
.ds-monitor__what > em { display: block; font-style: normal; color: var(--ds-danger); }
@media (hover: hover) { .ds-monitor__entry:hover { background: var(--ds-subtle); } }
.ds-monitor__entry[aria-pressed="true"] { background: var(--ds-subtle-strong); }
.ds-monitor__entry:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-monitor__jump.ds-monitor__jump { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); }
.ds-monitor__pages.ds-monitor__pages { border-radius: 0; box-shadow: none; min-height: var(--log-height, 264px); }
.ds-monitor__none { height: var(--log-height, 264px); }
.ds-monitor__wait { display: grid; align-content: start; gap: 12px; box-sizing: border-box; height: var(--log-height, 264px); padding: 16px; }
.ds-monitor__wait > div { display: flex; gap: 24px; }
@container (max-width: 480px) {
  .ds-monitor__bar { flex-wrap: wrap; }
  .ds-monitor[data-past] .ds-monitor__when { flex-basis: 100%; }
  .ds-monitor__bar > .ui-buttonc { margin-inline-end: auto; }
  .ds-monitor__entry { gap: 6px; }
}
`;
