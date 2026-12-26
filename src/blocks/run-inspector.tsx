"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  agentColor, AgentMark, Announce, axisSpan, ChartError, cx, formatCost, formatCount, formatDuration, isLive, isOver, kindColor, linear, nestSpans, NODE_WIDTH, plural, rollup, runLength, spanEnd, STATUS, StatusGlyph, StatusTag, Style, useControllable, useNodeBoxes, useNow, useSize, Wires,
  type Agent, type Run, type Span,
} from "@/kernel";
import { AgentTree } from "@/components/ui/agent-tree";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { TraceWaterfall } from "@/components/ui/trace-waterfall";

/*
 * Run Inspector – one run on one screen: its totals, who started whom, and every call with what went in and came out.
 * Built for this kit from specs/blocks/run-inspector.md.
 *
 * The chosen agent cuts one scope out of the run, and the totals and the calls are both made from it, so they can't
 * disagree. What was hard is the way to an error. It can be anywhere: in a folded branch, outside of the scope, below
 * the edge of the window. Every way to a call goes through show(), which clears all three and then puts the focus there.
 */

export type RunInspectorProps = {
  run: Pick<Run, "id" | "title" | "status" | "startedAt" | "endedAt" | "agents" | "spans">;
  /** The id of an agent that watches the run and is no part of it. Beside the tree, and not in the totals of the run */
  supervisor?: string;
  /** Ms since the run started. Without it the block keeps one clock for all parts */
  now?: number;
  /** The chosen agent. Totals and calls are then those of its branch */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (agentId: string | null) => void;
  /** The open call, a span's id */
  call?: string | null;
  defaultCall?: string | null;
  onCallChange?: (spanId: string | null) => void;
  /** Shows Retry in the details of a failed call */
  onRetry?: (spanId: string) => void;
  loading?: boolean;
  /** What couldn't be loaded, as a sentence */
  error?: string;
  onReload?: () => void;
  className?: string;
};

/** From this width on, the supervisor stands beside the tree. Below, under it */
const BESIDE = 860;
/** With more steps than this the agents start folded in the list of calls */
const MANY = 60;
/** With more agents than this only the leader and those right under it are open */
const CROWD = 12;
/** Bars on a card. More would be thinner than a pointer can hit */
const BARS = 48;

/** An agent and everyone under it */
export function branchOf(agents: Agent[], id: string): Set<string> {
  const out = new Set([id]);
  // A set grows while it is walked, and an agent that is in it already ends a loop
  for (const at of out) for (const a of agents) if (a.parentId === at) out.add(a.id);
  return out;
}

/** The spans of some agents as a run of their own: whoever was started by somebody else hangs on the next one above */
export function spansOf(spans: Span[], agents: ReadonlySet<string>): Span[] {
  const all = new Map(spans.map((s) => [s.id, s]));
  return spans.filter((s) => agents.has(s.agentId)).map((s) => {
    let up = s.parentId ? all.get(s.parentId) : undefined;
    for (const seen = new Set([s.id]); up && !agents.has(up.agentId) && !seen.has(up.id); up = up.parentId ? all.get(up.parentId) : undefined) seen.add(up.id);
    // One whose parent hasn't arrived keeps it, so that the list still knows it is waiting for somebody
    const parentId = s.parentId && !all.has(s.parentId) ? s.parentId : up && agents.has(up.agentId) ? up.id : undefined;
    return parentId === s.parentId ? s : { ...s, parentId };
  });
}

/** What went wrong itself. An agent that failed because one of its calls did is no error of its own */
export function errorsOf(spans: Span[]): Span[] {
  const all = new Map(spans.map((s) => [s.id, s]));
  const above = new Set<string>();
  for (const s of spans) if (s.status === "failed") for (let up = s.parentId; up && !above.has(up); up = all.get(up)?.parentId) above.add(up);
  return spans.filter((s) => s.status === "failed" && !above.has(s.id)).sort((a, b) => a.start - b.start);
}

