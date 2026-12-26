import { formatDate } from "./format";
import { localDay, shortDay, type Day } from "./days";

/* The hours of a day as the clock on the wall shows them, also on the days when it is changed */

const MIN = 60_000;
const WHOLE = 1440;
/** What the clock on the wall says, in minutes since midnight */
export const wallMinutes = (t: number) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
/** Midnight at the start of a day, or `plus` days later */
export const midnightOf = (d: Day, plus = 0) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)) + plus).getTime();

/**
 * When the clocks change on this day, or null. `at` is what the clock said when it was changed, in minutes since
 * midnight. `by` is 60 when they go forward: the time from `at` to `at + by` doesn't exist. It is -60 when they go
 * back: the time from `at + by` to `at` comes twice
 */
export function clockChange(day: Day): { at: number; by: number } | null {
  const [from, to] = [midnightOf(day), midnightOf(day, 1)];
  const by = WHOLE - Math.round((to - from) / MIN);
  if (!by) return null;
  const zone = new Date(from).getTimezoneOffset();
  for (let t = from; t < to; t += 15 * MIN) if (new Date(t).getTimezoneOffset() !== zone) return { at: wallMinutes(t) + (by > 0 ? -by : -by), by };
  // Changed at midnightOf itself
  return { at: by > 0 ? 0 : WHOLE, by };
}
/** Whether the clock says this time twice, because it goes back that day */
export const saidTwice = (t: number) => { const c = clockChange(localDay(t)); const m = wallMinutes(t); return !!c && c.by < 0 && m >= c.at + c.by && m < c.at; };

/** "9 AM", "9:30 AM", with the zone "9 AM EST" */
export const formatHour = (t: number, zone?: boolean) => formatDate(t, { hour: "numeric", minute: "2-digit", ...(zone && { timeZoneName: "short" }) }).replace(/:00(?= )/, "").replace(/\u202f/g, " ");
/** The same from minutes since midnight */
export const wallText = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""} ${m % WHOLE < 720 ? "AM" : "PM"}`;
/** 9 – 9:30 AM. With the zone when the clocks change in between, or 1:30 would be said for two moments */
export function formatHours(start: number, end: number): string {
  const zone = new Date(start).getTimezoneOffset() !== new Date(end).getTimezoneOffset() || saidTwice(start) || saidTwice(end);
  const [a, b] = [formatHour(start, zone), formatHour(end, zone)];
  if (localDay(start) !== localDay(end) && localDay(end - 1) !== localDay(start)) return `${shortDay(localDay(start))}, ${a} – ${shortDay(localDay(end))}, ${b}`;
  if (end <= start) return a;
  // The same zone is said once
  if (zone && a.split(" ").pop() === b.split(" ").pop()) return `${formatHour(start)} – ${b}`;
  return !zone && a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}
