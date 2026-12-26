"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  AgentMark, Announce, areaPath, axisSpan, ChartError, cx, formatClock, formatCount, Hidden, linear, linePath, niceTicks, plural, reveal, StatusTag, Style, timeTicks, useControllable, useNow, useSize,
  type Agent, type Point, type RunStatus,
} from "@/kernel";
import { Card } from "./card-clean";
import { Popover } from "./popover-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Diff Timeline – what an agent changed in a pull request, edit by edit: lines added, lines removed, and which files.
 * Built for this kit from specs/components/diff-timeline.md.
 *
 * Both lines count up from the same zero. A removed line is work as well, and drawn downwards it would look like a
 * loss. They climb in steps, because nothing is written between two edits. Both scales are taken from every edit
 * there is, also from those the replay hasn't reached, so nothing on the card changes its size while it plays.
 */

export type DiffEdit = {
  /** Ms since the start of the run */
  at: number;
  /** The whole path */
  file: string;
  added: number;
  removed: number;
  /** The changed lines as in a patch: each one starts with "+", "−" (or "-") or a space */
  patch?: string;
};

export type DiffTimelineProps = {
  agent: Pick<Agent, "id" | "name" | "color">;
  /** Quiet, after the name: "PR #482" */
  context?: string;
  /** All of them, also the ones after `now`: they are not shown, but the scales leave room for them */
  edits: DiffEdit[];
  /** Ms since the start of the run, for a replay or a clock of your own. Later edits stay hidden */
  now?: number;
  /** Epoch ms. Without `now`, the clock runs from here while the status is running. Without both, all edits show */
  startedAt?: number;
  status?: RunStatus;
  /** Ms. How long the run will take, if that is known. Without it the axis covers the last edit, and grows in round steps past it */
  length?: number;
  /** Files in sight before the list scrolls */
  maxRows?: number;
  height?: number;
  /** The highlighted edit, counted by time. Share it with other charts to move them together */
  index?: number | null;
  defaultIndex?: number | null;
  onIndexChange?: (index: number | null) => void;
  /** At the end of the title line: a button, a menu */
  action?: ReactNode;
  /** Placeholders of the same height; with edits it keeps them, dimmed */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  className?: string;
};

const ROW = 28;
/** Lines of a patch in the tooltip. A click or Enter shows all of them */
const PREVIEW = 6;
// Inter at 11px, as in Trend Chart
const CHAR = 6.6;
const count = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);

export type FileDiffs = { file: string; added: number; removed: number; edits: number };
/** What had been changed at `now`, and how far the scales have to reach for all of it */
export function tallyEdits(edits: DiffEdit[], now = Infinity) {
  const all = edits.filter((e) => Number.isFinite(e.at)).map((e) => ({ ...e, added: count(e.added), removed: count(e.removed) })).sort((a, b) => a.at - b.at);
  const shown = all.filter((e) => e.at <= now);
  const add = (list: typeof all) => {
    const files = new Map<string, FileDiffs>();
    for (const e of list) {
      const f = files.get(e.file) ?? { file: e.file, added: 0, removed: 0, edits: 0 };
      files.set(e.file, { ...f, added: f.added + e.added, removed: f.removed + e.removed, edits: f.edits + 1 });
    }
    return { files: [...files.values()], added: list.reduce((s, e) => s + e.added, 0), removed: list.reduce((s, e) => s + e.removed, 0) };
  };
  const end = add(all);
  return {
    shown, ...add(shown),
    /** From all edits, hidden ones included */
    top: Math.max(1, end.added, end.removed), last: all[all.length - 1]?.at ?? 0, fileCount: end.files.length, widest: Math.max(1, ...end.files.map((f) => f.added + f.removed)),
  };
}

const signed = (e: { added: number; removed: number }) => `+${formatCount(e.added)} −${formatCount(e.removed)}`;
const inWords = (e: { added: number; removed: number }) => `${formatCount(e.added)} added, ${formatCount(e.removed)} removed`;
const linesOf = (patch?: string) => patch?.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n") ?? [];