export function RunInspector({
  run, supervisor, now: nowProp, selected: selectedProp, defaultSelected = null, onSelectedChange, call: callProp, defaultCall = null, onCallChange, onRetry, loading, error, onReload, className,
}: RunInspectorProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const calls = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const [selectedId, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const [callId, setCall] = useControllable<string | null>(callProp, defaultCall, onCallChange);
  // What starts folded is decided once, with the first steps. A live run that grows past the limit must not fall shut
  const [big, setBig] = useState<{ team: boolean; steps: boolean } | null>(null);
  if (!big && run.spans.length) setBig({ team: run.agents.length > CROWD, steps: run.spans.length > MANY });
  const [shutBy, setShut] = useState<string[] | null>(null);
  const [folded, setFolded] = useState<string[] | null>(null);

  const live = !isOver(run.status) && run.spans.some((s) => isLive(s.status));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;

  const agents = useMemo(() => run.agents.map((a, i): Agent => ({ ...a, color: a.color ?? agentColor(i) })), [run.agents]);
  const watcher = agents.find((a) => a.id === supervisor);
  const team = useMemo(() => agents.filter((a) => a.id !== supervisor), [agents, supervisor]);
  const selected = agents.find((a) => a.id === selectedId);
  const shut = useMemo(() => shutBy ?? (big?.team ? team.filter((a) => a.parentId && team.some((b) => b.parentId === a.id)).map((a) => a.id) : []), [shutBy, big, team]);
  const scope = useMemo(() => (selected ? branchOf(selected.id === supervisor ? agents : team, selected.id) : new Set(team.map((a) => a.id))), [agents, team, selected, supervisor]);
  const spans = useMemo(() => spansOf(run.spans, scope), [run.spans, scope]);

  /* Totals, from the same spans the list shows */
  const { roots } = useMemo(() => nestSpans(spans), [spans]);
  const sum = roots.map(rollup).reduce((a, b) => ({ cost: a.cost + b.cost, tokens: a.tokens + b.tokens }), { cost: 0, tokens: 0 });
  const [from, to] = [selected ? Math.min(...spans.map((s) => s.start)) : 0, runLength(spans, now)];
  const time = !spans.length ? 0 : !selected && run.endedAt !== undefined ? run.endedAt - run.startedAt : to - from;
  const count = spans.filter((s) => s.kind === "llm" || s.kind === "tool").length;
  const wrong = errorsOf(spans).length;
  const under = scope.size - 1;
  const what = !selected ? `Whole run${watcher ? `, without ${watcher.name}` : ""}` : under ? `${selected.name} and ${plural(under, "agent")} under it` : `Only ${selected.name}`;

  /* The way to a call */
  const byId = useMemo(() => new Map(run.spans.map((s) => [s.id, s])), [run.spans]);
  const errors = useMemo(() => errorsOf(run.spans), [run.spans]);
  const at = errors.findIndex((s) => s.id === callId);
  const above = new Set<string>();
  for (let up = byId.get(callId ?? "")?.parentId; up && !above.has(up); up = byId.get(up)?.parentId) above.add(up);
  const closed = (folded ?? (big?.steps ? run.spans.filter((s) => s.kind === "agent" && s.parentId).map((s) => s.id) : [])).filter((id) => !above.has(id));
  const aim = useRef<string | null>(null);
  const show = (span: Span) => {
    if (!scope.has(span.agentId)) setSelected(span.agentId === supervisor ? supervisor : null);
    setCall(span.id);
    aim.current = span.id;
  };
  useEffect(() => {
    const row = aim.current && calls.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(aim.current)}"]`);
    if (!row) return;
    aim.current = null;
    row.focus({ preventScroll: true });
    // The row together with its details
    row.parentElement!.scrollIntoView?.({ block: "nearest" });
  });

  /* The line to the supervisor */
  const beside = !!watcher && width >= BESIDE;
  const [boxes, read] = useNodeBoxes(map, `${run.agents.map((a) => a.id).join()}|${shut.join()}|${beside}|${width}`, { scrolled: true });
  useLayoutEffect(read);
  // A tree that is wider than its place starts at its leader, who stands in the middle, and not at the left edge
  const drawn = boxes.size > 0;
  useLayoutEffect(() => {
    const scroll = map.current?.querySelector<HTMLElement>(".ds-tree__canvas[data-wide]")?.parentElement;
    if (scroll && drawn) scroll.scrollLeft = (scroll.scrollWidth - scroll.clientWidth) / 2;
  }, [drawn]);
  const lead = team.find((a) => !a.parentId || !team.some((b) => b.id === a.parentId));
  const [a, b] = [boxes.get(lead?.id ?? ""), boxes.get(watcher?.id ?? "")];
  // A tree wider than its place scrolls. The line starts at the edge then instead of on top of the cards that are cut off
  const line = beside && a && b && a.x < b.x - 24 ? new Map([["a", { ...a, width: Math.min(a.width, b.x - 24 - a.x) }], ["b", b]]) : null;

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented || !selected) return;
    e.preventDefault();
    setSelected(null);
  }
  const pick = (id: string) => setSelected(id === selectedId ? null : id);

  const length = runLength(run.spans, now);
  const x = linear([0, live ? axisSpan(length) : Math.max(1, length * 1.02)], [0, 100]);
  const strip = (agent: Agent) => {
    const mine = run.spans.filter((s) => s.agentId === agent.id && s.kind !== "agent" && s.status !== "queued");
    const few = mine.length > BARS ? mine.filter((s, i) => s.status === "failed" || i >= mine.length - BARS) : mine;
    // A folded card speaks for those it hides
    const here = shut.includes(agent.id) ? branchOf(team, agent.id) : new Set([agent.id]);
    const bad = errors.findLast((s) => here.has(s.agentId));
    return (
      <div className="ds-inspector__calls" data-out={(selected && !scope.has(agent.id)) || undefined}>
        <div className="ds-inspector__strip" role="group" aria-label={`Calls of ${agent.name}`}>
          {few.map((s) => {
            const name = `${s.name}, ${STATUS[s.status].label}, ${formatDuration(spanEnd(s, now) - s.start)}`;
            const start = x(s.start);
            return (
              <button
                key={s.id} type="button" tabIndex={-1} aria-label={name} title={name} data-call={s.id} data-on={s.id === callId || undefined} data-live={isLive(s.status) || undefined}
                style={{ insetInlineStart: `${start}%`, width: `max(4px, ${x(spanEnd(s, now)) - start}%)`, color: s.status === "failed" ? "var(--ds-red)" : s.status === "waiting" ? "var(--ds-orange)" : kindColor[s.kind] }}
                onClick={(e) => { e.stopPropagation(); show(s); }}
              />
            );
          })}
        </div>
        {bad && <button type="button" tabIndex={-1} className="ds-inspector__bad" title={bad.error} onClick={(e) => { e.stopPropagation(); show(bad); }}><StatusGlyph status="failed" size={14} /><span>{bad.error ?? bad.name}</span></button>}
      </div>
    );
  };

  const wait = !!loading && !run.agents.length;
  const none = !run.agents.length && !wait;
  return (
    <section ref={root} className={cx("ds-inspector", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined} data-old={(loading && !wait) || undefined} onKeyDown={onKeyDown}>
      <Style name="run-inspector">{css}</Style>
      <header>
        <h2 id={`${uid}-t`} title={run.title}>{run.title}</h2>
        {!wait && <StatusTag status={run.status} />}
        {errors.length > 0 && (
          <Button size="sm" variant="secondary" icon={<StatusGlyph status="failed" />} onClick={() => show(errors[(at + 1) % errors.length])}>
            {errors.length === 1 ? "Show the error" : at < 0 ? `Show ${errors.length} errors` : `Error ${at + 1} of ${errors.length}, show next`}
          </Button>
        )}
      </header>
      {error && <ChartError text={error} onRetry={onReload} />}
      {none ? !error && <EmptyState title="Nothing has run yet" text="As soon as an agent starts, it shows up here with its calls and what they cost." /> : wait ? (
        <Loading label="Loading the run" className="ds-inspector__wait">
          <Card><Skeleton line="20px" width={120} height={10} /><Skeleton line="24px" width={220} height={16} /></Card>
          <div>{[0, 1, 2].map((i) => <Card key={i}><Skeleton line="20px" width={90} height={10} /><Skeleton line="16px" width={150} height={8} /><Skeleton line="16px" width={60} height={8} /></Card>)}</div>
          <Card>{[210, 160, 250, 130].map((w) => <Skeleton key={w} line="28px" width={w} height={10} />)}</Card>
        </Loading>
      ) : (
        <>
          <Card className="ds-inspector__sum">
            <p className="ds-inspector__scope" id={`${uid}-w`}>{selected && <AgentMark id={selected.id} color={selected.color} />}<span>{what}</span></p>
            {selected && <Button size="sm" variant="ghost" onClick={() => { setSelected(null); map.current?.querySelector<HTMLElement>("[data-node][tabindex='0']")?.focus({ preventScroll: true }); }}>Show the whole run</Button>}
            <dl aria-labelledby={`${uid}-w`}>
              <div><dt>Time</dt><dd>{formatDuration(time, spans.some((s) => isLive(s.status)))}</dd></div>
              <div><dt>Cost</dt><dd>{formatCost(sum.cost)}</dd></div>
              <div><dt>Tokens</dt><dd>{formatCount(sum.tokens)}</dd></div>
              <div><dt>Calls</dt><dd>{count}{wrong > 0 && <em>{wrong} failed</em>}</dd></div>
              <div><dt>Agents</dt><dd>{scope.size}</dd></div>
            </dl>
          </Card>
          <div ref={map} className="ds-inspector__map" data-beside={beside || undefined} onScrollCapture={read}>
            {line && <Wires boxes={line} links={[{ id: "watch", from: "a", to: "b", status: "queued" }]} axis="right" />}
            <AgentTree run={{ agents: team, spans: run.spans, startedAt: run.startedAt }} now={now} selected={selectedId} onSelect={pick} folded={shut} onFoldedChange={setShut} renderExtra={strip} />
            {watcher && <AgentTree className="ds-inspector__watch" title="Watches the run" run={{ agents: [{ ...watcher, parentId: undefined }], spans: run.spans, startedAt: run.startedAt }} now={now} selected={selectedId} onSelect={pick} renderExtra={strip} />}
          </div>
          <div ref={calls} className="ds-inspector__trace">
            <TraceWaterfall
              title={selected ? `Calls of ${selected.name}${under ? ` and ${plural(under, "agent")}` : ""}` : "Calls"} run={{ spans, agents, startedAt: run.startedAt }} now={now} openId={callId} onOpenChange={setCall} onRetry={onRetry}
              folded={closed} onFoldedChange={(ids) => { if (ids.some((id) => above.has(id))) setCall(null); setFolded(ids); }}
            />
          </div>
        </>
      )}
      <Announce>{none || wait ? "" : `Totals: ${what}`}</Announce>
    </section>
  );
}

