"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { agentColor, AgentMark, Announce, BoardCard, BoardColumn, BoardColumns, BoardGrip, BoardVoice, cx, DIAGRAM_FROM, DiagramHead, Fill, formatPercent, localDay, NodeDetails, plural, shortDay, Style, useBoard, useControllable, useGlide, useNow, wallMinutes, wallText, weekdayName, type Agent, type Day, type Fact } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";

/*
 * Scheduled Runs – a week of sessions with a budget each, and the tasks that have to fit into them.
 * Built for this kit from specs/components/scheduled-runs.md, on the board of delegate-board.
 *
 * Auto is a way of looking, not something that happens: planWeek works out where everything goes from the tasks, and
 * the week draws it. Your data only holds what a person has decided. So turning Auto off gives everything back, and
 * a server that calls planWeek with the same tasks gets the same week.
 */

/** Sessions are counted from 0 within their day */
export type SessionSlot = { day: Day; session: number };
export type ScheduledTask = {
  id: string;
  title: string;
  /** What it takes, in the unit of `limit`: percent of a session if you leave that at 100. NaN: nobody knows, so it can't be planned */
  usage: number;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What it does, in the card that opens */
  detail?: string;
  /** Booked, or placed by hand: the session it starts in. Without it the task waits, and Auto may plan it */
  at?: SessionSlot;
};
/** `part` counts from 1 to `parts`, in the order of time */
export type ScheduledPart = { id: string; at: SessionSlot; /** Of all sessions in the week */ index: number; usage: number; part: number; parts: number; /** By Auto, not by a person */ auto: boolean };
export type WeekPlan = {
  parts: ScheduledPart[];
  /** What has no session, and how much of it. full: there is no room this week · unknown: no usage · waiting: Auto is off · outside: booked in a session that isn't shown */
  left: { id: string; usage: number; why: "full" | "unknown" | "waiting" | "outside" }[];
};
export type WeekOptions = {
  days: readonly Day[];
  /** When the sessions of a day start, in minutes since midnight as the clock on the wall shows them */
  sessions: readonly number[];
  /** Epoch ms. Sessions before the running one take nothing new */
  now: number;
  limit?: number;
  /** No task is cut into pieces smaller than this */
  minPiece?: number;
  auto?: boolean;
};
export type ScheduleMode = "auto" | "manual";

export type ScheduledRunsProps = {
  /** In the order they were booked: when two want the same room, the first one has it. placeTask keeps it that way */
  tasks: ScheduledTask[];
  days: Day[];
  /** Minutes since midnight. Every day has the same */
  sessions?: number[];
  /** What one session can take */
  limit?: number;
  minPiece?: number;
  /** Set `at`, or take it away for null: placeTask does both. Return a promise and the task waits in its new place, or goes back if it fails. Without it the week can only be read */
  onPlace?: (taskId: string, at: SessionSlot | null) => void | Promise<unknown>;
  /** auto shows where every waiting task would go */
  mode?: ScheduleMode;
  defaultMode?: ScheduleMode;
  onModeChange?: (mode: ScheduleMode) => void;
  /** Epoch ms. Without it the week keeps its own clock */
  now?: number;
  title?: string;
  /** Waiting tasks before "more" */
  rows?: number;
  loading?: boolean;
  className?: string;
};

const EPS = 1e-6;
/** The first session that isn't over, and the one that runs, both counted through the whole week. A session is over when the next one starts, or its day ends */
export function openFrom({ days, sessions, now }: Pick<WeekOptions, "days" | "sessions" | "now">): { first: number; running: number | null } {
  const [today, clock] = [localDay(now), wallMinutes(now)];
  const started = sessions.filter((s) => s <= clock).length;
  const at = days.findIndex((d) => d >= today);
  if (at < 0) return { first: days.length * sessions.length, running: null };
  if (days[at] > today || !started) return { first: at * sessions.length, running: null };
  const running = at * sessions.length + started - 1;
  return { first: running, running };
}

/** How much of `rest` goes into `room`. Zero rather than a crumb, here or for the next session */
function bite(rest: number, room: number, min: number): number {
  if (rest <= room + EPS) return rest;
  const most = Math.min(room, rest - min);
  return most >= min - EPS ? most : 0;
}
function lay(usage: number, from: number, room: readonly number[], min: number) {
  const pieces: { index: number; usage: number }[] = [];
  let rest = usage;
  for (let i = Math.max(0, from); i < room.length && rest > EPS; i++) {
    const piece = bite(rest, room[i], min);
    if (piece <= EPS) continue;
    pieces.push({ index: i, usage: piece });
    rest -= piece;
  }
  return { pieces, rest: rest > EPS ? rest : 0 };
}
/** Something that takes nothing still takes a run */
const taken = (t: ScheduledTask) => Math.max(1, t.usage);

