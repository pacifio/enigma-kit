import { describe, expect, it } from "vitest";
import { calendarAxis, clockAxis, timeTicks } from "./scale";

const [SEC, MIN, HOUR, DAY] = [1000, 60_000, 3_600_000, 86_400_000];
const now = new Date(2026, 11, 3, 14, 20).getTime();

describe("calendarAxis", () => {
  it("never lets two labels touch, from seconds to years, at any width", () => {
    const starts = [now, new Date(2026, 2, 27).getTime(), new Date(2026, 9, 23, 5).getTime(), new Date(2026, 11, 30, 23, 59, 7).getTime()];
    for (const length of [10 * SEC, 45 * SEC, 4 * MIN, 25 * MIN, 2 * HOUR, 9 * HOUR, DAY, 2 * DAY, 5 * DAY, 9 * DAY, 30 * DAY, 84 * DAY, 400 * DAY, 2000 * DAY]) {
      for (const from of starts) for (const px of [220, 330, 500, 900]) {
        const { ticks, label } = calendarAxis(from, from + length, px);
        let last = -Infinity;
        for (const t of ticks) {
          const x = ((t - from) / length) * px;
          const wide = label(t).length * 6;
          // The first and the last one are pushed inside, as TimeTicks does it
          const left = x < 0.03 * px ? x : x > 0.97 * px ? x + 15 - wide : x - wide / 2;
          expect(left - last, `${length} ${px} ${label(t)}`).toBeGreaterThan(4);
          last = left + wide;
        }
        expect(ticks.length).toBeGreaterThan(0);
      }
    }
  });
  it("counts in the calendar", () => {
    const at = (d: Date, days: number, px: number) => { const a = calendarAxis(d.getTime(), d.getTime() + days * DAY, px); return a.ticks.map(a.label); };
    expect(at(new Date(2026, 11, 3, 18), 1, 500)).toEqual(["6 PM", "Fri 4", "6 AM", "12 PM", "6 PM"]);
    expect(at(new Date(2026, 11, 3), 21, 400)).toEqual(["Dec 7", "Dec 14", "Dec 21"]);
    // Midnight stays midnight when the clocks change, wherever this runs
    for (const d of [new Date(2026, 2, 5), new Date(2026, 2, 26), new Date(2026, 9, 22), new Date(2026, 10, 1)]) for (const t of calendarAxis(d.getTime(), d.getTime() + 6 * DAY, 700).ticks) expect(new Date(t).getHours()).toBe(0);
  });
});

describe("ticks", () => {
  it("stays small when a start is missing and the length is decades", () => {
    expect(timeTicks(1.7e12, 1.7e12 / 100).length).toBeLessThan(1000);
    expect(timeTicks(60 * SEC, 600)).toHaveLength(7);
  });
  it("keeps the days of clockAxis at midnight when the clocks change", () => {
    for (const d of [new Date(2026, 2, 5, 9), new Date(2026, 2, 26, 9), new Date(2026, 9, 22, 9), new Date(2026, 9, 29, 9)]) {
      const { ticks } = clockAxis(d.getTime(), d.getTime() + 6 * DAY, 700);
      expect(ticks).toHaveLength(6);
      for (const t of ticks) expect(new Date(t).getHours()).toBe(0);
    }
  });
});