export function DiffTimeline({
  agent, context, edits, now: nowProp, startedAt, status = "done", length, maxRows = 7, height = 180, index: indexProp, defaultIndex = null, onIndexChange, action, loading, error, onRetry,
  emptyText = "No edits yet. Each one shows up here as it is written.", className,
}: DiffTimelineProps) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const touch = useRef<HTMLDivElement>(null);
  const point = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const running = status === "running";
  const clock = useNow(running && startedAt !== undefined, 1000, nowProp);
  const now = nowProp ?? (running && startedAt !== undefined ? Math.max(0, clock - startedAt) : Infinity);
  const data = useMemo(() => tallyEdits(edits, now), [edits, now]);
  const { shown, files } = data;

  const [index, setIndex] = useControllable<number | null>(indexProp, defaultIndex, onIndexChange);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const n = shown.length;
  const at = index === null || !n ? null : Math.min(n - 1, Math.max(0, index));
  const edit = at === null ? null : shown[at];
  const file = edit?.file ?? over;
  // Rows that were there from the start don't come in, they are there
  const early = useRef(new Set(files.map((f) => f.file)));

  // Neither depends on how far the replay is, only on what is in it
  const reached = Number.isFinite(now) ? Math.max(data.last, now) : data.last;
  const span = length !== undefined && length >= reached ? length : axisSpan(reached);
  const ticks = niceTicks(0, data.top, 4);
  const pad = { left: Math.max(...ticks.map((t) => formatCount(t).length)) * CHAR + 10, right: 8, top: 8, bottom: 32 };
  const plot = Math.max(0, width - pad.left - pad.right);
  const x = linear([0, span], [pad.left, pad.left + plot], true);
  const y = linear([0, ticks[ticks.length - 1]], [height - pad.bottom, pad.top]);
  // What was written stays written: after the last edit the totals run on to the end of the axis
  const end = Number.isFinite(now) ? now : span;
  const steps = (key: "added" | "removed") => {
    const points: Point[] = [{ x: x(0), y: y(0) }];
    let sum = 0;
    for (const e of shown) points.push({ x: x(e.at), y: y(sum) }, { x: x(e.at), y: y((sum += e[key])) });
    return [...points, { x: x(end), y: y(sum) }];
  };
  const drawn = [{ key: "added" as const, color: "var(--ds-green)" }, { key: "removed" as const, color: "var(--ds-red)" }].map((s) => ({ ...s, points: steps(s.key) }));
  const dense = n * 3 > plot;
  const marks = (list: typeof shown) => list.map((e) => `M${x(e.at).toFixed(1)} ${height - pad.bottom + 4}v6`).join("");

  function go(i: number | null) {
    setIndex(i);
    const e = i === null ? null : shown[i];
    if (e) reveal(list.current, files.findIndex((f) => f.file === e.file));
  }
  const nearest = (clientX: number) => {
    const t = x.invert(clientX - box.current!.getBoundingClientRect().left);
    return shown.reduce((best, e, i) => (Math.abs(e.at - t) < Math.abs(shown[best].at - t) ? i : best), 0);
  };
  function onKeyDown(e: KeyboardEvent) {
    const i = at ?? n - 1;
    const to = { ArrowRight: at === null ? i : i + 1, ArrowLeft: at === null ? i : i - 1, Home: 0, End: n - 1, PageUp: i + 10, PageDown: i - 10 }[e.key];
    if (e.key === "Escape" && at !== null) go(null);
    else if ((e.key === "Enter" || e.key === " ") && edit?.patch) setOpen(!open);
    else if (to !== undefined) go(Math.min(n - 1, Math.max(0, to)));
    else return;
    e.preventDefault();
  }
  function close() {
    // Escape inside the opened diff: the focus goes back to where it was opened from
    if (panel.current?.contains(document.activeElement)) touch.current?.focus();
    setOpen(false);
  }
  const rest = (e?: { relatedTarget: EventTarget | null }) => {
    if (e && panel.current?.contains(e.relatedTarget as Node | null)) return;
    setOpen(false);
    setIndex(defaultIndex);
  };

  const first = loading && !edits.length;
  const lines = linesOf(edit?.patch);
  const spoken = (i: number) => `Edit ${i + 1} of ${n}, ${formatClock(shown[i].at)}, ${shown[i].file}, ${inWords(shown[i])}`;
  // Above the plot's middle there is room for the diff on one side of the point; in a narrow card there never is
  const wide = width >= 560;
  const left = edit ? x(edit.at) : 0;

  return (
    <Card as="section" className={cx("ds-dtl", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="diff-timeline">{css}</Style>
      <header>
        <AgentMark id={agent.id} color={agent.color} working={running} />
        <h3 id={uid} title={agent.name}>{agent.name}</h3>
        {context && <span className="ds-dtl__context" title={context}>{context}</span>}
        <StatusTag status={status} />
        {action}
      </header>
      <p className="ds-dtl__sum">
        {first ? <strong><Skeleton line width={168} height={18} /></strong> : !n ? <strong>–</strong> : (
          <>
            <span><i style={{ background: "var(--ds-green)" }} /><strong>+{formatCount(data.added)}</strong><em> added</em></span>
            <span><i style={{ background: "var(--ds-red)" }} /><strong>−{formatCount(data.removed)}</strong><em> removed</em></span>
            <span>in {plural(files.length, "file")}</span>
          </>
        )}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      {error && !edits.length ? null : (
        <div className="ds-dtl__body">
          <div className="ds-dtl__plot" ref={box} style={{ height }} data-pick={edit?.patch ? "" : undefined}>
            {first ? <Skeleton height={height} /> : !n && !edits.length ? <p>{emptyText}</p> : width > 0 && (
              <>
                <svg width={width} height={height} aria-hidden="true">
                  {ticks.map((t) => (
                    <g key={t}>
                      <line x1={pad.left} x2={pad.left + plot} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />
                      <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{formatCount(t)}</text>
                    </g>
                  ))}
                  {timeTicks(span, plot).map((t) => <text key={t} x={x(t)} y={height - 4} textAnchor={t === 0 ? "start" : x(t) > width - 20 ? "end" : "middle"}>{formatClock(t)}</text>)}
                  {edit && <line x1={left} x2={left} y1={pad.top} y2={height - pad.bottom} stroke="var(--ds-border-strong)" />}
                  {n > 0 && drawn.map(({ key, color, points }) => {
                    const d = linePath(points);
                    return (
                      <g key={key} style={{ color }}>
                        <path d={areaPath(d, points[0], points[points.length - 1], y(0))} fill="currentColor" opacity={0.12} />
                        <path data-line={key} d={d} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
                        {running && <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r={3} fill="currentColor" stroke="var(--ds-surface)" strokeWidth={1.5} />}
                      </g>
                    );
                  })}
                  {/* One mark per edit under the zero line. A file that is pointed at keeps its own and quiets the others */}
                  <path d={marks(shown.filter((e) => e.file !== file))} stroke="var(--ds-muted)" strokeWidth={dense ? 1 : 1.5} strokeLinecap="round" opacity={file || dense ? 0.35 : 1} />
                  <path data-file={file ?? undefined} d={marks(shown.filter((e) => e.file === file))} stroke="var(--ds-ink)" strokeWidth={dense ? 1.5 : 2} strokeLinecap="round" />
                </svg>
                <span ref={point} className="ds-dtl__point" style={{ left, top: pad.top, height: height - pad.top - pad.bottom }} />
                {edit && !open && (
                  <div className="ds-dtl__tip" data-wide={wide || undefined} aria-hidden="true" style={left > width / 2 ? { right: width - left + 10, maxWidth: left - 10 } : { left: left + 10, maxWidth: width - left - 10 }}>
                    <span>{formatClock(edit.at)}</span>
                    <div><b title={edit.file}>{wide ? edit.file : edit.file.split("/").pop()}</b><em>{signed(edit)}</em></div>
                    {wide && lines.length > 0 && <Patch lines={lines.slice(0, PREVIEW)} />}
                    {wide && lines.length > PREVIEW && <span>{plural(lines.length - PREVIEW, "more line")}. Click to see all.</span>}
                  </div>
                )}
                {n > 0 && (
                  <div
                    ref={touch} className="ds-dtl__touch" role="slider" tabIndex={0} aria-label={`Edits by ${agent.name}`} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at ?? n - 1} aria-valuetext={spoken(at ?? n - 1)}
                    onKeyDown={onKeyDown} onBlur={rest}
                    onPointerMove={(e) => !open && go(nearest(e.clientX))} onPointerLeave={() => !open && touch.current !== document.activeElement && rest()}
                    onClick={(e) => { const i = nearest(e.clientX); go(i); setOpen(!!shown[i].patch); }}
                  />
                )}
                {edit?.patch && (
                  <Popover key={at} ref={panel} open={open} onClose={close} anchor={point} side="bottom" align="center" offset={-8} focusOnOpen={false} width={440} title={edit.file} description={`${formatClock(edit.at)} · ${inWords(edit)}`}>
                    <ScrollArea className="ds-dtl__all" orientation="both" maxHeight={280} aria-label={`Changes in ${edit.file}`}><Patch lines={lines} /></ScrollArea>
                  </Popover>
                )}
              </>
            )}
          </div>
          {(data.fileCount > 0 || first) && (
            <ScrollArea viewportRef={list} className="ds-dtl__files" maxHeight={maxRows * ROW} style={{ minHeight: Math.min(maxRows, data.fileCount || 3) * ROW }} fade aria-label="Files">
              <ul onPointerLeave={() => setOver(null)}>
                {first && [0, 1, 2].map((i) => <li key={i}><Skeleton line width="100%" height={10} /></li>)}
                {files.map((f, i) => {
                  const cut = f.file.lastIndexOf("/") + 1;
                  return (
                    <li key={f.file} data-index={i} data-at={f.file === file || undefined} data-came={!early.current.has(f.file) || undefined} onPointerEnter={() => setOver(f.file)}>
                      <span className="ds-dtl__name" title={f.file}><span>{f.file.slice(0, cut)}</span><span>{f.file.slice(cut)}</span></span>
                      <span className="ds-dtl__bar" aria-hidden="true">
                        <i style={{ width: `${(f.added / data.widest) * 100}%`, minWidth: f.added ? 2 : 0, background: "var(--ds-green)" }} />
                        <i style={{ width: `${(f.removed / data.widest) * 100}%`, minWidth: f.removed ? 2 : 0, background: "var(--ds-red)" }} />
                      </span>
                      <span className="ds-dtl__count" aria-hidden="true">{signed(f)}</span>
                      <Hidden>{`${inWords(f)}, ${plural(f.edits, "edit")}`}</Hidden>
                    </li>
                  );
                })}
              </ul>
            </ScrollArea>
          )}
        </div>
      )}
      {/* When it ends, not at every edit */}
      <Announce>{loading || running || !n ? "" : `${agent.name}: ${inWords(data)} in ${plural(files.length, "file")}`}</Announce>
    </Card>
  );
}