/**
 * Where every task goes. What a person has booked comes first, in its order, from its session on; what doesn't fit
 * there runs on into the next ones. Then Auto: the biggest first, and a task that fits into one session is never cut,
 * it gets the first one with room for all of it. No session ever holds more than its limit.
 */
export function planWeek(tasks: readonly ScheduledTask[], { days, sessions, now, limit = 100, minPiece = 15, auto }: WeekOptions): WeekPlan {
  const plan: WeekPlan = { parts: [], left: [] };
  const room = Array.from({ length: days.length * sessions.length }, () => Math.max(0, limit));
  const min = Math.min(minPiece, limit / 2);
  const { first } = openFrom({ days, sessions, now });
  const put = (id: string, pieces: ReturnType<typeof lay>["pieces"], by: boolean) => pieces.forEach((p, i) => {
    room[p.index] = Math.max(0, room[p.index] - p.usage);
    plan.parts.push({ id, at: { day: days[Math.floor(p.index / sessions.length)], session: p.index % sessions.length }, index: p.index, usage: p.usage, part: i + 1, parts: pieces.length, auto: by });
  });
  const loose: ScheduledTask[] = [];
  for (const t of tasks) {
    if (!Number.isFinite(t.usage)) { plan.left.push({ id: t.id, usage: NaN, why: "unknown" }); continue; }
    if (!t.at) { loose.push(t); continue; }
    const from = slotIndex(t.at, days, sessions.length);
    if (from < 0) { plan.left.push({ id: t.id, usage: taken(t), why: "outside" }); continue; }
    const { pieces, rest } = lay(taken(t), from, room, min);
    put(t.id, pieces, false);
    if (rest) plan.left.push({ id: t.id, usage: rest, why: "full" });
  }
  for (const t of auto ? [...loose].sort((a, b) => taken(b) - taken(a)) : []) {
    const usage = taken(t);
    const whole = usage <= limit + EPS ? room.findIndex((r, i) => i >= first && r + EPS >= usage) : -1;
    const { pieces, rest } = whole >= 0 ? { pieces: [{ index: whole, usage }], rest: 0 } : usage <= limit + EPS ? { pieces: [], rest: usage } : lay(usage, first, room, min);
    // Half a task that can't be finished only takes the room of others
    if (rest) plan.left.push({ id: t.id, usage, why: "full" });
    else put(t.id, pieces, true);
  }
  if (!auto) for (const t of loose) plan.left.push({ id: t.id, usage: taken(t), why: "waiting" });
  return plan;
}
const slotIndex = (at: SessionSlot, days: readonly Day[], count: number) => (days.includes(at.day) && at.session >= 0 && at.session < count ? days.indexOf(at.day) * count + at.session : -1);

/** The tasks after one was placed. It goes to the end of the list, so it takes no room from those that were there before */
export function placeTask(tasks: readonly ScheduledTask[], id: string, at: SessionSlot | null): ScheduledTask[] {
  const task = tasks.find((t) => t.id === id);
  if (!task) return [...tasks];
  const { at: _, ...rest } = task;
  return [...tasks.filter((t) => t !== task), at ? { ...rest, at } : rest];
}

const STACK = "stack";
/** Cards in a session before "more" */
const FULL = 3;
const SESSIONS = [420, 720, 1020];

