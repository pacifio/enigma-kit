"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AgentMark, Announce, axisSpan, Chevron, cx, flatten, formatClock, formatCost, formatCount, formatDuration, isLive, kindColor, nestSpans, plural, rollup, runLength, spanEnd, StatusGlyph, Style, timeTicks, toggled, useControllable, useNow, useSize,
  type Run, type SpanNode,
} from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";

/*
 * Trace Waterfall – where the time of a run went, call by call.
 * Built for this kit from specs/components/trace-waterfall.md; the worked example for the "Time axes" family.
 *
 * Everything is positioned in percent of the axis, so the browser resizes it without a render. The axis grows in
 * round steps (axisSpan): bars stand still while the run gets longer, and now and then the whole picture steps to
 * a new scale.
 */

export type TraceWaterfallProps = {
  run: Pick<Run, "spans" | "agents" | "startedAt">;
  /** Ms since the run started. Without it the component keeps its own clock while something runs */
  now?: number;
  folded?: string[];
  defaultFolded?: string[];
  onFoldedChange?: (ids: string[]) => void;
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Retry in the details of a failed call */
  onRetry?: (spanId: string) => void;
  title?: string;
  className?: string;
};

export function TraceWaterfall({ run, now: controlledNow, folded: foldedProp, defaultFolded = [], onFoldedChange, openId: openProp, defaultOpenId = null, onOpenChange, onRetry, title = "Trace", className }: TraceWaterfallProps) {
  const [folded, setFolded] = useControllable(foldedProp, defaultFolded, onFoldedChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [at, setAt] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const { width } = useSize(track);

  const live = run.spans.some((s) => isLive(s.status));
  const wall = useNow(live, 1000, controlledNow === undefined ? undefined : 0);
  const now = controlledNow ?? wall - run.startedAt;

  const { roots, orphans } = useMemo(() => nestSpans(run.spans), [run.spans]);
  const rows = useMemo(() => flatten(roots, new Set(folded)), [roots, folded]);
  const length = runLength(run.spans, now);
  const span = live ? axisSpan(length) : Math.max(1, length * 1.02);
  const pct = (ms: number) => `${(ms / span) * 100}%`;
  const ticks = timeTicks(span, width || 600);

  // The slowest single call – agents are left out, they are only as slow as what they do
  const slowest = useMemo(() => {
    const calls = run.spans.filter((s) => (s.kind === "llm" || s.kind === "tool") && s.end !== undefined);
    return calls.length > 2 ? calls.reduce((a, b) => (b.end! - b.start > a.end! - a.start ? b : a)).id : null;
  }, [run.spans]);
  const totals = roots.map(rollup).reduce((a, b) => ({ cost: a.cost + b.cost, tokens: a.tokens + b.tokens, spans: a.spans + b.spans }), { cost: 0, tokens: 0, spans: 0 });
  const failed = run.spans.filter((s) => s.status === "failed").length;
  const agent = (id: string) => run.agents.find((a) => a.id === id);

  const focusRow = (id: string | undefined) => {
    if (!id) return;
    setAt(id);
    body.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus();
  };
  function onKeyDown(e: KeyboardEvent, n: SpanNode, i: number) {
    if (e.target !== e.currentTarget) return;
    const shut = folded.includes(n.id);
    const go: Record<string, () => void> = {
      ArrowDown: () => focusRow(rows[i + 1]?.id),
      ArrowUp: () => focusRow(rows[i - 1]?.id),
      Home: () => focusRow(rows[0]?.id),
      End: () => focusRow(rows[rows.length - 1]?.id),
      ArrowRight: () => (n.children.length && shut ? setFolded(toggled(folded, n.id)) : focusRow(shut ? undefined : n.children[0]?.id)),
      ArrowLeft: () => (n.children.length && !shut ? setFolded(toggled(folded, n.id)) : focusRow(n.parentId)),
      Enter: () => setOpenId(openId === n.id ? null : n.id),
      " ": () => setOpenId(openId === n.id ? null : n.id),
      Escape: () => setOpenId(null),
    };
    if (!go[e.key] || (e.key === "Escape" && !openId)) return;
    e.preventDefault();
    go[e.key]();
  }
  const stop = rows.some((r) => r.id === at) ? at : rows[0]?.id;

  return (
    <section className={cx("ds-trace", className)} aria-label={title}>
      <Style name="trace-waterfall">{css}</Style>
      <header className="ds-trace__bar">
        <h3>{title}</h3>
        {live && <Badge tone="info" live>Live</Badge>}
        <dl>
          <div><dt>Time</dt><dd>{formatDuration(length, live)}</dd></div>
          <div><dt>Cost</dt><dd>{formatCost(totals.cost)}</dd></div>
          <div><dt>Tokens</dt><dd>{formatCount(totals.tokens)}</dd></div>
        </dl>
      </header>
      <div className="ds-trace__table" role="treegrid" aria-label={`${title}, ${plural(totals.spans, "step")}`}>
        <div className="ds-trace__row ds-trace__head" role="row">
          <span role="columnheader">Step</span>
          <div className="ds-trace__track" role="columnheader" aria-label="Time" ref={track}>
            {ticks.map((t) => <span key={t} className="ds-trace__tick" style={{ insetInlineStart: pct(t) }}>{span < 5000 ? formatDuration(t) : formatClock(t)}</span>)}
          </div>
        </div>
        <div className="ds-trace__body" ref={body} role="rowgroup">
          {/* One set of gridlines behind all rows instead of one per row */}
          <div className="ds-trace__grid" aria-hidden="true">
            {ticks.slice(1).map((t) => <i key={t} style={{ insetInlineStart: pct(t) }} />)}
            {live && <b style={{ insetInlineStart: pct(Math.min(now, span)) }} />}
          </div>
          {rows.map((n, i) => {
            const end = spanEnd(n, now);
            const shut = folded.includes(n.id);
            const open = openId === n.id;
            const who = agent(n.agentId);
            const took = formatDuration(end - n.start, n.end === undefined);
            // The label sits after the bar, or before it when there is no room left
            const before = end / span > 0.84;
            // A step as long as the axis leaves room on neither side. Then the label sits on the end of its bar, not on the name
            const letters = took.length + (n.id === slowest ? 9 : 0) + (n.status === "failed" ? 8 : n.status === "waiting" ? 11 : 0);
            const on = before && width > 0 && (n.start / span) * width < letters * 6.2 + 8;
            return (
              <div key={n.id}>
                <div
                  className="ds-trace__row" role="row" data-row={n.id} data-kind={n.kind} data-status={n.status} data-open={open || undefined} aria-level={n.depth + 1} aria-expanded={n.children.length ? !shut : undefined}
                  tabIndex={n.id === stop ? 0 : -1} onFocus={() => setAt(n.id)} onKeyDown={(e) => onKeyDown(e, n, i)} onClick={() => setOpenId(open ? null : n.id)}
                >
                  <div className="ds-trace__name" role="rowheader" style={{ paddingInlineStart: 8 + n.depth * 14 }}>
                    {n.children.length ? (
                      <button type="button" tabIndex={-1} aria-label={`${shut ? "Show" : "Hide"} the steps of ${n.name}`} onClick={(e) => { e.stopPropagation(); setFolded(toggled(folded, n.id)); }}><Chevron open={!shut} /></button>
                    ) : <i className="ds-trace__gap" />}
                    {n.kind === "agent" ? <AgentMark id={n.agentId} color={who?.color} working={n.status === "running"} /> : <i className="ds-trace__kind" style={{ background: n.status === "failed" ? "var(--ds-red)" : kindColor[n.kind] }} />}
                    <span className={n.kind === "tool" ? "ds-trace__mono" : undefined} title={n.name}>{n.kind === "agent" && who ? who.name : n.name}</span>
                    {n.kind === "agent" && <span className="ds-trace__sub">{n.name}</span>}
                    {n.attempt !== undefined && n.attempt > 1 && <span className="ds-trace__sub">try {n.attempt}</span>}
                  </div>
                  <div className="ds-trace__track" role="gridcell" aria-label={`${took}, starts at ${formatClock(n.start)}${n.status === "failed" ? ", failed" : n.status === "waiting" ? ", needs you" : ""}${n.id === slowest ? ", slowest call" : ""}`}>
                    <span className="ds-trace__fill" style={{ insetInlineStart: pct(n.start), width: `max(3px, ${pct(end - n.start)})`, color: n.status === "failed" ? "var(--ds-red)" : n.status === "waiting" ? "var(--ds-orange)" : kindColor[n.kind] }} />
                    <span className="ds-trace__took" style={on ? { insetInlineEnd: `calc(100% - ${pct(end)} + 6px)` } : before ? { insetInlineEnd: `calc(100% - ${pct(n.start)} + 6px)` } : { insetInlineStart: `calc(${pct(end)} + 6px)` }}>
                      {n.id === slowest && <em>Slowest</em>}
                      {n.status === "failed" && <em data-bad>Failed</em>}
                      {n.status === "waiting" && <em data-ask>Needs you</em>}
                      {took}
                    </span>
                  </div>
                </div>
                {open && <Details node={n} onRetry={onRetry} />}
              </div>
            );
          })}
        </div>
      </div>
      {!rows.length && <p className="ds-trace__empty">{orphans.length ? "Waiting for the first step" : "No steps yet. They show up here as the run works."}</p>}
      <Announce>{live ? `Running${failed ? `, ${failed} failed` : ""}` : rows.length ? `Finished in ${formatDuration(length)}${failed ? `, ${failed} failed` : ""}` : ""}</Announce>
    </section>
  );
}

const asText = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

function Details({ node, onRetry }: { node: SpanNode; onRetry?: (id: string) => void }) {
  const sum = rollup(node);
  const none = node.input === undefined && node.output === undefined && !node.error;
  return (
    <div className="ds-trace__details" role="row">
      <div role="gridcell">
        <p className="ds-trace__facts">
          <StatusGlyph status={node.status} />
          {node.name}
          <span>{[node.model, node.kind === "agent" && plural(sum.spans - 1, "step"), sum.tokens > 0 && `${formatCount(sum.tokens)} tokens`, sum.cost > 0 && formatCost(sum.cost)].filter(Boolean).join(", ")}</span>
          {node.status === "failed" && onRetry && <Button size="sm" variant="secondary" onClick={() => onRetry(node.id)}>Retry</Button>}
        </p>
        {node.error && <p className="ds-trace__error">{node.error}</p>}
        {node.input !== undefined && <CodeBlock language="json" filename="Input" code={asText(node.input)} />}
        {node.output !== undefined && <CodeBlock language={typeof node.output === "string" ? "text" : "json"} filename="Output" code={asText(node.output)} />}
        {none && <p className="ds-trace__none">Nothing was recorded for this step.</p>}
      </div>
    </div>
  );
}

const css = `
.ds-trace { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-trace__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 12px 16px; }
.ds-trace h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-trace dl { display: flex; gap: 16px; margin: 0; margin-inline-start: auto; }
.ds-trace dl > div { display: flex; gap: 5px; }
.ds-trace dt { color: var(--ds-muted); }
.ds-trace dd { margin: 0; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-trace__table { --name: minmax(150px, 34%); }
.ds-trace__row { position: relative; display: grid; grid-template-columns: var(--name) 1fr; align-items: center; height: 28px; cursor: pointer; outline: none; }
/* Labels carry the row's own color, so the grid and the now line stop behind them */
.ds-trace__row { --row: var(--ds-surface); }
.ds-trace__row:hover, .ds-trace__row[data-open] { --row: color-mix(in srgb, var(--ds-ink) 4%, var(--ds-surface)); background: var(--row); }
.ds-trace__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-sm); }
.ds-trace__head { cursor: default; height: 24px; font-size: 11px; line-height: 16px; color: var(--ds-muted); border-block: 0.5px solid var(--ds-border); background: none !important; }
.ds-trace__head > :first-child { padding-inline-start: 16px; }
.ds-trace__track { position: relative; height: 100%; margin-inline-end: 16px; }
.ds-trace__tick { position: absolute; top: 4px; transform: translateX(-50%); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-trace__tick:first-child { transform: none; }
.ds-trace__body { position: relative; padding-block: 4px; }
.ds-trace__grid { position: absolute; inset-block: 0; inset-inline: calc(max(150px, 34%)) 16px; pointer-events: none; }
.ds-trace__grid i, .ds-trace__grid b { position: absolute; inset-block: 0; width: 1px; background: var(--ds-grid-line); }
.ds-trace__grid b { background: color-mix(in srgb, var(--ds-accent) 60%, transparent); }
.ds-trace__name { display: flex; align-items: center; gap: 6px; min-width: 0; padding-inline-end: 12px; }
.ds-trace__name > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-trace__name > span:first-of-type { flex: 0 1 auto; min-width: 24px; }
.ds-trace__mono { font: 400 12px/20px var(--ds-font-mono); }
.ds-trace__sub { flex: 1 1 0; min-width: 0; color: var(--ds-muted); font-size: 12px; }
.ds-trace__name button { all: unset; display: grid; place-items: center; width: 16px; height: 20px; color: var(--ds-muted); cursor: pointer; border-radius: 4px; }
.ds-trace__name button:hover { color: var(--ds-ink); background: var(--ds-subtle-strong); }
.ds-trace__gap { flex: none; width: 16px; }
.ds-trace__kind { flex: none; width: 8px; height: 8px; margin: 4px; border-radius: 2.5px; }
.ds-trace__fill { position: absolute; top: 8px; height: 12px; border-radius: 3.5px; background: color-mix(in srgb, currentColor 34%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 60%, transparent); }
[data-kind="agent"] > * > .ds-trace__fill { top: 11px; height: 6px; background: color-mix(in srgb, currentColor 26%, var(--ds-surface)); }
[data-status="running"] > * > .ds-trace__fill, [data-status="waiting"] > * > .ds-trace__fill { border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-trace__took { position: absolute; top: 6px; display: flex; gap: 6px; margin-inline: -3px; padding-inline: 3px; background: var(--row); font-size: 11px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-trace__took em { font-style: normal; color: var(--ds-ink); }
.ds-trace__took em[data-bad] { color: var(--ds-danger); }
.ds-trace__took em[data-ask] { color: var(--ds-warning); }
.ds-trace__details > div { position: relative; display: grid; gap: 8px; padding: 8px 16px 12px 32px; background: var(--ds-surface); border-block: 0.5px solid var(--ds-border); }
.ds-trace__details p { margin: 0; }
.ds-trace__facts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-weight: 500; }
.ds-trace__facts > span { font-weight: 400; color: var(--ds-muted); }
.ds-trace__facts > button { margin-inline-start: auto; }
.ds-trace__error { padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); font: 400 12px/18px var(--ds-font-mono); overflow-wrap: anywhere; }
.ds-trace__none, .ds-trace__empty { color: var(--ds-muted); }
.ds-trace__empty { margin: 0; padding: 24px 16px; text-align: center; }
/* Narrow: names on their own line above the bar instead of a squeezed column */
@container (max-width: 520px) {
  .ds-trace__row { grid-template-columns: 1fr; height: auto; padding-block: 4px 2px; }
  /* Here the names sit on top of the timeline too, so they stop the lines as well */
  .ds-trace__name > span { background: var(--row); }
  .ds-trace__row > .ds-trace__track { height: 20px; margin-inline: 16px; }
  .ds-trace__row .ds-trace__fill { top: 4px; }
  [data-kind="agent"] > * > .ds-trace__fill { top: 7px; }
  .ds-trace__took { top: 2px; }
  .ds-trace__head { height: 24px; padding: 0; }
  .ds-trace__head > :first-child { position: absolute; clip-path: inset(50%); }
  .ds-trace__grid { inset-inline: 16px; }
}
`;
