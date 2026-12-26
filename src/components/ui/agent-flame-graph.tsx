"use client";

import { memo, useCallback, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { SearchIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, axisSpan, cx, findMatch, formatClock, formatCost, formatCount, formatDuration, formatPercent, isLive, kindColor, nestSpans, plural, runLength, spanEnd, StatusTag, Style, unionLength, useAction, useControllable, useLanding, useNow, useSize, useZoomGlide, zoomTicks, type Agent, type Run, type SpanKind, type SpanNode } from "@/kernel";
import { Button } from "./button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Agent Flame Graph – where the time, the tokens or the money of a run went, down to the last call.
 * Built for this kit from specs/components/agent-flame-graph.md.
 *
 * Two pure steps make the picture: layoutFlame puts every step of the run into a plane, flameView cuts out what the
 * zoom shows and leaves out what would be thinner than a pixel, so a run of thousands draws a few hundred blocks.
 * Agents work in parallel, which a call stack never does: a step that overlaps its neighbor moves down with all that
 * is under it instead of covering it. What is pointed at is told in a line below, where it can't cover a small block.
 */

export type FlameMeasure = "time" | "tokens" | "cost";

export type AgentFlameGraphProps = {
  /** `cost` and tokens of a span are its own; what is under it is added here */
  run: Pick<Run, "agents" | "spans" | "startedAt">;
  /** Ms since the run started. Without it the graph keeps its own clock while something runs */
  now?: number;
  /** What the width of a block means */
  measure?: FlameMeasure;
  defaultMeasure?: FlameMeasure;
  onMeasureChange?: (measure: FlameMeasure) => void;
  /** The step that fills the width. null is the whole run */
  zoomId?: string | null;
  defaultZoomId?: string | null;
  onZoomChange?: (id: string | null) => void;
  /** Looks for it in names, agents and models. What doesn't match fades and keeps its place */
  query?: string;
  defaultQuery?: string;
  onQueryChange?: (query: string) => void;
  /** Shows Retry for a failed step, also on R. Return a promise and the button waits for it; if it rejects, the reason is shown */
  onRetry?: (spanId: string) => void | Promise<unknown>;
  loading?: boolean;
  title?: string;
  className?: string;
};

const ROW = 22;
/** Rows before the graph scrolls inside */
const ROWS = 10;
const amount = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

export type FlameBlock = { id: string; node: SpanNode; parent?: string; /** On the axis: ms, tokens or dollars */ from: number; to: number; row: number };
export type FlameLayout = { measure: FlameMeasure; byId: Map<string, FlameBlock>; roots: FlameBlock[]; /** Where the last block ends */ end: number };

/** Rows for things that are `height` rows high and lie next to each other in time, or below each other if they overlap */
function shelve(items: { from: number; to: number; height: number }[]): number[] {
  const at = new Array<number>(items.length);
  let busy: { to: number; row: number; height: number }[] = [];
  for (const [i, it] of [...items.entries()].sort(([, a], [, b]) => a.from - b.from)) {
    busy = busy.filter((b) => b.to > it.from);
    let row = 0;
    for (const b of busy) {
      if (b.row >= row + it.height) break;
      row = Math.max(row, b.row + b.height);
    }
    at[i] = row;
    busy.push({ to: it.to, row, height: it.height });
    busy.sort((a, b) => a.row - b.row);
  }
  return at;
}

/**
 * Every step in a plane, whatever the zoom. By time a step lies where it happened. By tokens or cost it is as wide as
 * all that is in it, and steps stand side by side in the order they started.
 */
export function layoutFlame(roots: SpanNode[], measure: FlameMeasure, now: number): FlameLayout {
  const byId = new Map<string, FlameBlock>();
  const add = (node: SpanNode, parent: string | undefined, from: number, to: number, row: number) => {
    const block: FlameBlock = { id: node.id, node, parent, from, to, row };
    byId.set(node.id, block);
    return block;
  };
  const tops: FlameBlock[] = [];
  if (measure === "time") {
    type Packed = { from: number; to: number; height: number; rows: number[]; kids: Packed[]; node: SpanNode };
    const pack = (node: SpanNode): Packed => {
      const kids = node.children.map(pack);
      const rows = shelve(kids);
      return {
        node, kids, rows,
        // Including children that began before it or outlived it
        from: kids.reduce((m, k) => Math.min(m, k.from), node.start),
        to: kids.reduce((m, k) => Math.max(m, k.to), spanEnd(node, now)),
        height: 1 + kids.reduce((m, k, i) => Math.max(m, rows[i] + k.height), 0),
      };
    };
    const put = (p: Packed, row: number, parent?: string): FlameBlock => {
      const block = add(p.node, parent, p.node.start, spanEnd(p.node, now), row);
      p.kids.forEach((k, i) => put(k, row + 1 + p.rows[i], p.node.id));
      return block;
    };
    const all = roots.map(pack);
    shelve(all).forEach((row, i) => tops.push(put(all[i], row)));
    return { measure, byId, roots: tops, end: all.reduce((m, p) => Math.max(m, p.to), 0) };
  }
  const own = (n: SpanNode) => (measure === "cost" ? amount(n.cost) : amount(n.tokensIn) + amount(n.tokensOut));
  const sums = new Map<string, number>();
  const sum = (n: SpanNode): number => {
    const s = n.children.reduce((m, c) => m + sum(c), own(n));
    sums.set(n.id, s);
    return s;
  };
  const put = (n: SpanNode, from: number, row: number, parent?: string): FlameBlock => {
    const block = add(n, parent, from, from + sums.get(n.id)!, row);
    let x = from;
    for (const c of n.children) x = put(c, x, row + 1, n.id).to;
    return block;
  };
  let x = 0;
  for (const r of roots) {
    sum(r);
    const block = put(r, x, 0);
    tops.push(block);
    x = block.to;
  }
  return { measure, byId, roots: tops, end: x };
}

export type FlameSpot = { block: FlameBlock; /** Percent of the width */ start: number; width: number; row: number; /** Above the zoomed step: the way back */ over?: boolean };

/** What the zoom shows, and where. `place` also knows where the other blocks would be, so they can glide in from there */
export function flameView(layout: FlameLayout, zoomId: string | null, domain: [number, number], px: number): { spots: FlameSpot[]; rows: number; place: (id: string) => { start: number; width: number; row: number } | undefined } {
  const zoomed = zoomId === null ? undefined : layout.byId.get(zoomId);
  const over = new Map<string, number>();
  for (let b = zoomed; b; b = b.parent === undefined ? undefined : layout.byId.get(b.parent)) over.set(b.id, 0);
  [...over.keys()].reverse().forEach((id, i) => over.set(id, i));
  const lift = zoomed ? zoomed.row - (over.size - 1) : 0;
  const size = domain[1] - domain[0] || 1;
  const spotOf = (block: FlameBlock) => (over.has(block.id) ? { start: 0, width: block === zoomed ? ((block.to - block.from) / size) * 100 : 100, row: over.get(block.id)! } : { start: ((block.from - domain[0]) / size) * 100, width: ((block.to - block.from) / size) * 100, row: block.row - lift });

  const spots: FlameSpot[] = [];
  const last: number[] = [];
  const draw = (block: FlameBlock) => {
    const spot = spotOf(block);
    const wide = (spot.width / 100) * px;
    const at = (spot.start / 100) * px;
    // It had none of what is measured. A step that took no time did happen, so by time it stays
    if (layout.measure !== "time" && !(block.to > block.from)) return;
    // Thinner than a pixel, and there is one right next to it already. One that failed is always there
    if (wide < 1 && at - (last[spot.row] ?? -9) < 2 && block.node.status !== "failed") return;
    last[spot.row] = at;
    spots.push({ block, ...spot });
    if (wide >= 2) for (const c of block.node.children) draw(layout.byId.get(c.id)!);
  };
  if (zoomed) {
    for (const [id] of [...over].sort((a, b) => a[1] - b[1])) if (id !== zoomed.id) spots.push({ block: layout.byId.get(id)!, ...spotOf(layout.byId.get(id)!), over: true });
    draw(zoomed);
  } else layout.roots.forEach(draw);
  return { spots, rows: spots.reduce((m, s) => Math.max(m, s.row + 1), 0), place: (id) => { const b = layout.byId.get(id); return b && spotOf(b); } };
}

const KIND: Record<SpanKind, string> = { agent: "Agent", llm: "Model", tool: "Tool", human: "Person" };
const MEASURES: { value: FlameMeasure; label: string }[] = [{ value: "time", label: "Time" }, { value: "tokens", label: "Tokens" }, { value: "cost", label: "Cost" }];
const write: Record<FlameMeasure, (v: number, live?: boolean) => string> = { time: (v, live) => formatDuration(v, live), tokens: (v) => formatCount(v), cost: (v) => formatCost(v) };
const nameOf = (n: SpanNode, agents: Map<string, Agent>) => (n.kind === "agent" ? (agents.get(n.agentId)?.name ?? n.name) : n.name);
const colorOf = (n: SpanNode) => (n.status === "failed" ? "var(--ds-red)" : n.status === "waiting" ? "var(--ds-orange)" : kindColor[n.kind]);

export function AgentFlameGraph({ run, now: nowProp, measure: measureProp, defaultMeasure = "time", onMeasureChange, zoomId: zoomProp, defaultZoomId = null, onZoomChange, query: queryProp, defaultQuery = "", onQueryChange, onRetry, loading, title = "Where it went", className }: AgentFlameGraphProps) {
  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const strip = useId();
  const { width } = useSize(box);
  const px = width || 600;
  const [measure, setMeasure] = useControllable<FlameMeasure>(measureProp, defaultMeasure, onMeasureChange);
  const [zoomAsked, setZoom] = useControllable<string | null>(zoomProp, defaultZoomId, onZoomChange);
  const [query, setQuery] = useControllable(queryProp, defaultQuery, onQueryChange);
  const [near, setNear] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  const [top, setTop] = useState(0);
  const { busy, error, run: act, clearError } = useAction<string>(root);

  const live = run.spans.some((s) => s.end === undefined && isLive(s.status));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;
  const agents = useMemo(() => new Map(run.agents.map((a, i): [string, Agent] => [a.id, { ...a, color: a.color ?? agentColor(i) }])), [run.agents]);
  const { roots, orphans } = useMemo(() => nestSpans(run.spans.filter((s) => s.status !== "queued" && s.status !== "skipped")), [run.spans]);
  // A finished run looks the same at any time, so the clock doesn't lay it out again
  const layout = useMemo(() => layoutFlame(roots, measure, live ? now : 0), [roots, measure, live, live ? now : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The part of the axis that shows. The only root is the whole run, zoomed or not */
  const zoomId = zoomAsked !== null && layout.byId.has(zoomAsked) && !(layout.roots.length === 1 && layout.roots[0].id === zoomAsked) ? zoomAsked : null;
  const zoomed = zoomId === null ? undefined : layout.byId.get(zoomId);
  const runs = (b: FlameBlock | undefined) => !!b && b.node.end === undefined && isLive(b.node.status);
  const domain = useMemo((): [number, number] => {
    const [from, to] = zoomed ? [zoomed.from, zoomed.to] : [0, layout.end];
    const grows = measure === "time" && live && (!zoomed || runs(zoomed));
    return [from, grows ? from + axisSpan(to - from) : Math.max(to, from + (measure === "time" ? 1 : 1e-9))];
  }, [zoomed, layout, measure, live]);
  const view = useMemo(() => flameView(layout, zoomId, domain, px), [layout, zoomId, domain, px]);
  useZoomGlide(box, `${measure}|${zoomId}`, view.place, ROW);

  /* What the search finds, in the whole run and not only in what is drawn */
  const q = query.trim();
  const hits = useMemo(() => {
    if (!q) return null;
    const out = new Set<string>();
    for (const { id, node: n } of layout.byId.values()) if ([nameOf(n, agents), n.kind === "agent" ? "" : agents.get(n.agentId)?.name ?? "", n.name, n.model ?? ""].some((t) => t && findMatch(t, q))) out.add(id);
    return out;
  }, [q, layout, agents]);
  const found = useMemo(() => {
    if (!hits) return 0;
    if (measure === "time") return unionLength([...hits].map((id) => layout.byId.get(id)!).map((b): [number, number] => [b.from, b.to]));
    // A match inside of a match is in it already
    const walk = (b: FlameBlock): number => (hits.has(b.id) ? b.to - b.from : b.node.children.reduce((m, c) => m + walk(layout.byId.get(c.id)!), 0));
    return layout.roots.reduce((m, b) => m + walk(b), 0);
  }, [hits, layout, measure]);

  /* Rows out of sight are not drawn, but the block with the focus always is */
  const drawnAt = new Map(view.spots.map((s) => [s.block.id, s]));
  const stop = at !== null && drawnAt.has(at) ? at : (zoomId ?? view.spots[0]?.block.id);
  const first = Math.max(0, Math.min(top, view.rows - ROWS));
  const seen = useMemo(() => (view.rows <= ROWS + 4 ? view.spots : view.spots.filter((s) => (s.row >= first - 4 && s.row < first + ROWS + 6) || s.block.id === stop)), [view, first, stop]);

  const goal = useRef<string | null>(null);
  const land = useLanding(() => {
    const id = goal.current;
    const el = [...(box.current?.querySelectorAll<HTMLElement>("[data-block]") ?? [])].find((e) => e.dataset.block === id);
    const row = view.place(id ?? "")?.row ?? 0;
    if (box.current) {
      if (row * ROW < box.current.scrollTop) box.current.scrollTop = row * ROW;
      else if ((row + 1) * ROW > box.current.scrollTop + ROWS * ROW) box.current.scrollTop = (row + 1 - ROWS) * ROW;
    }
    return el;
  });
  const focus = (id: string | undefined) => {
    if (id === undefined) return;
    goal.current = id;
    setAt(id);
    land();
  };
  /** Also to one that is too thin to be seen */
  const goTo = (id: string) => {
    if (!drawnAt.has(id)) setZoom(id);
    focus(id);
  };
  const zoomTo = (id: string) => {
    clearError();
    // A click on the zoomed step goes back up, like a click on the bar above it
    const next = id === zoomId ? (zoomed!.parent ?? null) : id;
    setZoom(next !== null && layout.roots.length === 1 && layout.roots[0].id === next ? null : next);
    focus(id);
  };
  const out = () => {
    if (!zoomed) return false;
    zoomTo(zoomed.id);
    return true;
  };
  const retry = (id: string) => { if (onRetry) void act(id, () => onRetry(id), { fallback: "It didn't start again. Nothing was changed." }); };

  const idOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>("[data-block]")?.dataset.block;
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const id = idOf(e);
    const spot = id === undefined ? undefined : drawnAt.get(id);
    if (!spot || e.altKey || e.ctrlKey || e.metaKey) return;
    const side = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const inRow = view.spots.filter((s) => s.row === spot.row).sort((a, b) => a.start - b.start);
    const step = (by: number) => focus(inRow[inRow.indexOf(spot) + by]?.block.id);
    const go: Record<string, () => void> = {
      ArrowRight: () => step(side),
      ArrowLeft: () => step(-side),
      ArrowUp: () => focus(spot.block.parent),
      ArrowDown: () => focus(spot.over ? view.spots.find((s) => s.block.parent === id)?.block.id : spot.block.node.children.find((c) => drawnAt.has(c.id))?.id),
      Home: () => focus(zoomId ?? view.spots[0].block.id),
      End: () => focus(inRow[inRow.length - 1].block.id),
      Enter: () => zoomTo(spot.block.id),
      " ": () => zoomTo(spot.block.id),
    };
    if (e.key.toLowerCase() === "r" && onRetry && spot.block.node.status === "failed") go[e.key] = () => retry(spot.block.id);
    if (!go[e.key]) return;
    e.preventDefault();
    go[e.key]();
  }
  // Up a level from anywhere, but the search field empties itself first
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if ((e.target as Element).closest("input")) {
      if (!query) return;
      setQuery("");
    } else if (!out()) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const next = (list: string[]) => { const i = list.indexOf(at ?? ""); if (list.length) goTo(list[(i + 1) % list.length]); };
  const onScroll = useCallback(() => setTop(Math.floor((box.current?.scrollTop ?? 0) / ROW)), []);

  const whole = measure === "time" ? runLength(run.spans, now) : layout.end;
  const share = (v: number) => `${formatPercent(whole ? Math.min(1, v / whole) : 0, v / whole < 0.1 ? 1 : 0)} of the run`;
  const failed = useMemo(() => [...layout.byId.values()].filter((b) => b.node.status === "failed").map((b) => b.id), [layout]);
  const told = layout.byId.get(near ?? "") ?? (inside ? layout.byId.get(at ?? "") : undefined) ?? (q ? undefined : zoomed);
  const matches = !hits ? "" : hits.size ? `${plural(hits.size, "step")} ${hits.size === 1 ? "matches" : "match"}` : `Nothing matches “${q}”`;
  const theirs = hits?.size ? `${write[measure](found)}, ${share(found)}` : "";
  const axis = zoomTicks(domain, px);
  const empty = !layout.roots.length;

  return (
    // check-ok: keyboard – only Escape, for whatever has the focus inside
    <section ref={root} className={cx("ds-flame", className)} aria-label={title} aria-busy={loading || undefined} onKeyDown={onEscape} onFocus={(e) => setInside(!(e.target as Element).closest("header"))} onBlur={(e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget)) setInside(false); }}>
      <Style name="agent-flame-graph">{css}</Style>
      <header>
        <h3>{title}</h3>
        {failed.length > 0 && <Button size="sm" variant="ghost" onClick={() => next(failed)}>{failed.length} failed</Button>}
        {!empty && (
          <div className="ds-flame__tools">
            <TextField className="ds-flame__find" size="sm" type="search" clearable placeholder="Find a step" aria-label="Find a step" aria-describedby={strip} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && hits) { e.preventDefault(); next([...hits]); } }} prefix={<HugeiconsIcon icon={SearchIcon} size={14} strokeWidth={1.5} aria-hidden="true" />} />
            <SegmentedControl size="sm" variant="tray" aria-label="Width of a block" options={MEASURES} value={measure} onChange={setMeasure} />
          </div>
        )}
      </header>
      {loading && empty ? (
        <Loading label="Loading the run" className="ds-flame__wait">{[[0, 100], [0, 8], [10, 34], [36, 90], [38, 62]].map(([from, to], i) => <Skeleton key={i} height={ROW - 2} radius={4} style={{ marginInlineStart: `${from}%`, width: `${to - from}%` }} />)}</Loading>
      ) : empty ? (
        <p className="ds-flame__empty">{orphans.length ? "Waiting for the first step" : "No steps yet. They show up here as the run works."}</p>
      ) : (
        <>
          <div className="ds-flame__axis" aria-hidden={measure === "time" || undefined}>
            {measure === "time" ? <div>{axis.ticks.map((t) => { const x = ((t - domain[0]) / (domain[1] - domain[0])) * 100; return <span key={t} data-edge={x < 4 ? "start" : x > 96 ? "end" : undefined} style={{ insetInlineStart: `${x}%` }}>{axis.label(t)}</span>; })}</div> : <p>Width is {measure === "cost" ? "cost" : "tokens"}, not time</p>}
          </div>
          <div className="ds-flame__field">
            {measure === "time" && <div className="ds-flame__grid" aria-hidden="true">{axis.ticks.map((t) => <i key={t} style={{ insetInlineStart: `${((t - domain[0]) / (domain[1] - domain[0])) * 100}%` }} />)}</div>}
            {whole > 0 ? (
              // check-ok: keyboard – the blocks inside have the focus and the keys, this only listens once for all of them
              <div ref={box} className="ds-flame__box" role="tree" aria-label={`${title}, ${plural(layout.byId.size, "step")}`} style={{ height: Math.min(ROWS, Math.max(view.rows, 1)) * ROW }} onScroll={onScroll} onKeyDown={onKeyDown} onClick={(e) => { const id = idOf(e); if (id !== undefined) zoomTo(id); }} onFocus={(e) => setAt(idOf(e) ?? null)} onPointerOver={(e) => setNear(idOf(e) ?? null)} onPointerLeave={() => setNear(null)}>
                <div style={{ height: view.rows * ROW }} role="presentation">
                  <Blocks spots={seen} px={px} stop={stop} zoomId={zoomId} hits={hits} measure={measure} agents={agents} whole={whole} />
                </div>
              </div>
            ) : <p className="ds-flame__empty">{measure === "cost" ? "No cost was" : measure === "tokens" ? "No tokens were" : "Nothing was"} recorded for this run.</p>}
          </div>
          <div className="ds-flame__told">
            {told ? <Told block={told} agents={agents} measure={measure} share={share} live={runs(told)} hint={told === zoomed ? "Click it again, or a gray bar above it, to go back." : undefined} /> : <Line id={strip} name={matches || "Whole run"} facts={matches ? theirs : [formatDuration(runLength(run.spans, now), live), plural(layout.byId.size, "step")].join(", ")} note={!matches ? "Click a block to look closer, and the bar above it to go back." : hits!.size ? "Enter goes from one to the next." : "Try the name of a step, an agent or a model."} />}
            {told && error?.action === told.id && <p className="ds-flame__error" role="alert">{error.text}</p>}
            <div className="ds-flame__acts">
              {told?.node.status === "failed" && onRetry && <Button size="sm" variant="secondary" loading={busy === told.id} disabled={busy !== null && busy !== told.id} onClick={() => retry(told.id)}>Retry</Button>}
              {zoomed && <Button size="sm" variant="ghost" onClick={() => { setZoom(null); focus(zoomed.id); }}>Whole run</Button>}
            </div>
          </div>
        </>
      )}
      <Announce>{empty ? "" : [matches, theirs].filter(Boolean).join(", ") || (zoomed ? `Zoomed into ${nameOf(zoomed.node, agents)}` : `${live ? "Running" : "Whole run"}${failed.length ? `, ${failed.length} failed` : ""}`)}</Announce>
    </section>
  );
}