export function ScheduledRuns({ tasks, days, sessions = SESSIONS, limit = 100, minPiece = 15, onPlace, mode: modeProp, defaultMode = "auto", onModeChange, now: nowProp, title = "This week", rows = 6, loading, className }: ScheduledRunsProps) {
  const [mode, setMode] = useControllable(modeProp, defaultMode, onModeChange);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState<readonly string[]>([]);
  const now = useNow(true, 60_000, nowProp);
  const auto = mode === "auto";
  const count = sessions.length;
  const { first, running } = openFrom({ days, sessions, now });
  const options: WeekOptions = { days, sessions, now, limit, minPiece, auto };
  const slots = days.flatMap((day) => sessions.map((start, session) => ({ id: `${day} ${session}`, day, session, title: `${days.length > 7 ? shortDay(day) : weekdayName(day, "short")} ${wallText(start)}` })));
  const slotOf = (id: string) => slots.find((s) => s.id === id);
  const at = (id: string): SessionSlot | null => { const s = slotOf(id); return s ? { day: s.day, session: s.session } : null; };

  const given = planWeek(tasks, options);
  const placeOf = (plan: WeekPlan, id: string) => { const p = plan.parts.find((x) => x.id === id && x.part === 1); return p ? slots[p.index].id : STACK; };
  // Where a card may go: the room that is left when only what a person has booked is there. Auto makes way
  const rooms = useMemo(() => new Map<string, number[]>(), [tasks, days, sessions, limit, minPiece]);
  const fits = (id: string, to: string) => {
    const task = tasks.find((t) => t.id === id);
    if (!task || !Number.isFinite(task.usage)) return null;
    if (!rooms.has(id)) {
      const room = slots.map(() => limit);
      for (const p of planWeek(tasks.filter((t) => t !== task), { ...options, auto: false }).parts) room[p.index] -= p.usage;
      rooms.set(id, room);
    }
    const index = slots.findIndex((s) => s.id === to);
    if (index < first) return null;
    const { pieces, rest } = lay(taken(task), index, rooms.get(id)!, Math.min(minPiece, limit / 2));
    return !rest && pieces[0]?.index === index ? { pieces, filled: limit - rooms.get(id)![index] + pieces[0].usage } : null;
  };

  const board = useBoard({
    root, columns: [{ id: STACK, title: auto ? "Auto" : "Waiting" }, ...slots], cards: tasks.map((t) => ({ id: t.id, title: t.title, column: placeOf(given, t.id) })),
    onMove: onPlace && ((id, to) => onPlace(id, at(to))),
    can: (id, to) => (to === STACK ? !!tasks.find((t) => t.id === id)?.at : !!fits(id, to)),
    note: (id, to) => { if (to === STACK) return auto ? "Picks a session with room" : undefined; const f = fits(id, to); return f ? (f.pieces.length > 1 ? `In ${f.pieces.length} parts` : `${formatPercent(f.filled / limit)} full with it`) : undefined; },
    fallback: () => heading.current,
  });
  useGlide(root, { enabled: board.held?.by !== "pointer" });

  // With the moves that are still on their way, and with the card in the air where it would land
  const real = tasks.reduce((list, t) => { const to = board.columnOf(t.id)!; return board.moving(t.id) && to !== placeOf(given, t.id) ? placeTask(list, t.id, at(to)) : list; }, tasks);
  const plan = real === tasks ? given : planWeek(real, options);
  const held = board.held;
  const after = held && board.target !== null ? planWeek(placeTask(real, held.id, at(board.target)), options) : null;
  const fill = (p: WeekPlan, index: number) => p.parts.reduce((sum, x) => sum + (x.index === index ? x.usage : 0), 0);

  // Up and down are days, left and right are sessions. The board only knows one row of places, which is what it is when narrow
  function onKeyDown(e: KeyboardEvent) {
    const width = root.current?.clientWidth;
    if (held?.by !== "keys" || (e.key !== "ArrowUp" && e.key !== "ArrowDown") || (width && width < DIAGRAM_FROM)) return;
    e.preventDefault();
    e.stopPropagation();
    const open = new Set([held.from, ...board.places(held.id).map((p) => p.id)]);
    const places = [STACK, ...slots.map((s) => s.id)].filter((id) => open.has(id));
    const from = slots.findIndex((s) => s.id === held.to);
    const by = e.key === "ArrowUp" ? -count : count;
    if (from < 0) return board.step(e.key === "ArrowUp" ? -1 : 1);
    for (let i = from + by; i >= 0 && i < slots.length; i += by) if (places.includes(slots[i].id)) return board.step(places.indexOf(slots[i].id) - places.indexOf(slots[from].id));
  }

  const agents = [...new Set(tasks.flatMap((t) => t.agent?.id ?? []))];
  const taskOf = (id: string) => tasks.find((t) => t.id === id)!;
  const outside = plan.left.filter((l) => l.why === "outside").length;
  // Something that is planned in part has its card in the week already
  const stack = plan.left.filter((l) => l.why !== "outside" && !plan.parts.some((p) => p.id === l.id));
  const short = plan.left.filter((l) => l.why === "full");
  const planned = new Set(plan.parts.map((p) => p.id)).size;
  const summary = loading || !tasks.length ? "" : [`${plural(planned, "task")} planned`, short.length > 0 && `${short.length} without enough room`].filter(Boolean).join(", ");
  const stackShown = all.includes(STACK) ? stack : stack.slice(0, rows);
  const show = (id: string, el: HTMLElement) => { anchor.current = el.parentElement; setOpen(open === id ? null : id); };
  const share = (usage: number) => formatPercent(usage / limit);
  const leads = (id: string) => {
    if (held?.id !== id || board.target === null) return undefined;
    if (board.target === STACK) return auto ? "Auto picks a session" : "Back to waiting";
    const n = after!.parts.filter((p) => p.id === id).length;
    return `${board.placeOf(board.target)}${n > 1 ? `, ${n} parts` : ""}`;
  };
  const current = open === null ? undefined : tasks.find((t) => t.id === open);
  const parts = plan.parts.filter((p) => p.id === open);
  const missing = plan.left.find((l) => l.id === open);

  const facts: Fact[] = !current ? [] : [
    ...(current.agent ? [{ label: "Agent", value: <span className="ds-srun__agent"><AgentMark id={current.agent.id} color={current.agent.color ?? agentColor(agents.indexOf(current.agent.id))} />{current.agent.name}</span> }] : []),
    { label: "Takes", value: Number.isFinite(current.usage) ? `${share(taken(current))} of a session` : "Nobody knows yet" },
    ...(parts.length ? [{ label: parts.length > 1 ? "Sessions" : "Session", value: parts.map((p) => <span key={p.part} className="ds-srun__when"><span>{slots[p.index].title}</span>{parts.length > 1 && <span>{share(p.usage)}</span>}</span>) }, { label: "Placed", value: parts[0].auto ? "By Auto" : "By hand" }] : []),
    ...(missing?.why === "full" ? [{ label: "No room for", value: parts.length ? `${share(missing.usage)} of a session` : "Any of it" }] : []),
  ];

  /** The first part of a task is the one that moves, and the others follow */
  const card = (key: string, id: string, line: string, look: { movable: boolean; warn?: boolean; quiet?: boolean }) => {
    const t = taskOf(id);
    const to = look.movable ? leads(id) : undefined;
    const body = (
      <div className="ds-srun__row">
        {look.movable && <BoardGrip board={board} id={id} menuTitle="Start in" />}
        <span className="ds-srun__text">
          {/* Not a button element: the board lets the mouse drag a card by everything but its buttons */}
          <span role="button" tabIndex={0} data-part="open" className="ds-srun__name" title={t.title} aria-expanded={open === id} onClick={(e) => show(id, e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(id, e.currentTarget); } }}>{t.title}</span>
          <span className="ds-srun__line" data-warn={(look.warn && !to) || undefined} data-leads={!!to || undefined}>{to ?? line}</span>
        </span>
      </div>
    );
    return look.movable ? <BoardCard key={key} board={board} id={id} role="listitem" className="ds-srun__card" data-task={id}>{body}</BoardCard>
      : <div key={key} role="listitem" className="ds-bcard ds-srun__card" data-glide={key} data-task={id} data-quiet={look.quiet || undefined}>{body}</div>;
  };

  const session = (index: number) => {
    const slot = slots[index];
    const here = plan.parts.filter((p) => p.index === index);
    const shown = all.includes(slot.id) ? here : here.slice(0, FULL);
    const past = index < first;
    const used = fill(plan, index);
    const target = board.target === slot.id;
    const next = target && after ? fill(after, index) : used;
    return (
      <section
        key={slot.id} className="ds-srun__slot" aria-label={`${slot.title}, ${past ? "over" : index === running ? "running now" : `${share(used)} full`}`} data-column={past ? undefined : slot.id} data-target={target || undefined}
        data-past={past || undefined} data-now={index === running || undefined} data-bare={!here.length || undefined} data-closed={(held && !past && held.from !== slot.id && !fits(held.id, slot.id)) || undefined}
      >
        <span className="ds-srun__start" aria-hidden="true">{wallText(sessions[slot.session])}</span>
        <div className="ds-srun__in">
          {shown.length > 0 && (
            <div role="list" aria-label={`Tasks on ${slot.title}`} className="ds-srun__list">
              {shown.map((p) => {
                const rest = p.part === p.parts ? short.find((l) => l.id === p.id) : undefined;
                const line = `${share(p.usage)}${p.parts > 1 ? `, part ${p.part} of ${p.parts}` : ""}${rest ? `, no room for ${share(rest.usage)}` : ""}`;
                return card(p.part > 1 ? `${p.id} part ${p.part}` : p.id, p.id, line, { movable: board.movable && p.part === 1 && !past, warn: !!rest, quiet: past });
              })}
            </div>
          )}
          {here.length > shown.length && <Button size="sm" variant="ghost" className="ds-srun__more" onClick={() => setAll([...all, slot.id])}>{here.length - shown.length} more</Button>}
          {(next > 0 || index === running) && (
            <span className="ds-srun__fill" data-changes={target || undefined}>
              <span className="ds-srun__bar" aria-hidden="true"><Fill share={next / limit} /></span>
              {index === running && <b>Now</b>}<span>{share(next)}</span>
            </span>
          )}
        </div>
      </section>
    );
  };

  return (
    <section className={cx("ds-srun", className)} aria-label={title} aria-busy={loading || undefined} onKeyDownCapture={onKeyDown}>
      <Style name="scheduled-runs">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={summary}>
        <Switch size="sm" label="Auto" checked={auto} onChange={(e) => (board.clearError(), setOpen(null), setMode(e.target.checked ? "auto" : "manual"))} />
      </DiagramHead>
      <BoardColumns ref={root} template="minmax(0, 188px) minmax(0, 1fr)">
        <BoardColumn board={board} id={STACK} title="Waiting" count={stack.length || undefined}>
          {loading ? <Loading className="ds-srun__list" label="Loading">{[70, 54, 62].map((w) => <div key={w} className="ds-bcard ds-srun__bone"><Skeleton width={`${w}%`} height={10} /><Skeleton width="30%" height={8} /></div>)}</Loading>
            : !stack.length ? <p className="ds-srun__none">{!tasks.length ? "Nothing to plan. New tasks wait here." : auto ? "Everything has a session." : "Everything is booked."}</p> : (
              <div className="ds-srun__list" role="list" aria-label="Waiting">
                {stackShown.map((l) => card(l.id, l.id, l.why === "unknown" ? "No estimate, can't be planned" : l.why === "full" ? `${share(l.usage)}, no room this week` : share(l.usage), { movable: board.movable && l.why !== "unknown", warn: l.why !== "waiting" }))}
              </div>
            )}
          {stack.length > stackShown.length && <Button size="sm" variant="ghost" className="ds-srun__more" onClick={() => setAll([...all, STACK])}>{stack.length - stackShown.length} more</Button>}
          {outside > 0 && !loading && <p className="ds-srun__none">{plural(outside, "task")} booked outside of this week</p>}
        </BoardColumn>
        {!slots.length ? <p className="ds-srun__none">There are no sessions in this week.</p> : (
          <div className="ds-srun__week" style={{ gridTemplateColumns: `44px repeat(${count}, minmax(0, 1fr))` }}>
            <span className="ds-srun__corner" />
            {sessions.map((s) => <span key={s} className="ds-srun__time" aria-hidden="true">{wallText(s)}</span>)}
            {days.map((day, d) => {
              const over = (d + 1) * count <= first;
              const bare = over && !plan.parts.some((p) => Math.floor(p.index / count) === d);
              return (
                <div key={day} role="group" aria-label={`${weekdayName(day, "long")}, ${shortDay(day)}`} className="ds-srun__day" data-over={over || undefined} data-bare={bare || undefined}>
                  <span className="ds-srun__date" data-today={localDay(now) === day || undefined}><b>{weekdayName(day, "short")}</b><span>{shortDay(day)}</span></span>
                  {sessions.map((_, s) => session(d * count + s))}
                </div>
              );
            })}
          </div>
        )}
      </BoardColumns>
      <NodeDetails open={!!current} onClose={() => setOpen(null)} anchor={anchor} title={current?.title ?? ""} rows={facts}>{current?.detail && <p className="ds-srun__detail">{current.detail}</p>}</NodeDetails>
      <BoardVoice board={board} />
      <Announce>{summary}</Announce>
    </section>
  );
}

