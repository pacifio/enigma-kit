"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { addDays, addMonths, Announce, boxStep, ChartError, countDays, cx, Fold, formatDay, formatRange, listed, localDay, longDay, monthName, monthOf, packRows, plural, shiftMonth, shortDay, Style, useControllable, useNow, useSize, weekdayName, weekdayOf, weeksOf, wallMinutes, clockChange, formatHour, wallText, formatHours, type Day, type DayRange } from "@/kernel";
import { Avatar, AvatarGroup } from "./avatar-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { IconButton } from "./icon-button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Calendar – one list of events by day, week, month or year, and the chosen day in full beside it.
 * Built for this kit from specs/components/calendar.md.
 *
 * Every column has the 24 hours of a clock on the wall, also on the two days a year that have 23 or 25: an event
 * stands where its times say, the hour that is left out is hatched, and the hour that comes twice is marked. Days are
 * always counted in the calendar (Day in the kernel) and never by adding 24 hours. Events are cut into days once, in
 * itemsOn, and all four views and the side panel draw from that.
 */

export type CalendarView = "day" | "week" | "month" | "year";

export type CalendarEvent = {
  id: string;
  title: string;
  /** Epoch ms. Leave both out for an event that takes whole days */
  start?: number;
  end?: number;
  /** Whole days, both ends included: a holiday, a trip. They don't move when somebody opens them in another time zone */
  days?: DayRange;
  /** A palette token, one per calendar */
  color?: string;
  people?: { name: string; src?: string; kind?: "person" | "agent" }[];
  location?: string;
  note?: string;
  /** http or https. Shows Join */
  joinUrl?: string;
};

