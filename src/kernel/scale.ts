/* Scales and ticks for every time axis and chart */

import { formatDate, formatClock } from "./format";

export type Scale = ((v: number) => number) & { invert: (px: number) => number; domain: [number, number]; range: [number, number] };

export function linear(domain: [number, number], range: [number, number], clamp = false): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  // A zero-length domain (a run that just started) maps everything to the start instead of NaN
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const lo = Math.min(r0, r1);
  const hi = Math.max(r0, r1);
  const f = (v: number) => {
    const px = r0 + (v - d0) * k;
    return clamp ? Math.min(hi, Math.max(lo, px)) : px;
  };
  return Object.assign(f, { invert: (px: number) => (k === 0 ? d0 : d0 + (px - r0) / k), domain, range });
}

/** Round value ticks (0, 2, 4 …) – at most about `count` of them, always covering max */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [Number.isFinite(min) ? min : 0];
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-12) ?? 10 * mag;
  const from = Math.floor(min / step + 1e-9) * step;
  const to = Math.ceil(max / step - 1e-9) * step;
  const out: number[] = [];
  for (let i = 0; from + i * step <= to + step * 1e-6; i++) out.push(Number((from + i * step).toPrecision(12)));
  return out;
}

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;
const STEPS = [50, 100, 250, 500, S, 2 * S, 5 * S, 10 * S, 15 * S, 30 * S, M, 2 * M, 5 * M, 10 * M, 15 * M, 30 * M, H, 2 * H, 3 * H, 6 * H, 12 * H, D, 2 * D, 7 * D];

/** Time ticks from 0 that keep at least `minPx` between labels */
export function timeTicks(length: number, width: number, minPx = 64): number[] {
  if (!(length > 0) || !(width > 0)) return [0];
  // At most 1,000: a missing start makes a length of decades, and the ticks for it would fill the memory
  const step = STEPS.find((s) => (s / length) * width >= minPx && length / s <= 1000) ?? Math.ceil(length / (7 * D)) * 7 * D;
  const out: number[] = [];
  for (let t = 0; t <= length; t += step) out.push(t);
  return out;
}

/**
 * The span a live axis shows. It grows in round steps, so bars keep still while a run gets longer and only now and
 * then glide to a new scale – instead of every bar shrinking a little on every tick.
 */
export function axisSpan(length: number, min = 10 * S): number {
  const need = Math.max(min, length * 1.04);
  for (const base of [10 * S, M, H, D]) {
    for (const m of [1, 1.5, 2, 3, 4.5, 6, 9, 12, 18, 24, 36, 48]) if (base * m >= need && base * m <= base * 60) return base * m;
  }
  return Math.ceil(need / D) * D;
}

/** `days` after the midnight that is closest to `t` */
const midnight = (t: number, days: number) => {
  const d = new Date(t + 12 * H);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};

/**
 * An axis over real hours, epoch ms. timeTicks counts from the start, people read round ones: 2 AM, 4 AM, or Mon, Tue.
 * Under ten minutes it counts from the start after all, because the time of day says little then
 */
export function clockAxis(since: number, until: number, width: number, minPx = 84): { ticks: number[]; label: (at: number, exact?: boolean) => string } {
  const length = until - since;
  const ticks = timeTicks(length, width, minPx);
  if (length < 600_000) return { ticks: ticks.map((t) => since + t), label: (at) => formatClock(at - since) };
  const step = ticks[1] ?? length;
  const zone = new Date(since).getTimezoneOffset() * 60_000;
  const first = Math.ceil((since - zone) / step) * step + zone;
  const days = step >= 86_400_000;
  return {
    // Days are counted in the calendar, or they would leave midnight when the clocks change on the way
    ticks: Array.from({ length: Math.max(0, Math.floor((until - first) / step) + 2) }, (_, i) => (days ? midnight(first, (i * step) / D) : first + i * step)).filter((t) => t >= since && t <= until),
    label: (at, exact) => formatDate(at, days && !exact ? { weekday: "short", day: "numeric" } : { ...(days && { weekday: "short" }), hour: "numeric", minute: "2-digit" }).replace(":00 ", " "),
  };
}

/* ---------- A calendar axis ---------- */

type CalendarUnit = "second" | "minute" | "hour" | "day" | "month";
const CALENDAR_STEPS: [CalendarUnit, number, number][] = [
  ...[1, 2, 5, 10, 15, 30].map((n): [CalendarUnit, number, number] => ["second", n, n * S]), ...[1, 2, 5, 10, 15, 30].map((n): [CalendarUnit, number, number] => ["minute", n, n * M]),
  ...[1, 2, 3, 6, 12].map((n): [CalendarUnit, number, number] => ["hour", n, n * H]), ...[1, 2, 7, 14, 28].map((n): [CalendarUnit, number, number] => ["day", n, n * D]),
  ...[2, 3, 6, 12].map((n): [CalendarUnit, number, number] => ["month", n, n * 28 * D]),
];
const say = (at: number, how: Intl.DateTimeFormatOptions) => formatDate(at, how);
/** Days since a Monday, by the calendar of this place */
const dayOf = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / D) + 3;

/**
 * Round moments between two times, epoch ms, from seconds to years, far enough apart for their labels. Unlike clockAxis it counts
 * in the calendar: days begin at midnight also after the clocks changed, weeks on Monday, months on the first.
 */
export function calendarAxis(since: number, until: number, width: number): { ticks: number[]; label: (at: number) => string } {
  const length = Math.max(1, until - since);
  const [unit, n, step] = CALENDAR_STEPS.find((s) => (s[2] / length) * width >= (s[2] < H ? 88 : 64)) ?? CALENDAR_STEPS[CALENDAR_STEPS.length - 1];
  const ticks: number[] = [];
  const add = (t: number) => { if (t >= since && t <= until) ticks.push(t); };
  const from = new Date(since);
  if (unit === "second" || unit === "minute") {
    const zone = from.getTimezoneOffset() * M;
    for (let t = Math.ceil((since - zone) / step) * step + zone; t <= until; t += step) add(t);
  } else if (unit === "month") {
    for (let m = Math.floor((from.getFullYear() * 12 + from.getMonth()) / n) * n; new Date(0, m - 1900 * 12).getTime() <= until; m += n) add(new Date(0, m - 1900 * 12).getTime());
  } else {
    for (let i = 0; ; i++) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      if (day.getTime() > until) break;
      if (unit === "day") { if (dayOf(day) % n === 0) add(day.getTime()); continue; }
      for (let h = 0; h < 24; h += n) {
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h);
        // The hour that is skipped when the clocks go forward
        if (t.getHours() === h) add(t.getTime());
      }
    }
  }
  const label = (at: number) => {
    const d = new Date(at);
    if (unit === "month") return d.getMonth() ? say(at, { month: "short" }) : `${d.getFullYear()}`;
    if (unit === "day" && n > 2) return say(at, { month: "short", day: "numeric" });
    if (unit === "day" || (!d.getHours() && !d.getMinutes() && !d.getSeconds())) return `${say(at, { weekday: "short" })} ${d.getDate()}`;
    if (unit === "second") return say(at, { hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(/ [AP]M$/, "");
    return say(at, { hour: "numeric", minute: "2-digit" }).replace(":00", "");
  };
  return { ticks, label };
}
