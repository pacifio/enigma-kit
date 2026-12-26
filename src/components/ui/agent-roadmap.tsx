"use client";

import { useRef, useState, type ReactNode } from "react";
import { addDays, addMonths, agentColor, AgentMark, Announce, countDays, cx, fits, formatDay, formatPercent, formatRange, Hidden, isOver, lanePlaces, linear, localDay, monthName, monthOf, pickLanes, plural, shortDay, STATUS, StatusTag, Style, TimeBar, TimeCard, TimeLanes, TimeMore, TimeSpot, TimeTicks, TimeWait, TimeWires, useControllable, useNow, useRoving, useSize, weekdayName, weekdayOf, TimeBeside, TimeMark, type Agent, type Day, type RunStatus, type TimeLane, type TimeLink } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Roadmap – what agents work on over weeks and months, how far it is, and how much later than planned it lands.
 * Built for this kit from specs/components/agent-roadmap.md, on the lanes shared with blocked-on-you.
 *
 * Every place on the axis is a whole number of days from its first one, counted in the calendar. A day is a day, also
 * the one with 23 hours, so no bar moves when the clocks change or when somebody opens it in another time zone. Only
 * "today" comes from a clock. Months and weeks have a line of their own on top, and each month writes only as much of
 * its name as fits before the next one begins.
 */

export type RoadmapLane = {
  id: string;
  name: string;
  /** Who does it */
  agent: Pick<Agent, "id" | "name" | "color">;
  /** The first day of work */
  start: Day;
  /** The last day it was planned to take. That day belongs to it */
  target: Day;
  /** When it will be over by its own reckoning, or was. Later than `target` is late */
  end?: Day;
  /** 0 to 1 */
  progress: number;
  /** The same in things: "1,002 of 1,284 repos" */
  progressLabel?: string;
  /** Left out: waiting if it `needs` something, otherwise from the progress and the days */
  status?: RunStatus;
  /** What it does right now, or what went wrong */
  detail?: string;
  /** What a person has to do before it goes on. Only for something they really have to do */
  needs?: string;
  /** Ids of the lanes that have to be over before this one can start */
  dependsOn?: string[];
};

export type AgentRoadmapProps = {
  /** Top to bottom */
  lanes: RoadmapLane[];
  /** Left out: the day it is where the person sits */
  today?: Day;
  /** The lane whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a lane */
  onOpen?: (lane: RoadmapLane) => void;
  /** Lanes before the rest folds away. One that waits, failed or is late is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/** Days from one to the other, by the calendar */
export const daysBetween = (from: Day, to: Day) => countDays({ start: from, end: to }) - 1;
const isDay = (d: Day | undefined): d is Day => !!d && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));
const inOne = (n: number) => Math.min(1, Math.max(0, n || 0));

export type LaneOutlook = {
  status: RunStatus;
  /** Its first day: the planned one, or when it can start at the earliest */
  start: Day;
  /** Its last day, as far as anybody knows. Never before today while it isn't over */
  end: Day;
  /** Days after the target */
  late: number;
};
/**
 * What becomes of the plan. Work that hasn't begun waits for everything it depends on, so the delay of one lane makes
 * those behind it late as well. Past the target and not over is late too, even when nobody has said so
 */
