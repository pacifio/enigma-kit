"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  agentColor, AgentMark, Announce, axisSpan, criticalPath, cx, fits, formatClock, formatDuration, formatRough, isLive, lanePlaces, linear, listed, packRows, pickLanes, plural, spanEnd, StatusTag, Style, TimeBar, TimeBeside, TimeGhost, TimeLanes, TimeMark, TimeMore,
  TimeSpot, TimeTicks, timeTicks, TimeWait, TimeWires, useControllable, useDrag, useNow, useSize, type LanePlace, type Run, type Span, type TimeLane, type TimeLink,
} from "@/kernel";
import { Button } from "./button-clean";
import { NumberInput } from "./number-input-clean";
import { Popover } from "./popover-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Critical Path – which steps decided when a run ended, and what would have happened had one of them been faster.
 * Built for this kit from specs/components/critical-path.md, on the lanes shared with blocked-on-you.
 *
 * Only what a step waited for can move it. So a what-if keeps every wait that isn't explained by a dependency: a step
 * that began 2s after the last one it waited for still does. That is what makes the picture without a change exactly
 * the run as it was, and it is also why shortening a step with time to spare moves nothing. The tail behind a bar is
 * that time to spare.
 */

/** Ms a step would have taken, by the id of its span */
export type WhatIf = Record<string, number>;

export type CriticalStep = {
  id: string;
  span: Span;
  start: number;
  end: number;
  /** Ms it could take longer without the run ending later */
  slack: number;
  /** What had to be over before it could start */
  deps: string[];
};
export type CriticalPlan = { steps: CriticalStep[]; end: number; /** From first to last */ path: string[] };

const endOf = (s: Span, now: number) => (isLive(s.status) ? spanEnd(s, now) : Math.max(s.start, s.end ?? s.start));

/**
 * The run as it would have gone. A step waits for its `dependsOn`, an agent among them stands for all it did. Without
 * any it waits for what its agent did before, the same rule as the kernel's criticalPath
 */
export function replan(spans: Span[], whatIf: WhatIf = {}, now = 0): CriticalPlan {
  const kids = new Map<string, Span[]>();
  for (const s of spans) if (s.parentId) kids.set(s.parentId, [...(kids.get(s.parentId) ?? []), s]);
  const byId = new Map(spans.map((s) => [s.id, s]));
  // In the order they began, and nothing waits for what began after it. That also cuts circles
  const all = spans.filter((s) => s.kind !== "agent" && s.status !== "queued" && s.status !== "skipped").sort((a, b) => a.start - b.start || endOf(a, now) - endOf(b, now));
  const rank = new Map(all.map((s, i) => [s.id, i]));
  const work = (id: string, seen = new Set<string>()): string[] => {
    const s = byId.get(id);
    if (!s || seen.has(id)) return [];
    seen.add(id);
    return s.kind === "agent" ? (kids.get(id) ?? []).flatMap((k) => work(k.id, seen)) : [id];
  };
  const steps = new Map<string, CriticalStep & { lag: number }>();
  for (const span of all) {
    const known = [...new Set((span.dependsOn ?? []).flatMap((id) => work(id)))].filter((id) => (rank.get(id) ?? Infinity) < rank.get(span.id)!);
    let deps = known;
    if (!span.dependsOn?.length) {
      const mine = all.slice(0, rank.get(span.id)).filter((s) => s.agentId === span.agentId && endOf(s, now) <= span.start);
      deps = mine.length ? [mine.reduce((a, b) => (endOf(b, now) > endOf(a, now) ? b : a)).id] : [];
    }
    const free = Math.max(...deps.map((id) => endOf(byId.get(id)!, now)));
    const lag = deps.length ? span.start - free : 0;
    const start = deps.length ? Math.max(0, Math.max(...deps.map((id) => steps.get(id)!.end)) + lag) : span.start;
    const took = whatIf[span.id];
    steps.set(span.id, { id: span.id, span, start, end: start + (Number.isFinite(took) ? Math.max(0, took) : endOf(span, now) - span.start), slack: 0, deps, lag });
  }
  const out = [...steps.values()];
  const end = out.reduce((m, s) => Math.max(m, s.end), 0);
  // Backwards: how late each could end before the first one that waits for it is late
  const latest = new Map(out.map((s) => [s.id, end]));
  for (const s of [...out].reverse()) {
    s.slack = Math.max(0, latest.get(s.id)! - s.end);
    const start = latest.get(s.id)! - (s.end - s.start);
    for (const d of s.deps) latest.set(d, Math.min(latest.get(d)!, start - s.lag));
  }
  const path = criticalPath(out.map((s) => ({ ...s.span, start: s.start, end: s.end, dependsOn: s.deps })));
  return { steps: out.map(({ lag: _, ...s }) => s), end, path };
}

