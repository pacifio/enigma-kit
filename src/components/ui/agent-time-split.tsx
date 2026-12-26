"use client";

import { useId, useMemo, useState } from "react";
import { allot, Chevron, cx, Fold, formatDuration, formatPercent, isLive, keepColors, spanEnd, StatusTag, Style, unionLength, useRoving, type Span } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Time Split – where an agent's time went: working, in tools, waiting on you, idle.
 * Built for this kit from specs/components/agent-time-split.md.
 *
 * Every moment belongs to exactly one part. splitTime() measures with unionLength(), so ten calls side by side for a
 * minute are one minute. Ticks and percents are both handed out by allot(), so they always add up.
 */

export type TimeSlice = {
  /** `work`, `tools`, `wait` and `idle` bring their own color */
  id: string;
  label: string;
  ms: number;
  color?: string;
};

export type AgentTimeSplitProps = {
  /** In the order they read. splitTime() makes them from spans */
  slices: TimeSlice[];
  title?: string;
  /** What the total is: "this week" */
  totalLabel?: string;
  /** The agent is at work right now */
  live?: boolean;
  /** Bars at the real height; with slices it keeps them, dimmed, until the new ones are there */
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  emptyText?: string;
  /** Shows Open */
  onOpen?: () => void;
  className?: string;
};

const TICKS = 40;
const MAX = 6;
const MORE = "\u0000more";
const COLORS: Record<string, string> = { work: "var(--ds-kind-llm)", tools: "var(--ds-kind-tool)", wait: "var(--ds-kind-human)", idle: "var(--ds-border-strong)", [MORE]: "var(--ds-slate)" };

/**
 * Four parts that add up to `to - from`. What overlaps counts once, in this order: tools, the model, waiting on you.
 * Pass the spans of one agent, or of all. A span still open reaches to `to`.
 */
export function splitTime(spans: Span[], to: number, from = 0): TimeSlice[] {
  const parents = new Set(spans.map((s) => s.parentId));
  const of = (kinds: string[]) =>
    unionLength(
      spans
        // An agent's own span is only the frame around its steps, unless no steps were reported
        .filter((s) => kinds.includes(s.kind) && !(s.kind === "agent" && parents.has(s.id)) && (s.end !== undefined || isLive(s.status)))
        .map((s) => [Math.max(from, s.start), Math.min(to, spanEnd(s, to))]),
    );
  const tools = of(["tool"]);
  const busy = of(["tool", "llm", "agent"]);
  const all = of(["tool", "llm", "agent", "human"]);
  return [
    { id: "work", label: "Working", ms: busy - tools },
    { id: "tools", label: "Tool calls", ms: tools },
    { id: "wait", label: "Waiting on you", ms: all - busy },
    { id: "idle", label: "Idle", ms: Math.max(0, to - from - all) },
  ];
}