export function outlooks(lanes: RoadmapLane[], today: Day): Map<string, LaneOutlook> {
  const byId = new Map(lanes.map((l) => [l.id, l]));
  const out = new Map<string, LaneOutlook>();
  const open = new Set<string>();
  const visit = (lane: RoadmapLane): LaneOutlook => {
    const known = out.get(lane.id);
    if (known) return known;
    open.add(lane.id);
    // A loop is cut where it closes
    const before = (lane.dependsOn ?? []).flatMap((id) => (open.has(id) ? [] : byId.get(id) ?? [])).map(visit);
    open.delete(lane.id);
    const status = lane.status ?? (lane.progress >= 1 ? "done" : lane.needs ? "waiting" : lane.start > today ? "queued" : "running");
    let look: LaneOutlook = { status, start: lane.start, end: today, late: 0 };
    if (isDay(lane.start) && isDay(lane.target)) {
      const target = lane.target < lane.start ? lane.start : lane.target;
      const over = isOver(status);
      const start = status !== "queued" ? lane.start : before.reduce((m, b) => (b.status !== "done" && b.end >= m ? addDays(b.end, 1) : m), lane.start < today ? today : lane.start);
      const said = isDay(lane.end) ? lane.end : addDays(target, daysBetween(lane.start, start));
      const end = [over || said > today ? said : today, start].sort()[1];
      // What failed or was stopped doesn't land at all
      look = { status, start, end, late: status === "done" || !over ? Math.max(0, daysBetween(target, end)) : 0 };
    }
    out.set(lane.id, look);
    return look;
  };
  lanes.forEach(visit);
  return out;
}

export type RoadTick = { /** Days from the first one */ at: number; label: string };
/** The two lines on top: months over weeks, or years over months when it gets tight. No label ever reaches the next one */
export function roadAxis(from: Day, days: number, px: number): { top: RoadTick[]; low: RoadTick[] } {
  const per = px / Math.max(1, days);
  const last = addDays(from, days - 1);
  const wide = (text: string, room: number) => text.length * 6.6 + 12 <= room * per;
  const starts = (step: (d: Day) => Day) => {
    const out: Day[] = [from];
    for (let d = step(from); d <= last; d = step(d)) out.push(d);
    return out;
  };
  const top = (list: Day[], names: (d: Day, first: boolean) => string[]) => list.map((d, i): RoadTick => {
    const at = daysBetween(from, d);
    const room = (list[i + 1] ? daysBetween(from, list[i + 1]) : days) - at;
    return { at, label: names(d, i === 0).find((n) => wide(n, room)) ?? "" };
  });
  if (per * 7 >= 11) {
    const monday = addDays(from, (8 - weekdayOf(from)) % 7);
    const step = per * 7 >= 24 ? 7 : 14;
    const low: RoadTick[] = [];
    for (let at = daysBetween(from, monday); at < days; at += step) low.push({ at, label: `${Number(addDays(from, at).slice(8))}` });
    return {
      top: top(starts((d) => addMonths(d, 1)), (d, first) => {
        const [month, year] = monthName(d).split(" ");
        return [...(first || month === "January" ? [`${month} ${year}`, `${month.slice(0, 3)} ${year}`] : []), month, month.slice(0, 3)];
      }),
      low,
    };
  }
  const step = [1, 2, 3, 6, 12].find((n) => n * 30 * per >= 42) ?? 24;
  return {
    top: top(starts((d) => `${Number(d.slice(0, 4)) + 1}-01-01`), (d) => [d.slice(0, 4)]),
    low: starts((d) => addMonths(d, 1)).filter((d) => d === monthOf(d) && (Number(d.slice(5, 7)) - 1) % step === 0).map((d) => ({ at: daysBetween(from, d), label: monthName(d).slice(0, 3) })),
  };
}

const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
const TODAY = "\0today";
const weekday = (d: Day) => `${weekdayName(d, "short")}, ${shortDay(d)}`;

