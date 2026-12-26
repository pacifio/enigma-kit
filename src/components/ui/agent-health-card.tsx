"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { agentColor, Announce, Chevron, cx, Fold, formatDate, formatNumber, formatDuration, formatPercent, Hidden, plural, StatusGlyph, Style, useControllable, useRoving, type Agent, type RunStatus } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Health Card – how reliably your agents run: two lines and one strip, or a strip per agent.
 * Built for this kit from specs/components/agent-health-card.md.
 *
 * A bar is a stretch of time in the color and height of its worst outcome, and every failed run is in one of the
 * colored bars: the rate and the bars are counted from the same slots. When the card opens, each agent's strip slides
 * from the shared one to its own row. Rows have fixed heights, so the way there is plain CSS and can be turned around
 * halfway.
 */

export type HealthStatus = "healthy" | "unstable" | "failing";
export type HealthSlot = {
  /** When this stretch began, epoch ms. All agents share the same times, and a slot keeps its time */
  time: number;
  /** 0 is a gap */
  runs: number;
  failed: number;
  /** Average response time in ms */
  ms?: number;
  /** What went wrong, in two to four words */
  note?: string;
};
export type HealthAgent = Pick<Agent, "id" | "name" | "color"> & {
  /** The oldest first. A time that is missing here but known from another agent is a gap */
  slots: HealthSlot[];
  /** Left out: read from the last three slots */
  status?: HealthStatus;
};

