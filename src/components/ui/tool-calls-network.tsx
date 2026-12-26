"use client";

import { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, axisSpan, ChartError, cx, findMatch, formatNumber, formatClock, formatCost, formatCount, formatDuration, Hidden, inWords, isLive, kindColor, linear, Marked, plural, runLength, spanEnd, StatusTag, Style, timeTicks, useAction, useControllable, useFollow, useNow, useRoving, useSize, TABLE_ROW, TABLE_ROW_TALL, TABLE_HEAD, nextSort, useSteadyOrder, useRowWindow, useLanding, isNarrow, RowGap, SortHead, TableStyle, Payload, type Run, type RunStatus, type Span, type Sort, type HeadCell } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Tool Calls Network – every model and tool call of a run as a row, like the network panel of a browser.
 * Built for this kit from specs/components/tool-calls-network.md. The first of the "Tables" family: what the next
 * tables share is at the end of this file, under "Shared by the tables".
 *
 * Three things change at once: calls arrive, somebody sorts and filters, and one call is open. They are kept apart.
 * The order is made when somebody asks for it and not again by itself, filters only hide, and the open call is known
 * by its id, so nothing of that closes it or swaps it for another one. Only the rows in sight are drawn.
 */

export type CallAttempt = { start: number; end?: number; code?: string | number; error?: string; output?: unknown };
export type NetworkCall = Span & {
  /** Ms from `start`: in line, then until the first token or byte. The rest is the work itself */
  phases?: { queued?: number; waiting?: number };
  /** What the server answered with: 200, 429, "timeout" */
  code?: string | number;
  /** Tries before this one, oldest first. Times are ms from the start of the run, like the call's own */
  retries?: CallAttempt[];
};
export type CallView = "all" | "llm" | "tool" | "failed" | "retried";

export type ToolCallsNetworkProps = {
  /** Model and tool calls become rows. Agents and people's steps are left out */
  run: Pick<Run, "agents" | "startedAt"> & { spans: NetworkCall[] };
  /** Ms since the run started. Without it the component keeps its own clock while something runs */
  now?: number;
  /** The call whose details are open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Retry in the details of a failed call. Return a promise and the button waits for it */
  onRetry?: (spanId: string) => void | Promise<unknown>;
  /** Rows before the list scrolls. The height stays the same from then on */
  visibleRows?: number;
  title?: string;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  /** "Try again" next to `error` */
  onReload?: () => void;
  className?: string;
};

const VIEWS: Record<CallView, { label: string; has: (c: NetworkCall) => boolean }> = {
  all: { label: "All", has: () => true },
  llm: { label: "Model", has: (c) => c.kind === "llm" },
  tool: { label: "Tools", has: (c) => c.kind === "tool" },
  failed: { label: "Failed", has: (c) => c.status === "failed" },
  retried: { label: "Retried", has: (c) => triesOf(c) > 1 },
};
const RANK: Record<RunStatus, number> = { waiting: 0, failed: 1, running: 2, paused: 3, queued: 4, done: 5, stopped: 6, skipped: 7 };
const triesOf = (c: NetworkCall) => Math.max(c.attempt ?? 1, (c.retries?.length ?? 0) + 1);
const tokensOf = (c: NetworkCall) => (c.tokensIn === undefined && c.tokensOut === undefined ? null : (c.tokensIn ?? 0) + (c.tokensOut ?? 0) || null);

export type CallPhase = { id: "queued" | "waiting" | "working"; from: number; to: number };
export const PHASE: Record<CallPhase["id"], string> = { queued: "In line", waiting: "Waiting for an answer", working: "Working" };

/** A call cut into its phases, in ms of the run. They fill it without gaps and never reach past its end */
export function callPhases(call: Pick<NetworkCall, "start" | "end" | "status" | "phases">, now: number): CallPhase[] {
  const end = spanEnd(call, now);
  if (call.status === "queued") return end > call.start ? [{ id: "queued", from: call.start, to: end }] : [];
  const length = (n: number | undefined) => (typeof n === "number" && n > 0 ? n : 0);
  const line = Math.min(end, call.start + length(call.phases?.queued));
  const first = Math.min(end, line + length(call.phases?.waiting));
  const all: CallPhase[] = [{ id: "queued", from: call.start, to: line }, { id: "waiting", from: line, to: first }, { id: "working", from: first, to: end }];
  return all.filter((p, i) => p.to > p.from || (i === 2 && first === call.start));
}