export type CalendarProps = {
  events: CalendarEvent[];
  view?: CalendarView;
  defaultView?: CalendarView;
  onViewChange?: (view: CalendarView) => void;
  /** The chosen day, "2026-12-26". What is shown is the week, month or year around it. Without one it is today */
  day?: Day;
  defaultDay?: Day;
  onDayChange?: (day: Day) => void;
  /** The event whose details are open in the panel */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** 0 for Sunday, 1 for Monday */
  weekStartsOn?: number;
  /** The first hour in sight, or the first event if that is earlier */
  startHour?: number;
  /** Epoch ms. Times are shown in the time zone of the person */
  now?: number;
  /** Px, the same for all views */
  height?: number;
  title?: string;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- Days and hours ---------- */

const MIN = 60_000;
const WHOLE = 1440;
export type DayItem = {
  event: CalendarEvent;
  day: Day;
  /** Takes the whole day and stands above the hours */
  whole: boolean;
  /** Minutes on the wall clock of this day */
  from: number;
  to: number;
  /** Began on an earlier day, goes on after this one */
  before: boolean;
  after: boolean;
};

/** First and last day of an event, and whether it fills them. null when it has no usable time */
function spanOf(e: CalendarEvent): { first: Day; last: Day; whole: boolean; start: number; end: number } | null {
  if (e.days) return e.days.start <= e.days.end ? { first: e.days.start, last: e.days.end, whole: true, start: 0, end: 0 } : null;
  if (e.start === undefined || !Number.isFinite(e.start)) return null;
  const start = e.start;
  const end = Math.max(start, Number.isFinite(e.end) ? e.end! : start);
  const first = localDay(start);
  // Until midnight is still the day before
  const last = localDay(Math.max(start, end - 1));
  const wall = (countDays({ start: first, end: localDay(end) }) - 1) * WHOLE + wallMinutes(end) - wallMinutes(start);
  return { first, last, whole: wall >= WHOLE, start, end };
}

/** Cuts events into days. `days` in a row, in order */
export function itemsOn(events: CalendarEvent[], days: Day[]): { on: Map<Day, DayItem[]>; lost: number } {
  const on = new Map<Day, DayItem[]>(days.map((d) => [d, []]));
  let lost = 0;
  for (const event of events) {
    const s = spanOf(event);
    if (!s) lost++;
    if (!s || !days.length) continue;
    const until = s.last < days[days.length - 1] ? s.last : days[days.length - 1];
    for (let day = s.first > days[0] ? s.first : days[0]; day <= until; day = addDays(day, 1)) {
      const from = s.whole || day > s.first ? 0 : wallMinutes(s.start);
      let to = s.whole || day < s.last || localDay(s.end) > day ? WHOLE : wallMinutes(s.end);
      // From the first 1:45 to the second 1:15 is half an hour, whatever the clock says
      if (to < from || (to === from && s.end > s.start)) to = Math.min(WHOLE, from + (s.end - s.start) / MIN);
      on.get(day)?.push({ event, day, whole: s.whole, from, to, before: day > s.first, after: day < s.last });
    }
  }
  for (const list of on.values()) list.sort((a, b) => Number(b.whole) - Number(a.whole) || a.from - b.from || b.to - a.to);
  return { on, lost };
}

/** Shorter ones are drawn as if they took this long, or their name wouldn't fit */
const LEAST = 30;
export type Placed = { items: DayItem[]; from: number; to: number; col: number; wide: number; cols: number };
/**
 * Side by side where they overlap. Every group of events that touch shares the width; one that has free columns next
 * to it takes them. With more than `most` at the same time, the last column holds the others together
 */
export function packDay(items: DayItem[], most = 4): Placed[] {
  const list = items.filter((i) => !i.whole).map((item) => ({ item, start: item.from, end: Math.max(item.to, item.from + LEAST) })).sort((a, b) => a.start - b.start || b.end - a.end);
  const groups: (typeof list)[] = [];
  let until = -1;
  for (const it of list) {
    if (it.start >= until) groups.push([]);
    groups[groups.length - 1].push(it);
    until = Math.max(until, it.end);
  }
  return groups.flatMap((group) => {
    const { row, rows } = packRows(group);
    const cols = Math.min(rows, Math.max(1, most));
    const single = rows > cols ? group.filter((g) => row.get(g)! < cols - 1) : group;
    const rest = group.filter((g) => !single.includes(g));
    const out: Placed[] = single.map((g) => {
      const col = row.get(g)!;
      const last = rest.length ? cols - 1 : cols;
      let wide = 1;
      while (col + wide < last && !group.some((o) => row.get(o) === col + wide && o.start < g.end && o.end > g.start)) wide++;
      return { items: [g.item], from: g.start, to: g.end, col, wide, cols };
    });
    if (rest.length) out.push({ items: rest.map((g) => g.item), from: Math.min(...rest.map((g) => g.start)), to: Math.max(...rest.map((g) => g.end)), col: cols - 1, wide: 1, cols });
    return out;
  });
}

export type RowBar = { event: CalendarEvent; row: number; /** Columns, the second one not included */ from: number; to: number; before: boolean; after: boolean };
/**
 * One week of whole-day bars and single events on lines, as many as fit. A bar keeps its line from day to day, single
 * events take the lines that are left. Where a day has more, its last line is "+3"
 */
export function weekLines(days: Day[], on: Map<Day, DayItem[]>, fit: number, wholeOnly = false): { bars: RowBar[]; singles: { item: DayItem; col: number; row: number }[]; more: number[]; rows: number } {
  const spans = new Map<string, { event: CalendarEvent; start: number; end: number; before: boolean; after: boolean }>();
  days.forEach((d, col) => (on.get(d) ?? []).filter((i) => i.whole).forEach((i) => {
    const s = spans.get(i.event.id);
    if (s) Object.assign(s, { end: col + 1, after: i.after });
    else spans.set(i.event.id, { event: i.event, start: col, end: col + 1, before: i.before, after: i.after });
  }));
  const bars = [...spans.values()];
  const { row } = packRows(bars);
  const lines = days.map((_, col) => bars.filter((b) => b.start <= col && b.end > col).map((b) => row.get(b)!));
  const singles = wholeOnly ? [] : days.flatMap((d, col) => (on.get(d) ?? []).filter((i) => !i.whole).map((item) => {
    let r = 0;
    while (lines[col].includes(r)) r++;
    lines[col].push(r);
    return { item, col, row: r };
  }));
  const limit = lines.map((l) => (l.some((r) => r >= fit) ? fit - 1 : fit));
  const seen: RowBar[] = [];
  for (const b of bars) {
    const r = row.get(b)!;
    for (let c = b.start; c < b.end; c++) {
      if (r >= limit[c]) continue;
      const from = c;
      while (c + 1 < b.end && r < limit[c + 1]) c++;
      seen.push({ event: b.event, row: r, from, to: c + 1, before: b.before || from > b.start, after: b.after || c + 1 < b.end });
    }
  }
  const more = lines.map((l, c) => l.filter((r) => r >= limit[c]).length);
  return { bars: seen, singles: singles.filter((s) => s.row < limit[s.col]), more, rows: Math.max(0, ...lines.map((l, c) => (more[c] ? fit : Math.max(-1, ...l) + 1))) };
}

const weekOf = (d: Day, startsOn: number): Day[] => { const first = addDays(d, -((weekdayOf(d) - startsOn + 7) % 7)); return Array.from({ length: 7 }, (_, i) => addDays(first, i)); };
/** Whole weeks, with the days of the months around it */
export function monthWeeks(d: Day, startsOn: number): Day[][] {
  const next = addMonths(d, 1);
  const weeks: Day[][] = [];
  for (let w = weekOf(monthOf(d), startsOn); w[0] < next; w = weekOf(addDays(w[0], 7), startsOn)) weeks.push(w);
  return weeks;
}
/** Every day that is on the screen */
function daysIn(view: CalendarView, day: Day, startsOn: number): Day[] {
  if (view === "day") return [day];
  if (view === "week") return weekOf(day, startsOn);
  if (view === "month") return monthWeeks(day, startsOn).flat();
  const [start, end] = [`${day.slice(0, 4)}-01-01`, `${day.slice(0, 4)}-12-31`];
  return Array.from({ length: countDays({ start, end }) }, (_, i) => addDays(start, i));
}

/* ---------- The component ---------- */

const VIEWS: { value: CalendarView; label: string }[] = [{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }];
const HOUR = 44;
const GUTTER = 48;
const LINE = 20;
/** Events of a day that are listed before "9 more" */
const FEW = 8;
const colorOf = (e: CalendarEvent) => ({ "--cal": e.color ?? "var(--ds-blue)" }) as CSSProperties;
const hoursOf = (e: CalendarEvent) => { const s = spanOf(e); return !s ? "" : e.days ? (e.days.start === e.days.end ? "All day" : formatRange(e.days)) : formatHours(s.start, s.end); };

type Shared = {
  day: Day;
  today: Day;
  on: Map<Day, DayItem[]>;
  openId: string | null;
  weekStartsOn: number;
  height: number;
  waiting?: boolean;
  onDay: (d: Day) => void;
  onOpenDay: (d: Day) => void;
  /** The rest of a day, all of it in the panel */
  onRest: (d: Day) => void;
  onEvent: (item: DayItem) => void;
  /** For cells and heads: arrows go from day to day, Enter opens the day */
  onDayKey: (e: KeyboardEvent, d: Day) => void;
};

export function Calendar({
  events, view: viewProp, defaultView = "week", onViewChange, day: dayProp, defaultDay, onDayChange, openId: openProp, defaultOpenId = null, onOpenChange, weekStartsOn = 1, startHour = 8, now: nowProp, height = 560, title = "Calendar", loading, error, onRetry, className,
}: CalendarProps) {
  const uid = useId();
  const now = useNow(true, 15_000, nowProp);
  const today = localDay(now);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const { width } = useSize(main);
  const [view, setView] = useControllable<CalendarView>(viewProp, defaultView, onViewChange);
  const [day, setDay] = useControllable<Day>(dayProp, defaultDay ?? today, onDayChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);

  const { on, lost } = useMemo(() => itemsOn(events, daysIn(view, day, weekStartsOn)), [events, view, day, weekStartsOn]);
  // Where the focus goes once the next days are drawn
  const follow = useRef<"day" | "heading" | "panel" | null>(null);
  useLayoutEffect(() => {
    if (!follow.current) return;
    (follow.current === "heading" ? heading.current : follow.current === "panel" ? root.current?.querySelector<HTMLElement>(".ds-cal__panel h4") : root.current?.querySelector<HTMLElement>(`[data-cell="${day}"]`))?.focus();
    follow.current = null;
  });

  const [whole, setWhole] = useState<Day | null>(null);
  const go = (n: number) => setDay(view === "day" ? addDays(day, n) : view === "week" ? addDays(day, 7 * n) : shiftMonth(day, view === "month" ? n : 12 * n));
  const openDay = (d: Day) => {
    follow.current = "heading";
    setDay(d);
    setView("day");
  };
  const onDayKey = (e: KeyboardEvent, d: Day) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return openDay(d);
    }
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const week = weekOf(d, weekStartsOn);
    const down = view === "week" ? undefined : 7;
    const to = ({
      ArrowRight: addDays(d, rtl), ArrowLeft: addDays(d, -rtl), ArrowDown: down && addDays(d, down), ArrowUp: down && addDays(d, -down), Home: week[0], End: week[6],
      PageDown: view === "week" ? addDays(d, 7) : shiftMonth(d, e.shiftKey ? 12 : 1), PageUp: view === "week" ? addDays(d, -7) : shiftMonth(d, e.shiftKey ? -12 : -1),
    } as Record<string, Day | undefined>)[e.key];
    if (!to) return;
    e.preventDefault();
    follow.current = "day";
    setDay(to);
  };

  const shown = view === "day" ? (width > 0 && width < 420 ? `${weekdayName(day, "short")}, ${formatDay(day)}` : longDay(day)) : view === "week" ? formatRange({ start: weekOf(day, weekStartsOn)[0], end: weekOf(day, weekStartsOn)[6] }) : view === "month" ? monthName(day) : day.slice(0, 4);
  const waiting = loading && !events.length;
  const shared: Shared = {
    day, today, on, openId, weekStartsOn, height, waiting, onDayKey, onOpenDay: openDay, onDay: setDay,
    onRest: (d) => { follow.current = "panel"; setWhole(d); setDay(d); },
    onEvent: (item) => { setDay(item.day); setOpenId(openId === item.event.id && item.day === day ? null : item.event.id); },
  };
  const unit = VIEWS.find((v) => v.value === view)!.label.toLowerCase();

  return (
    <Card as="section" ref={root} className={cx("ds-cal", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="calendar">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{shown}</h3>
        <div className="ds-cal__nav">
          <IconButton size="sm" icon={ArrowLeft01Icon} label={`The ${unit} before`} onClick={() => go(-1)} />
          <Button size="sm" variant="secondary" onClick={() => setDay(today)}>Today</Button>
          <IconButton size="sm" icon={ArrowRight01Icon} label={`The ${unit} after`} onClick={() => go(1)} />
        </div>
        <SegmentedControl size="sm" aria-label="View" options={VIEWS} value={view} onChange={setView} />
      </header>
      <ChartError text={error} onRetry={onRetry} />
      <div className="ds-cal__body">
        {/* On a phone a month has dots instead of names and needs less room */}
        <div className="ds-cal__main" ref={main} style={{ height: view === "month" && width < 420 ? Math.min(height, 312) : height }}>
          {width > 0 && (view === "month" ? <MonthGrid {...shared} narrow={width < 420} /> : view === "year" ? <YearGrid {...shared} /> : <TimeGrid key={view} {...shared} view={view} width={width} now={now} startHour={startHour} />)}
        </div>
        <DayPanel {...shared} id={uid} whole={whole === day} onWhole={() => setWhole(day)} view={view} events={events.length} error={!!error} lost={lost} onClose={() => setOpenId(null)} />
      </div>
      <Announce>{shown}</Announce>
    </Card>
  );
}

const DayNumber = ({ d, day, today }: { d: Day; day: Day; today: Day }) => <span className="ds-cal__num" data-today={d === today || undefined} data-picked={d === day || undefined}>{Number(d.slice(8))}</span>;
const spoken = (d: Day, items: DayItem[], today: Day) => `${longDay(d)}${d === today ? ", today" : ""}, ${items.length ? `${plural(items.length, "event")}: ${listed(items.map((i) => i.event.title))}` : "no events"}`;

/** A week's bars, or one day's: the strip over the hours, and the lines in a month */
function Bars({ days, on, fit, wholeOnly, openId, onEvent, onRest, short }: Pick<Shared, "on" | "openId" | "onEvent" | "onRest"> & { days: Day[]; fit: number; wholeOnly?: boolean; /** Without the time */ short?: boolean }) {
  const { bars, singles, more } = weekLines(days, on, fit, wholeOnly);
  return (
    <>
      {bars.map((b) => {
        const day = days[b.from];
        return (
          <button
            key={`${b.event.id}-${b.from}`} type="button" tabIndex={-1} className="ds-cal__bar" data-before={b.before || undefined} data-after={b.after || undefined} data-open={openId === b.event.id || undefined} title={b.event.title} aria-label={`${b.event.title}, ${hoursOf(b.event)}`}
            style={{ ...colorOf(b.event), gridColumn: `${b.from + 1} / ${b.to + 1}`, gridRow: b.row + 1 }} onClick={() => onEvent(on.get(day)!.find((i) => i.event === b.event)!)}
          >{b.event.title}</button>
        );
      })}
      {singles.map(({ item, col, row }) => (
        <button key={`${item.event.id}-${col}`} type="button" tabIndex={-1} className="ds-cal__line" data-open={openId === item.event.id || undefined} title={`${item.event.title}, ${hoursOf(item.event)}`} aria-label={`${item.event.title}, ${hoursOf(item.event)}`} style={{ ...colorOf(item.event), gridColumn: col + 1, gridRow: row + 1 }} onClick={() => onEvent(item)}>
          <i /><span>{item.event.title}</span>{!short && !item.before && <small>{formatHour(item.event.start!).replace(/ ([AP])M/, (_, x: string) => x.toLowerCase())}</small>}
        </button>
      ))}
      {more.map((n, c) => n > 0 && <button key={c} type="button" tabIndex={-1} className="ds-cal__more" style={{ gridColumn: c + 1, gridRow: Math.max(1, fit) }} aria-label={`${n} more on ${longDay(days[c])}`} onClick={() => onRest(days[c])}>+{n}</button>)}
    </>
  );
}

/* ---------- Day and week ---------- */

function TimeGrid({ view, width, now, startHour, ...shared }: Shared & { view: "day" | "week"; width: number; now: number; startHour: number }) {
  const { day, today, on, openId, weekStartsOn, waiting, onDayKey, onDay, onRest, onEvent } = shared;
  const scroll = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const week = view === "week";
  const all = week ? weekOf(day, weekStartsOn) : [day];
  // Seven columns on a phone would be 40px each: the days stay, and the hours of the chosen one are shown
  const one = week && width < 420;
  const days = one ? [day] : all;
  const each = (width - GUTTER) / days.length;
  const placed = days.map((d) => packDay(on.get(d) ?? [], Math.max(2, Math.floor(each / 64))));
  const first = Math.min(startHour * 60, ...placed.flat().filter((p) => !p.items[0].before).map((p) => p.from));
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = (Math.floor(first / 60) * HOUR) - 8;
    // Only where it opens: a calendar that scrolls by itself later on takes the page away from the person
  }, []);

  // In the order of the clock. For the arrows an event is a point: a day is far away, the next column of the same day is near
  const cards = placed.flatMap((list, c) => [...list].sort((a, b) => a.from - b.from || a.col - b.col).map((p) => ({ ...p, c, key: `${days[c]} ${p.items[0].event.id}` })));
  const boxes = new Map(cards.map((p) => [p.key, { x: p.c * 1500 + p.col * 20, y: p.from, width: 0, height: 0 }]));
  const order = cards.map((c) => c.key);
  const stop = focus && order.includes(focus) ? focus : order[0];
  const onCardKey = (e: KeyboardEvent, key: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to = boxStep(e.key, key, order, boxes);
    if (!to) return;
    e.preventDefault();
    scroll.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(to)}"]`)?.focus();
  };
  const strip = weekLines(days, on, 3, true).rows;
  const columns = { gridTemplateColumns: `${GUTTER}px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="ds-cal__scroll" ref={scroll}>
      <div className="ds-cal__top">
        {week && (
          <div className="ds-cal__heads" data-one={one || undefined} role="group" aria-label="Days" style={one ? undefined : columns}>
            {!one && <span />}
            {all.map((d) => (
              <button key={d} type="button" data-cell={d} tabIndex={d === day ? 0 : -1} aria-pressed={d === day} aria-current={d === today ? "date" : undefined} aria-label={spoken(d, on.get(d) ?? [], today)} onKeyDown={(e) => onDayKey(e, d)} onClick={() => onDay(d)}>
                <span>{weekdayName(d, "short")}</span><DayNumber d={d} day={day} today={today} />
              </button>
            ))}
          </div>
        )}
        {strip > 0 && (
          <div className="ds-cal__strip" style={columns}>
            <span>All day</span>
            <div style={{ gridColumn: `2 / ${days.length + 2}`, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}><Bars {...shared} days={days} fit={3} wholeOnly /></div>
          </div>
        )}
      </div>
      <div className="ds-cal__hours" style={{ ...columns, height: 24 * HOUR }}>
        <div className="ds-cal__clock" aria-hidden="true">{Array.from({ length: 23 }, (_, i) => <span key={i} style={{ top: (i + 1) * HOUR }}>{((i + 12) % 12) + 1} {i + 1 < 12 ? "AM" : "PM"}</span>)}</div>
        {days.map((d, c) => {
          const change = clockChange(d);
          return (
            <div key={d} className="ds-cal__col" data-picked={(week && !one && d === day) || undefined}>
              {change && (
                <div className="ds-cal__change" data-back={change.by < 0 || undefined} style={{ top: ((change.by > 0 ? change.at : change.at + change.by) / 60) * HOUR, height: (Math.abs(change.by) / 60) * HOUR }} title={change.by > 0 ? "The clocks go forward. This hour doesn't exist" : "The clocks go back. This hour comes twice"}>
                  {/* Where an event covers it, the sentence beside the calendar says it */}
                  {!placed[c].some((p) => p.from < Math.min(change.at, change.at + change.by) + 20 && p.to > Math.min(change.at, change.at + change.by)) && <span>{change.by > 0 ? "Clocks go forward" : "Clocks go back"}</span>}
                </div>
              )}
              {waiting && <Skeleton className="ds-cal__ghost" width="auto" height={HOUR * (1 + (c % 2))} style={{ top: (9 + ((c * 3) % 5)) * HOUR }} />}
              {placed[c].map((p) => {
                const [item, ...rest] = p.items;
                const { event } = item;
                const key = `${d} ${event.id}`;
                const top = (p.from / 60) * HOUR;
                const high = (Math.min(WHOLE, p.to) / 60) * HOUR - top - 2;
                const box = { top, height: Math.max(20, high), insetInlineStart: `calc(${(p.col / p.cols) * 100}% + 1px)`, width: `calc(${(p.wide / p.cols) * 100}% - 3px)` };
                const move = { "data-card": key, tabIndex: key === stop ? 0 : -1, onFocus: () => setFocus(key), onKeyDown: (e: KeyboardEvent) => onCardKey(e, key) };
                if (rest.length) return <button key={key} type="button" {...move} className="ds-cal__rest" style={box} aria-label={`${p.items.length} more on ${longDay(d)}: ${listed(p.items.map((i) => i.event.title))}`} onClick={() => onRest(d)}>+{p.items.length}</button>;
                const across = (each * p.wide) / p.cols;
                const low = high < 34;
                // Next to another one in a week there may be 30px: the name runs down the card then
                const thin = across < 44;
                const faces = high >= 84 && across >= 60 && !!event.people?.length;
                const past = event.end !== undefined && event.end <= now;
                return (
                  <button
                    key={key} type="button" {...move} className="ds-cal__card" data-low={(low && !thin) || undefined} data-thin={thin || undefined} data-past={past || undefined} data-open={(openId === event.id && d === day) || undefined} data-before={item.before || undefined} data-after={item.after || undefined}
                    style={{ ...box, ...colorOf(event), "--lines": Math.max(1, Math.floor((high - (faces ? 48 : 22)) / 16)) } as CSSProperties} title={`${event.title}, ${hoursOf(event)}`}
                    aria-label={`${event.title}, ${hoursOf(event)}, ${longDay(d)}${event.people?.length ? `, with ${listed(event.people.map((x) => x.name))}` : ""}`} aria-expanded={openId === event.id && d === day} onClick={() => onEvent(item)}
                  >
                    {!(thin && low) && <strong>{event.title}</strong>}
                    {!thin && !(low && across < 100) && <span>{item.before && !item.after ? `Until ${formatHour(event.end!)}` : low || item.after ? formatHour(event.start!) : hoursOf(event)}</span>}
                    {faces && <AvatarGroup size={20} max={3} aria-hidden="true">{event.people!.map((x) => <Avatar key={x.name} {...x} />)}</AvatarGroup>}
                  </button>
                );
              })}
              {d === today && <b className="ds-cal__now" style={{ top: (wallMinutes(now) / 60) * HOUR }} aria-hidden="true" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Month ---------- */

function MonthGrid({ narrow, ...shared }: Shared & { narrow: boolean }) {
  const { day, today, on, height, weekStartsOn, waiting, onDay, onDayKey } = shared;
  const weeks = monthWeeks(day, weekStartsOn);
  const fit = Math.max(1, Math.floor(((height - 24) / weeks.length - 29) / LINE));
  return (
    <div className="ds-cal__month" role="grid" aria-label={monthName(day)} data-narrow={narrow || undefined}>
      <div role="row" className="ds-cal__names">{weeks[0].map((d) => <span key={d} role="columnheader" aria-label={weekdayName(d, "long")}>{weekdayName(d, "short")}</span>)}</div>
      {weeks.map((days, w) => (
        <div key={days[0]} role="rowgroup" className="ds-cal__week">
          <div role="row" className="ds-cal__cells">
            {days.map((d) => (
              <div
                key={d} role="gridcell" data-cell={d} tabIndex={d === day ? 0 : -1} aria-selected={d === day} aria-current={d === today ? "date" : undefined} data-other={monthOf(d) !== monthOf(day) || undefined}
                aria-label={spoken(d, on.get(d) ?? [], today)} onKeyDown={(e) => onDayKey(e, d)} onClick={() => onDay(d)}
              >
                <DayNumber d={d} day={day} today={today} />
                {narrow && <span className="ds-cal__dots">{(on.get(d) ?? []).slice(0, 3).map((i) => <i key={i.event.id} style={colorOf(i.event)} />)}</span>}
              </div>
            ))}
          </div>
          {!narrow && <div className="ds-cal__lines"><Bars {...shared} days={days} fit={fit} short />{waiting && <span className="ds-cal__soon" style={{ gridColumn: ((w * 2) % 6) + 1 }}><Skeleton height={14} /></span>}</div>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Year ---------- */

function YearGrid({ day, today, on, weekStartsOn, onDay, onDayKey, onOpenDay }: Shared) {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${day.slice(0, 4)}-01-01`, i));
  return (
    <div className="ds-cal__year">
      {months.map((m) => {
        const weeks = weeksOf(m, weekStartsOn);
        return (
          <div key={m} role="grid" aria-label={monthName(m)}>
            <h4>{monthName(m).split(" ")[0]}</h4>
            <div role="row">{weeks[1].map((d, i) => <span key={i} role="columnheader" aria-label={d ? weekdayName(d, "long") : undefined}>{d && weekdayName(d, "short").slice(0, 1)}</span>)}</div>
            {weeks.map((days, w) => (
              <div key={w} role="row">
                {days.map((d, i) => d ? (
                  <div
                    key={d} role="gridcell" data-cell={d} tabIndex={d === day ? 0 : -1} aria-selected={d === day} aria-current={d === today ? "date" : undefined} aria-label={spoken(d, on.get(d) ?? [], today)} data-busy={Math.min(3, on.get(d)?.length ?? 0) || undefined}
                    onKeyDown={(e) => onDayKey(e, d)} onClick={() => onDay(d)} onDoubleClick={() => onOpenDay(d)}
                  ><DayNumber d={d} day={day} today={today} /></div>
                ) : <span key={i} role="gridcell" />)}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- The chosen day ---------- */

function DayPanel({ id, view, whole, onWhole, day, on, openId, waiting, events, error, lost, onEvent, onOpenDay, onClose }: Shared & { id: string; view: CalendarView; whole: boolean; onWhole: () => void; events: number; error: boolean; lost: number; onClose: () => void }) {
  const items = on.get(day) ?? [];
  const isOpen = (i: DayItem) => i.event.id === openId;
  // The one that is open is never behind "9 more"
  const change = clockChange(day);
  const list = whole || items.length <= FEW + 1 ? items : items.filter((i, at) => at < FEW || isOpen(i));
  return (
    <div className="ds-cal__panel" role="region" aria-labelledby={`${id}d`} onKeyDown={(e) => { if (e.key !== "Escape" || !openId || e.defaultPrevented) return; e.preventDefault(); onClose(); }}>
      <div className="ds-cal__date">
        <h4 id={`${id}d`} tabIndex={-1}>{view === "day" ? "Events" : `${weekdayName(day, "short")}, ${shortDay(day)}`}</h4>
        {view !== "day" && <button type="button" onClick={() => onOpenDay(day)} aria-label={`Open ${longDay(day)}`}>Open day</button>}
      </div>
      {waiting ? [70, 50, 62].map((w) => <Skeleton key={w} line={40} width={`${w}%`} />) : !items.length ? !(error && !events) && <p>{events ? "Nothing on this day." : "No events yet. They show up here once a calendar is connected."}</p> : (
        <ul>
          {list.map((i) => {
            const { event } = i;
            const open = isOpen(i);
            const join = event.joinUrl && /^https?:\/\//i.test(event.joinUrl) ? event.joinUrl : undefined;
            const more = !!(event.people?.length || event.location || event.note || join);
            const words = <><i /><span title={event.title}>{event.title}</span><small>{hoursOf(event)}</small></>;
            return (
              <li key={event.id} style={colorOf(event)}>
                <button type="button" className="ds-cal__event" aria-expanded={open} onClick={() => onEvent(i)}>{words}</button>
                <Fold open={open}>
                  <div className="ds-cal__facts">
                    {event.location && <p>{event.location}</p>}
                    {!!event.people?.length && <ul aria-label="People">{event.people.map((p) => <li key={p.name}><Avatar size={20} {...p} aria-hidden="true" /><span title={p.name}>{p.name}</span></li>)}</ul>}
                    {event.note && <p>{event.note}</p>}
                    {join && <a href={join} target="_blank" rel="noreferrer" aria-label={`Join ${event.title}`}>Join</a>}
                    {!more && <p>No people, place or note.</p>}
                  </div>
                </Fold>
              </li>
            );
          })}
        </ul>
      )}
      {list.length < items.length && <button type="button" onClick={onWhole}>{items.length - list.length} more</button>}
      {change && <p className="ds-cal__lost">The clocks go {change.by > 0 ? `forward at ${wallText(change.at)}: ${wallText(change.at)} to ${wallText(change.at + change.by)} doesn't exist` : `back at ${wallText(change.at)}: ${wallText(change.at + change.by)} to ${wallText(change.at)} comes twice`} on this day.</p>}
      {lost > 0 && <p className="ds-cal__lost">{plural(lost, "event")} without a usable time {lost === 1 ? "is" : "are"} not shown.</p>}
    </div>
  );
}

const css = `
.ds-cal.ds-cal { container-type: inline-size; gap: 0; padding: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); overflow: clip; }
.ds-cal header { display: flex; align-items: center; gap: 8px 12px; padding: 10px 16px; }
.ds-cal :is(h3, h4, p) { margin: 0; }
.ds-cal h3 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; line-height: 24px; font-weight: 500; border-radius: var(--ds-radius-sm); }
.ds-cal h4 { font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cal__nav { flex: none; display: flex; align-items: center; gap: 4px; }
.ds-cal :is(h3, h4, a, button):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-cal > .ds-cherr { margin: 0 16px 12px; }
.ds-cal > .ds-cherr + div { margin-top: 0; }
.ds-cal__body { display: grid; grid-template-columns: minmax(0, 1fr); border-top: 0.5px solid var(--ds-border); }
.ds-cal__main { min-width: 0; }
.ds-cal__num { display: inline-grid; place-items: center; position: relative; box-sizing: border-box; min-width: 22px; height: 22px; padding: 0 2px; border-radius: var(--ds-radius); font-variant-numeric: tabular-nums; }
.ds-cal__num[data-today] { color: var(--ds-accent-ink); font-weight: 500; }
.ds-cal__num[data-today]::after { content: ""; position: absolute; bottom: 1px; width: 4px; height: 4px; border-radius: 2px; background: var(--ds-accent); }
.ds-cal__num[data-picked] { background: var(--ds-primary); color: var(--ds-on-primary); font-weight: 500; }

/* Bars and lines */
/* No weight, so that each of them can be drawn below */
.ds-cal :where(.ds-cal__bar, .ds-cal__line, .ds-cal__more, .ds-cal__card, .ds-cal__rest, .ds-cal__heads button, .ds-cal__event) { all: unset; box-sizing: border-box; cursor: pointer; }
.ds-cal .ds-cal__bar { height: 18px; margin: 1px 2px; padding: 0 6px; border-radius: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 18px; background: color-mix(in srgb, var(--cal) 18%, var(--ds-surface)); }
.ds-cal .ds-cal__bar[data-before] { margin-inline-start: 0; border-start-start-radius: 0; border-end-start-radius: 0; }
.ds-cal .ds-cal__bar[data-after] { margin-inline-end: 0; border-start-end-radius: 0; border-end-end-radius: 0; }
.ds-cal .ds-cal__line { display: flex; align-items: center; gap: 5px; min-width: 0; height: 18px; margin: 1px 2px; padding: 0 4px; border-radius: 4px; font-size: 12px; line-height: 18px; }
.ds-cal__line i { flex: none; width: 3px; height: 12px; border-radius: 2px; background: var(--cal); }
.ds-cal__line span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ds-cal__line small { font-size: 11px; color: var(--ds-muted); }
.ds-cal .ds-cal__line:is(:hover, [data-open]), .ds-cal .ds-cal__more:hover { background: var(--ds-subtle-strong); }
.ds-cal .ds-cal__bar:is(:hover, [data-open]) { background: color-mix(in srgb, var(--cal) 34%, var(--ds-surface)); }
.ds-cal .ds-cal__more { justify-self: start; height: 18px; margin: 1px 2px; padding: 0 6px; border-radius: 4px; font-size: 12px; line-height: 18px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }

/* Day and week */
.ds-cal__scroll { height: 100%; overflow: hidden auto; }
.ds-cal__top { position: sticky; z-index: 3; top: 0; background: var(--ds-surface); border-bottom: 0.5px solid var(--ds-border); }
.ds-cal__heads, .ds-cal__strip, .ds-cal__hours { display: grid; }
.ds-cal__heads[data-one] { grid-template-columns: repeat(7, minmax(0, 1fr)); padding-inline: 8px; }
.ds-cal .ds-cal__heads button { display: flex; align-items: center; justify-content: center; gap: 4px; height: 36px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; }
.ds-cal .ds-cal__heads button:hover { background: var(--ds-subtle); }
.ds-cal__heads[data-one] button { flex-direction: column; gap: 0; height: 48px; }
.ds-cal__heads .ds-cal__num { font-size: 13px; }
.ds-cal__heads .ds-cal__num:not([data-picked], [data-today]) { color: var(--ds-ink); }
.ds-cal .ds-cal__heads button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cal__strip { padding-block: 3px; }
.ds-cal__strip > span { padding-inline-end: 8px; text-align: end; font-size: 11px; line-height: 20px; color: var(--ds-muted); }
.ds-cal__strip > div { display: grid; grid-auto-rows: 20px; min-width: 0; }
.ds-cal__hours { position: relative; }
.ds-cal__clock span { position: absolute; inset-inline-start: 0; width: ${GUTTER - 8}px; text-align: end; font-size: 11px; line-height: 16px; margin-top: -8px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cal__col { position: relative; min-width: 0; border-inline-start: 0.5px solid var(--ds-border); background-image: linear-gradient(to bottom, var(--ds-grid-line) 1px, transparent 1px); background-size: 100% ${HOUR}px; }
.ds-cal__ghost { position: absolute; inset-inline: 2px 3px; }
.ds-cal .ds-cal__card { position: absolute; z-index: 1; display: flex; flex-direction: column; padding: 3px 3px 2px 9px; overflow: hidden; border-radius: 5px; background: color-mix(in srgb, var(--cal) 16%, var(--ds-surface)); box-shadow: 0 0 0 1px var(--ds-surface); }
.ds-cal__card::before { content: ""; position: absolute; inset-block: 3px; inset-inline-start: 3px; width: 3px; border-radius: 2px; background: var(--cal); }
.ds-cal .ds-cal__card:is(:hover, [data-open]) { background: color-mix(in srgb, var(--cal) 30%, var(--ds-surface)); }
.ds-cal .ds-cal__card[data-before] { border-start-start-radius: 0; border-start-end-radius: 0; }
.ds-cal .ds-cal__card[data-after] { border-end-start-radius: 0; border-end-end-radius: 0; }
.ds-cal__card strong { flex: none; font-size: 12px; line-height: 16px; font-weight: 500; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); }
.ds-cal__card > span { font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.ds-cal__card > div { margin-top: auto; }
.ds-cal .ds-cal__card[data-low] { flex-direction: row; align-items: baseline; gap: 6px; padding-block: 1px; }
.ds-cal__card[data-low] strong { flex: 0 1 auto; min-width: 0; display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-cal__card[data-low] > span { flex: 1 1 0; min-width: 0; text-overflow: clip; }
/* On the name only: on the card it would turn the sides that place it */
.ds-cal .ds-cal__card[data-thin] { padding: 4px 2px 4px 8px; }
.ds-cal__card[data-thin] strong { display: block; writing-mode: vertical-rl; min-height: 0; max-height: 100%; white-space: nowrap; text-overflow: ellipsis; }
.ds-cal__card[data-past] :is(strong, span) { color: var(--ds-muted); }
.ds-cal .ds-cal__rest { position: absolute; z-index: 1; display: grid; place-items: center; border-radius: 5px; font-size: 12px; color: var(--ds-muted); background: var(--ds-subtle-strong-solid); box-shadow: 0 0 0 1px var(--ds-surface); font-variant-numeric: tabular-nums; }
.ds-cal .ds-cal__rest:hover { color: var(--ds-ink); }
.ds-cal :is(.ds-cal__card, .ds-cal__rest):focus-visible { z-index: 2; outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cal__change { position: absolute; inset-inline: 0; overflow: hidden; background: repeating-linear-gradient(135deg, var(--ds-border-strong) 0 1px, transparent 1px 6px), var(--ds-surface); }
.ds-cal__change[data-back] { background: var(--ds-subtle-strong); }
.ds-cal__change span { display: block; width: fit-content; max-width: 100%; box-sizing: border-box; padding: 0 5px; overflow: hidden; white-space: nowrap; background: var(--ds-surface); font-size: 11px; line-height: 14px; color: var(--ds-muted); }
.ds-cal__change[data-back] span { background: none; }
/* Under the cards, or it would cross out their names. Its dot stands above them */
.ds-cal__now { position: absolute; inset-inline: 0; height: 2px; margin-top: -1px; background: var(--ds-accent); pointer-events: none; }
.ds-cal__now::before { content: ""; position: absolute; z-index: 2; inset-inline-start: -4px; top: -3px; width: 8px; height: 8px; border-radius: 4px; background: var(--ds-accent); }

/* Month */
.ds-cal__month { display: flex; flex-direction: column; height: 100%; }
.ds-cal__names, .ds-cal__cells, .ds-cal__lines { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.ds-cal__names { flex: none; height: 24px; align-items: center; text-align: center; font-size: 11px; color: var(--ds-muted); }
.ds-cal__week { flex: 1; min-height: 0; position: relative; border-top: 0.5px solid var(--ds-border); }
.ds-cal__cells { height: 100%; }
.ds-cal__cells > div { min-width: 0; padding: 3px 4px; cursor: pointer; outline: none; }
.ds-cal__cells > div + div { border-inline-start: 0.5px solid var(--ds-border); }
.ds-cal__cells > div:hover { background: var(--ds-subtle); }
.ds-cal__cells > [data-other] .ds-cal__num:not([data-picked]) { color: var(--ds-muted); }
.ds-cal__cells > div:focus-visible, .ds-cal__year [data-cell]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-sm); }
.ds-cal__lines { position: absolute; inset-inline: 0; top: 28px; grid-auto-rows: 20px; pointer-events: none; }
.ds-cal__lines > button { pointer-events: auto; }
.ds-cal__soon { grid-row: 1; padding: 3px 4px; }
.ds-cal__month[data-narrow] .ds-cal__cells > div { display: grid; justify-items: center; align-content: start; gap: 4px; }
.ds-cal__dots { display: flex; gap: 3px; }
.ds-cal__dots i { width: 5px; height: 5px; border-radius: 3px; background: var(--cal); }

/* Year */
.ds-cal__year { box-sizing: border-box; display: grid; grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); gap: 16px 20px; height: 100%; padding: 12px 16px; overflow: hidden auto; }
.ds-cal__year h4 { padding-inline-start: 4px; }
.ds-cal__year [role="row"] { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; }
.ds-cal__year [role="columnheader"] { font-size: 10px; line-height: 16px; color: var(--ds-muted); }
.ds-cal__year [role="gridcell"] { height: 20px; font-size: 11px; line-height: 20px; }
.ds-cal__year [data-cell] { cursor: pointer; outline: none; }
.ds-cal__year .ds-cal__num { min-width: 18px; height: 18px; border-radius: 5px; }
/* Quiet by default: how much there is on a day is a shade, and in words in its name */
.ds-cal__year [data-busy="1"] .ds-cal__num:not([data-picked]) { background: color-mix(in srgb, var(--ds-slate) 14%, var(--ds-surface)); }
.ds-cal__year [data-busy="2"] .ds-cal__num:not([data-picked]) { background: color-mix(in srgb, var(--ds-slate) 28%, var(--ds-surface)); }
.ds-cal__year [data-busy="3"] .ds-cal__num:not([data-picked]) { background: color-mix(in srgb, var(--ds-slate) 44%, var(--ds-surface)); }
.ds-cal__year [data-cell]:hover .ds-cal__num:not([data-picked]) { box-shadow: 0 0 0 1px var(--ds-border-strong); }

/* The chosen day */
.ds-cal__panel { box-sizing: border-box; min-width: 0; padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-cal__date { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.ds-cal__date h4 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cal :is(.ds-cal__date > button, .ds-cal__panel > button) { all: unset; flex: none; padding: 2px 6px; margin-inline-end: -6px; border-radius: var(--ds-radius-sm); font-size: 12px; line-height: 16px; color: var(--ds-muted); cursor: pointer; }
.ds-cal :is(.ds-cal__date > button, .ds-cal__panel > button):hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-cal :is(.ds-cal__date > button, .ds-cal__panel > button, .ds-cal__event):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-cal ul { list-style: none; margin: 0; padding: 0; }
.ds-cal__panel > ul { margin-inline: -8px; }
.ds-cal .ds-cal__event { display: grid; grid-template-columns: 3px minmax(0, 1fr); gap: 0 8px; width: 100%; padding: 5px 8px; border-radius: var(--ds-radius); }
.ds-cal .ds-cal__event:hover { background: var(--ds-subtle); }
.ds-cal .ds-cal__event[aria-expanded="true"] { background: var(--ds-subtle-strong); }
.ds-cal__event i { grid-row: 1 / 3; border-radius: 2px; background: var(--cal); }
.ds-cal__event span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cal .ds-cal__event[aria-expanded="true"] span { white-space: normal; overflow-wrap: anywhere; }
.ds-cal__event small { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cal__facts { display: grid; gap: 8px; padding: 8px 8px 12px 19px; overflow-wrap: anywhere; }
.ds-cal__facts li { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-cal__facts li > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cal__facts a { justify-self: start; padding: 3px 10px; border-radius: var(--ds-radius); box-shadow: 0 0 0 1px var(--ds-border-strong); font-size: 13px; line-height: 18px; font-weight: 500; color: var(--ds-ink); text-decoration: none; }
.ds-cal__facts a:hover { background: var(--ds-subtle); }
.ds-cal__panel p { color: var(--ds-muted); text-wrap: pretty; }
.ds-cal .ds-cal__lost { margin-top: 8px; font-size: 12px; line-height: 16px; }

@container (min-width: 700px) {
  .ds-cal__body { grid-template-columns: minmax(0, 1fr) 208px; }
  .ds-cal__panel { height: 0; min-height: 100%; overflow-y: auto; border-top: 0; border-inline-start: 0.5px solid var(--ds-border); }
}
@container (max-width: 520px) {
  .ds-cal header { flex-wrap: wrap; }
  .ds-cal header > :last-child { flex-basis: 100%; }
}
@media (pointer: coarse) { .ds-cal__year [role="gridcell"] { height: 28px; } }
`;