export function AgentRoadmap({ lanes: given, today: todayProp, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, limit = 14, loading, title = "Roadmap", className }: AgentRoadmapProps) {
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [near, setNear] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const now = useNow(todayProp === undefined, 60_000);
  const today = todayProp ?? localDay(now);

  const looks = outlooks(given, today);
  const all = given.map((lane, i) => {
    const dated = isDay(lane.start) && isDay(lane.target);
    return { ...lane, target: dated && lane.target < lane.start ? lane.start : lane.target, dated, color: lane.agent.color ?? agentColor(i), look: looks.get(lane.id)! };
  });
  type Row = (typeof all)[number];
  const dated = all.filter((l) => l.dated);

  const lateBy = (l: Row) => (l.look.late ? `${plural(l.look.late, "day")} late` : "");
  /** Early: over before its target, so the bar ends there */
  const lastDay = (l: Row) => (l.look.status === "done" && l.look.end < l.target ? l.look.end : l.target);
  const says = (l: Row) => {
    const { status } = l.look;
    return { word: status === "waiting" || status === "failed" || status === "stopped" ? STATUS[status].label : "", share: status === "queued" || status === "done" ? "" : formatPercent(inOne(l.progress)), late: lateBy(l) };
  };
  const textOf = (l: Row) => Object.values(says(l)).filter(Boolean).join("  ");

  /* From a week before the first lane to a few days after the last, with room for the label behind each bar */
  const px = width || 500;
  const first = dated.reduce((m, l) => (l.start < m ? l.start : m), dated[0]?.start ?? today);
  const final = dated.reduce((m, l) => (l.look.end > m ? l.look.end : l.target > m ? l.target : m), first);
  const close = daysBetween(today, first) <= 60 && daysBetween(final, today) <= 60;
  const from = addDays(close && today < first ? today : first, -7);
  const until = close && today > final ? today : final;
  const length = daysBetween(from, until) + 1;
  const days = dated.reduce((m, l) => {
    const text = textOf(l).length;
    return Math.max(m, text ? Math.ceil((daysBetween(from, l.look.late ? l.look.end : l.target) + 1) * (px / Math.max(px / 2, px - text * 6.2 - 20))) : 0);
  }, length + 5);
  const x = linear([0, days], [0, 100]);
  const at = (d: Day) => x(daysBetween(from, d));
  /** Behind a day: the last one belongs to its bar */
  const after = (d: Day) => x(daysBetween(from, d) + 1);
  const axis = roadAxis(from, days, px);

  const shown = whole ? all : pickLanes(all, limit, (l) => l.look.late > 0 || l.look.status === "waiting" || l.look.status === "failed");
  const lanes: TimeLane[] = [
    ...shown.map((l): TimeLane => ({ id: l.id, label: <><AgentMark id={l.agent.id} color={l.color} working={l.look.status === "running"} /><span title={l.name}>{l.name}</span></> })),
    ...(close ? [{ id: TODAY, label: <span className="ds-road__today">Today<Hidden>, {weekday(today)}</Hidden></span> }] : []),
  ];
  const places = lanePlaces(lanes);
  const byId = new Map(all.map((l) => [l.id, l]));
  const keys = useRoving(shown.length);
  const before = (l: Row) => (l.dependsOn ?? []).flatMap((id) => byId.get(id) ?? []);

  const lit = near ?? openId;
  const links = shown.flatMap((l) => (l.dated ? before(l) : []).flatMap((d): TimeLink[] => (d.dated && d.id !== l.id && shown.includes(d) ? [{ id: `${d.id}>${l.id}`, from: d.id, to: l.id, start: after(d.look.end), end: at(l.start), active: lit === l.id || lit === d.id }] : [])));

  const late = all.filter((l) => l.look.late > 0).sort((a, b) => b.look.late - a.look.late);
  const asks = all.filter((l) => l.look.status === "waiting");
  const picked = openId === null ? undefined : byId.get(openId);
  const follows = picked ? all.filter((l) => l.dependsOn?.includes(picked.id)) : [];
  const names = (list: Row[]) => list.map((l) => l.name).join(", ");
  const verb = (l: Row) => (l.look.status === "done" ? "landed" : l.look.end > today ? "will land" : "is already");

  return (
    <section className={cx("ds-road", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-roadmap">{css}</Style>
      <header>
        <h3>{title}</h3>
        {!loading && asks.length > 0 && <StatusTag status="waiting" label={asks.length > 1 ? `${asks.length} need you` : undefined} />}
      </header>
      {loading && !all.length ? <><p className="ds-road__sum"><Skeleton line="20px" width={210} height={10} /></p><TimeWait label="Loading the roadmap" head="Work" /></> : !all.length ? (
        <p className="ds-road__empty">Nothing planned yet. Work that takes days or weeks shows up here, from its first day to its target.</p>
      ) : (
        <>
          <p className="ds-road__sum">
            {late.length ? <><strong>{late[0].name}</strong> {verb(late[0])} <strong>{lateBy(late[0])}</strong>{late.length > 1 && `, and ${late.length - 1} more ${late.length > 2 ? "are" : "is"} late`}</> : all.every((l) => l.look.status === "done") ? "Everything is done" : "No work is expected to be late"}
          </p>
          <div className="ds-road__top" aria-hidden="true"><div>{axis.top.map((t) => <span key={t.at} style={{ insetInlineStart: `${x(t.at)}%` }}>{t.label}</span>)}</div></div>
          <TimeLanes lanes={lanes} head="Work" field={field}>
            {axis.top.slice(1).map((t) => <i key={t.at} className="ds-road__line" style={{ insetInlineStart: `${x(t.at)}%` }} />)}
            <TimeTicks ticks={axis.low.map((t) => t.at)} place={x} label={(t) => axis.low.find((l) => l.at === t)?.label ?? ""} />
            {close && <><TimeMark at={at(today)} live /><TimeBeside at={at(today)} place={places.get(TODAY)!} side={fits(weekday(today), px * (1 - at(today) / 100)) ? "after" : "before"}>{weekday(today)}</TimeBeside></>}
            <TimeWires links={links} layout={shown.map((l) => l.id).join()}>
              <ul aria-label="Work">
                {shown.map((l, i) => {
                  const place = places.get(l.id)!;
                  const { ref, ...item } = keys.item(i);
                  const { status, end } = l.look;
                  const to = lastDay(l);
                  const { word, share } = says(l);
                  const text = textOf(l);
                  const right = l.look.late ? after(end) : after(to);
                  const side = fits(text, px * (1 - right / 100) + 14) ? "after" : fits(text, (px * at(l.start)) / 100) ? "before" : null;
                  return (
                    <li key={l.id}>
                      {!l.dated ? <TimeBar
                        id={l.id} place={place} start={0} end={0} color="var(--ds-border-strong)" label="No dates yet" name={`${l.name}, ${l.agent.name}, no dates yet`} expanded={openId === l.id}
                        onOpen={(el) => { anchor.current = el; setOpenId(openId === l.id ? null : l.id); }} keys={{ ...item, ref }}
                      /> : <>
                        <TimeBar
                          id={l.id} place={place} start={at(l.start)} end={after(to)} color="var(--ds-slate)"
                          name={[l.name, l.agent.name, STATUS[status].label, `${formatPercent(inOne(l.progress))} done`, `due ${formatDay(l.target)}`, lateBy(l)].filter(Boolean).join(", ")}
                          expanded={openId === l.id} onOpen={(el) => { anchor.current = el; setOpenId(openId === l.id ? null : l.id); }}
                          keys={{ ...item, ref, onFocus: () => { item.onFocus(); setNear(l.id); }, onBlur: () => setNear(null), onPointerEnter: () => setNear(l.id), onPointerLeave: () => setNear(null) }}
                        />
                        {status !== "queued" && l.progress > 0 && <TimeBar id={`${l.id}/done`} place={place} start={at(l.start)} end={at(l.start) + (after(to) - at(l.start)) * inOne(l.progress)} color={COLOR[status] ?? "var(--ds-kind-agent)"} hatched={status === "waiting"} open={l.progress < 1} />}
                        {l.look.late > 0 && <TimeSpot place={place} className="ds-road__late" style={{ insetInlineStart: `${after(l.target)}%`, width: `${after(end) - after(l.target)}%` }}><i aria-hidden="true" data-late={l.id} /></TimeSpot>}
                        {text && side && <TimeBeside place={place} at={side === "after" ? right : at(l.start)} side={side}>{word && <em {...(status === "waiting" ? { "data-ask": "" } : status === "failed" ? { "data-bad": "" } : {})}>{word}</em>}{share}{l.look.late > 0 && <em data-ask="">{lateBy(l)}</em>}</TimeBeside>}
                      </>}
                    </li>
                  );
                })}
              </ul>
            </TimeWires>
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} what="lane" onToggle={() => setWhole(!whole)} />}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={picked?.name ?? ""} text={picked?.needs ?? picked?.detail} wrong={picked?.look.status === "failed" && !picked.detail ? "It failed, and nobody said why." : undefined}
        who={picked && <><AgentMark id={picked.agent.id} color={picked.color} />{picked.agent.name}<StatusTag status={picked.look.status} /></>}
        facts={picked && [
          ["Done", picked.progressLabel ?? formatPercent(inOne(picked.progress))],
          ...(!picked.dated ? [["Planned", "No dates yet"] as [string, ReactNode]] : [
            ["Planned", formatRange({ start: picked.start, end: picked.target })] as [string, ReactNode],
            ...(isDay(picked.end) || picked.look.late ? [[picked.look.status === "done" ? "Ended" : picked.look.end > today ? "Expected" : "Not over yet", picked.look.status !== "done" && picked.look.end <= today ? lateBy(picked) : `${formatDay(picked.look.end)}${picked.look.late ? `, ${lateBy(picked)}` : ""}`] as [string, ReactNode]] : []),
          ]),
          ...(before(picked).length ? [["Waits for", names(before(picked))] as [string, ReactNode]] : []),
          ...(picked.dated && picked.look.start > picked.start ? [["Can start on", formatDay(picked.look.start)] as [string, ReactNode]] : []),
          ...(follows.length ? [["Holds up", names(follows)] as [string, ReactNode]] : []),
        ]}
        onOpen={picked && onOpen ? () => onOpen(given.find((l) => l.id === picked.id)!) : undefined}
      />
      <Announce>{loading || !all.length ? "" : [asks.length && `${asks.length} ${asks.length > 1 ? "need" : "needs"} you`, late.length ? `${late.length} late` : "none late"].filter(Boolean).join(", ")}</Announce>
    </section>
  );
}

const css = `
.ds-road { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-road header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-road h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-road header > :not(h3) { flex: none; }
.ds-road__sum { margin: 0; padding: 2px 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-road__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-road__empty { margin: 0; padding: 18px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
/* The months stand on the same columns as the field below them */
.ds-road__top { height: 24px; padding-inline: max(150px, 34%) 16px; border-top: 0.5px solid var(--ds-border); font-size: 11px; line-height: 16px; font-weight: 500; }
.ds-road__top > div { position: relative; height: 100%; }
.ds-road__top span { position: absolute; inset-block: 0; padding: 4px 0 0; padding-inline-start: 6px; border-inline-start: 1px solid var(--ds-border-strong); white-space: nowrap; }
.ds-road__top span:first-child { padding-inline-start: 0; border: 0; }
.ds-road__line { position: absolute; inset-block: 24px 0; width: 1px; background: var(--ds-border-strong); pointer-events: none; }
.ds-road__today { color: var(--ds-muted); }
/* The bar is what was planned, so it stays pale. What is done lies on it */
.ds-road .ds-twires button.ds-time__bar { --pale: color-mix(in srgb, var(--ds-slate) 16%, var(--ds-surface)); }
.ds-road .ds-twires button.ds-time__bar::before { background: var(--pale); }
.ds-road__late { pointer-events: none; }
.ds-road__late > i { position: absolute; inset-inline: 0; top: var(--bar, 8px); box-sizing: border-box; height: 12px; border: 1px dashed var(--ds-amber); border-inline-start: 0; border-start-end-radius: 3.5px; border-end-end-radius: 3.5px; background: color-mix(in srgb, var(--ds-amber) 14%, var(--ds-surface)); }
.ds-road .ds-time__more { margin-top: 4px; }
.ds-road .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
@container (max-width: 520px) { .ds-road__top { padding-inline: 16px; } }
`;