export function ToolCallsNetwork({ run, now: nowProp, openId: openProp, defaultOpenId = null, onOpenChange, onRetry, visibleRows = 12, title = "Calls", loading, error, onReload, className }: ToolCallsNetworkProps) {
  const uid = useId();
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [view, setView] = useState<CallView>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [atId, setAtId] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Sizes are shares. Beside a list that already has all of the width, 92 comes out as the same 48% as in the first render
  const begun = useRef(false);
  useEffect(() => void (begun.current = true), []);
  const track = useRef<HTMLTableCellElement>(null);
  const nowhere = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const narrow = isNarrow(width);
  const { width: room } = useSize(track);

  // In the order they started. The sort is stable, so two that start together stay as they came in
  const calls = useMemo(() => run.spans.filter((s) => s.kind === "llm" || s.kind === "tool").sort((a, b) => a.start - b.start), [run.spans]);
  const live = calls.some((c) => isLive(c.status) || c.status === "queued");
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const now = nowProp ?? wall - run.startedAt;
  const clock = useRef(now);
  clock.current = now;
  const who = (id: string) => run.agents.find((a) => a.id === id);
  const agentNames = useMemo(() => new Map(run.agents.map((a) => [a.id, a.name])), [run.agents]);

  const order = useSteadyOrder(calls, sort, (c, id) => {
    if (id === "status") return RANK[c.status];
    if (id === "agent") return agentNames.get(c.agentId) ?? null;
    if (id === "tokens") return tokensOf(c);
    if (id === "time") return c.status === "queued" ? null : spanEnd(c, clock.current) - c.start;
    if (id === "start") return c.start;
    return c.name;
  });
  const asked = useDeferredValue(query.trim());
  const shown = useMemo(
    () => order.rows.filter((c) => VIEWS[view].has(c) && asked.split(/\s+/).every((w) => !w || findMatch(`${c.name} ${detailOf(c) ?? ""} ${agentNames.get(c.agentId) ?? ""} ${c.code ?? ""}`, w))),
    [order.rows, view, asked, agentNames],
  );
  const open = calls.find((c) => c.id === openId) ?? null;
  const at = Math.max(0, shown.findIndex((c) => c.id === (atId ?? openId)));
  const height = narrow ? TABLE_ROW_TALL : TABLE_ROW;
  const list = useRowWindow(box, shown.length, height, [at]);
  const land = useLanding(() => box.current?.querySelector<HTMLElement>(`[data-index="${at}"] button`));
  const plain = !sort && view === "all" && !asked;
  // New calls come in at the end. It is followed only while the list is in that order
  const { unseen, jump } = useFollow(live && plain ? box : nowhere, shown.length);

  const length = runLength(calls, now);
  const span = live ? axisSpan(length) : Math.max(1, length * 1.02);
  const scale = linear([0, span], [0, 100]);
  const pct = (ms: number) => `${scale(ms)}%`;
  const ticks = timeTicks(span, room || 200, 52);
  const phased = calls.some((c) => c.phases?.queued || c.phases?.waiting);
  const failed = calls.filter(VIEWS.failed.has).length;
  const retried = calls.some(VIEWS.retried.has);
  const tokens = calls.reduce((n, c) => n + (tokensOf(c) ?? 0), 0);
  const first = loading && !calls.length;

  function go(i: number) {
    const call = shown[Math.min(shown.length - 1, Math.max(0, i))];
    if (!call) return;
    setAtId(call.id);
    list.show(shown.indexOf(call));
    land();
    // The details follow the arrows, as long as they don't cover the list
    if (open && !narrow) setOpenId(call.id);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: shown.length - 1, PageDown: at + list.page, PageUp: at - list.page };
    if (to[e.key] === undefined) return;
    e.preventDefault();
    go(to[e.key]);
  }
  function shut() {
    if (open) setAtId(open.id);
    setOpenId(null);
    // Its row may be filtered out. Then the focus goes to the one that has the tab stop now
    land();
  }

  // With the details beside it the list keeps what tells the calls apart. Below 700px the agent goes, the search still finds it
  const has: Record<string, boolean> = { agent: !open && !narrow && run.agents.length > 1 && !(width > 0 && width < 700), tokens: !open && !narrow, start: !open || narrow };
  const heads: HeadCell[] = [{ id: "name", title: "Name" }, { id: "status", title: "Status" }, { id: "agent", title: "Agent" }, { id: "tokens", title: "Tokens", numeric: true }, { id: "time", title: "Time", numeric: true }, { id: "start", title: "Start" }].filter((h) => has[h.id] ?? true);
  // "Start" is the order they are in anyway, so it brings that back
  const onSort = (id: string, numeric?: boolean) => setSort(id === "start" ? (sort ? null : { id, down: true }) : nextSort(sort, id, numeric));
  const keys = useRoving(heads.length, { orientation: "horizontal" });
  // Whole rows, also when they are higher
  const px = Math.max(1, Math.floor((Math.min(visibleRows, calls.length || (first ? 4 : 3)) * TABLE_ROW) / height)) * height;

  return (
    <section
      ref={root} className={cx("ds-net", className)} aria-labelledby={uid} aria-busy={loading || undefined}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open || e.defaultPrevented) return; e.preventDefault(); shut(); }}
    >
      <Style name="tool-calls-network">{css}</Style>
      <TableStyle />
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {live && <Badge tone="info" live>Live</Badge>}
        {calls.length > 1 && <TextField size="sm" type="search" aria-label={`Search in ${title}`} placeholder="Search" clearable prefix={<Glass />} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setQuery(""); } }} />}
      </header>
      {calls.length > 1 && (
        <div className="ds-net__views">
          <SegmentedControl<CallView> size="sm" aria-label="Show" value={view} onChange={setView} options={(Object.keys(VIEWS) as CallView[]).filter((v) => (v !== "retried" || retried || view === v) && (v !== "failed" || failed || view === v)).map((v) => ({ value: v, label: VIEWS[v].label }))} />
        </div>
      )}
      <ChartError text={error} onRetry={onReload} />
      <div className="ds-net__body" hidden={!!error && !calls.length && !loading} style={{ height: TABLE_HEAD + (open ? Math.max(px, 11 * TABLE_ROW) : px) }}>
        <ResizablePanelGroup>
          <ResizablePanel defaultSize={52} minSize={34} style={{ overflow: "hidden" }} inert={!!open && narrow}>
            <div className="ds-table" data-narrow={narrow || undefined} data-brief={(open && !narrow) || undefined} data-agents={has.agent || undefined} ref={box} onScroll={list.onScroll}>
              <div className="ds-table__in">
                {shown.length > 0 && has.start && !narrow && (
                  <div className="ds-net__grid" aria-hidden="true">
                    <div>{ticks.slice(1).map((t) => <i key={t} style={{ insetInlineStart: pct(t) }} />)}{live && <b style={{ insetInlineStart: pct(Math.min(now, span)) }} />}</div>
                  </div>
                )}
                {(calls.length > 0 || first) && <table role="table" aria-labelledby={uid} aria-rowcount={shown.length + 1}>
                  <thead role="rowgroup">
                    <tr role="row" aria-rowindex={1}>
                      {heads.map((h, i) => (
                        <SortHead key={h.id} {...h} sort={h.id === "start" && !sort ? { id: "start", down: false } : sort} onSort={onSort} keys={keys.item(i)} data-col={h.id} ref={h.id === "start" ? track : undefined}>
                          {h.id === "start" && !narrow && ticks.slice(1).map((t) => <span key={t} className="ds-net__tick" aria-hidden="true" data-last={t > span * 0.9 || undefined} style={{ insetInlineStart: pct(t) }}>{span < 5000 ? formatDuration(t) : formatClock(t)}</span>)}
                        </SortHead>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup" onKeyDown={onKeyDown}>
                    {list.slots.map((slot) => {
                      if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * height} />;
                      const c = shown[slot];
                      const agent = who(c.agentId);
                      const bad = c.status === "failed";
                      const sub = detailOf(c);
                      const tries = triesOf(c);
                      return (
                        <tr key={c.id} role="row" aria-rowindex={slot + 2} data-index={slot} data-on={c.id === openId || undefined}>
                          <th role="rowheader" scope="row" data-col="name">
                            <i className="ds-net__kind" style={{ background: bad ? "var(--ds-red)" : kindColor[c.kind] }} />
                            <button type="button" className="ds-table__open" tabIndex={slot === at ? 0 : -1} aria-expanded={c.id === openId} title={[c.name, sub].filter(Boolean).join("\n")} onFocus={() => setAtId(c.id)} onClick={() => setOpenId(c.id === openId ? null : c.id)}>
                              <Hidden>{c.kind === "llm" ? "Model call " : "Tool "}</Hidden>
                              <span data-name="" data-tool={c.kind === "tool" || undefined}><Marked text={c.name} query={asked} /></span>
                              {tries > 1 && <em data-try="">try {tries}</em>}
                              {sub && <em><Marked text={sub} query={asked} /></em>}
                            </button>
                          </th>
                          <td role="cell" data-col="status">{c.status === "done" ? <span className="ds-table__quiet">Done</span> : <StatusTag status={c.status} label={bad && c.code !== undefined ? `Failed ${c.code}` : undefined} />}</td>
                          {has.agent && <td role="cell" data-col="agent"><AgentMark id={c.agentId} color={agent?.color} /><span title={agent?.name}>{agent?.name ?? "Unknown"}</span></td>}
                          {has.tokens && <td role="cell" data-col="tokens" data-numeric="">{tokensOf(c) === null ? <span className="ds-table__quiet">–</span> : formatCount(tokensOf(c)!)}</td>}
                          <td role="cell" data-col="time" data-numeric="">{c.status === "queued" ? <span className="ds-table__quiet">–</span> : formatDuration(spanEnd(c, now) - c.start, c.end === undefined)}</td>
                          {has.start && <td role="cell" data-col="start">
                            <Hidden>{formatClock(c.start)}</Hidden>
                            {c.retries?.map((r, i) => <i key={i} className="ds-net__bar" data-phase="again" style={{ insetInlineStart: pct(r.start), width: `max(2px, ${pct((r.end ?? c.start) - r.start)})` }} />)}
                            {callPhases(c, now).map((p) => <i key={p.id} className="ds-net__bar" data-phase={p.id} data-live={(p.id === "working" && c.end === undefined) || undefined} style={{ insetInlineStart: pct(p.from), width: `max(${p.id === "working" ? 3 : 1}px, ${pct(p.to - p.from)})`, color: bad ? "var(--ds-red)" : kindColor[c.kind] }} />)}
                          </td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>}
                {first && <div className="ds-table__wait">{[62, 48, 70, 40, 56].map((w) => <Skeleton key={w} line={TABLE_ROW} width={`${w}%`} height={10} />)}</div>}
                {!shown.length && !first && !(error && !calls.length) && (
                  <p className="ds-table__empty">
                    {!calls.length ? "No calls yet. They show up here as the run works." : asked ? `Nothing matches “${asked}”${view === "all" ? "" : ` in ${VIEWS[view].label}`}.` : view === "failed" ? "No call has failed." : `No calls in ${VIEWS[view].label}.`}
                  </p>
                )}
              </div>
            </div>
          </ResizablePanel>
          {open && !narrow && <ResizableHandle aria-label="Width of the details" />}
          {open && !narrow && <ResizablePanel defaultSize={begun.current ? 92 : 48} minSize={30}><Details call={open} now={now} agent={who(open.agentId)?.name} away={!shown.includes(open)} onClose={shut} onRetry={onRetry} /></ResizablePanel>}
        </ResizablePanelGroup>
        {open && narrow && <div className="ds-net__over"><Details call={open} now={now} agent={who(open.agentId)?.name} away={!shown.includes(open)} onClose={shut} onRetry={onRetry} covers /></div>}
        {unseen > 0 && !(open && narrow) && <Button size="sm" variant="secondary" className="ds-net__new" onClick={jump}>Show {unseen} new</Button>}
      </div>
      {calls.length > 0 && (
        <footer className="ds-table__foot">
          <p>{plain ? plural(calls.length, "call") : `${formatNumber(shown.length)} of ${plural(calls.length, "call")}`}{failed > 0 && <span data-bad="">{failed} failed</span>}{tokens > 0 && <span>{formatCount(tokens)} tokens</span>}<span>{formatDuration(length, live)}</span></p>
          {order.stale ? <Button size="sm" variant="ghost" onClick={order.again}>Sort again</Button> : phased && !open && <ul aria-hidden="true">{(["queued", "waiting", "working"] as const).map((p) => <li key={p}><i className="ds-net__bar" data-phase={p} />{p === "waiting" ? "Waiting" : PHASE[p]}</li>)}</ul>}
        </footer>
      )}
      <Announce>{!calls.length ? "" : plain ? `${live ? "Running" : `Finished, ${plural(calls.length, "call")}`}${failed ? `, ${failed} failed` : ""}` : `${plural(shown.length, "call")} shown`}</Announce>
    </section>
  );
}

/** What it was for: said by the caller, or the model, or what the tool was called with */
const detailOf = (c: NetworkCall) => c.detail ?? (c.kind === "llm" ? c.model : inWords(c.input));

const Glass = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" aria-hidden="true"><circle cx="6" cy="6" r="4" /><path d="m9 9 3 3" /></svg>;
const Cross = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true"><path d="m3.5 3.5 7 7M10.5 3.5l-7 7" /></svg>;

function Details({ call: c, now, agent, away, covers, onClose, onRetry }: { call: NetworkCall; now: number; agent?: string; away: boolean; covers?: boolean; onClose: () => void; onRetry?: (id: string) => void | Promise<unknown> }) {
  const [tab, setTab] = useState<"request" | "response" | "retries">("request");
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useId();
  const { busy, error, run } = useAction(root, heading);
  // It lies over the list then, and the row that had the focus can't be reached any more
  useLayoutEffect(() => { if (covers && document.activeElement?.closest(".ds-net")?.contains(root.current)) heading.current?.focus(); }, [covers]);
  const phases = callPhases(c, now);
  const tries = c.retries ?? [];
  const now_ = tab === "retries" && !tries.length ? "request" : tab;
  const facts: [string, string | undefined][] = [
    ["Agent", agent], ["Model", c.model], ["Started", formatClock(c.start)], ["Took", c.end === undefined ? undefined : formatDuration(c.end - c.start)], ["Code", c.code === undefined ? undefined : String(c.code)],
    ["Tokens in", c.tokensIn ? formatCount(c.tokensIn) : undefined], ["Tokens out", c.tokensOut ? formatCount(c.tokensOut) : undefined], ["Cost", c.cost ? formatCost(c.cost) : undefined],
  ];
  return (
    <div className="ds-net__details" ref={root} role="group" aria-label={`Details of ${c.name}`}>
      <div className="ds-net__top">
        <h4 ref={heading} tabIndex={-1} title={c.name}>{c.name}</h4>
        {c.status !== "done" && <StatusTag status={c.status} />}
        <div>
          {c.status === "failed" && onRetry && <Button size="sm" variant="secondary" loading={busy === c.id} onClick={() => run(c.id, () => onRetry(c.id))}>Retry</Button>}
          <IconButton size="sm" icon={<Cross />} label="Close details" onClick={onClose} />
        </div>
      </div>
      {away && <p className="ds-net__note">Not in the list while it is filtered.</p>}
      {c.detail && <p className="ds-net__note">{c.detail}</p>}
      {c.error && <p className="ds-net__error">{c.error}</p>}
      {error?.action === c.id && <p className="ds-net__note" data-bad="" role="alert">{error.text}</p>}
      <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {phases.length > 1 && <dl className="ds-net__phases">{phases.map((p) => <div key={p.id}><dt><i className="ds-net__bar" data-phase={p.id} style={{ color: c.status === "failed" ? "var(--ds-red)" : kindColor[c.kind] }} />{PHASE[p.id]}</dt><dd>{formatDuration(p.to - p.from, c.end === undefined && p === phases[phases.length - 1])}</dd></div>)}</dl>}
      <SegmentedControl kind="tabs" size="sm" aria-label="Parts of the call" value={now_} onChange={setTab} options={[{ value: "request", label: "Request", controls: panel }, { value: "response", label: "Response", controls: panel }, ...(tries.length ? [{ value: "retries" as const, label: "Retries", controls: panel }] : [])]} />
      <div id={panel} role="tabpanel" aria-label={now_ === "request" ? "Request" : now_ === "response" ? "Response" : "Retries"} key={`${c.id}${now_}`}>
        {now_ === "request" && (c.input === undefined ? <p className="ds-net__note">The request was not recorded.</p> : <Payload name="Request" value={c.input} />)}
        {now_ === "response" && (c.output !== undefined ? <Payload name="Response" value={c.output} /> : <p className="ds-net__note">{c.status === "failed" ? "It failed before there was an answer." : c.end === undefined ? "No answer yet. It shows up here when the call is done." : "The response was not recorded."}</p>)}
        {now_ === "retries" && <ol>{tries.map((t, i) => <li key={i}><p><span>Try {i + 1}</span>{[t.code, t.end !== undefined && formatDuration(t.end - t.start)].filter(Boolean).join(", ")}</p><Payload name={`Try ${i + 1}`} value={{ start: t.start, end: t.end, code: t.code, error: t.error, output: t.output }} /></li>)}</ol>}
      </div>
    </div>
  );
}

const css = `
.ds-net { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: clip; }
.ds-net p { margin: 0; }
.ds-net header { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 10px 12px 6px 16px; }
.ds-net h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-net header > :not(h3) { flex: none; }
.ds-net header > .ui-tfc { width: 200px; margin-inline-start: auto; }
.ds-net__views { padding: 0 12px 10px; overflow-x: auto; scrollbar-width: none; }
.ds-net > .ds-cherr { margin: 0 12px 12px; }
.ds-net > .ds-cherr + .ds-net__body { margin-top: 0; }
.ds-net__body { position: relative; border-top: 0.5px solid var(--ds-border); }
.ds-net__over { position: absolute; z-index: 4; inset: 0; overflow: auto; background: var(--ds-surface); }
.ds-net__new.ds-net__new { position: absolute; z-index: 3; bottom: 10px; inset-inline: 0; width: fit-content; margin-inline: auto; }

/* The columns, the same for the head, every row and the lines behind them */
.ds-net .ds-table { --cols: minmax(0, 1.35fr) 88px 76px 68px minmax(0, 1fr) 12px; }
.ds-net .ds-table[data-agents] { --cols: minmax(0, 1.35fr) 88px 96px 76px 68px minmax(0, 1fr) 12px; }
.ds-net .ds-table[data-brief] { --cols: minmax(0, 1fr) 92px 68px; }
.ds-net [data-agents] [data-col="time"] { padding-inline-end: 12px; }
.ds-net [data-col="start"] { position: relative; padding: 0; overflow: visible; }
.ds-net [data-col="agent"] { gap: 6px; }
.ds-net [data-col="agent"] span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-net [data-col="name"] { gap: 6px; }
.ds-net__kind { flex: none; width: 8px; height: 8px; margin-inline: 0 4px; border-radius: 2.5px; }
.ds-net [data-tool] { font: 400 12px/20px var(--ds-font-mono); }
/* The name keeps its room. What it was called with gives way first */
.ds-net .ds-table__open > [data-name] { flex: none; max-width: 100%; }
.ds-net .ds-table__open > em { flex: 0 1 auto; }
.ds-net .ds-table__open > em[data-try] { flex: none; }

.ds-net__grid { position: absolute; z-index: 0; inset: 28px 0 0; display: grid; grid-template-columns: var(--cols); pointer-events: none; }
.ds-net__grid > div { position: relative; grid-column: -3; }
.ds-net__grid :is(i, b) { position: absolute; inset-block: 0; width: 1px; background: var(--ds-grid-line); }
.ds-net__grid b { background: color-mix(in srgb, var(--ds-accent) 60%, transparent); }
.ds-net__tick { position: absolute; top: 50%; transform: translate(-50%, -50%); font-weight: 400; font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.ds-net__tick[data-last] { transform: translate(-100%, -50%); }
.ds-net__tick:dir(rtl) { transform: translate(50%, -50%); }
.ds-net__tick[data-last]:dir(rtl) { transform: translate(100%, -50%); }

/* In line is a thin line, waiting a pale bar, working a full one: the shape says it, not only the color */
.ds-net__bar { position: absolute; top: 10px; box-sizing: border-box; height: 12px; background: color-mix(in srgb, currentColor 40%, var(--ds-surface)); box-shadow: inset 0 0 0 0.5px color-mix(in srgb, currentColor 65%, transparent); border-radius: 3px; }
.ds-net__bar[data-phase="queued"] { top: 15px; height: 2px; border-radius: 1px; background: var(--ds-muted); box-shadow: none; }
.ds-net__bar[data-phase="waiting"] { background: color-mix(in srgb, currentColor 12%, var(--ds-surface)); }
.ds-net__bar[data-phase="waiting"]:has(+ .ds-net__bar) { border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-net__bar[data-phase="waiting"] + .ds-net__bar { border-start-start-radius: 0; border-end-start-radius: 0; }
.ds-net__bar[data-phase="again"] { top: 13px; height: 6px; color: var(--ds-red); border-radius: 2px; }
.ds-net__bar[data-live] { border-start-end-radius: 0; border-end-end-radius: 0; }

.ds-net footer p { display: flex; gap: 12px; white-space: nowrap; }
.ds-net footer ul { display: flex; gap: 12px; margin: 0; padding: 0; list-style: none; }
.ds-net footer li { display: flex; align-items: center; gap: 6px; color: var(--ds-muted); }
.ds-net [data-bad] { color: var(--ds-danger); }
.ds-net :is(footer, .ds-net__phases) .ds-net__bar { position: static; flex: none; width: 14px; height: 10px; border-radius: 3px; }
.ds-net :is(footer, .ds-net__phases) .ds-net__bar[data-phase="queued"] { height: 2px; }

.ds-net__details { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px; min-height: 100%; box-sizing: border-box; padding: 0 16px 16px; }
.ds-net__top { position: sticky; z-index: 2; top: 0; display: flex; align-items: center; gap: 8px; height: 40px; margin-inline: -16px; padding-inline: 16px 8px; background: var(--ds-surface); }
.ds-net h4 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-net h4:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-net__top > :not(h4) { flex: none; }
.ds-net__top > div { display: flex; align-items: center; gap: 4px; margin-inline-start: auto; }
.ds-net__note { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-net__error { padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); font: 400 12px/20px var(--ds-font-mono); overflow-wrap: anywhere; }
.ds-net dl { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0; font-size: 12px; line-height: 16px; }
.ds-net dl > div { display: flex; gap: 6px; }
.ds-net dt { display: flex; align-items: center; gap: 6px; color: var(--ds-muted); }
.ds-net dd { margin: 0; font-variant-numeric: tabular-nums; }
.ds-net [role="tabpanel"], .ds-net [role="tabpanel"] ol, .ds-net [role="tabpanel"] li { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 8px; margin: 0; padding: 0; list-style: none; }
.ds-net [role="tabpanel"] :is(ol, li, .ui-codec) { width: 100%; }
.ds-net [role="tabpanel"] li > p { display: flex; gap: 8px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-net [role="tabpanel"] li > p span { color: var(--ds-ink); }

@container (max-width: 700px) {
  .ds-net footer ul { display: none; }
}
@container (max-width: 560px) {
  .ds-net header { flex-wrap: wrap; }
  .ds-net header > .ui-tfc { flex: 1 0 100%; margin-bottom: 4px; }
}
/* Two lines: name and state, then the bar and how long it took */
.ds-net .ds-table[data-narrow] { --cols: minmax(0, 1fr) 84px; }
.ds-net [data-narrow] tbody tr[data-index] { grid-template-areas: "name status" "start time"; }
.ds-net [data-narrow] tbody [data-col="name"] { grid-area: name; }
.ds-net [data-narrow] tbody [data-col="status"] { grid-area: status; justify-content: flex-end; }
.ds-net [data-narrow] tbody [data-col="start"] { grid-area: start; align-self: stretch; }
.ds-net [data-narrow] tbody [data-col="time"] { grid-area: time; }
.ds-net [data-narrow] [data-col="start"] .ds-net__bar { top: 3px; height: 10px; }
.ds-net [data-narrow] [data-col="start"] .ds-net__bar[data-phase="queued"] { top: 7px; height: 2px; }
.ds-net [data-narrow] [data-col="start"] .ds-net__bar[data-phase="again"] { top: 5px; height: 6px; }
`;
