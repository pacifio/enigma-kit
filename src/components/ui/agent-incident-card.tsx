"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, Chevron, cx, Fold, formatDate, formatNumber, formatPercent, linear, linePath, niceTicks, plural, StatusGlyph, Style, timeTicks, useAction, useControllable, useNodeBoxes, useNow, waitInWords, ChartError, ChartTip, type Agent, type Point } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";
import { thin } from "./trend-chart";

/*
 * Agent Incident Card – one agent that started to fail: since when, what was changed right before, and the way back.
 * Built for this kit from specs/components/agent-incident-card.md.
 *
 * There is only one line. It is drawn once, at the size of the open chart, and folded it is the same path scaled down
 * into the header, so opening is a zoom. Its strokes keep their width while it scales, and the places it moves between
 * are measured, not assumed. Everything around it, such as the axis, just fades in with the fold.
 */

export type IncidentStatus = "ongoing" | "recovering" | "resolved";
export type IncidentChange = { id: string; /** Epoch ms */ time: number; /** "Prompt v14" */ label: string; /** What was done against it */ kind?: "change" | "fix" };

export type AgentIncidentCardProps = {
  /** What is wrong, not who: "Refunds are failing" */
  title: string;
  agent: Pick<Agent, "id" | "name" | "color">;
  status?: IncidentStatus;
  /** Epoch ms, oldest first. Start well before startedAt, or the rise can't be seen. null is a gap */
  points: { time: number; value: number | null }[];
  /** What is normal, as a dashed line */
  usual?: number;
  /** What the values are, after the number: "failed runs" */
  measure?: string;
  /** A share from 0 to 1 by default */
  format?: (n: number) => string;
  /** Epoch ms. The line is red from here to endedAt */
  startedAt?: number;
  endedAt?: number;
  /** Marked in the chart. The last one before startedAt is named as the likely cause */
  changes?: IncidentChange[];
  /** Your own words for the likely cause */
  cause?: { title: string; detail?: string };
  /** How many runs were hit, and of how many */
  affected?: number;
  total?: number;
  /** The failed runs. The first three are listed */
  runs?: { id: string; label: string; error: string }[];
  onViewRuns?: () => void;
  /** The way back. Return a promise: the button waits for it, and says why if it fails */
  onAction?: () => void | Promise<unknown>;
  action?: { label: string; busy: string; done: string };
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The highlighted point */
  defaultIndex?: number | null;
  /** Epoch ms. The kernel's clock by default */
  now?: number;
  loading?: boolean;
  /** The data couldn't be loaded, as a sentence */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const STATE = { ongoing: { label: "Ongoing", tone: "danger" }, recovering: { label: "Recovering", tone: "info" }, resolved: { label: "Resolved", tone: "success" } } as const;
const CALM = "var(--ds-slate)";
const WRONG = "var(--ds-red)";
const HEIGHT = 168;
const PAD = { top: 26, bottom: 24 };
const CHAR = 6.6;
const DAY = 86_400_000;
const SHOWN = 3;
const zone = (t: number) => -new Date(t).getTimezoneOffset() * 60_000;
const clock = (t: number, days = false) => formatDate(t, { ...(days && { month: "short", day: "numeric" }), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** What was changed last before it began. A change after that, or a fix, can't have caused it */
export function suspectOf(changes: IncidentChange[], startedAt?: number): IncidentChange | null {
  if (startedAt === undefined) return null;
  return changes.filter((c) => c.kind !== "fix" && c.time <= startedAt).reduce<IncidentChange | null>((a, b) => (!a || b.time >= a.time ? b : a), null);
}

/** Labels over their marks, the important ones first. Each stays inside, and one that would cover another is left out */
export function placeLabels(items: { id: string; x: number; width: number }[], from: number, to: number): Map<string, number> {
  const placed: { id: string; x: number; width: number }[] = [];
  for (const i of items) {
    const x = Math.max(from, Math.min(to - i.width, i.x - i.width / 2));
    if (i.width <= to - from && placed.every((p) => x + i.width + 8 <= p.x || p.x + p.width + 8 <= x)) placed.push({ ...i, x });
  }
  return new Map(placed.map((p) => [p.id, p.x]));
}

export function AgentIncidentCard({
  title, agent, status = "ongoing", points, usual, measure = "failed runs", format = (n) => formatPercent(n, n < 0.1 ? 1 : 0), startedAt, endedAt, changes, cause, affected, total, runs = [], onViewRuns, onAction,
  action = { label: "Roll back", busy: "Rolling back", done: "Rolled back" }, open: openProp, defaultOpen = false, onOpenChange, defaultIndex = null, now: nowProp, loading, error, onRetry, className,
}: AgentIncidentCardProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [at, setAt] = useState<number | null>(defaultIndex);
  const act = useAction<"act">(root, toggle);
  // Which action went through: a different one offered later can be pressed again
  const [did, setDid] = useState<string | null>(null);
  const over = status === "resolved" || endedAt !== undefined;
  const now = useNow(!over && startedAt !== undefined, 60_000, nowProp);

  // The line is placed in the card's own pixels, and measured at both ends of its way
  const first = loading && !points.length;
  const [boxes] = useNodeBoxes(root, `${first} ${points.length > 0}`);
  const small = boxes.get("small");
  const big = boxes.get("big");

  const known = useMemo(() => points.filter((p) => p.value === null || Number.isFinite(p.value)), [points]);
  const last = [...known].reverse().find((p) => p.value !== null);
  const n = known.length;
  const ticks = niceTicks(0, Math.max(usual ?? 0, ...known.map((p) => p.value ?? 0)) || 1, 3);
  const top = ticks[ticks.length - 1];
  const width = big?.width ?? 0;
  const left = Math.max(...ticks.map((t) => format(t).length)) * CHAR + 10;
  const right = usual === undefined ? 4 : Math.max("Usual".length, format(usual).length) * CHAR + 8;
  const edge = Math.max(left, width - right);
  const from = known[0]?.time ?? 0;
  const span = (known[n - 1]?.time ?? 0) - from;
  const x = (t: number) => (span ? linear([from, from + span], [left, edge])(t) : (left + edge) / 2);
  const y = linear([0, top], [HEIGHT - PAD.bottom, PAD.top]);
  const steps = timeTicks(span, edge - left, span > DAY ? 56 : 48);
  const step = steps[1] ?? 0;
  const begin = step ? Math.ceil((from + zone(from)) / step) * step - zone(from) : 0;
  const times = step ? steps.map((s) => begin + s).filter((t) => x(t) > left + 12 && x(t) < edge - 12) : [];
  const drawn = useMemo(() => thin(known.map((p) => p.value), 200).map((i) => known[i]), [known]);

  const suspect = suspectOf(changes ?? [], startedAt);
  const marks = (changes ?? []).filter((c) => c.time >= from && c.time <= from + span);
  const short = (s: string) => (s.length > 20 ? `${s.slice(0, 19).trimEnd()}…` : s);
  const labels = placeLabels([...marks].sort((a, b) => Number(b === suspect) - Number(a === suspect) || b.time - a.time).map((c) => ({ id: c.id, x: x(c.time), width: short(c.label).length * CHAR })), left, edge);
  const why = cause ?? (suspect ? { title: suspect.label, detail: startedAt! - suspect.time < 60_000 ? "Changed right before it started" : `Changed ${waitInWords(startedAt! - suspect.time)} before it started` } : null);

  const hit = affected ?? (runs.length || undefined);
  const long = (ms: number) => waitInWords(ms).replace(/(\d+) minutes?/, "$1 min");
  const lasted = startedAt === undefined ? "" : endedAt !== undefined ? `lasted ${long(endedAt - startedAt)}` : over ? "" : `for\u00a0${long(now - startedAt).replaceAll(" ", "\u00a0")}`;
  const facts = [hit !== undefined && (total ? `${formatNumber(hit)} of ${plural(total, "run")} failed` : `${plural(hit, "run")} failed`), lasted].filter(Boolean).join(", ");
  const done = did === action.label;
  const canAct = !!onAction && status !== "resolved" && !done;

  const spoken = (i: number) => `${clock(known[i].time, span > DAY)}: ${known[i].value === null ? "no data" : `${format(known[i].value!)} ${measure}`}`;
  const nearest = (clientX: number, el: HTMLElement) => {
    const t = from + ((clientX - el.getBoundingClientRect().left - left) / Math.max(1, edge - left)) * span;
    return known.reduce((a, p, i) => (Math.abs(p.time - t) < Math.abs(known[a].time - t) ? i : a), 0);
  };
  function onKeyDown(e: KeyboardEvent) {
    const cur = at ?? n - 1;
    const go = { ArrowRight: at === null ? cur : cur + 1, ArrowLeft: at === null ? cur : cur - 1, Home: 0, End: n - 1, PageUp: cur + 10, PageDown: cur - 10 }[e.key];
    if (e.key === "Escape" && at !== null) setAt(null);
    else if (go !== undefined) setAt(Math.min(n - 1, Math.max(0, go)));
    else return;
    e.preventDefault();
  }

  // Red only for the time it was wrong
  const cut = (t: number | undefined, fallback: number) => `${Math.min(100, Math.max(0, t === undefined || !span ? fallback : ((t - from) / span) * 100))}%`;
  const bad = [cut(startedAt, status === "resolved" ? 100 : 0), cut(endedAt, 100)];
  const fold = small && big && small.width ? { sx: small.width / Math.max(1, edge - left), sy: small.height / (HEIGHT - PAD.top - PAD.bottom) } : null;
  const place = !big || !fold ? undefined : open ? `matrix(1, 0, 0, 1, ${big.x}, ${big.y})` : `matrix(${fold.sx}, 0, 0, ${fold.sy}, ${small!.x - left * fold.sx}, ${small!.y - PAD.top * fold.sy})`;
  const dots: (Point | null)[] = drawn.map((p) => (p.value === null ? null : { x: x(p.time), y: y(p.value) }));

  return (
    <Card as="section" ref={root} className={cx("ds-inc", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined} data-open={open || undefined}>
      <Style name="agent-incident-card">{css}</Style>
      <header>
        <AgentMark id={agent.id} color={agent.color} />
        <div className="ds-inc__text">
          <h3 id={`${uid}-t`}><button ref={toggle} type="button" aria-expanded={open} aria-controls={`${uid}-b`} aria-describedby={`${uid}-s`} title={title} onClick={() => setOpen(!open)}>{title}</button></h3>
          {!first && <Badge tone={STATE[status].tone} live={status === "recovering"}>{STATE[status].label}</Badge>}
          <p id={`${uid}-s`}><span>{agent.name}</span>{facts && <span>, {facts}</span>}</p>
        </div>
        <span className="ds-inc__small" data-node="small">{first && <Skeleton height="100%" />}</span>
        <Chevron open={open} />
      </header>
      {error && <div className="ds-inc__failed"><ChartError text={error} onRetry={onRetry} /></div>}
      <Fold open={open} id={`${uid}-b`}>
        <div className="ds-inc__body">
          <p className="ds-inc__sum"><strong>{first ? <Skeleton line width={64} height={18} /> : last ? format(last.value!) : "–"}</strong> {last && measure}</p>
          <div className="ds-inc__plot" data-node="big" style={{ height: HEIGHT }}>
            {first ? <Skeleton height={HEIGHT} /> : !last ? <p>Nothing was measured yet.</p> : width > 0 && (
              <>
                <svg width={width} height={HEIGHT} aria-hidden="true">
                  {ticks.map((t) => (
                    <g key={t}>
                      <line x1={left} x2={edge} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ds-border-strong)" : "var(--ds-grid-line)"} />
                      <text x={left - 8} y={y(t) + 4} textAnchor="end">{t === 0 ? "0" : format(t)}</text>
                    </g>
                  ))}
                  {times.map((t) => <text key={t} x={x(t)} y={HEIGHT - 4} textAnchor="middle">{step >= DAY ? formatDate(t, { month: "short", day: "numeric" }) : clock(t)}</text>)}
                  {usual !== undefined && (
                    <g>
                      <line x1={left} x2={edge} y1={y(usual)} y2={y(usual)} stroke="var(--ds-muted)" strokeDasharray="4 4" />
                      <text data-strong="" x={edge + 6} y={y(usual) - 8}>Usual</text>
                      <text x={edge + 6} y={y(usual) + 5}>{format(usual)}</text>
                    </g>
                  )}
                  {marks.map((c) => (
                    <g key={c.id}>
                      <line x1={x(c.time)} x2={x(c.time)} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} stroke={c === suspect ? "var(--ds-ink)" : "var(--ds-border-strong)"} />
                      <circle cx={x(c.time)} cy={PAD.top - 6} r={2.5} fill={c.kind === "fix" ? "var(--ds-green)" : c === suspect ? "var(--ds-ink)" : "var(--ds-slate)"} />
                      {labels.has(c.id) && <text data-strong={c === suspect || undefined} x={labels.get(c.id)} y={11}>{short(c.label)}</text>}
                    </g>
                  ))}
                  {at !== null && at < n && <line x1={x(known[at].time)} x2={x(known[at].time)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--ds-border-strong)" />}
                  {at !== null && at < n && known[at].value !== null && <circle cx={x(known[at].time)} cy={y(known[at].value!)} r={3.5} fill="var(--ds-ink)" />}
                </svg>
                {at !== null && at < n && <ChartTip x={x(known[at].time)} width={width} title={clock(known[at].time, span > DAY)} rows={[{ label: measure.charAt(0).toUpperCase() + measure.slice(1), value: known[at].value === null ? "–" : format(known[at].value!) }]} />}
                <div
                  className="ds-inc__touch" role="slider" tabIndex={0} aria-label={`${measure}${usual === undefined ? "" : `, usually ${format(usual)}`}${marks.map((c) => `, ${c.label} at ${clock(c.time, span > DAY)}`).join("")}`} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={Math.min(at ?? n - 1, n - 1)} aria-valuetext={spoken(Math.min(at ?? n - 1, n - 1))}
                  onKeyDown={onKeyDown} onPointerMove={(e) => setAt(nearest(e.clientX, e.currentTarget))} onPointerLeave={() => setAt(defaultIndex)} onBlur={() => setAt(defaultIndex)}
                />
              </>
            )}
          </div>
          {!first && (why ? (
            <div className="ds-inc__cause"><span>Likely cause</span><p title={why.title}>{why.title}</p>{why.detail && <p>{why.detail}</p>}</div>
          ) : changes && startedAt !== undefined && <div className="ds-inc__cause"><p>No change is known from before it started.</p></div>)}
          {runs.length > 0 && <ul aria-label="Failed runs">{runs.slice(0, SHOWN).map((r) => <li key={r.id}><span title={r.label}>{r.label}</span><span title={r.error}>{r.error}</span></li>)}</ul>}
          {act.error && <p className="ds-inc__error" role="alert">{act.error.text}</p>}
          {(onViewRuns || canAct || done) && (
            <footer>
              {done && <span className="ds-inc__done"><StatusGlyph status="done" />{action.done}</span>}
              {onViewRuns && <Button variant="secondary" onClick={onViewRuns}>{hit !== undefined && hit > SHOWN ? `View all ${formatNumber(hit)}` : "View runs"}</Button>}
              {canAct && <Button loading={!!act.busy} onClick={() => act.run("act", onAction, { done: () => setDid(action.label), fallback: "That didn't work. The agent still runs as before." })}>{act.busy ? action.busy : act.error ? "Try again" : action.label}</Button>}
            </footer>
          )}
        </div>
      </Fold>
      {place && last && (
        <svg className="ds-inc__line" aria-hidden="true">
          <linearGradient id={`${uid}-c`} gradientUnits="userSpaceOnUse" x1={left} x2={edge} y1={0} y2={0}>
            {[["0%", CALM], [bad[0], CALM], [bad[0], WRONG], [bad[1], WRONG], [bad[1], CALM]].map(([o, c], i) => <stop key={i} offset={o} stopColor={c} />)}
          </linearGradient>
          <g style={{ transform: place }}>
            {/* A flat line has no height, and a gradient needs its box – so it is measured in pixels, not in shares of it */}
            <path d={linePath(dots)} stroke={`url(#${uid}-c)`} />
            {/* A line without length and with round ends: a dot that stays round while the rest is squeezed */}
            <path data-dot="" d={`M${x(last.time)} ${y(last.value!)}h0.01`} stroke={over ? CALM : WRONG} />
          </g>
        </svg>
      )}
      <Announce>{first ? "" : `${title}: ${done ? `${action.done}. ` : ""}${STATE[status].label}`}</Announce>
    </Card>
  );
}

const css = `
.ds-inc.ds-inc { container-type: inline-size; gap: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); padding: 0; overflow: clip; }
.ds-inc header { position: relative; display: flex; align-items: center; gap: 10px; padding: 12px 16px; }
.ds-inc header:has(button:hover) { background: var(--ds-subtle); }
.ds-inc header > .ds-mark { align-self: flex-start; margin-top: 2px; }
.ds-inc header > svg:last-child { color: var(--ds-muted); }
.ds-inc :is(h3, p, ul) { margin: 0; padding: 0; list-style: none; }
.ds-inc__text { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, max-content) 1fr; align-items: center; column-gap: 8px; }
.ds-inc h3 { min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-inc h3 button { all: unset; display: block; box-sizing: border-box; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.ds-inc h3 button::after { content: ""; position: absolute; inset: 0; border-radius: var(--ds-radius-lg); }
.ds-inc h3 button:focus-visible::after { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-inc[data-open] h3 button { white-space: normal; overflow-wrap: anywhere; }
.ds-inc__text > .ui-bdgc { justify-self: start; }
.ds-inc__text > p { grid-column: 1 / -1; display: flex; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
/* Of the two, the name gives way: how many and how long is the news */
.ds-inc__text > p > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-inc__text > p > :last-child:not(:first-child) { flex: none; white-space: pre; }
.ds-inc__small { flex: none; width: 60px; height: 24px; }
.ds-inc__failed { padding: 0 16px 8px; }
.ds-inc__body { padding: 0 16px 16px; }
.ds-inc__sum { min-height: 28px; margin-bottom: 8px !important; color: var(--ds-muted); }
.ds-inc__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-inc__plot { position: relative; }
.ds-inc__plot > p { display: grid; place-items: center; height: 100%; color: var(--ds-muted); }
.ds-inc svg { flex: none; display: block; }
.ds-inc__plot > svg { overflow: visible; }
.ds-inc text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-inc text[data-strong] { fill: var(--ds-ink); }
/* Below the names of the changes */
.ds-inc__plot > .ds-tip { top: 26px; }
.ds-inc__touch { position: absolute; inset: 0; border-radius: var(--ds-radius); outline: none; touch-action: pan-y; }
.ds-inc__touch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-inc__line { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.ds-inc__line g { transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-inc__line path { fill: none; stroke-width: 1.75; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.ds-inc__line path[data-dot] { stroke-width: 6; }
.ds-inc__cause { margin-top: 12px; padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-inc__cause > span { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-inc__cause p { overflow-wrap: anywhere; }
.ds-inc__cause p + p, .ds-inc__cause > p:first-child { color: var(--ds-muted); }
.ds-inc ul { margin-top: 8px; }
.ds-inc li { display: flex; align-items: center; gap: 12px; height: 28px; }
.ds-inc li + li { border-top: 0.5px solid var(--ds-border); }
.ds-inc li > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-inc li > :first-child { flex: 0 1 auto; max-width: 60%; }
.ds-inc li > :last-child { flex: 1 1 0; text-align: end; color: var(--ds-muted); }
.ds-inc__error { margin-top: 12px !important; padding: 8px 12px !important; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); overflow-wrap: anywhere; }
.ds-inc footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; margin-top: 12px; }
.ds-inc__done { display: flex; align-items: center; gap: 6px; margin-inline-end: auto; }
@container (max-width: 420px) {
  .ds-inc__text { display: block; line-height: 16px; }
  .ds-inc h3 button { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; }
  .ds-inc[data-open] h3 button { -webkit-line-clamp: none; }
  .ds-inc__text > .ui-bdgc { margin-inline-end: 6px; vertical-align: 1px; }
  .ds-inc__text > p, .ds-inc__text > p > :last-child:not(:first-child) { display: inline; white-space: normal; }
  .ds-inc__small { width: 48px; }
}
@media (prefers-reduced-motion: reduce) { .ds-inc__line g { transition: none; } }
`;