const css = `
.ds-inspector { container-type: inline-size; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-inspector > header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; min-height: 28px; }
.ds-inspector h2 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 20px; font-weight: 500; }
.ds-inspector > header > button { margin-inline-start: auto; }
.ds-inspector > .ds-cherr { margin: 0; }
.ds-inspector[data-old] > :not(header) { opacity: 0.5; }

.ds-inspector__sum.ds-inspector__sum { display: flex; flex-flow: row wrap; align-items: center; gap: 4px 12px; padding: 12px 16px; }
.ds-inspector__scope { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 28px; margin: 0; font-weight: 500; }
.ds-inspector__scope > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-inspector__sum dl { flex: 1 0 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 8px 16px; margin: 0; }
.ds-inspector__sum dt { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-inspector__sum dd { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-inspector__sum em { margin-inline-start: 6px; font-size: 12px; font-style: normal; font-weight: 400; color: var(--ds-danger); }

.ds-inspector__map { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 16px; }
.ds-inspector__map[data-beside] { grid-template-columns: minmax(0, 1fr) ${NODE_WIDTH}px; gap: 48px; }
.ds-inspector__watch .ds-tree__sum { display: none; }
.ds-inspector__watch .ds-tree__total { margin-inline-start: auto; }
/* A long error must not make its card wider */
.ds-inspector__calls { contain: inline-size; margin-top: 8px; }
.ds-inspector .ds-tree__card { transition: opacity var(--ds-dur-2) ease; }
.ds-inspector .ds-tree__card:has(.ds-inspector__calls[data-out]) { opacity: 0.55; }
.ds-inspector__strip { position: relative; height: 16px; border-radius: 4px; background: var(--ds-subtle); }
.ds-inspector__strip button { all: unset; box-sizing: border-box; position: absolute; inset-block: 2px; border-radius: 2.5px; cursor: pointer; background: color-mix(in srgb, currentColor 40%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 65%, transparent); }
/* A call can be shorter than a pointer is wide */
.ds-inspector__strip button::after { content: ""; position: absolute; inset: -6px -2px; }
.ds-inspector__strip button[data-live] { border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-inspector__strip button:hover { background: currentColor; }
.ds-inspector__strip button[data-on] { background: currentColor; z-index: 1; outline: 2px solid var(--ds-ink); outline-offset: 1px; }
.ds-inspector__bad { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; width: calc(100% + 12px); height: 24px; margin: 4px -6px -4px; padding: 0 6px; border-radius: var(--ds-radius-sm); color: var(--ds-danger); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-inspector__bad:hover { background: var(--ds-danger-soft); }
.ds-inspector__bad > svg { flex: none; }
.ds-inspector__bad > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-inspector :is(.ds-inspector__strip button, .ds-inspector__bad):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }

/* The totals are said once, above, with what they are for */
.ds-inspector__trace .ds-trace dl { display: none; }
.ds-inspector__wait { display: grid; gap: 16px; }
.ds-inspector__wait > div:not([class]) { display: grid; grid-template-columns: repeat(auto-fill, minmax(${NODE_WIDTH}px, 1fr)); gap: 16px; }
@container (max-width: 480px) { .ds-inspector > header > button { margin-inline-start: 0; } .ds-inspector__sum dl { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .ds-inspector .ds-tree__card { transition: none; } }
`;