/** Apart from the rest, because pointing at a block changes only the line below */
const Blocks = memo(function Blocks({ spots, px, stop, zoomId, hits, measure, agents, whole }: { spots: FlameSpot[]; px: number; stop?: string; zoomId: string | null; hits: Set<string> | null; measure: FlameMeasure; agents: Map<string, Agent>; whole: number }) {
  return spots.map(({ block, start, width, row, over }) => {
    const n = block.node;
    const wide = (width / 100) * px;
    const goesOn = n.end === undefined && isLive(n.status);
    const value = write[measure](block.to - block.from, goesOn);
    const name = nameOf(n, agents);
    const says = n.status === "failed" ? "Failed" : n.status === "waiting" ? "Needs you" : goesOn ? "Running" : "";
    return (
      <div
        key={block.id} className="ds-flame__block" data-block={block.id} data-kind={n.kind} data-over={over || undefined} data-open={(goesOn && measure === "time") || undefined} data-bad={n.status === "failed" || undefined} data-hit={hits ? hits.has(block.id) : undefined}
        role="treeitem" aria-level={n.depth + 1} aria-current={block.id === zoomId || undefined} tabIndex={block.id === stop ? 0 : -1} aria-label={[name, KIND[n.kind], says, value, whole ? formatPercent(Math.min(1, (block.to - block.from) / whole), 1) : ""].filter(Boolean).join(", ")}
        style={{ insetInlineStart: `${start}%`, width: `${width}%`, top: row * ROW, color: colorOf(n) }}
      >
        {wide >= 34 && (
          <span>
            {n.kind === "agent" && <AgentMark id={n.agentId} color={agents.get(n.agentId)?.color} working={n.status === "running"} size={14} />}
            <b data-cut={name.length * 9 + (wide >= 150 ? 160 : 40) > wide || undefined}>{name}</b>
            {wide >= 220 && n.kind === "agent" && name !== n.name && <small>{n.name}</small>}
            {wide >= 150 && <em>{says && says !== "Running" ? `${says}, ${value}` : value}</em>}
          </span>
        )}
      </div>
    );
  });
});

