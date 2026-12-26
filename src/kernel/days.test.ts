import { describe, expect, it } from "vitest";
import { addDays, addMonths, clampDay, everyDay, formatDay, formatRange, monthOf, shiftMonth, weekdayOf, weeksOf } from "./days";

describe("days in a calendar", () => {
  it("counts over the end of a month, a leap day and the change of the clocks", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addMonths("2026-11-30", 2)).toBe("2027-01-01");
    expect(shiftMonth("2026-01-31", 1)).toBe("2026-02-28");
    expect(clampDay("2026-05-01", "2026-06-01")).toBe("2026-06-01");
  });
  it("lays a month out in six weeks, from the day a week starts on", () => {
    const weeks = weeksOf("2026-12-01", 1);
    expect(weeks).toHaveLength(6);
    expect(weeks[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weekdayOf("2026-12-26")).toBe(6);
    expect(monthOf("2026-12-26")).toBe("2026-12-01");
  });
  it("says a day and a range once, and gives back what isn't a day", () => {
    expect(formatDay("2026-12-26")).toBe("Dec 26, 2026");
    expect(formatDay("last spring")).toBe("last spring");
    expect(formatRange({ start: "2026-12-01", end: "2026-12-12" })).toBe("Dec 1 – 12, 2026");
  });
});

describe("everyDay", () => {
  it("leaves a slot for each missing day, also over the end of a month", () => {
    const days = [{ day: "2026-12-02" }, { day: "2026-11-29" }];
    expect(everyDay(days).map((d) => [d.day, !!d.entry])).toEqual([["2026-11-29", true], ["2026-11-30", false], ["2026-12-01", false], ["2026-12-02", true]]);
    expect(everyDay(days, 2).map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(everyDay([{ day: "soon" }])).toEqual([]);
  });
});
