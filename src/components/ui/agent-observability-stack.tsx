"use client";

import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AgentMark, axisSpan, BarPlot, Chevron, cx, formatAgo, formatClock, formatPercent, lanePlaces, linear, StatusGlyph, StatusTag, STATUS, Style, TimeBar, TimeLanes, TimeNow, TimeTicks, timeTicks, useDeck, useNow, useReducedMotion, useRoving, useSize, AutoNext, useAutoplay, type Agent, type RunStatus } from "@/kernel";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TrendChart } from "./trend-chart";

/*
 * Agent Observability Stack – several signals about the agents in the space of one card: a column of strips, one open.
 * Built for this kit from specs/components/agent-observability-stack.md.
 *
 * Opening one must not move the page, so strips and views have fixed heights and every place is a sum, nothing is
 * measured. The strips are lids: they slide over the views, and the view that closes stays drawn under them until the
 * next one opens. What a view draws is none of the stack's business: it hands over a frame of one size, and a function
 * fits in there as well as the six views that come with it.
 */

type Who = Pick<Agent, "id" | "name" | "color">;

export type SignalView =
  /** Who worked when. Ms of the run, a bar without an end goes on */
  | { type: "lanes"; lanes: { agent: Who; bars: { start: number; end?: number; status?: RunStatus }[] }[]; now: number }
  /** A line over time, and the point where something was changed */
  | { type: "trend"; label: string; labels: string[]; values: (number | null)[]; change?: { at: number; label: string }; format?: (n: number) => string }
  /** Who is there and what they are at */
  | { type: "crew"; agents: { agent: Who; status: RunStatus; text?: string }[] }
  /** How much is used of what there is */
  | { type: "limits"; limits: { id: string; label: string; used: number; limit: number }[]; format?: (n: number) => string }
  /** Per service, the share that went well in each stretch of time, 0 to 1. null: nothing was measured */
  | { type: "health"; services: { id: string; label: string; slots: (number | null)[] }[] }
  /** Bars, stacked if there are several series. One value per series */
  | { type: "bars"; label: string; series: { label: string; color: string }[]; bars: { label: string; values: number[] }[]; format: (n: number) => string };

export type AgentSignal = {
  id: string;
  /** What is happening, in a few words: "Refund errors are climbing" */
  title: string;
  /** The figure on the strip, as it should read: "8.4%" */
  value?: string;
  /** Marks the strip when something is wrong or waits for a person */
  status?: "failed" | "waiting";
  /** One of the views that come with it, or a function that draws its own into the frame, 100% wide and SIGNAL_VIEW high */
  view: SignalView | (() => ReactNode);
  /** Up to three, under the view */
  facts?: string[];
  /** Whose signal it is */
  agent?: Who;
  /** Epoch ms of the last news */
  at?: number;
};

