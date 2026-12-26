"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AgentMark, Announce, areaPath, cx, Fold, formatAgo, Hidden, linear, smoothPath, STATUS, StatusGlyph, StatusTag, Style, useAction, useControllable, useNow, useSize, clockAxis, formatRough, type Point, type Run } from "@/kernel";
import type { InboxAction, InboxTask } from "./agent-inbox";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Recap – what the agents did while you were gone: a curve of the hours, then what needs you, failed and is done.
 * Built for this kit from specs/components/agent-recap.md. It takes the inbox's tasks, so an inbox beside it agrees.
 *
 * The hard part is volume. Three lanes of the same height show a few cards each and turn pages in place, so forty
 * finished tasks take no more room than two and never push away what needs you. A card stays in the lane it came in
 * with, whatever happens to it: an answered one says so and offers Undo on the very button that was pressed.
 */

export type RecapTask = InboxTask & {
  /** When it happened, epoch ms. Otherwise when it ended, or when it started */
  at?: number;
  /** What the main button does: "Send 3 emails". Otherwise Approve or Retry */
  action?: string;
  /** The same once it is done: "Sent" */
  did?: string;
};
export type RecapLane = "waiting" | "failed" | "done";

export type AgentRecapProps = {
  /** All tasks. The card picks what waits and what ended since then. For runs use `runs.map(taskFromRun)`, for one run `tasksOf(run)` */
  tasks: RecapTask[];
  /** When the person last looked, and when they came back. Epoch ms. Without `until` it goes on up to now */
  since: number;
  until?: number;
  /** The answer to a task that waits. Return a promise and the card waits for it; if it rejects, the card says why */
  onApprove?: (task: RecapTask) => void | Promise<unknown>;
  onRetry?: (task: RecapTask) => void | Promise<unknown>;
  /** Takes the answer back. With it, a card offers Undo after it was acted on */
  onUndo?: (task: RecapTask, action: InboxAction) => void | Promise<unknown>;
  onOpen?: (task: RecapTask) => void;
  /** The moment under the pointer, epoch ms. Share it with another chart over the same hours */
  cursor?: number | null;
  defaultCursor?: number | null;
  onCursorChange?: (at: number | null) => void;
  /** Cards a lane has room for. More are a page away */
  limit?: number;
  /** false leaves only the curve, for a page that lists the tasks elsewhere */
  lanes?: boolean;
  /** Epoch ms. Without it the card keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const LANES: { id: RecapLane; empty: string }[] = [
  { id: "waiting", empty: "Nothing needs you." },
  { id: "failed", empty: "Nothing failed." },
  { id: "done", empty: "Nothing finished." },
];
const DID: Record<InboxAction, string> = { approve: "Approved", reject: "Rejected", retry: "Started again" };
/** Room left and right of the curve. A chart that shares its hours has to leave the same */
export const RECAP_INSET = 16;
const HEIGHT = 56;

export const happenedAt = (t: RecapTask) => t.at ?? t.endedAt ?? t.startedAt;

/** What waits, however old it is, and what ended in between. What gives no time isn't claimed for these hours */
export function recapLanes(tasks: RecapTask[], since: number, until = Infinity): Record<RecapLane, RecapTask[]> {
  const inside = (t: RecapTask) => { const at = t.at ?? t.endedAt; return at !== undefined && at >= since && at <= until; };
  const by = (dir: 1 | -1) => (a: RecapTask, b: RecapTask) => dir * ((happenedAt(a) ?? 0) - (happenedAt(b) ?? 0));
  return {
    // Whoever has waited longest is first, as in needsYou()
    waiting: tasks.filter((t) => t.status === "waiting").sort(by(1)),
    failed: tasks.filter((t) => t.status === "failed" && inside(t)).sort(by(-1)),
    done: tasks.filter((t) => t.status === "done" && inside(t)).sort(by(-1)),
  };
}

/** One run in parts: what it asks, and what each of its agents finished or broke off */
export function tasksOf(run: Pick<Run, "startedAt" | "agents" | "spans" | "approvals">): RecapTask[] {
  const agentOf = (id: string) => run.agents.find((a) => a.id === id) ?? { id, name: id };
  return [
    ...(run.approvals ?? []).filter((a) => a.status === "pending").map((a): RecapTask => ({ id: a.id, title: a.title, detail: a.detail, agent: agentOf(a.agentId), status: "waiting", at: run.startedAt + a.at })),
    ...run.spans.filter((s) => s.kind === "agent" && s.end !== undefined && (s.status === "done" || s.status === "failed")).map((s): RecapTask => ({
      id: s.id, title: s.name, detail: typeof s.output === "string" ? s.output : s.detail, error: s.error, agent: agentOf(s.agentId), status: s.status, startedAt: run.startedAt + s.start, endedAt: run.startedAt + s.end!,
    })),
  ];
}

/** How busy it was: every event is a small hill, hills close together add up. y is 0 on the ground and 1 at the peak */
export function activity(events: number[], width: number, spread = Math.max(8, width / 44)): (x: number) => number {
  const raw = (x: number) => events.reduce((sum, e) => sum + Math.exp(-(((x - e) / spread) ** 2)), 0);
  // Two hills can meet in a peak that is neither one's own, so the highest point is looked for everywhere
  let top = 0;
  if (events.length) for (let x = 0; x <= width; x += 2) top = Math.max(top, raw(x));
  return (x) => (top ? Math.min(1, raw(x) / top) : 0);
}

export function AgentRecap({ tasks, since, until: untilProp, onApprove, onRetry, onUndo, onOpen, cursor: cursorProp, defaultCursor = null, onCursorChange, limit = 3, lanes: showLanes = true, now: nowProp, loading, title = "While you were away", className }: AgentRecapProps) {
  const uid = useId();
  const clock = useNow(nowProp === undefined, 30_000);
  const now = nowProp ?? clock;
  const until = Math.max(since + 1, untilProp ?? now);
  const [cursor, setCursor] = useControllable<number | null>(cursorProp, defaultCursor, onCursorChange);
  const [held, setHeld] = useState<string | null>(null);
  const [pages, setPages] = useState<Record<RecapLane, number>>({ waiting: 0, failed: 0, done: 0 });
  const [acted, setActed] = useState<Record<string, InboxAction>>({});
  const [inside, setInside] = useState(false);
  const root = useRef<HTMLElement>(null);

  /* ---- Who is in which lane. Settled when a task first shows up ---- */
  const place = useRef<{ since: number; lane: Map<string, RecapLane>; order: Record<RecapLane, string[]> }>({ since, lane: new Map(), order: { waiting: [], failed: [], done: [] } });
  if (place.current.since !== since) place.current = { since, lane: new Map(), order: { waiting: [], failed: [], done: [] } };
  const late = useRef(new Set<string>());
  const fresh = useMemo(() => recapLanes(tasks, since, untilProp), [tasks, since, untilProp]);
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  if (!loading) {
    const { lane, order } = place.current;
    if (!inside && late.current.size) {
      for (const { id } of LANES) order[id] = order[id].filter((x) => !late.current.has(x) || !fresh[id].some((t) => t.id === x) || !lane.delete(x));
      late.current.clear();
    }
    for (const { id } of LANES) {
      const added = fresh[id].filter((t) => !lane.has(t.id));
      if (!added.length) continue;
      for (const t of added) lane.set(t.id, id);
      // New ones join in their place, but not under a pointer. Then they wait at the end until it has left
      const rank = new Map(fresh[id].map((t, i) => [t.id, i]));
      for (const t of added) {
        const before = inside ? -1 : order[id].findIndex((x) => (rank.get(x) ?? -1) > rank.get(t.id)!);
        if (inside) late.current.add(t.id);
        order[id].splice(before < 0 ? order[id].length : before, 0, t.id);
      }
    }
  }
  const inLane = (id: RecapLane) => (loading ? [] : place.current.order[id].map((x) => byId.get(x)).filter((t): t is RecapTask => !!t));
  const all = LANES.map(({ id, empty }) => ({ id, empty, tasks: inLane(id) }));
  const total = all.reduce((n, l) => n + l.tasks.length, 0);

  // An answer counts until the task has moved on and comes back with a new question
  const moved = useRef(new Set<string>());
  for (const { id, tasks: list } of all) for (const t of list) if (acted[t.id] && t.status !== id) moved.current.add(t.id);
  const didTo = (t: RecapTask, lane: RecapLane) => (moved.current.has(t.id) && t.status === lane ? undefined : acted[t.id]);
  const left = (l: (typeof all)[number]) => l.tasks.filter((t) => t.status === l.id && !didTo(t, l.id)).length;

  const most = Math.max(1, ...all.map((l) => l.tasks.length));
  const slots = loading ? 2 : Math.min(limit, most);

  // Turning a page takes the button away on the last one. The focus goes to the new cards
  const turned = useRef<RecapLane | null>(null);
  useLayoutEffect(() => {
    if (!turned.current) return;
    const lane = root.current?.querySelector<HTMLElement>(`[data-lane="${turned.current}"]`);
    (lane?.querySelector<HTMLElement>("li button") ?? lane?.querySelector<HTMLElement>("h4"))?.focus();
    turned.current = null;
  });
  const turn = (lane: RecapLane, page: number) => {
    turned.current = lane;
    setPages((p) => ({ ...p, [lane]: page }));
  };

  /* ---- The curve ---- */
  const plot = useRef<HTMLDivElement>(null);
  const { width } = useSize(plot);
  const x = linear([since, until], [0, width], true);
  const events = all.flatMap((l) => l.tasks.map((t) => ({ t, lane: l.id, at: happenedAt(t) }))).filter((e): e is { t: RecapTask; lane: RecapLane; at: number } => e.at !== undefined).map((e) => ({ ...e, x: x(e.at) }));
  // The pointer renders this often; the hills are only added up when one has changed
  const hills = events.map((e) => Math.round(e.x)).join();
  const { y, line, path } = useMemo(() => {
    const busy = activity(hills ? hills.split(",").map(Number) : [], width);
    const y = (px: number) => HEIGHT - 2 - busy(px) * (HEIGHT - 10);
    const line: Point[] = width ? Array.from({ length: Math.ceil(width / 4) + 1 }, (_, i) => Math.min(width, i * 4)).map((px) => ({ x: px, y: y(px) })) : [];
    return { y, line, path: smoothPath(line) };
  }, [hills, width]);
  const axis = clockAxis(since, until, width);
  // Dots for finished work say something while they can be told apart. Many of them only bury the line
  const crowded = all[2].tasks.length > 40;
  const near = (at: number | null) => {
    if (at === null) return undefined;
    const px = x(at);
    // Of two close together, the one that asks for something
    const close = events.filter((e) => Math.abs(e.x - px) < 14);
    return close.sort((a, b) => LANES.findIndex((l) => l.id === a.lane) - LANES.findIndex((l) => l.id === b.lane) || Math.abs(a.x - px) - Math.abs(b.x - px))[0];
  };
  const lit = events.find((e) => e.t.id === held) ?? near(cursor);
  const at = lit?.x ?? (cursor === null ? null : x(cursor));
  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!width) return;
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setHeld(null);
    setCursor(Math.round(x.invert(Math.min(width, Math.max(0, px)))));
  }
  const hold = (t: RecapTask | null) => {
    setHeld(t?.id ?? null);
    setCursor((t && happenedAt(t)) ?? null);
  };

  const said = Object.entries(acted).at(-1);
  const saidTask = said && byId.get(said[0]);
  const [needs, failed, done] = all.map(left);
  const summary = [needs && `${needs} ${needs === 1 ? "needs" : "need"} you`, failed && `${failed} failed`, done && `${done} done`].filter(Boolean).join(", ") || "Nothing needs you";
  return (
    <section
      ref={root} className={cx("ds-recap", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined}
      onPointerEnter={() => setInside(true)} onPointerLeave={(e) => setInside(e.currentTarget.contains(document.activeElement))} onFocus={() => setInside(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setInside(false)}
    >
      <Style name="agent-recap">{css}</Style>
      <header><h3 id={`${uid}-t`}>{title}</h3><span>{formatRough(until - since)}</span></header>

      {/* Everything on it is in the cards as well, so it is a picture for the eye only */}
      {(total > 0 || loading) && <div className="ds-recap__chart" aria-hidden="true" ref={plot} onPointerMove={onMove} onPointerLeave={() => setCursor(null)}>
        {width > 0 && (
          <svg width={width} height={HEIGHT + 20}>
            <defs><linearGradient id={`${uid}-g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ds-slate)" stopOpacity={0.22} /><stop offset="1" stopColor="var(--ds-slate)" stopOpacity={0} /></linearGradient></defs>
            {total > 0 && <path d={areaPath(path, line[0], line[line.length - 1], HEIGHT)} fill={`url(#${uid}-g)`} />}
            <path className="ds-recap__line" d={total ? path : `M0 ${HEIGHT - 2}H${width}`} />
            {axis.ticks.map((t) => { const px = x(t); return <text key={t} x={px} y={HEIGHT + 16} textAnchor={px < 20 ? "start" : px > width - 20 ? "end" : "middle"}>{axis.label(t)}</text>; })}
            {at !== null && <path className="ds-recap__cursor" d={`M${at} 0V${HEIGHT}`} />}
            {[...events].reverse().filter((e) => !crowded || e.lane !== "done" || e === lit).map((e) => <Mark key={e.t.id} lane={e.lane} x={e.x} y={y(e.x)} lit={e === lit} />)}
          </svg>
        )}
        {at !== null && width > 0 && (
          // Moved back by as much of its own width as it is along the axis, so it never sticks out on either side
          <p className="ds-recap__tip" style={{ left: at, transform: `translateX(${-(at / width) * 100}%)` }}><span>{axis.label(lit?.at ?? cursor!, true)}</span>{lit && ` ${lit.t.title}`}</p>
        )}
      </div>}

      {showLanes && (total > 0 || loading ? (
        <div className="ds-recap__lanes" style={{ "--slots": slots, "--more": most > limit ? "28px" : "0px" } as React.CSSProperties}>
          {all.map((l) => {
            const last = Math.max(0, Math.ceil(l.tasks.length / limit) - 1);
            const page = Math.min(pages[l.id], last);
            const shown = l.tasks.slice(page * limit, (page + 1) * limit);
            const rest = l.tasks.length - (page + 1) * limit;
            const { label } = STATUS[l.id];
            return (
              <section key={l.id} className="ds-recap__lane" data-lane={l.id} aria-labelledby={`${uid}-${l.id}`}>
                <h4 id={`${uid}-${l.id}`} tabIndex={-1}><StatusGlyph status={l.id} size={14} />{label}{l.tasks.length > 0 && <span>{left(l)}</span>}</h4>
                <ul>
                  {loading && [132, 96].map((w) => <li key={w} className="ds-recap__card"><Skeleton width={16} height={16} radius={4} /><span className="ds-recap__title"><Skeleton line="20px" width={w} height={10} /></span><span className="ds-recap__sub"><Skeleton line="16px" width={w * 0.6} height={8} /></span></li>)}
                  {shown.map((t) => <Card key={t.id} task={t} lane={l.id} did={didTo(t, l.id)} now={now} lit={lit?.t.id === t.id} hold={hold} onApprove={onApprove} onRetry={onRetry} onUndo={onUndo} onOpen={onOpen} onActed={(action) => { moved.current.delete(t.id); setActed(({ [t.id]: _, ...others }) => (action ? { ...others, [t.id]: action } : others)); }} />)}
                </ul>
                {!loading && !shown.length && <p className="ds-recap__none">{l.empty}</p>}
                {(rest > 0 || page > 0) && (
                  <div className="ds-recap__more">
                    {rest > 0 && <Button size="sm" variant="ghost" aria-label={`${rest} more: ${label}`} onClick={() => turn(l.id, page + 1)}>{`${rest} more`}</Button>}
                    {page > 0 && <Button size="sm" variant="ghost" aria-label={`Back: ${label}`} onClick={() => turn(l.id, page - 1)}>Back</Button>}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : <p className="ds-recap__empty">Nothing finished, and nothing needs you.</p>)}
      {loading && <Hidden>Loading what happened</Hidden>}
      <Announce>{saidTask ? `${didWord(saidTask, said[1])}: ${saidTask.title}. ${summary}` : summary}</Announce>
    </section>
  );
}

const didWord = (t: RecapTask, action: InboxAction) => t.did ?? DID[action];

/** A round dot asks, a square on its tip failed, a small one is done */
function Mark({ lane, x, y, lit }: { lane: RecapLane; x: number; y: number; lit: boolean }) {
  const r = (lane === "done" ? 2 : 4) + (lit ? 1.5 : 0);
  if (lane === "failed") return <rect className="ds-recap__mark" data-lane={lane} x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={1} transform={`rotate(45 ${x} ${y})`} />;
  return <circle className="ds-recap__mark" data-lane={lane} cx={x} cy={y} r={r} />;
}

function Card({ task, lane, did, now, lit, hold, onApprove, onRetry, onUndo, onOpen, onActed }: { task: RecapTask; lane: RecapLane; did?: InboxAction; now: number; lit: boolean; hold: (t: RecapTask | null) => void; onActed: (action: InboxAction | null) => void } & Pick<AgentRecapProps, "onApprove" | "onRetry" | "onUndo" | "onOpen">) {
  const root = useRef<HTMLLIElement>(null);
  const name = useRef<HTMLElement>(null);
  const { busy, error, run } = useAction(root, name);
  const still = task.status === lane;
  const main = did
    ? onUndo && { label: "Undo", call: () => onUndo(task, did), next: null }
    : still && lane === "waiting" && onApprove ? { label: task.action ?? "Approve", call: () => onApprove(task), next: "approve" as const }
    : still && lane === "failed" && onRetry ? { label: task.action ?? "Retry", call: () => onRetry(task), next: "retry" as const }
    : undefined;
  const at = happenedAt(task);
  const detail = (still && lane === "failed" ? task.error : undefined) ?? task.detail ?? task.agent.name;
  return (
    <li
      ref={root} className="ds-recap__card" data-lit={lit || undefined} onPointerEnter={(e) => e.pointerType !== "touch" && hold(task)} onPointerLeave={() => hold(null)}
      onFocus={() => hold(task)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && hold(null)}
    >
      <AgentMark id={task.agent.id} color={task.agent.color} working={task.status === "running"} />
      {/* With a main button, the title opens the card. Without one, Open is the button */}
      {onOpen && main ? <button ref={(el) => void (name.current = el)} type="button" className="ds-recap__title" title={task.title} onClick={() => onOpen(task)}>{task.title}</button> : <span ref={name} tabIndex={-1} className="ds-recap__title" title={task.title}>{task.title}</span>}
      <span className="ds-recap__sub" title={detail}>{detail}</span>
      {did ? <span className="ds-recap__when">{didWord(task, did)}</span> : !still ? <span className="ds-recap__when"><StatusTag status={task.status} /></span> : at !== undefined ? <time className="ds-recap__when">{formatAgo(at, now)}</time> : <span className="ds-recap__when" />}
      {/* The same button before and after, so the focus stays. The second click of a double click is not an Undo */}
      {main ? <Button size="sm" variant="secondary" aria-label={`${main.label}: ${task.title}`} loading={!!busy} onClick={(e) => e.detail < 2 && run("main", main.call, { done: () => onActed(main.next) })}>{main.label}</Button>
        : onOpen && <Button size="sm" variant="secondary" aria-label={`Open: ${task.title}`} onClick={() => onOpen(task)}>Open</Button>}
      <Fold open={!!error} className="ds-recap__fold">{error && <p className="ds-recap__error" role="alert">{error.text}</p>}</Fold>
    </li>
  );
}

const css = `
.ds-recap { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-recap header { display: flex; align-items: center; gap: 6px; height: 40px; padding: 2px 16px 0; }
.ds-recap h3, .ds-recap h4 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-recap header span, .ds-recap h4 span { font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-recap__chart { position: relative; height: 76px; margin: 10px 16px 8px; touch-action: pan-y; }
.ds-recap__chart svg { position: absolute; inset: 0; display: block; overflow: visible; }
.ds-recap__chart text { font-size: 11px; fill: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-recap__line { fill: none; stroke: var(--ds-slate); stroke-width: 1.5; stroke-linejoin: round; }
.ds-recap__cursor { stroke: var(--ds-border-strong); }
.ds-recap__mark { fill: var(--ds-slate); stroke: var(--ds-surface); stroke-width: 1.5; }
.ds-recap__mark[data-lane="done"] { stroke-width: 1; }
.ds-recap__mark[data-lane="waiting"] { fill: var(--ds-orange); }
.ds-recap__mark[data-lane="failed"] { fill: var(--ds-red); }
.ds-recap__tip { position: absolute; top: -18px; z-index: 2; box-sizing: border-box; max-width: 100%; margin: 0; padding: 3px 8px; border-radius: var(--ds-radius-sm); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.ds-recap__tip span { margin-inline-end: 3px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-recap__lanes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 0 8px 8px; }
.ds-recap__lane { display: flex; flex-direction: column; min-width: 0; padding: 0 4px 4px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-recap h4 { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border-radius: var(--ds-radius-sm); outline: none; }
.ds-recap h4:focus-visible { box-shadow: inset 0 0 0 2px var(--ds-focus); }
.ds-recap ul { flex: 1; display: grid; align-content: start; gap: 4px; min-height: calc(var(--slots) * 88px - 4px); list-style: none; margin: 0; padding: 0; }
.ds-recap__card { position: relative; box-sizing: border-box; display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-rows: 20px 16px 28px; align-items: center; column-gap: 8px; min-height: 84px; padding: 10px 10px 10px 12px; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-recap__card[data-lit] { box-shadow: var(--ds-shadow-card), 0 0 0 1px var(--ds-border-strong); }
.ds-recap__title { all: unset; box-sizing: border-box; grid-area: 1 / 2 / 2 / 4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-recap button.ds-recap__title { cursor: pointer; }
/* The whole card opens it; the main button lies on top */
.ds-recap button.ds-recap__title::after { content: ""; position: absolute; inset: 0; border-radius: var(--ds-radius); }
.ds-recap .ds-recap__title:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 0; border-radius: var(--ds-radius-sm); }
.ds-recap button.ds-recap__title:focus-visible { outline: none; }
.ds-recap button.ds-recap__title:focus-visible::after { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-recap__sub { grid-area: 2 / 2 / 3 / 4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-recap__when { grid-area: 3 / 2; align-self: end; padding-bottom: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-recap__card > button:not(.ds-recap__title) { grid-area: 3 / 3; align-self: end; z-index: 1; }
.ds-recap__fold { grid-column: 1 / -1; }
.ds-recap__error { margin: 0; padding-top: 6px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-recap__none { position: absolute; margin: 0; padding: 32px 8px 0; color: var(--ds-muted); }
.ds-recap__more { box-sizing: border-box; display: flex; justify-content: space-between; align-items: end; height: 28px; }
.ds-recap__lane:not(:has(> .ds-recap__more)) { padding-bottom: calc(var(--more) + 4px); }
.ds-recap__empty { margin: 0; padding: 4px 16px 20px; color: var(--ds-muted); }
/* Narrow: the lanes stand below each other, so a card becomes a row and all three still fit one screen */
@container (max-width: 600px) {
  .ds-recap__lanes { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 0 4px 4px; }
  .ds-recap .ds-recap__lane { padding: 0 0 4px; background: none; }
  .ds-recap h4 { height: 28px; padding: 0 12px; }
  .ds-recap ul { min-height: 0; gap: 0; }
  .ds-recap__card { grid-template-columns: 16px auto minmax(0, 1fr) auto; grid-template-rows: 20px 16px; align-content: center; min-height: 48px; padding: 0 12px; background: none; box-shadow: none; }
  .ds-recap__card[data-lit] { box-shadow: none; background: var(--ds-subtle); }
  .ds-recap__card > :first-child { grid-row: 1 / 3; }
  .ds-recap__title { grid-area: 1 / 2 / 2 / 4; }
  .ds-recap__when { grid-area: 2 / 2; align-self: center; padding: 0; }
  .ds-recap__when:empty { display: none; }
  .ds-recap__sub { grid-area: 2 / 3; }
  .ds-recap__card:not(:has(> .ds-recap__when:not(:empty))) > .ds-recap__sub { grid-column: 2 / 4; }
  .ds-recap__card > button:not(.ds-recap__title) { grid-area: 1 / 4 / 3 / 5; align-self: center; }
  .ds-recap__error { padding: 0 0 10px 24px; }
  .ds-recap__none { position: static; padding: 0 12px 8px; }
  .ds-recap__more { height: 24px; padding: 0 4px; }
}
`;