const Line = ({ id, lead, name, sub, tag, facts, note, bad }: { id?: string; lead?: ReactNode; name: string; sub?: string; tag?: ReactNode; facts: string; note?: string; bad?: boolean }) => (
  <div className="ds-flame__line" id={id}>
    <p>{lead}<b title={name}>{name}</b>{sub && <span>{sub}</span>}{tag}</p>
    <p>{facts}</p>
    <p data-bad={bad || undefined} title={note}>{note}</p>
  </div>
);

function Told({ block, agents, measure, share, live, hint }: { block: FlameBlock; agents: Map<string, Agent>; measure: FlameMeasure; share: (v: number) => string; live: boolean; hint?: string }) {
  const n = block.node;
  const who = agents.get(n.agentId);
  const sum = useMemo(() => {
    const add = (x: SpanNode): [number, number] => x.children.map(add).reduce(([t, c], [a, b]) => [t + a, c + b], [amount(x.tokensIn) + amount(x.tokensOut), amount(x.cost)]);
    return add(n);
  }, [n]);
  const took = measure === "time" ? block.to - block.from : n.end !== undefined ? n.end - n.start : null;
  const facts = [
    `starts at ${formatClock(n.start)}`, took !== null && formatDuration(took, live), measure === "time" && took !== null && share(took),
    sum[0] > 0 && `${formatCount(sum[0])} tokens`, measure === "tokens" && share(sum[0]), sum[1] > 0 && formatCost(sum[1]), measure === "cost" && share(sum[1]),
  ].filter(Boolean).join(", ");
  return (
    <Line
      lead={n.kind === "agent" ? <AgentMark id={n.agentId} color={who?.color} /> : <i style={{ background: colorOf(n) }} />} name={nameOf(n, agents)} sub={n.kind === "agent" ? (who && who.name !== n.name ? n.name : undefined) : [KIND[n.kind], who?.name].filter(Boolean).join(", ")}
      tag={n.status !== "done" && <StatusTag status={n.status} />} facts={facts[0].toUpperCase() + facts.slice(1)} note={n.error ?? n.detail ?? (n.model && n.kind !== "agent" ? `Model: ${n.model}` : hint)} bad={!!n.error}
    />
  );
}