export type CriticalPathProps = {
  /** Steps need `dependsOn` where they waited for another agent. Queued and skipped ones are left out */
  run: Pick<Run, "agents" | "spans" | "startedAt">;
  /** Ms since the run started. Without it the component keeps its own clock while something runs */
  now?: number;
  /** How long steps would have taken, in ms. With it and without `onWhatIfChange` nothing can be changed */
  whatIf?: WhatIf;
  defaultWhatIf?: WhatIf;
  /** After every change and on Reset. `replan` tells what it leads to */
  onWhatIfChange?: (next: WhatIf) => void;
  /** Ms that Shift and an arrow key change. Left out: about a hundredth of the run, rounded */
  step?: number;
  /** The step whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a step */
  onOpen?: (spanId: string) => void;
  /** Lanes before the rest folds away. Agents on the critical path, failed ones and those that need somebody are always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const ROUND = [100, 200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000, 300_000, 600_000, 1_800_000, 3_600_000];
const LIST = 8;
const took = (ms: number) => (ms < 3_600_000 ? formatDuration(ms) : formatRough(ms));
const change = (by: number) => (Math.abs(by) < 1 ? "No change" : `${took(Math.abs(by))} ${by < 0 ? "sooner" : "later"}`);
const END = "\0end";

export function CriticalPath({ run, now: nowProp, whatIf: whatIfProp, defaultWhatIf = {}, onWhatIfChange, step: stepProp, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, limit = 10, loading, title = "Critical path", className }: CriticalPathProps) {
  const field = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const px = width || 500;
  const [whatIf, setWhatIf] = useControllable(whatIfProp, defaultWhatIf, onWhatIfChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [at, setAt] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; ms: number; axis: number } | null>(null);
  const [allLanes, setAllLanes] = useState(false);
  const [allSteps, setAllSteps] = useState(false);
  const fixed = whatIfProp !== undefined && !onWhatIfChange;

  const live = run.spans.some((s) => isLive(s.status));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;
  const was = useMemo(() => replan(run.spans, {}, now), [run.spans, now]);
  const plan = useMemo(() => replan(run.spans, draft ? { ...whatIf, [draft.id]: draft.ms } : whatIf, now), [run.spans, whatIf, draft, now]);
  const before = new Map(was.steps.map((s) => [s.id, s]));
  const byId = new Map(plan.steps.map((s) => [s.id, s]));
  const onPath = new Set(plan.path);
  const length = (s: { start: number; end: number }) => s.end - s.start;
  const changes = plan.steps.filter((s) => Math.abs(length(s) - length(before.get(s.id)!)) >= 1);
  const by = plan.end - was.end;
  const some = plan.steps.length > 0;

  // While a hand is on a bar the scale only grows, or the bar would run away from it
  const need = Math.max(was.end, plan.end);
  const axis = Math.max(live ? axisSpan(need) : Math.max(1, need * 1.02), draft?.axis ?? 0);
  const x = linear([0, axis], [0, 100]);
  const step = stepProp ?? ROUND.find((r) => r >= was.end / 120) ?? 3_600_000;
  const round = (ms: number) => Math.max(0, Math.round(ms / step) * step);

  const people = run.agents.map((a, i) => ({ ...a, color: a.color ?? agentColor(i) }));
  const who = (id: string) => people.find((a) => a.id === id);
  const lanesAll = [...new Set([...run.agents.map((a) => a.id), ...plan.steps.map((s) => s.span.agentId)])].flatMap((id) => {
    const steps = plan.steps.filter((s) => s.span.agentId === id);
    if (!steps.length) return [];
    const { row, rows } = packRows(steps);
    // Never fewer rows than the run really had, so a shorter bar doesn't pull the lanes together
    return [{ id, steps, row, rows: Math.max(rows, packRows(steps.map((s) => before.get(s.id)!)).rows) }];
  });
  const shown = allLanes ? lanesAll : pickLanes(lanesAll, limit, (l) => l.steps.some((s) => onPath.has(s.id) || s.id === openId || s.span.status === "failed" || s.span.status === "waiting"));
  const lanes: TimeLane[] = [
    ...shown.map((l): TimeLane => ({ id: l.id, rows: l.rows, label: <><AgentMark id={l.id} color={who(l.id)?.color} working={l.steps.some((s) => s.span.status === "running")} /><span title={who(l.id)?.name ?? l.id}>{who(l.id)?.name ?? l.id}</span></> })),
    { id: END, label: <span className="ds-crit__quiet">{live ? "Now" : "Run ends"}</span> },
  ];
  const places = lanePlaces(lanes);
  const drawn = shown.flatMap((l) => l.steps);
  const stop = drawn.some((s) => s.id === at) ? at : drawn[0]?.id;

  const link = (from: string, to: string, active: boolean): TimeLink => ({ id: `${from}>${to}`, from, to, start: x(byId.get(from)!.end), end: x(byId.get(to)!.start), active });
  const lit = near !== null ? byId.get(near) : undefined;
  const chain = plan.path.slice(1).map((id, i) => link(plan.path[i], id, true));
  const links = [...(lit ? [...lit.deps.map((d) => link(d, lit.id, false)), ...plan.steps.filter((s) => s.deps.includes(lit.id)).map((s) => link(lit.id, s.id, false))].filter((l) => !chain.some((c) => c.id === l.id)) : []), ...chain];

  const focusBar = (id: string | undefined) => {
    if (id === undefined) return;
    setAt(id);
    box.current?.querySelector<HTMLElement>(`button[data-bar="${CSS.escape(id)}"]`)?.focus();
  };
  const canChange = (s: CriticalStep) => !fixed && !isLive(s.span.status);
  /** Back at what it really took, it isn't a change any more */
  function set(id: string, ms: number) {
    const real = length(before.get(id)!);
    const { [id]: _, ...rest } = whatIf;
    setWhatIf(Math.abs(ms - real) < 1 ? rest : { ...rest, [id]: Math.max(0, ms) });
  }
  function reset() {
    setWhatIf({});
    // The button is gone with the change it took back
    focusBar(changes[0]?.id ?? stop ?? undefined);
    if (!drawn.length) heading.current?.focus();
  }
  function onKeyDown(e: KeyboardEvent, s: CriticalStep, laneAt: number) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const side = ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0) * rtl;
    const lane = shown[laneAt].steps;
    if (side && e.shiftKey) {
      if (!canChange(s)) return;
      const real = length(before.get(s.id)!);
      const next = Math.max(0, length(s) + side * step);
      // Passing the real length on the way, it stops there once
      set(s.id, (length(s) - real) * (next - real) < 0 ? real : next);
    } else if (side) focusBar(lane[lane.indexOf(s) + side]?.id);
    else if (e.key === "Home") focusBar(lane[0].id);
    else if (e.key === "End") focusBar(lane[lane.length - 1].id);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const there = shown[laneAt + (e.key === "ArrowDown" ? 1 : -1)]?.steps;
      const middle = (o: CriticalStep) => Math.abs(o.start + o.end - s.start - s.end);
      focusBar(there?.reduce((a, b) => (middle(b) < middle(a) ? b : a)).id);
    } else if ((e.key === "r" || e.key === "R") && changes.length && !fixed) reset();
    else return;
    e.preventDefault();
  }

  const nameOf = (id: string) => byId.get(id)?.span.name ?? id;
  const longest = plan.path.map((id) => byId.get(id)!).sort((a, b) => length(b) - length(a));
  const picked = openId === null ? undefined : byId.get(openId);
  const real = picked && before.get(picked.id)!;
  const spare = changes.length === 1 && Math.abs(by) < 1 ? changes[0] : undefined;
  const list = allSteps ? plan.path : pickLanes(plan.path, LIST, (id) => longest.slice(0, 3).some((s) => s.id === id));

  return (
    <section ref={box} className={cx("ds-crit", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="critical-path">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {changes.length > 0 && !fixed && <Button size="sm" variant="secondary" onClick={reset}>Reset</Button>}
      </header>
      {loading && !some ? <><p className="ds-crit__sum"><Skeleton line="20px" width={250} height={10} /></p><TimeWait label="Loading the run" /></> : !some ? (
        <p className="ds-crit__empty">No steps yet. The ones that decide when the run ends show up here as it works.</p>
      ) : (
        <>
          <p className="ds-crit__sum">
            {!changes.length ? <>{live ? "Running for" : "It took"} <strong>{live ? formatDuration(was.end, true) : took(was.end)}</strong>. {plan.path.length > 1 ? <>{plural(plan.path.length, "step")} in a row {live ? "decide" : "decided"} that, most of all <strong>{longest[0].span.name}</strong></> : <><strong>{longest[0].span.name}</strong> alone {live ? "decides" : "decided"} that</>}</>
              : Math.abs(by) < 1 ? <>It would {live ? "be as far as it is" : <>still take <strong>{took(plan.end)}</strong></>}{spare && <>, because <strong>{spare.span.name}</strong> {onPath.has(spare.id) ? "isn’t the only one that decides it" : length(spare) > length(before.get(spare.id)!) ? "had time to spare" : "doesn’t decide it"}</>}</>
                : <>It would take <strong>{took(plan.end)}</strong> instead of {took(was.end)}</>}
          </p>
          <TimeLanes lanes={lanes} field={field}>
            <TimeTicks ticks={timeTicks(axis, px)} place={x} label={(t) => (axis < 5000 ? formatDuration(t) : formatClock(t))} />
            {changes.length > 0 && Math.abs(by) >= 1 && <TimeMark at={x(was.end)} />}
            <TimeMark at={x(plan.end)} live />
            <TimeBeside at={x(Math.min(plan.end, was.end))} place={places.get(END)!} side="before">{changes.length ? <em data-by={by < 0 ? "less" : by > 0 ? "more" : undefined}>{change(by)}</em> : live ? formatClock(plan.end) : took(plan.end)}</TimeBeside>
            <TimeWires links={links} layout={shown.map((l) => `${l.id} ${[...l.row.values()].join()}`).join("|")}>
              {shown.map((lane, laneAt) => (
                <ul key={lane.id} aria-label={who(lane.id)?.name ?? lane.id}>
                  {lane.steps.map((s) => {
                    const place = places.get(lane.id)!;
                    const row = lane.row.get(s)!;
                    const next = lane.steps.reduce((m, o) => (lane.row.get(o) === row && o.start >= s.end && o !== s ? Math.min(m, o.start) : m), axis);
                    const critical = onPath.has(s.id);
                    const { status, kind, name } = s.span;
                    const old = before.get(s.id)!;
                    const changed = changes.includes(s);
                    const tail = !critical && s.slack >= 1 ? Math.min(s.end + s.slack, next) : s.end;
                    const need = name.length * 6.2 + 24;
                    // Where the line to the next lane turns down, and where the outline of a change ends: the name begins behind both
                    const out = chain.find((l) => l.from === s.id && drawn.every((o) => o.id !== l.to || o.span.agentId !== lane.id));
                    const turn = out ? (Math.max(s.end, (s.end + byId.get(out.to)!.start) / 2) - s.end) : 0;
                    const clear = lane.steps.reduce((m, o) => (changes.includes(o) && lane.row.get(o) === row && before.get(o.id)!.start < s.end ? Math.max(m, before.get(o.id)!.end) : m), s.end + turn);
                    // On the tail when enough of it is left to see, otherwise behind it
                    const from = ((tail - clear) / axis) * px > need + 12 && clear + ((need + 4) / px) * axis < next ? clear : Math.max(tail, clear);
                    const label = fits(name, ((next - from) / axis) * px - 12) ? from : null;
                    const says = [name, formatDuration(length(s)), changed && `was ${formatDuration(length(old))}`, critical ? "on the critical path" : s.slack >= 1 ? `${took(s.slack)} to spare` : "", status === "failed" ? "failed" : status === "waiting" ? "needs you" : status === "running" ? "running" : ""].filter(Boolean).join(", ");
                    return (
                      <li key={s.id} data-critical={critical || undefined}>
                        {changed && <TimeGhost id={s.id} place={place} row={row} start={x(old.start)} end={x(old.end)} />}
                        {tail > s.end && <TimeSpot place={place} row={row} className="ds-crit__tail" style={{ insetInlineStart: `${x(s.end)}%`, width: `${x(tail) - x(s.end)}%` }}><i aria-hidden="true" data-tail={s.id} /></TimeSpot>}
                        <TimeBar
                          id={s.id} place={place} row={row} start={x(s.start)} end={x(s.end)} open={isLive(status)} hatched={kind === "human"} title={name}
                          color={status === "failed" ? "var(--ds-red)" : status === "waiting" ? "var(--ds-orange)" : critical ? "var(--ds-accent)" : "var(--ds-slate)"}
                          name={says} expanded={openId === s.id} onOpen={(el) => { anchor.current = el; setOpenId(openId === s.id ? null : s.id); }}
                          keys={{ tabIndex: s.id === stop ? 0 : -1, onFocus: () => { setAt(s.id); setNear(s.id); }, onBlur: () => setNear(null), onPointerEnter: () => setNear(s.id), onPointerLeave: () => setNear(null), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, s, laneAt), "aria-keyshortcuts": canChange(s) ? "Shift+ArrowLeft Shift+ArrowRight" : undefined }}
                        />
                        {label !== null && <TimeSpot place={place} row={row} className="ds-crit__label" style={{ insetInlineStart: `${x(label)}%` }}><span className="ds-time__label" data-side="after" aria-hidden="true">{status === "failed" && <em data-bad="">Failed</em>}{status === "waiting" && <em data-ask="">Needs you</em>}{critical ? <em>{name}</em> : name}</span></TimeSpot>}
                        {canChange(s) && <End
                          place={place} row={row} at={x(s.end)} wide={(length(s) / axis) * px} held={draft?.id === s.id}
                          onStart={() => { setAt(s.id); setOpenId(null); }}
                          onMove={(dx, done, cancelled) => {
                            // Counted from where the drag began, not from where the draft is
                            const ruler = draft?.axis ?? axis;
                            const from = whatIf[s.id] ?? length(old);
                            const wanted = round(from + (dx * ruler) / px);
                            const ms = Math.abs(((wanted - length(old)) / ruler) * px) < 4 ? length(old) : wanted;
                            if (!done) return setDraft({ id: s.id, ms, axis: ruler });
                            setDraft(null);
                            if (!cancelled) set(s.id, ms);
                          }}
                        />}
                      </li>
                    );
                  })}
                </ul>
              ))}
            </TimeWires>
          </TimeLanes>
          {(shown.length < lanesAll.length || allLanes) && <TimeMore hidden={lanesAll.length - shown.length} onToggle={() => setAllLanes(!allLanes)} />}
          <footer>
            <ol aria-label="Critical path">
              {list.map((id) => <li key={id}><span title={nameOf(id)}>{nameOf(id)}</span><b>{formatDuration(length(byId.get(id)!))}</b></li>)}
              {(list.length < plan.path.length || allSteps) && <li><TimeMore hidden={plan.path.length - list.length} what="step" onToggle={() => setAllSteps(!allSteps)} /></li>}
            </ol>
            {!fixed && <p>What if a step had been faster? Drag the end of its bar, or press it.</p>}
          </footer>
        </>
      )}
      <Popover
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.span.name} width={288} className="ds-time__card ds-crit__card"
        description={picked && <><AgentMark id={picked.span.agentId} color={who(picked.span.agentId)?.color} />{who(picked.span.agentId)?.name ?? picked.span.agentId}<StatusTag status={picked.span.status} /></>}
      >
        {picked && real && <>
          {picked.span.error ? <p data-wrong="">{picked.span.error}</p> : picked.span.detail && <p>{picked.span.detail}</p>}
          <dl>
            {([
              [isLive(picked.span.status) ? "So far" : "Took", formatDuration(length(real), isLive(picked.span.status))],
              ["Started at", formatClock(real.start)],
              ["Time to spare", onPath.has(picked.id) ? "None, it decides the end" : picked.slack >= 1 ? took(picked.slack) : "None"],
              ...(picked.deps.length ? [["Waited for", listed(picked.deps.map(nameOf))]] : []),
            ] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {canChange(picked) && <>
            <NumberInput size="sm" label="What if it had taken" unit="s" min={0} step={step / 1000} locale="en-US" formatOptions={{ maximumFractionDigits: 1 }} value={length(picked) / 1000} onValueChange={(v) => v !== null && set(picked.id, Math.abs(v - Math.round(length(picked) / 100) / 10) < 0.001 ? length(picked) : v * 1000)} hint={changes.length ? (Math.abs(by) < 1 ? "The run would take as long as it did" : `The run would end ${change(by)}`) : undefined} />
            <div className="ds-time__acts">
              <Button size="sm" variant="secondary" onClick={() => set(picked.id, length(real) / 2)}>Half as long</Button>
              {onOpen && <Button size="sm" variant="secondary" onClick={() => onOpen(picked.id)}>Open</Button>}
            </div>
          </>}
          {!canChange(picked) && onOpen && <div className="ds-time__acts"><Button size="sm" variant="secondary" onClick={() => onOpen(picked.id)}>Open</Button></div>}
        </>}
      </Popover>
      <Announce>{loading || !some || draft ? "" : changes.length ? `The run would end ${Math.abs(by) < 1 ? "at the same time" : change(by)}. Critical path: ${listed(plan.path.map(nameOf))}` : "The run as it was"}</Announce>
    </section>
  );
}

/** What the hand takes at the end of a bar. For the pointer only: Shift and the arrow keys, and the card, do the same */
function End({ place, row, at, wide, held, onStart, onMove }: { place: LanePlace; row: number; at: number; /** Px of the bar */ wide: number; held: boolean; onStart: () => void; onMove: (dx: number, done?: boolean, cancelled?: boolean) => void }) {
  const spot = useRef<HTMLElement | null>(null);
  const way = () => (spot.current && getComputedStyle(spot.current).direction === "rtl" ? -1 : 1);
  const { handle } = useDrag({ threshold: 2, onStart, onMove: ({ dx }) => onMove(dx * way()), onEnd: ({ dx }, cancelled) => onMove(dx * way(), true, cancelled) });
  return (
    <TimeSpot place={place} row={row} className="ds-crit__end" style={{ insetInlineStart: `${at}%` }}>
      <i ref={spot} aria-hidden="true" data-held={held || undefined} data-small={wide < 20 || undefined} onPointerDown={handle.onPointerDown} style={handle.style} />
    </TimeSpot>
  );
}

const css = `
.ds-crit { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-crit header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; padding: 8px 12px 0 16px; }
.ds-crit h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-crit header > :not(h3) { flex: none; }
.ds-crit h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: var(--ds-radius-sm); }
.ds-crit__sum { margin: 0; padding: 0 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-crit__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-crit__empty { margin: 0; padding: 18px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-crit__quiet { color: var(--ds-muted); }
/* The rest of the run steps back, what decided the end stands out */
.ds-crit li:not([data-critical]) .ds-time__bar::before { --pale: color-mix(in srgb, currentColor 16%, var(--ds-surface)); }
.ds-crit li:not([data-critical]) .ds-time__bar:not([data-hatched])::before { background: var(--pale); }
.ds-crit li[data-critical] .ds-time__bar:not([data-hatched])::before { background: color-mix(in srgb, currentColor 62%, var(--ds-surface)); }
.ds-crit__tail { pointer-events: none; }
.ds-crit__tail i { position: absolute; inset-inline: 0; top: calc(var(--bar, 8px) + 5.5px); height: 1px; background: var(--ds-slate); opacity: 0.7; }
.ds-crit__tail i::after { content: ""; position: absolute; inset-inline-end: 0; top: -3px; width: 1px; height: 7px; background: inherit; }
.ds-crit__label { width: 0; pointer-events: none; }
.ds-crit__end { width: 0; }
.ds-crit__end i { position: absolute; top: calc(var(--bar, 8px) - 4px); inset-inline-start: -8px; width: 14px; height: 20px; cursor: ew-resize; }
/* A short bar stays free to be pressed */
.ds-crit__end i[data-small] { inset-inline-start: 0; }
.ds-crit__end i::after { content: ""; position: absolute; inset-inline-start: 4px; top: 3px; width: 3px; height: 14px; border-radius: 2px; background: var(--ds-ink); box-shadow: 0 0 0 1.5px var(--ds-surface); opacity: 0; transition: opacity var(--ds-dur-1) ease; }
.ds-crit__end i[data-small]::after { inset-inline-start: 1px; }
.ds-crit li:hover > .ds-crit__end i::after, .ds-crit li:has(> .ds-time__bar:focus-visible) > .ds-crit__end i::after, .ds-crit__end i[data-held]::after { opacity: 1; }
.ds-crit .ds-time em[data-by="less"] { color: var(--ds-success); }
.ds-crit .ds-time em[data-by="more"] { color: var(--ds-warning); }
.ds-crit footer { padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); }
.ds-crit ol { display: flex; flex-wrap: wrap; gap: 2px 8px; list-style: none; margin: 0; padding: 0; }
.ds-crit ol li { display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; white-space: nowrap; }
.ds-crit ol li:not(:last-child)::after { content: ""; flex: none; box-sizing: border-box; width: 5px; height: 5px; margin-inline: 2px; border: solid var(--ds-muted); border-width: 1px 1px 0 0; transform: rotate(45deg); }
.ds-crit ol li:dir(rtl)::after { transform: rotate(-135deg); }
.ds-crit ol li > span { max-width: 240px; overflow: hidden; text-overflow: ellipsis; color: var(--ds-ink); }
.ds-crit ol b { font-weight: 400; font-variant-numeric: tabular-nums; }
.ds-crit ol .ds-time__more { margin: 0; padding: 0 4px; }
.ds-crit footer p { margin: 6px 0 0; font-size: 12px; line-height: 16px; }
.ds-crit__card .ds-time__acts { flex-wrap: wrap; }
/* The sentence of a what-if is shorter. Two lines are kept, or the bar would jump away from the finger */
@container (max-width: 520px) { .ds-crit__sum { min-height: 40px; } }
@media (pointer: coarse) { .ds-crit__end i { width: 28px; } }
@media (prefers-reduced-motion: reduce) { .ds-crit__end i::after { transition: none; } }
`;