const css = `
.ds-srun { min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-srun .ds-diagram__end { align-self: center; }
.ds-srun__none { margin: 0; padding: 6px 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; text-wrap: balance; }
.ds-srun__list { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 6px; min-width: 0; }
.ds-srun__row { display: flex; align-items: flex-start; gap: 4px; min-height: 36px; padding: 6px 10px 6px 4px; }
.ds-srun__row > .ds-bgrip__menu { margin-top: -2px; }
.ds-srun__text { flex: 1; min-width: 0; display: grid; }
.ds-srun__text:first-child { padding-inline-start: 6px; }
.ds-srun__name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; line-height: 18px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-srun__name:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-srun__line { overflow-wrap: anywhere; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-srun__line[data-warn] { color: var(--ds-warning); }
/* One line, or the week would move while a card is held over it */
.ds-srun__line[data-leads] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-accent-ink); font-weight: 500; }
.ds-srun__card[data-quiet] { background: none; box-shadow: none; color: var(--ds-muted); }
.ds-srun__card[data-quiet] .ds-srun__row { min-height: 0; padding: 0 4px 2px 0; }
.ds-srun__card[data-quiet] .ds-srun__text { padding-inline-start: 4px; }
.ds-srun .ds-srun__more { justify-self: start; margin-top: 4px; }
.ds-srun__bone { display: grid; gap: 8px; padding: 12px; }

.ds-srun__week { display: grid; gap: 6px; min-width: 0; align-content: start; }
.ds-srun__time { height: 22px; padding: 6px 8px 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-srun__day { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; min-width: 0; }
.ds-srun__date { display: grid; align-content: start; padding-top: 6px; color: var(--ds-muted); font-size: 11px; line-height: 16px; white-space: nowrap; }
.ds-srun__date b { color: var(--ds-ink); font-size: 13px; font-weight: 500; }
.ds-srun__date[data-today] b { color: var(--ds-accent-ink); }
.ds-srun__day[data-over] .ds-srun__date b { color: var(--ds-muted); }
.ds-srun__slot { position: relative; box-sizing: border-box; min-width: 0; min-height: 48px; padding: 6px; border-radius: var(--ds-radius-lg); box-shadow: inset 0 0 0 1px var(--ds-border-strong); transition: opacity var(--ds-dur-1) ease; }
.ds-srun__slot[data-past] { box-shadow: none; }
.ds-srun__slot[data-now] { box-shadow: inset 0 0 0 1px var(--ds-accent); }
.ds-srun__slot[data-target] { box-shadow: 0 0 0 2px var(--ds-accent); }
/* No room for the card in hand */
.ds-srun__slot[data-closed] { opacity: 0.5; background: repeating-linear-gradient(-45deg, var(--ds-subtle-strong) 0 2px, transparent 2px 7px); }
.ds-srun__in { display: grid; grid-template-columns: minmax(0, 1fr); align-content: space-between; gap: 6px; height: 100%; }
.ds-srun__slot[data-bare] .ds-srun__in { align-content: end; }
.ds-srun__start { display: none; }
.ds-srun__fill { display: flex; align-items: center; gap: 6px; padding-inline: 4px; color: var(--ds-muted); font-size: 11px; line-height: 14px; font-variant-numeric: tabular-nums; }
.ds-srun__fill b, .ds-srun__fill[data-changes] { color: var(--ds-accent-ink); font-weight: 500; }
.ds-srun__bar { flex: 1; height: 4px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-srun__bar .ds-fill { background: var(--ds-accent); }
.ds-srun__slot[data-past] .ds-srun__bar .ds-fill { background: var(--ds-slate); }
.ds-srun__agent { display: inline-flex; align-items: center; gap: 6px; }
.ds-srun__when { display: flex; justify-content: space-between; gap: 8px; }
.ds-srun__when > :nth-child(2) { color: var(--ds-muted); }
.ds-srun__detail { margin-bottom: 0; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
@container (max-width: 559px) {
  /* A day is a heading, and each of its sessions a line with the time in front */
  .ds-srun__week { display: block; }
  .ds-srun__time, .ds-srun__corner, .ds-srun__day[data-bare] { display: none; }
  .ds-srun__day { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin-bottom: 14px; }
  .ds-srun__date { display: flex; align-items: baseline; gap: 6px; padding: 0; font-size: 12px; }
  .ds-srun__slot { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 6px; min-height: 40px; }
  .ds-srun__slot[data-past][data-bare] { display: none; }
  .ds-srun__start { display: block; padding: 6px 0 0 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ds-srun__in { align-content: center; }
  .ds-srun__card[data-quiet] .ds-srun__row { padding-top: 5px; }
}
@media (prefers-reduced-motion: reduce) { .ds-srun__slot { transition: none; } }
`;