const css = `
.ds-flame { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-flame header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; box-sizing: border-box; min-height: 44px; padding: 8px 8px 8px 16px; }
.ds-flame h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-flame__tools { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
.ds-flame .ds-flame__tools > .ds-flame__find { width: 168px; }
.ds-flame__axis { box-sizing: border-box; height: 24px; padding: 3px 16px 0; border-block: 0.5px solid var(--ds-border); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-flame__axis > div { position: relative; }
.ds-flame__axis p { margin: 0; }
.ds-flame__axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
.ds-flame__axis span:dir(rtl) { transform: translateX(50%); }
.ds-flame__axis span[data-edge="start"] { transform: none; }
.ds-flame__axis span[data-edge="end"] { transform: translateX(-100%); }
.ds-flame__axis span[data-edge="end"]:dir(rtl) { transform: translateX(100%); }
.ds-flame__field { position: relative; padding: 8px 16px; }
.ds-flame__grid { position: absolute; inset-block: 0; inset-inline: 16px; }
.ds-flame__grid i { position: absolute; inset-block: 0; width: 1px; background: var(--ds-grid-line); }
/* As high as its rows, ten at most. Wider than the axis by the room a focus ring needs */
.ds-flame__box { position: relative; overflow: hidden auto; overflow-clip-margin: 3px; scrollbar-width: none; transition: height var(--ds-dur-4) var(--ds-ease); }
.ds-flame__box > div { position: relative; overflow: hidden; }
.ds-flame__block { position: absolute; box-sizing: border-box; min-width: 1px; height: 22px; cursor: pointer; outline: none; }
.ds-flame__block::before { content: ""; position: absolute; inset-block: 0 2px; inset-inline: 0 min(1px, 30%); border-radius: min(4px, 30%) / 4px; background: color-mix(in srgb, currentColor 26%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 50%, transparent); }
.ds-flame__block[data-kind="agent"]::before { background: color-mix(in srgb, currentColor 16%, var(--ds-surface)); }
.ds-flame__block[data-bad]::before { background: color-mix(in srgb, currentColor 30%, var(--ds-surface)); }
.ds-flame__block[data-open]::before { border-start-end-radius: 0; border-end-end-radius: 0; }
/* The way back up: there, but not what is looked at */
.ds-flame__block[data-over]::before { background: var(--ds-subtle-strong-solid); box-shadow: none; }
.ds-flame__block[data-over] > span { color: var(--ds-muted); }
.ds-flame__block[data-bad] { min-width: 3px; }
.ds-flame__block:hover::before { box-shadow: inset 0 0 0 1px currentColor; }
.ds-flame__block:focus-visible { z-index: 1; min-width: 6px; }
.ds-flame__block:focus-visible::before { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-flame__block[data-hit="false"] { opacity: 0.25; }
.ds-flame__block[data-hit="true"]::before { box-shadow: inset 0 0 0 1px currentColor; }
.ds-flame__block > span { position: relative; display: flex; align-items: center; gap: 5px; height: 20px; padding-inline: 6px; font-size: 11px; line-height: 20px; white-space: nowrap; color: var(--ds-ink); }
/* Only a name that may be too long is cut off, and not the block around it as well: with hundreds of them each box to clip costs time in every frame */
.ds-flame__block b { font-weight: 500; }
.ds-flame__block b[data-cut] { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-flame__block small { flex: 1 1 0; min-width: 0; font-size: 11px; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; }
.ds-flame__block em { margin-inline-start: auto; font-style: normal; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-flame__block[data-bad] em { color: var(--ds-danger); }
.ds-flame__told { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 0 12px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-flame__line { min-width: 0; }
.ds-flame__line p { margin: 0; min-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-flame__line p:first-child { display: flex; align-items: center; gap: 6px; height: 20px; font-size: 13px; line-height: 20px; }
.ds-flame__line p:first-child > * { flex: none; }
.ds-flame__line p:first-child > b { flex: 0 1 auto; min-width: 40px; font-weight: 500; color: var(--ds-ink); overflow: hidden; text-overflow: ellipsis; }
.ds-flame__line p:first-child > span:not(.ui-bdgc) { flex: 0 2 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-flame__line p:first-child > i { width: 8px; height: 8px; margin: 4px; border-radius: 2.5px; }
.ds-flame__line p + p { margin-top: 2px; }
.ds-flame__line p[data-bad] { color: var(--ds-danger); }
.ds-flame__acts { display: flex; gap: 6px; }
.ds-flame__error { grid-column: 1 / -1; order: 1; margin: 6px 0 0; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-flame__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
.ds-flame__wait { display: grid; gap: 2px; padding: 8px 16px 16px; border-top: 0.5px solid var(--ds-border); }
@container (max-width: 520px) {
  .ds-flame__tools { flex: 1 0 100%; min-width: 0; margin-inline-start: -8px; }
  .ds-flame .ds-flame__tools > .ds-flame__find { flex: 1 1 0; width: auto; min-width: 0; }
  /* Room for two lines each, so that nothing is cut off and nothing below moves */
  .ds-flame__line { min-height: 88px; }
  .ds-flame__line p + p { white-space: normal; }
}
@media (prefers-reduced-motion: reduce) { .ds-flame__box { transition: none; } }
`;