export type AgentHealthCardProps = {
  /** In your order. With more than six the rest waits behind a button that says how many of them have trouble */
  agents: HealthAgent[];
  /** Written from the agents' states by default: "Scout is failing" */
  title?: string;
  /** Bars per strip. What is older is left out, of the numbers too */
  bars?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const FAILING = 0.1;
const UNSTABLE = 0.03;
const RECENT = 3;
const MAX = 6;
/** Px: a bar's strip, the line above it in a row, and a whole row. The slide to the rows is worked out from these */
const STRIP = 20;
const LINE = 26;
const ROW = 58;

const RANK: HealthStatus[] = ["healthy", "unstable", "failing"];
const LOOK: Record<HealthStatus | "none", { glyph: RunStatus; label: string; tone: "neutral" | "warning" | "danger" }> = {
  healthy: { glyph: "done", label: "Healthy", tone: "neutral" },
  unstable: { glyph: "waiting", label: "Unstable", tone: "warning" },
  failing: { glyph: "failed", label: "Failing", tone: "danger" },
  none: { glyph: "queued", label: "No recent runs", tone: "neutral" },
};

type Sum = { runs: number; failed: number; ms: number | null };
type Cell = Sum & { time: number; state: HealthStatus | null; note?: string };
type Row = HealthAgent & Sum & { cells: Cell[]; state: HealthStatus | null };

const whole = (n: number | undefined) => (Number.isFinite(n) ? Math.max(0, n!) : 0);
/** A bar: any failed run colors it, or the rate would name failures that no bar shows */
const barState = ({ runs, failed }: Pick<Sum, "runs" | "failed">): HealthStatus | null => (!runs ? null : failed / runs >= FAILING ? "failing" : failed > 0 ? "unstable" : "healthy");
const worst = (states: (HealthStatus | null)[]) => states.reduce((a, b) => (b && (!a || RANK.indexOf(b) > RANK.indexOf(a)) ? b : a), null);

/** Adds up slots. The time is weighted by runs, so a quiet hour doesn't weigh as much as a busy one */
function sum(cells: Sum[]): Sum {
  const timed = cells.filter((c) => c.ms !== null && c.runs);
  const runs = cells.reduce((s, c) => s + c.runs, 0);
  const over = timed.reduce((s, c) => s + c.runs, 0);
  return { runs, failed: cells.reduce((s, c) => s + c.failed, 0), ms: over ? timed.reduce((s, c) => s + c.ms! * c.runs, 0) / over : null };
}

/** Lines the agents up on shared times and reads their state from the last few slots, so an old incident is over once it is over */
export function readHealth(agents: HealthAgent[], bars = 40): { rows: Row[]; all: Cell[]; total: Sum } {
  const times = [...new Set(agents.flatMap((a) => a.slots.map((s) => s.time)))].sort((a, b) => a - b).slice(-Math.min(120, Math.max(1, bars)));
  const rows = agents.map((a): Row => {
    const at = new Map(a.slots.map((s) => [s.time, s]));
    const cells = times.map((time): Cell => {
      const s = at.get(time);
      const runs = whole(s?.runs);
      const one = { runs, failed: Math.min(runs, whole(s?.failed)), ms: runs && Number.isFinite(s?.ms) ? s!.ms! : null };
      return { time, ...one, state: barState(one), note: s?.note };
    });
    const now = sum(cells.slice(-RECENT));
    const state = a.status ?? (!now.runs ? null : now.failed / now.runs >= FAILING ? "failing" : now.failed / now.runs >= UNSTABLE ? "unstable" : "healthy");
    return { ...a, ...sum(cells), cells, state };
  });
  const all = times.map((time, i): Cell => {
    const here = rows.map((r) => ({ name: r.name, cell: r.cells[i] }));
    const hit = here.filter((h) => h.cell.failed > 0);
    return { time, ...sum(here.map((h) => h.cell)), state: worst(here.map((h) => h.cell.state)), note: hit.length === 1 ? [hit[0].name, hit[0].cell.note].filter(Boolean).join(": ") : hit.length ? `${hit.length} agents` : undefined };
  });
  return { rows, all, total: sum(all) };
}

/** "Scout is failing" – the worst state, and who has it */
export function healthTitle(rows: Pick<Row, "name" | "state">[]): string {
  const state = worst(rows.map((r) => r.state));
  if (!state) return "No recent runs";
  if (state === "healthy") {
    const well = rows.filter((r) => r.state).length;
    return rows.length === 1 ? `${rows[0].name} is healthy` : well === rows.length ? "All agents healthy" : `${well} of ${rows.length} agents healthy, the rest didn't run`;
  }
  const who = rows.filter((r) => r.state === state);
  return who.length === 1 ? `${who[0].name} is ${state}` : `${who.length} agents are ${state}`;
}

// kernel? – a moment on the wall clock: "14:30", "Mar 4, 14:30", "Mar 4"
const moment = (time: number, by: "time" | "both" | "day") =>
  formatDate(time, { ...(by !== "time" && { month: "short", day: "numeric" }), ...(by !== "day" && { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) });
const DAY = 86_400_000;

export function AgentHealthCard({ agents, title: titleProp, bars = 40, open: openProp, defaultOpen = false, onOpenChange, loading, error, onRetry, className }: AgentHealthCardProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [at, setAt] = useState<{ row: string | null; time: number } | null>(null);
  const [wide, setWide] = useState(false);
  const { rows, all, total } = useMemo(() => readHealth(agents, bars), [agents, bars]);

  const known = total.runs > 0;
  const first = loading && !known;
  const title = titleProp ?? healthTitle(rows);
  const state = worst(rows.map((r) => r.state));
  // Whoever is in trouble is never behind the button. The order stays as given
  const pressing = useMemo(() => new Set([...rows].sort((a, b) => RANK.indexOf(b.state ?? "healthy") - RANK.indexOf(a.state ?? "healthy")).slice(0, MAX)), [rows]);
  const shown = wide || rows.length <= MAX + 1 ? rows : rows.filter((r) => pressing.has(r));
  const rest = rows.filter((r) => !shown.includes(r));
  const trouble = RANK.slice(1).reverse().map((s) => ({ s, n: rest.filter((r) => r.state === s).length })).filter((x) => x.n);

  const step = all.length > 1 ? all[1].time - all[0].time : 0;
  const by = step >= DAY ? "day" : all.length && all[all.length - 1].time - all[0].time >= DAY ? "both" : "time";
  const say = (c: Cell) => [moment(c.time, by), !c.runs ? "no runs" : `${c.failed ? formatNumber(c.failed) : "none"} of ${formatNumber(c.runs)} failed`, c.failed > 0 && c.note, c.ms !== null && formatDuration(c.ms)].filter(Boolean).join(" · ");
  const pointed = at && (at.row === null ? { name: null, cells: all } : shown.find((r) => r.id === at.row));
  const cell = at && pointed ? pointed.cells.find((c) => c.time === at.time) : undefined;

  const strip = { bars: Math.max(all.length, Math.min(120, bars)), at: at?.time ?? null, say, onAt: setAt };
  return (
    <section className={cx("ds-health", className)} aria-label="Agent health" aria-busy={loading || undefined} onPointerLeave={() => setAt(null)}>
      <Style name="agent-health-card">{css}</Style>
      {known ? (
        <button type="button" className="ds-health__head" aria-expanded={open} aria-controls={`${uid}-agents`} onClick={() => { setAt(null); setOpen(!open); }}>
          <StatusGlyph status={LOOK[state ?? "none"].glyph} />
          <span className="ds-health__text">
            <span className="ds-health__title" title={title}>{title}</span>
            <span className="ds-health__sum">{rate(total)} of {plural(total.runs, "run")} succeeded{total.ms !== null && <> · <span className="ds-health__avg" aria-hidden="true">avg </span>{formatDuration(total.ms)}<Hidden> on average</Hidden></>}</span>
          </span>
          <Chevron open={open} />
        </button>
      ) : (
        <div className="ds-health__head">
          <StatusGlyph status="queued" />
          <span className="ds-health__text">{first ? <><Skeleton line={20} width={140} /><Skeleton line={16} width={210} /></> : <><span className="ds-health__title">{titleProp ?? "Agent health"}</span><span className="ds-health__sum">{error ? "Nothing known yet" : "No runs yet. They show up here as bars."}</span></>}</span>
        </div>
      )}
      {error && <div className="ds-health__error" role="alert"><p>{error}</p>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}</div>}
      {first && <div className="ds-health__body"><Skeleton height={STRIP} radius={2} /><div className="ds-health__foot" /></div>}
      {known && (
        <div className="ds-health__body">
          <Fold open={!open}><Strips label="All agents" rows={[{ id: null, cells: all }]} {...strip} /></Fold>
          <Fold open={open} id={`${uid}-agents`}>
            <Strips label="Agents" rows={shown} colors={agents} {...strip} />
          </Fold>
          <Fold open={open && rows.length > MAX + 1}>
            <button type="button" className="ds-health__more" aria-expanded={wide} onClick={() => setWide(!wide)}>{wide ? "Show fewer" : [plural(rest.length, "more agent"), ...trouble.map((t) => `${t.n} ${t.s}`)].join(", ")}</button>
          </Fold>
          {/* The line under the strips is the axis. It turns into the reading, so nothing below ever moves */}
          <div className="ds-health__foot" aria-hidden="true">
            {cell ? <span className="ds-health__read">{pointed?.name && <b>{pointed.name}</b>} {say(cell)}</span> : (
              <>{all.length > strip.bars * 0.4 && <span style={{ marginInlineStart: `${(1 - all.length / strip.bars) * 100}%` }}>{moment(all[0].time, by)}</span>}<span>{moment(all[all.length - 1].time, by)}</span></>
            )}
          </div>
        </div>
      )}
      <Announce>{known ? title : ""}</Announce>
    </section>
  );
}

const rate = (s: Sum) => (s.runs ? formatPercent(1 - s.failed / s.runs, 1) : "–");

type StripRow = Partial<Omit<Row, "id" | "cells">> & { id: string | null; cells: Cell[] };

/** The strips of one or many agents: one tab stop, left and right in time, up and down between agents */
function Strips({ rows, label, colors, bars, at, say, onAt }: { rows: StripRow[]; label: string; colors?: HealthAgent[]; bars: number; at: number | null; say: (c: Cell) => string; onAt: (at: { row: string | null; time: number } | null) => void }) {
  const cols = rows[0]?.cells.length ?? 0;
  // The newest is the one people come for, so that is where Tab lands until somebody has moved
  const moved = useRef(false);
  const keys = useRoving(rows.length * cols, { columns: cols });
  return (
    <div role="grid" aria-label={`${label}, runs over time`} className="ds-health__rows">
      {rows.map((r, y) => (
        <div role="row" key={r.id ?? ""} className={r.id === null ? undefined : "ds-health__row"} style={{ "--i": y } as CSSProperties}>
          {r.id !== null && (
            <div role="rowheader" className="ds-health__line">
              <Avatar kind="agent" size={20} seed={r.id} color={r.color ?? agentColor(colors!.findIndex((a) => a.id === r.id))} />
              <span className="ds-health__name" title={r.name}>{r.name}</span>
              {r.state !== "healthy" && <Badge tone={LOOK[r.state ?? "none"].tone}>{LOOK[r.state ?? "none"].label}</Badge>}
              <span className="ds-health__ms">{r.ms !== null && r.ms !== undefined && formatDuration(r.ms)}</span>
              <span className="ds-health__rate">{rate(r as Sum)}</span>
            </div>
          )}
          <div role="none" className="ds-health__strip" style={{ gridTemplateColumns: `repeat(${bars}, minmax(0, 1fr))` }}>
            {r.cells.map((c, x) => {
              const i = y * cols + x;
              const { onKeyDown, onFocus, tabIndex, ref } = keys.item(i);
              return (
                <span
                  key={c.time} role="gridcell" ref={ref} aria-label={say(c)} data-state={c.state ?? "none"} data-dim={(at !== null && at !== c.time) || undefined}
                  tabIndex={moved.current ? tabIndex : i === cols - 1 ? 0 : -1} style={x ? undefined : { gridColumnStart: bars - cols + 1 }}
                  onPointerEnter={() => onAt({ row: r.id, time: c.time })}
                  onFocus={() => { moved.current = true; onFocus(); onAt({ row: r.id, time: c.time }); }}
                  onBlur={() => onAt(null)}
                  onKeyDown={(e: KeyboardEvent) => {
                    if (e.key === "Escape") return onAt(null);
                    // Time ends at the edge. It doesn't go on with the next agent
                    if ((e.key === "ArrowLeft" && x === 0) || (e.key === "ArrowRight" && x === cols - 1)) return e.preventDefault();
                    onKeyDown(e);
                  }}
                ><i /></span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

const css = `
.ds-health { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-health__head { all: unset; box-sizing: border-box; display: flex; align-items: flex-start; gap: 8px; width: calc(100% + 16px); margin: -4px -8px; padding: 4px 8px; border-radius: var(--ds-radius); }
button.ds-health__head { cursor: pointer; }
button.ds-health__head:hover { background: var(--ds-subtle); }
.ds-health button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-health__head > svg { margin-top: 2px; }
.ds-health__head > svg:last-child { margin-top: 4px; color: var(--ds-muted); }
.ds-health__text { flex: 1; min-width: 0; display: grid; }
.ds-health__title, .ds-health__sum { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-health__title { font-weight: 500; }
.ds-health__sum { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-health__body { margin-top: 14px; }
.ds-health[aria-busy] .ds-health__body:has(.ds-fold) { opacity: 0.5; }
/* Open at the top: strips on their way down come from above their own list */
.ds-health .ds-health__body > .ds-fold > .ds-fold__clip { overflow: visible; clip-path: inset(-${MAX * ROW + ROW + STRIP}px -16px -4px); }
.ds-health__row { height: ${ROW}px; }
.ds-health__row:last-child { height: ${ROW - 8}px; }
.ds-health__line { display: flex; align-items: center; gap: 8px; height: 20px; margin-bottom: ${LINE - 20}px; transition: opacity var(--ds-dur-2) ease; }
.ds-fold[data-open] .ds-health__line { transition-delay: var(--ds-dur-2); }
.ds-fold:not([data-open]) .ds-health__line { opacity: 0; }
.ds-health__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-health__ms { margin-inline-start: auto; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-health__rate { flex: none; width: 46px; text-align: end; font-variant-numeric: tabular-nums; }
/* Time runs from left to right in every language */
.ds-health__strip { direction: ltr; display: grid; column-gap: 2px; height: ${STRIP}px; }
.ds-health__row .ds-health__strip { transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-fold:not([data-open]) .ds-health__row .ds-health__strip { transform: translateY(calc(-${STRIP + LINE}px - var(--i) * ${ROW}px)); }
.ds-health__strip > span { display: flex; align-items: flex-end; min-width: 0; border-radius: 2px; transition: opacity var(--ds-dur-2) ease; }
.ds-health__strip > span[data-dim] { opacity: 0.4; }
.ds-health__strip > span:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
/* The worse, the taller, so it can be read without color. A stretch without runs is only a mark on the floor */
.ds-health__strip i { width: 100%; height: 12px; border-radius: 2px; background: var(--ds-green); }
.ds-health__strip [data-state="unstable"] i { height: 16px; background: var(--ds-orange); }
.ds-health__strip [data-state="failing"] i { height: 100%; background: var(--ds-red); }
.ds-health__strip [data-state="none"] i { height: 2px; background: var(--ds-border-strong); }
.ds-health__foot { display: flex; justify-content: space-between; gap: 8px; height: 16px; margin-top: 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-health__foot > span:last-child { margin-inline-start: auto; }
.ds-health__foot > .ds-health__read { min-width: 0; margin-inline: 0 auto; overflow: hidden; text-overflow: ellipsis; }
.ds-health__read b { font-weight: 500; color: var(--ds-ink); }
.ds-health__more { all: unset; box-sizing: border-box; margin: 4px -8px 0; padding: 4px 8px; border-radius: var(--ds-radius); color: var(--ds-muted); cursor: pointer; }
.ds-health__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-health__error { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-health__error p { flex: 1 1 140px; min-width: 0; margin: 0; }
@container (max-width: 300px) { .ds-health__avg { display: none; } }
@container (max-width: 240px) { .ds-health__ms { display: none; } .ds-health__rate { margin-inline-start: auto; } }
@media (prefers-reduced-motion: reduce) { .ds-health__row .ds-health__strip { transition: none; } }
`;