export type AgentObservabilityStackProps = {
  signals: AgentSignal[];
  /** Id of the open signal. Leave it out and the stack keeps track itself */
  open?: string;
  /** Another one opened, by itself or by hand */
  onOpenChange?: (id: string) => void;
  /** Goes on by itself. A pointer, the focus, a hidden tab and reduced motion stop it */
  autoPlay?: boolean;
  /** Ms a signal stays open, at least 2000 */
  interval?: number;
  /** Strips in sight. More of them scroll inside the card */
  visible?: number;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/** Px. A strip, the frame every view gets, and the line under it */
const STRIP = 40;
export const SIGNAL_VIEW = 192;
const PANEL = SIGNAL_VIEW + 36;

/** Where strip `i` stands, and how high all of it is. The same height whichever one is open */
export const stripTop = (i: number, open: number) => i * STRIP + (i > open ? PANEL : 0);
export const stackHeight = (count: number, visible: number) => Math.min(count, visible) * STRIP + PANEL + (count > visible ? STRIP / 2 : 0);

export function AgentObservabilityStack({ signals, open: openProp, onOpenChange, autoPlay = true, interval = 6000, visible = 6, now: nowProp, loading, title = "Agents right now", className }: AgentObservabilityStackProps) {
  const uid = useId();
  const n = signals.length;
  const ids = signals.map((s) => s.id);
  const deck = useDeck(ids);
  if (openProp !== undefined && openProp !== deck.front && ids.includes(openProp)) deck.go(openProp);
  const at = deck.place;
  const auto = useAutoplay(autoPlay && n > 1);
  const calm = useReducedMotion();
  const now = useNow(signals.some((s) => s.at !== undefined), 30_000, nowProp);
  const keys = useRoving(n, { loop: true });
  const box = useRef<HTMLDivElement>(null);

  // The one that was open stays drawn below the new one, or there would be a hole while the strips slide
  const [last, setLast] = useState<{ now: string | null; before: string | null }>({ now: deck.front, before: null });
  if (last.now !== deck.front) setLast({ now: deck.front, before: last.now });

  function go(i: number) {
    const id = ids[((i % n) + n) % n];
    if (id === deck.front) return;
    if (openProp === undefined) deck.go(id);
    onOpenChange?.(id);
  }
  // With more than fit, the open one is kept in sight inside the card
  useEffect(() => {
    const el = box.current;
    if (!el || n <= visible || at < 0) return;
    const [top, height] = [at * STRIP, stackHeight(n, visible)];
    const to = top < el.scrollTop ? top : top + STRIP + PANEL > el.scrollTop + height ? top + STRIP + PANEL - height : null;
    if (to !== null) el.scrollTo?.({ top: to, behavior: calm ? "auto" : "smooth" });
  }, [at, n, visible, calm]);

  return (
    <section className={cx("ds-signals", className)} aria-labelledby={uid} aria-busy={loading || undefined} {...auto.hold}>
      <Style name="agent-observability-stack">{css}</Style>
      <header>
        <h3 id={uid}>{title}</h3>
        {auto.moves && <IconButton size="sm" icon={auto.paused ? PlayIcon : PauseIcon} label={auto.paused ? "Go on by itself" : "Stand still"} onClick={auto.toggle} />}
      </header>
      {!n ? (
        loading ? <Outline /> : <p className="ds-signals__none">Nothing to report yet. Errors, handoffs, limits and spend show up here once the agents work.</p>
      ) : (
        <div className="ds-signals__box" ref={box} style={{ height: stackHeight(n, visible) }} data-scrolls={n > visible || undefined}>
          <div className="ds-signals__in" style={{ height: n * STRIP + PANEL }}>
            {signals.map((s, i) => {
              const isOpen = i === at;
              if (!isOpen && s.id !== last.before) return null;
              return (
                <div
                  key={s.id} id={`${uid}-panel-${s.id}`} role="tabpanel" aria-labelledby={`${uid}-tab-${s.id}`} className="ds-signals__panel" data-open={isOpen || undefined} inert={!isOpen} aria-hidden={!isOpen || undefined}
                  style={{ height: PANEL, transform: `translateY(${stripTop(i, at) + STRIP}px)` }}
                >
                  <div className="ds-signals__view" style={{ height: SIGNAL_VIEW }}>{typeof s.view === "function" ? s.view() : <View view={s.view} />}</div>
                  <div className="ds-signals__foot">
                    {s.facts?.slice(0, 3).map((f) => <span key={f} title={f}>{f}</span>)}
                    {(s.agent || s.at !== undefined) && <span className="ds-signals__who">{s.agent && <><AgentMark id={s.agent.id} color={s.agent.color} /><span title={s.agent.name}>{s.agent.name}</span></>}{s.at !== undefined && <time dateTime={new Date(s.at).toISOString()} title="Last news">{formatAgo(s.at, now)}</time>}</span>}
                  </div>
                </div>
              );
            })}
            <div role="tablist" aria-orientation="vertical" aria-label={title}>
              {signals.map((s, i) => {
                const { onFocus, ...rest } = keys.item(i);
                return (
                  <button
                    key={s.id} type="button" role="tab" id={`${uid}-tab-${s.id}`} className="ds-signals__strip" aria-selected={i === at} aria-controls={i === at ? `${uid}-panel-${s.id}` : undefined}
                    style={{ height: STRIP, transform: `translateY(${stripTop(i, at)}px)` }} {...rest} tabIndex={i === at ? 0 : -1}
                    onFocus={() => (onFocus(), go(i))} onClick={() => go(i)}
                  >
                    <Chevron open={i === at} />
                    <span title={s.title}>{s.title}</span>
                    {s.status && <StatusGlyph status={s.status} title={STATUS[s.status].label} />}
                    {s.value && <b>{s.value}</b>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {deck.front !== null && <AutoNext on={auto.playing} id={deck.front} every={interval} onNext={() => go(at + 1)} />}
    </section>
  );
}

/* ---------- The views ---------- */

/** As many as fit, in their order. Whoever is stuck is among them */
export function fitting<T>(all: readonly T[], limit: number, stuck: (item: T) => boolean): T[] {
  if (all.length <= limit) return [...all];
  const must = new Set(all.filter(stuck).slice(0, limit));
  let room = limit - must.size;
  return all.filter((item) => must.has(item) || (!stuck(item) && room-- > 0));
}
const More = ({ count, of }: { count: number; of: string }) => (count > 0 ? <p className="ds-signals__more">{count} more {count === 1 ? of : `${of}s`}</p> : null);
const Nothing = ({ children }: { children: string }) => <p className="ds-signals__none">{children}</p>;
const bad = (s?: RunStatus) => s === "waiting" || s === "failed";

type Of<K extends SignalView["type"]> = { view: Extract<SignalView, { type: K }> };
/** One entry per type of view. A new one is a line here and a type above; the stack doesn't know them */
const VIEWS: { [K in SignalView["type"]]: (props: Of<K>) => ReactNode } = { lanes: Lanes, trend: Trend, crew: Crew, limits: Limits, health: Health, bars: Bars };
function View({ view }: { view: SignalView }) {
  const Draw = VIEWS[view.type] as (props: { view: SignalView }) => ReactNode;
  return <Draw view={view} />;
}

function Lanes({ view: { lanes, now } }: Of<"lanes">) {
  const field = useRef<HTMLDivElement>(null);
  const { width } = useSize(field);
  if (!lanes.length) return <Nothing>Nobody has worked yet.</Nothing>;
  const shown = fitting(lanes, 3, (l) => l.bars.some((b) => bad(b.status)));
  const rows = shown.map((l) => ({ id: l.agent.id, label: <><AgentMark id={l.agent.id} color={l.agent.color} /><span title={l.agent.name}>{l.agent.name}</span></> }));
  const places = lanePlaces(rows);
  const place = linear([0, axisSpan(now)], [0, 100]);
  return (
    <>
      <TimeLanes lanes={rows} field={field}>
        {/* One at the very end would touch the edge of the card */}
        <TimeTicks ticks={timeTicks(axisSpan(now), width || 300, 64).filter((t) => place(t) < 97)} place={place} label={formatClock} />
        <TimeNow at={`${place(now)}%`} />
        {shown.flatMap((l) => l.bars.map((b, i) => {
          const status = b.status ?? (b.end === undefined ? "running" : "done");
          return <TimeBar key={`${l.agent.id}:${i}`} id={`${l.agent.id}:${i}`} place={places.get(l.agent.id)!} start={place(b.start)} end={place(b.end ?? now)} open={b.end === undefined} hatched={status === "waiting"} color={status === "done" ? "var(--ds-slate)" : STATUS[status].color} title={STATUS[status].label} />;
        }))}
      </TimeLanes>
      <More count={lanes.length - shown.length} of="agent" />
    </>
  );
}

function Trend({ view: { label, labels, values, change, format } }: Of<"trend">) {
  return (
    <div className="ds-signals__chart">
      {/* What was changed is the point that is lit until somebody points at another one */}
      <TrendChart label={label} labels={change ? labels.map((l, i) => (i === change.at ? `${l}, ${change.label}` : l)) : labels} series={[{ label, values }]} variant="area" format={format} height={SIGNAL_VIEW - 20} defaultIndex={change?.at ?? null} />
    </div>
  );
}

function Crew({ view: { agents } }: Of<"crew">) {
  if (!agents.length) return <Nothing>No agents yet.</Nothing>;
  const shown = fitting(agents, 4, (a) => bad(a.status));
  return (
    <>
      <ul className="ds-signals__crew">
        {shown.map(({ agent, status, text }) => (
          <li key={agent.id}>
            <AgentMark id={agent.id} color={agent.color} working={status === "running"} />
            <span title={agent.name}>{agent.name}</span>
            <span title={text}>{text}</span>
            {status === "running" ? null : bad(status) ? <StatusTag status={status} /> : <span>{STATUS[status].label}</span>}
          </li>
        ))}
      </ul>
      <More count={agents.length - shown.length} of="agent" />
    </>
  );
}

function Limits({ view: { limits, format = String } }: Of<"limits">) {
  if (!limits.length) return <Nothing>No limits are set.</Nothing>;
  const share = (l: { used: number; limit: number }) => (l.limit > 0 ? l.used / l.limit : 1);
  const shown = fitting(limits, 4, (l) => share(l) >= 0.9);
  return (
    <>
      <ul className="ds-signals__limits">
        {shown.map((l) => (
          <li key={l.id} data-level={share(l) >= 1 ? "over" : share(l) >= 0.9 ? "near" : undefined}>
            <span title={l.label}>{l.label}</span>
            <span>{format(l.used)} of {format(l.limit)}{share(l) >= 1 ? ", used up" : share(l) >= 0.9 ? ", almost used up" : ""}</span>
            <i><b style={{ width: `${Math.min(100, share(l) * 100)}%` }} /></i>
          </li>
        ))}
      </ul>
      <More count={limits.length - shown.length} of="limit" />
    </>
  );
}

/** What went well over all stretches that were measured */
export function healthOf(slots: readonly (number | null)[]): number | null {
  const known = slots.filter((s) => s !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}
function Health({ view: { services } }: Of<"health">) {
  if (!services.length) return <Nothing>Nothing is measured yet.</Nothing>;
  const shown = fitting(services, 4, (s) => s.slots.slice(-3).some((v) => v !== null && v < 0.9));
  return (
    <>
      <ul className="ds-signals__health">
        {shown.map((s) => {
          const all = healthOf(s.slots);
          return (
            <li key={s.id}>
              <span title={s.label}>{s.label}</span>
              <span>{all === null ? "–" : formatPercent(all, 1)}</span>
              <div aria-hidden="true">{s.slots.slice(-30).map((v, i) => <i key={i} data-level={v === null ? "none" : v < 0.5 ? "down" : v < 0.98 ? "worse" : undefined} title={v === null ? "Not measured" : formatPercent(v, 1)} />)}</div>
            </li>
          );
        })}
      </ul>
      <More count={services.length - shown.length} of="service" />
    </>
  );
}

function Bars({ view: { label, series, bars, format } }: Of<"bars">) {
  return (
    <div className="ds-signals__chart">
      {series.length > 1 && <ul className="ds-signals__legend">{series.map((s) => <li key={s.label}><i style={{ background: s.color }} />{s.label}</li>)}</ul>}
      <BarPlot
        label={label} height={SIGNAL_VIEW - (series.length > 1 ? 44 : 20)} format={format}
        bars={bars.slice(-30).map((b, i) => {
          let from = 0;
          return { id: `${i}`, label: b.label, parts: b.values.flatMap((v, k) => (v > 0 && series[k] ? [{ id: series[k].label, from, to: (from += v), color: series[k].color }] : [])), rows: series.map((s, k) => ({ label: s.label, value: format(b.values[k] ?? 0), color: s.color })) };
        })}
      />
    </div>
  );
}

const Outline = () => (
  <Loading label="Loading signals" style={{ display: "block", height: 4 * STRIP + PANEL }}>
    {[52, 44, 60, 38].map((w, i) => (
      <div key={w}>
        <div className="ds-signals__strip" style={{ position: "relative", height: STRIP }}><Skeleton width={12} height={12} radius={4} style={{ flex: "none" }} /><div style={{ flex: 1 }}><Skeleton line width={`${w}%`} /></div><Skeleton line width={36} style={{ flex: "none" }} /></div>
        {i === 0 && <div style={{ height: PANEL, boxSizing: "border-box", padding: "0 16px 16px" }}><Skeleton height={PANEL - 16} radius={7} /></div>}
      </div>
    ))}
  </Loading>
);

const css = `
.ds-signals { container-type: inline-size; overflow: clip; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-signals > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 40px; padding: 0 8px 0 16px; }
.ds-signals h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-signals__none { display: grid; place-items: center; margin: 0; padding: 20px 24px 32px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-signals__view > .ds-signals__none { height: 100%; box-sizing: border-box; padding-block: 0; }
/* Clipped: the view of a strip further down reaches out of the card until both are in their place */
.ds-signals__box { position: relative; overflow: clip; }
.ds-signals__box[data-scrolls] { overflow: hidden auto; overscroll-behavior: contain; }
.ds-signals__in { position: relative; overflow: clip; }

.ds-signals__strip {
  all: unset; position: absolute; inset-inline: 0; top: 0; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 0 16px; border-top: 0.5px solid var(--ds-border); background: var(--ds-surface); cursor: pointer;
  transition: transform var(--ds-dur-4) var(--ds-ease);
}
.ds-signals__strip > * { flex: none; }
.ds-signals__strip > svg:first-child { color: var(--ds-muted); }
.ds-signals__strip > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-signals__strip[aria-selected="true"] > span { font-weight: 500; }
.ds-signals__strip > b { max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-signals__strip > .ds-glyph { margin-inline-end: -4px; }
.ds-signals__strip[aria-selected="true"] > b { color: var(--ds-ink); }
/* Opaque, because the open view slides along under it */
.ds-signals__strip:hover { background: var(--ds-subtle-solid); }
.ds-signals__strip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-signals__panel { position: absolute; inset-inline: 0; top: 0; background: var(--ds-surface); transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-signals__view { overflow: clip; }
.ds-signals__foot { display: flex; align-items: center; gap: 14px; height: 36px; box-sizing: border-box; padding: 0 16px 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-signals__foot > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-signals__who { flex: 0 1 auto; display: flex; align-items: center; gap: 6px; margin-inline-start: auto; }
.ds-signals__who > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

.ds-signals__more { margin: 0; height: 20px; padding: 0 16px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-signals__chart { padding: 8px 16px 0; }
.ds-signals__view ul { list-style: none; margin: 0; padding: 0; }
.ds-signals__crew li { display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 16px; white-space: nowrap; }
.ds-signals__crew li > * { flex: none; }
.ds-signals__crew li > span:nth-of-type(1) { max-width: 45%; overflow: hidden; text-overflow: ellipsis; }
.ds-signals__crew li > span:nth-of-type(n + 2):not([class]) { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-signals__crew li > span:nth-of-type(2) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-signals .ds-signals__legend { display: flex; justify-content: flex-end; gap: 12px; height: 16px; padding-bottom: 8px; color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; }
.ds-signals__legend li { display: flex; align-items: center; gap: 6px; }
.ds-signals__legend i { width: 8px; height: 8px; border-radius: 2px; }
/* A few get a little more room, four fill the frame */
.ds-signals :is(.ds-signals__limits, .ds-signals__health) { display: grid; grid-auto-rows: minmax(40px, 48px); height: 160px; }
.ds-signals__limits, .ds-signals__health { font-size: 12px; line-height: 16px; }
.ds-signals__limits li, .ds-signals__health li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: center; gap: 4px 12px; padding: 0 16px; white-space: nowrap; }
.ds-signals :is(.ds-signals__limits, .ds-signals__health) li > span:first-child { overflow: hidden; text-overflow: ellipsis; }
.ds-signals :is(.ds-signals__limits, .ds-signals__health) li > span:nth-child(2) { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-signals__limits i { grid-column: 1 / -1; display: block; height: 6px; overflow: hidden; border-radius: 3px; background: var(--ds-subtle-strong); }
.ds-signals__limits i > b { display: block; height: 100%; border-radius: 3px; background: var(--ds-slate); }
.ds-signals .ds-signals__limits li[data-level="near"] > span:nth-child(2) { color: var(--ds-warning); }
.ds-signals .ds-signals__limits li[data-level="over"] > span:nth-child(2) { color: var(--ds-danger); }
.ds-signals__limits li[data-level="near"] b { background: var(--ds-orange); }
.ds-signals__limits li[data-level="over"] b { background: var(--ds-red); }
/* Bad stretches are longer as well as red, so they show without color */
.ds-signals__health li { gap: 2px 12px; }
.ds-signals__health li > div { grid-column: 1 / -1; display: flex; align-items: center; gap: 2px; height: 14px; }
.ds-signals__health i { flex: 1; min-width: 0; height: 7px; border-radius: 1.5px; background: color-mix(in srgb, var(--ds-slate) 45%, var(--ds-surface)); }
.ds-signals__health i[data-level="worse"] { height: 10px; background: var(--ds-orange); }
.ds-signals__health i[data-level="down"] { height: 14px; background: var(--ds-red); }
.ds-signals__health i[data-level="none"] { height: 2px; background: var(--ds-border-strong); }
@media (prefers-reduced-motion: reduce) { .ds-signals__strip, .ds-signals__panel { transition: none; } }
`;