/** The lines of a patch. The sign stands in front of each, so it reads without the colors */ // kernel?
function Patch({ lines }: { lines: string[] }) {
  return (
    <div className="ds-dtl__patch">
      {lines.map((l, i) => {
        const kind = l[0] === "+" ? "+" : l[0] === "-" || l[0] === "−" ? "−" : undefined;
        return <div key={i} data-kind={kind}><i>{kind}</i>{(kind || l[0] === " " ? l.slice(1) : l) || " "}</div>;
      })}
    </div>
  );
}

const css = `
.ds-dtl.ds-dtl { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-dtl header { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-dtl h3 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-dtl__context { flex: 1 2 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-dtl h3:not(:has(+ .ds-dtl__context)) { flex-grow: 1; }
.ds-dtl .ds-dtl__sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 14px; min-height: 28px; margin: 6px 0 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-dtl__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-dtl__sum span { position: relative; white-space: nowrap; }
.ds-dtl__sum em { font-style: normal; }
.ds-dtl__sum i { display: inline-block; width: 8px; height: 8px; margin-inline-end: 6px; border-radius: 2px; }
.ds-dtl__body, .ds-dtl__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-dtl[aria-busy] :is(.ds-dtl__body, .ds-dtl__sum):not(:has(.ui-sklc)) { opacity: 0.5; }
.ds-dtl__plot { position: relative; min-width: 0; }
.ds-dtl svg { display: block; }
.ds-dtl__plot > svg { overflow: visible; }
.ds-dtl svg text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-dtl__plot > p { display: grid; place-items: center; height: 100%; margin: 0; padding: 0 16px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-dtl__point { position: absolute; width: 0; pointer-events: none; }
.ds-dtl__touch { position: absolute; inset: 0; border-radius: var(--ds-radius); outline: none; touch-action: pan-y; }
.ds-dtl__plot[data-pick] .ds-dtl__touch { cursor: pointer; }
.ds-dtl__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-dtl__tip { position: absolute; z-index: 1; top: 0; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 8px 10px; border-radius: var(--ds-radius); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); font-size: 12px; line-height: 16px; pointer-events: none; }
.ds-dtl__tip[data-wide] { width: 340px; }
.ds-dtl__tip > span { color: var(--ds-muted); }
.ds-dtl__tip > div:not([class]) { display: flex; gap: 12px; }
.ds-dtl__tip b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-dtl__tip em { flex: none; font-style: normal; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-dtl__patch { width: max-content; min-width: 100%; box-sizing: border-box; padding: 4px 0; border-radius: var(--ds-radius-sm); background: var(--ds-subtle); font: 400 11px/16px var(--ds-font-mono); white-space: pre; tab-size: 2; }
.ds-dtl__tip .ds-dtl__patch { width: auto; overflow: hidden; }
.ds-dtl__patch > div { padding-inline-end: 8px; }
.ds-dtl__patch i { display: inline-block; width: 18px; text-align: center; font-style: normal; }
.ds-dtl__patch [data-kind="+"] { color: var(--ds-success); background: var(--ds-success-soft); }
.ds-dtl__patch [data-kind="−"] { color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-dtl__all { margin-top: 8px; direction: ltr; }
.ds-dtl__files { margin: 12px -8px 0; }
.ds-dtl ul { list-style: none; margin: 0; padding: 0; }
.ds-dtl li { position: relative; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr) 96px; align-items: center; gap: 12px; height: ${ROW}px; padding: 0 8px; border-radius: var(--ds-radius-sm); }
.ds-dtl li:has(.ui-sklc) { grid-template-columns: 1fr; }
.ds-dtl li[data-at] { background: var(--ds-subtle-strong); }
.ds-dtl li[data-came] { animation: ds-dtl-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-dtl-in { from { opacity: 0; transform: translateY(4px); } }
.ds-dtl__name { display: flex; min-width: 0; white-space: nowrap; }
.ds-dtl__name > span { overflow: hidden; text-overflow: ellipsis; }
/* The folder gives way first: the name of the file is what people look for */
.ds-dtl__name > :first-child { flex: 0 1 auto; min-width: 0; color: var(--ds-muted); }
.ds-dtl__name > :last-child { flex: none; max-width: 100%; }
.ds-dtl__bar { display: flex; gap: 1px; }
.ds-dtl__bar i { height: 8px; border-radius: 2px; transition: width var(--ds-dur-4) var(--ds-ease); }
.ds-dtl__count { text-align: end; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
@container (max-width: 480px) { .ds-dtl li { grid-template-columns: minmax(0, 1fr) 56px 76px; gap: 8px; } }
/* The sign says it as well, so the words are only for the ear here */
@container (max-width: 400px) { .ds-dtl__sum em { position: absolute; clip-path: inset(50%); } }
@media (prefers-reduced-motion: reduce) { .ds-dtl li { animation: none; } .ds-dtl__bar i { transition: none; } }
`;