export function AgentTimeSplit({ slices, title = "Where the time went", totalLabel = "in total", live, loading, error, onRetry, emptyText = "No runs yet. The split shows up here after the first one.", onOpen, className }: AgentTimeSplitProps) {
  const uid = useId();
  const [at, setAt] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { total, parts, ticks } = useMemo(() => {
    const all = slices.map((s) => ({ ...s, ms: Number.isFinite(s.ms) ? Math.max(0, s.ms) : 0 }));
    // Too many: the largest keep their place in the order, the others share a last row
    const top = new Set([...all].sort((a, b) => b.ms - a.ms).slice(0, all.length > MAX ? MAX - 1 : MAX).map((s) => s.id));
    const rest = all.filter((s) => !top.has(s.id));
    const parts: (TimeSlice & { rest?: TimeSlice[] })[] = all.filter((s) => top.has(s.id));
    if (rest.length) parts.push({ id: MORE, label: `${rest.length} more`, ms: rest.reduce((t, s) => t + s.ms, 0), rest });
    const palette = keepColors(new Map(), parts.filter((p) => !p.color && !COLORS[p.id]).map((p) => p.id));
    const counts = allot(parts.map((p) => p.ms), TICKS);
    const percents = allot(parts.map((p) => p.ms), 100);
    const total = parts.reduce((t, p) => t + p.ms, 0);
    const done = parts.map((p, i) => {
      const share = total ? p.ms / total : 0;
      return { ...p, color: p.color ?? COLORS[p.id] ?? palette.get(p.id), percent: share > 0 && share < 0.01 ? "<1%" : formatPercent(percents[i] / 100) };
    });
    return { total, parts: done, ticks: done.flatMap((p, i) => Array.from({ length: counts[i] }, () => p)) };
  }, [slices]);
  const keys = useRoving(parts.length);
  const first = loading && !total;
  // While it runs, whole seconds, rounded: a clock without tenths cuts each part down, and four of them lose two seconds
  const time = (ms: number) => (live ? formatDuration(Math.round(ms / 1000) * 1000, true) : formatDuration(ms));

  return (
    <Card as="section" className={cx("ds-split", className)} aria-labelledby={uid} aria-busy={loading || undefined} onPointerLeave={() => setAt(null)}>
      <Style name="agent-time-split">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && <StatusTag status="running" />}
        {onOpen && <Button size="sm" variant="secondary" aria-label={`Open ${title}`} onClick={onOpen}>Open</Button>}
      </header>
      <p className="ds-split__sum">
        <strong>{first ? <Skeleton line width={96} height={18} /> : total ? time(total) : "–"}</strong>
        {total > 0 && <span>{totalLabel}</span>}
      </p>
      {error && <div className="ds-split__error" role="alert"><p>{error}</p>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}</div>}
      {first ? (
        <div className="ds-split__wait"><Skeleton height={20} radius={2} />{[44, 38, 52, 26].map((w) => <Skeleton key={w} line={28} width={`${w}%`} />)}</div>
      ) : !total ? !error && <p className="ds-split__empty">{emptyText}</p> : (
        <div className="ds-split__body">
          <div className="ds-split__strip" aria-hidden="true">
            {ticks.map((p, i) => <i key={i} data-dim={(at !== null && at !== p.id) || undefined} style={{ background: p.color }} onPointerEnter={() => setAt(p.id)} />)}
          </div>
          <ul aria-label={title}>
            {parts.map((p, i) => {
              const { ref, ...rove } = keys.item(i);
              const row = { ...rove, ref, className: "ds-split__row", onFocus: () => { rove.onFocus(); setAt(p.id); }, onBlur: () => setAt(null) };
              const inside = (
                <>
                  <i style={{ background: p.color }} />
                  <span className="ds-split__name" title={p.label}>{p.label}</span>
                  {p.rest && <Chevron open={open} />}
                  <span className="ds-split__time">{time(p.ms)}</span>
                  <span className="ds-split__share">{p.percent}</span>
                </>
              );
              const name = `${p.label}, ${time(p.ms)}, ${p.percent}`;
              return (
                <li key={p.id} data-at={at === p.id || undefined} onPointerEnter={() => setAt(p.id)}>
                  {p.rest ? <button type="button" {...row} aria-label={name} aria-expanded={open} onClick={() => setOpen(!open)}>{inside}</button> : <div role="group" {...row} aria-label={name}>{inside}</div>}
                  {p.rest && <Fold open={open}><ul className="ds-split__rest" aria-label={p.label}>{p.rest.map((r) => <li key={r.id}><span className="ds-split__name" title={r.label}>{r.label}</span><span className="ds-split__time">{time(r.ms)}</span></li>)}</ul></Fold>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}

const css = `
.ds-split.ds-split { container-type: inline-size; gap: 0; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-split header { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-split h3 { flex: 1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-split p { margin: 0; }
.ds-split .ds-split__sum { display: flex; align-items: baseline; gap: 6px; height: 28px; margin: 6px 0 12px; color: var(--ds-muted); white-space: nowrap; }
.ds-split__sum strong { flex: none; font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-split__sum span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-split__body, .ds-split__sum { transition: opacity var(--ds-dur-2) ease; }
.ds-split[aria-busy] :is(.ds-split__body, .ds-split__sum) { opacity: 0.5; }
/* The columns, gap and corners of context-window's field, one row high */
.ds-split__strip { display: grid; grid-template-columns: repeat(${TICKS}, minmax(0, 1fr)); gap: 2px; }
.ds-split__strip i { height: 20px; border-radius: 2px; transition: opacity var(--ds-dur-2) ease, background-color var(--ds-dur-4) ease; }
.ds-split__strip i[data-dim] { opacity: 0.25; }
.ds-split ul { list-style: none; margin: 0; padding: 0; }
.ds-split__body > ul { margin: 10px -8px 0; }
.ds-split__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-split__row { cursor: pointer; }
.ds-split__row > i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-split__row > svg { color: var(--ds-muted); }
.ds-split li[data-at] > .ds-split__row { background: var(--ds-subtle); }
.ds-split__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-split__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-split__time { flex: none; margin-inline-start: auto; font-variant-numeric: tabular-nums; }
.ds-split__share { flex: none; width: 38px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-split__rest li { display: flex; align-items: center; gap: 8px; height: 24px; padding-inline: 24px 54px; color: var(--ds-muted); }
.ds-split .ds-split__empty { padding: 16px 0; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-split__error { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-split__error + :is(.ds-split__body, .ds-split__wait) { margin-top: 12px; }
.ds-split__error p { flex: 1 1 140px; min-width: 0; }
.ds-split__wait { display: grid; }
.ds-split__wait > :first-child { margin-bottom: 10px; }
@container (max-width: 200px) { .ds-split__share { display: none; } .ds-split__rest li { padding-inline-end: 8px; } }
@media (pointer: coarse) { .ds-split__row { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-split__strip i { transition: none; } }
`;
