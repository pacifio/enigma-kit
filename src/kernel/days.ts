/*
 * Days in a calendar, not moments: a timestamp turns into the day before as soon as somebody opens it in another time
 * zone. Counted in UTC, so no clock change makes one 23 hours long.
 */
import { formatDate } from "./format";

/** A day in a calendar: "2026-12-26" */
export type Day = string;
/** Both days belong to it */
export type DayRange = { start: Day; end: Day };

const DAY = 86_400_000;
const ms = (d: Day) => Date.parse(`${d}T00:00:00Z`);
const dayOf = (t: number): Day => new Date(t).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");
/** The day it is right now where the person is */
export const localDay = (t: number): Day => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** n days on, or back */
export const addDays = (d: Day, n: number): Day => dayOf(ms(d) + n * DAY);
/** Both ends count */
export const countDays = (r: DayRange) => Math.round((ms(r.end) - ms(r.start)) / DAY) + 1;
/** 0 for Sunday */
export const weekdayOf = (d: Day) => new Date(ms(d)).getUTCDay();
/** The first of its month, which also stands for the month */
export const monthOf = (d: Day): Day => `${d.slice(0, 7)}-01`;
/** The first of the month n months on */
export const addMonths = (d: Day, n: number): Day => dayOf(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 + n, 1));
/** The same day n months on. January 31 becomes February 28, not March 3 */
export const shiftMonth = (d: Day, n: number): Day => {
  const first = addMonths(d, n);
  const last = addDays(addMonths(first, 1), -1);
  const same = `${first.slice(0, 8)}${d.slice(8)}`;
  return same > last ? last : same;
};
/** Kept between two days, either of which may be missing */
export const clampDay = (d: Day, min?: Day, max?: Day): Day => (min && d < min ? min : max && d > max ? max : d);
/** Six weeks, so the panel keeps its height from month to month. null where a day belongs to another month */
export const weeksOf = (month: Day, weekStartsOn: number): (Day | null)[][] => {
  const start = addDays(month, -((weekdayOf(month) - weekStartsOn + 7) % 7));
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)).map((d) => (monthOf(d) === month ? d : null)));
};

const utc = (o: Intl.DateTimeFormatOptions) => {
  const how = { ...o, timeZone: "UTC" };
  // What isn't a day comes back as it was. The formatter is made with the first day it writes: everyone loads this file
  return (d: Day) => (Number.isNaN(ms(d)) ? d : formatDate(ms(d), how));
};
/** December 2026 */
export const monthName = utc({ month: "long", year: "numeric" });
/** Saturday, December 26, 2026 */
export const longDay = utc({ weekday: "long", month: "long", day: "numeric", year: "numeric" });
/** Dec 26 */
export const shortDay = utc({ month: "short", day: "numeric" });
const weekdays = { long: utc({ weekday: "long" }), short: utc({ weekday: "short" }) };
/** Saturday, or Sat */
export const weekdayName = (d: Day, form: "long" | "short") => weekdays[form](d);
/** Dec 26, 2026 */
export const formatDay = utc({ month: "short", day: "numeric", year: "numeric" });
/** Dec 1 – 12, 2026. What both ends share is said once */
export function formatRange({ start, end }: DayRange): string {
  if (start === end) return formatDay(start);
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${formatDay(start)} – ${formatDay(end)}`;
  return `${shortDay(start)} – ${monthOf(start) === monthOf(end) ? Number(end.slice(8)) : shortDay(end)}, ${end.slice(0, 4)}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/**
 * What people type: 2026-12-26, Dec 26, 26 December 2026, 12/26/2026, 26.12.2026, today, yesterday. Without a year it
 * is the last such day up to `today`. null when it isn't a day, also for February 30.
 */
export function parseDay(text: string, today: Day): Day | null {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/, "$1").replace(/\s+/g, " ");
  if (t === "today") return today;
  if (t === "yesterday") return addDays(today, -1);
  let y: string | undefined;
  let m = 0;
  let d = 0;
  const named = (s: string) => (s.length >= 3 ? MONTHS.findIndex((x, i) => s.startsWith(x) && monthName(`2026-${pad(i + 1)}-01`).toLowerCase().startsWith(s.replace(/^sept$/, "sep"))) + 1 : 0);
  let f: RegExpMatchArray | null;
  if ((f = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [f[1], Number(f[2]), Number(f[3])];
  else if ((f = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/))) {
    [m, d, y] = [Number(f[1]), Number(f[2]), f[3]];
    // 26/12 can only be read one way
    if (m > 12) [m, d] = [d, m];
  } else if ((f = t.match(/^(\d{1,2})\. ?(\d{1,2})\.? ?(\d{4}|\d{2})?$/))) [d, m, y] = [Number(f[1]), Number(f[2]), f[3]];
  else if ((f = t.match(/^([a-z]+)\.? (\d{1,2})(?:,? (\d{4}))?$/))) [m, d, y] = [named(f[1]), Number(f[2]), f[3]];
  else if ((f = t.match(/^(\d{1,2})\.? ([a-z]+)\.?(?:,? (\d{4}))?$/))) [d, m, y] = [Number(f[1]), named(f[2]), f[3]];
  else return null;
  const make = (year: string) => {
    const day = `${year}-${pad(m)}-${pad(d)}`;
    return m >= 1 && m <= 12 && d >= 1 && !Number.isNaN(ms(day)) && dayOf(ms(day)) === day ? day : null;
  };
  if (y) return make(y.length === 2 ? `20${y}` : y);
  const year = Number(today.slice(0, 4));
  const here = make(String(year));
  return here && here > today ? make(String(year - 1)) : here;
}

/** One entry for every day from the first to the last, at most the latest `max`. A day nobody sent is null */
export function everyDay<T extends { day: Day }>(days: T[], max = Infinity): { day: Day; entry: T | null }[] {
  const by = new Map(days.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d.day)).map((d) => [d.day, d]));
  const all = [...by.keys()].sort();
  if (!all.length) return [];
  const end = all[all.length - 1];
  const n = Math.min(max, countDays({ start: all[0], end }));
  return Array.from({ length: n }, (_, i) => addDays(end, i - n + 1)).map((day) => ({ day, entry: by.get(day) ?? null }));
}

/** The same number of days, right before */
export const daysBefore = (p: DayRange): DayRange => ({ start: addDays(p.start, -countDays(p)), end: addDays(p.start, -1) });

/** "Nov 27 – Dec 26, compared with Oct 28 – Nov 26". Years only where they differ. */
export function comparedDays(now: DayRange, before?: DayRange): string {
  const years = new Set([now, before].flatMap((r) => (r ? [r.start.slice(0, 4), r.end.slice(0, 4)] : [])));
  const write = (r: DayRange) => (years.size > 1 ? formatRange(r) : formatRange(r).replace(/, \d{4}$/, ""));
  return `${write(now)}${before ? `, compared with ${write(before)}` : ""}`;
}
