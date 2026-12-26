// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, clockChange, formatHours, wallMinutes } from "@/kernel";
import { Calendar, itemsOn, monthWeeks, packDay, weekLines, type CalendarEvent, type DayItem } from "./calendar";

// A place where the clocks change: forward on March 8, back on November 1, 2026
const zone = process.env.TZ;
process.env.TZ = "America/New_York";
afterAll(() => void (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)));

const at = (d: string, h: number, m = 0) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)), h, m).getTime();
const H = 3_600_000;
const ev = (id: string, start: number, end: number, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, title: id, start, end, ...more });
const row = (from: string, n = 7) => Array.from({ length: n }, (_, i) => addDays(from, i));
const item = (id: string, from: number, to: number): DayItem => ({ event: { id, title: id }, day: "2026-12-16", whole: false, from, to, before: false, after: false });

describe("days on which the clocks change", () => {
  it("runs in a time zone that has them", () => {
    expect(new Date(at("2026-03-01", 12)).getTimezoneOffset()).toBe(300);
    expect(new Date(at("2026-07-01", 12)).getTimezoneOffset()).toBe(240);
  });
  it("finds the change, its hour and its direction", () => {
    expect(clockChange("2026-03-08")).toEqual({ at: 120, by: 60 });
    expect(clockChange("2026-11-01")).toEqual({ at: 120, by: -60 });
    expect(clockChange("2026-03-09")).toBeNull();
  });
  it("puts events of that week where the clock on the wall says", () => {
    const events = row("2026-03-02", 14).map((d) => ev(d, at(d, 9), at(d, 10)));
    const { on } = itemsOn(events, row("2026-03-02", 14));
    for (const [day, list] of on) {
      expect(list.map((i) => [i.event.id, i.from, i.to])).toEqual([[day, 540, 600]]);
    }
  });
  it("draws across the hour that doesn't exist, and the one that comes twice", () => {
    const spring = at("2026-03-08", 1, 30);
    const first = at("2026-11-01", 0, 45) + H;
    const on = (e: CalendarEvent, d: string) => { const [i] = itemsOn([e], [d]).on.get(d)!; return [i.from, i.to]; };
    expect(on(ev("a", spring, spring + H), "2026-03-08")).toEqual([90, 210]);
    // 1:45 in summer time to 1:15 in winter time: half an hour
    expect(wallMinutes(first)).toBe(105);
    expect(wallMinutes(first + H / 2)).toBe(75);
    expect(on(ev("b", first, first + H / 2), "2026-11-01")).toEqual([105, 135]);
    expect(on(ev("c", first, first + H), "2026-11-01")).toEqual([105, 165]);
  });
  it("takes a day of 23 hours for a whole day, and one of 24 real hours for less in a day of 25", () => {
    const whole = (d: string, end: number) => itemsOn([ev("x", at(d, 0), end)], row(d, 2)).on.get(d)![0].whole;
    expect(whole("2026-03-08", at("2026-03-09", 0))).toBe(true);
    expect(whole("2026-11-01", at("2026-11-01", 0) + 24 * H)).toBe(false);
    expect([...itemsOn([ev("x", at("2026-11-01", 0), at("2026-11-02", 0))], row("2026-10-31", 3)).on.values()].map((l) => l.length)).toEqual([0, 1, 0]);
  });
  it("says the zone when one time could mean two moments", () => {
    const first = at("2026-11-01", 1, 30);
    expect(formatHours(first, first + H)).toBe("1:30 AM EDT – 1:30 AM EST");
    expect(formatHours(at("2026-11-01", 0, 30), at("2026-11-01", 0, 30) + H / 2 + 60_000 * 15)).toBe("12:30 – 1:15 AM EDT".replace("12:30 –", "12:30 AM –"));
    expect(formatHours(at("2026-11-01", 9), at("2026-11-01", 9, 30))).toBe("9 – 9:30 AM");
    expect(formatHours(at("2026-12-16", 11), at("2026-12-16", 12, 30))).toBe("11 AM – 12:30 PM");
    expect(formatHours(at("2026-12-16", 22), at("2026-12-17", 0))).toBe("10 PM – 12 AM");
    expect(formatHours(at("2026-12-16", 22), at("2026-12-17", 2))).toBe("Dec 16, 10 PM – Dec 17, 2 AM");
  });
  it("draws both weeks with seven days and marks the hour", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700);
    const { container, unmount } = render(<Calendar events={[]} now={at("2026-03-08", 12)} />);
    const heads = () => [...container.querySelectorAll("[data-cell]")].map((c) => c.getAttribute("data-cell"));
    expect(heads()).toEqual(row("2026-03-02"));
    const mark = container.querySelector<HTMLElement>(".ds-cal__change")!;
    expect([mark.style.top, mark.style.height]).toEqual(["88px", "44px"]);
    expect(screen.getByText(/The clocks go forward at 2 AM: 2 AM to 3 AM doesn't exist/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "The week after" }));
    expect(heads()).toEqual(row("2026-03-09"));
    unmount();
    const fall = render(<Calendar events={[]} now={at("2026-11-01", 12)} />);
    expect(fall.container.querySelector<HTMLElement>(".ds-cal__change")!.style.top).toBe("44px");
    vi.restoreAllMocks();
  });
});

describe("itemsOn", () => {
  it("cuts an event at midnight, and one that ends there stays on its day", () => {
    const { on } = itemsOn([ev("night", at("2026-12-16", 22), at("2026-12-17", 2)), ev("late", at("2026-12-16", 23), at("2026-12-17", 0))], row("2026-12-16", 2));
    expect(on.get("2026-12-16")!.map((i) => [i.event.id, i.from, i.to, i.after])).toEqual([["night", 1320, 1440, true], ["late", 1380, 1440, false]]);
    expect(on.get("2026-12-17")!.map((i) => [i.event.id, i.from, i.to, i.before])).toEqual([["night", 0, 120, true]]);
  });
  it("keeps whole days on their days, and counts what has no time", () => {
    const { on, lost } = itemsOn([{ id: "trip", title: "Trip", days: { start: "2026-12-10", end: "2026-12-17" } }, { id: "x", title: "Sometime" }, ev("nan", NaN, 3)], row("2026-12-16", 3));
    expect([...on.values()].map((l) => l.length)).toEqual([1, 1, 0]);
    expect(lost).toBe(2);
  });
});

describe("packDay", () => {
  it("shares the width only where events overlap, and takes free columns", () => {
    const placed = packDay([item("a", 540, 660), item("b", 600, 720), item("c", 660, 780), item("d", 900, 960)]);
    const of = Object.fromEntries(placed.map((p) => [p.items[0].event.id, [p.col, p.wide, p.cols]]));
    expect(of).toEqual({ a: [0, 1, 2], b: [1, 1, 2], c: [0, 1, 2], d: [0, 1, 1] });
    const three = packDay([item("a", 0, 60), item("b", 0, 60), item("c", 0, 200), item("d", 100, 160)]);
    expect(three.find((p) => p.items[0].event.id === "d")).toMatchObject({ col: 1, wide: 2, cols: 3 });
  });
  it("counts short ones as half an hour, so two of them don't lie on top of each other", () => {
    expect(packDay([item("a", 540, 545), item("b", 550, 555)]).map((p) => p.cols)).toEqual([2, 2]);
  });
  it("puts what doesn't fit next to each other into one, and loses none", () => {
    const placed = packDay(Array.from({ length: 9 }, (_, i) => item(`i${i}`, 600, 700)), 3);
    expect(placed.map((p) => p.items.length)).toEqual([1, 1, 7]);
    expect(Math.max(...placed.map((p) => p.col))).toBe(2);
  });
});

describe("weekLines", () => {
  const days = row("2026-12-14");
  const events: CalendarEvent[] = [{ id: "trip", title: "Trip", days: { start: "2026-12-15", end: "2026-12-30" } }, ...["a", "b", "c", "d"].map((id, i) => ev(id, at("2026-12-16", 9 + i), at("2026-12-16", 10 + i))), ev("x", at("2026-12-14", 9), at("2026-12-14", 10))];
  it("shows as many as fit and counts the rest", () => {
    const { bars, singles, more } = weekLines(days, itemsOn(events, days).on, 3);
    expect(bars).toMatchObject([{ row: 0, from: 1, to: 7, before: false, after: true }]);
    expect(singles.map((s) => [s.item.event.id, s.col, s.row])).toEqual([["x", 0, 0], ["a", 2, 1]]);
    expect(more).toEqual([0, 0, 3, 0, 0, 0, 0]);
    expect(weekLines(days, itemsOn(events, days).on, 5).more[2]).toBe(0);
  });
  it("has whole weeks in every month", () => {
    expect(monthWeeks("2026-12-26", 1).map((w) => [w[0], w[6]]).at(-1)).toEqual(["2026-12-28", "2027-01-03"]);
    expect(monthWeeks("2027-02-10", 1)).toHaveLength(4);
    expect(monthWeeks("2026-08-10", 1)).toHaveLength(6);
  });
});

describe("Calendar", () => {
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700));
  afterEach(() => vi.restoreAllMocks());
  const NOW = at("2026-12-16", 11);
  const events = [ev("Review", at("2026-12-16", 10), at("2026-12-16", 11), { people: [{ name: "Mara" }], joinUrl: "https://meet.example.com/a", note: "Bring it" }), ev("Call", at("2026-12-16", 13), at("2026-12-16", 14), { joinUrl: "javascript:alert(1)" }), ev("Later", at("2026-12-17", 10), at("2026-12-17", 11))];
  const focused = () => document.activeElement?.getAttribute("data-cell");
  const cell = (d: string) => document.querySelector<HTMLElement>(`[data-cell="${d}"]`)!;

  it("moves from day to day with the arrows, over the end of the month, and opens a day with Enter", () => {
    const [onDay, onView] = [vi.fn(), vi.fn()];
    render(<Calendar events={events} now={NOW} defaultView="month" onDayChange={onDay} onViewChange={onView} />);
    act(() => cell("2026-12-16").focus());
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press("ArrowRight");
    expect(focused()).toBe("2026-12-17");
    press("ArrowDown"); press("ArrowDown"); press("End");
    expect(focused()).toBe("2027-01-03");
    press("ArrowRight");
    expect(focused()).toBe("2027-01-04");
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeTruthy();
    press("PageUp");
    expect(focused()).toBe("2026-12-04");
    expect([...document.querySelectorAll<HTMLElement>("[data-cell]")].filter((c) => c.tabIndex === 0)).toHaveLength(1);
    press("Enter");
    expect(onView).toHaveBeenCalledWith("day");
    expect(onDay).toHaveBeenLastCalledWith("2026-12-04");
    expect(document.activeElement!.textContent).toBe("Friday, December 4, 2026");
  });
  it("does the same in the week and in the year", () => {
    for (const view of ["week", "year"] as const) {
      const { unmount } = render(<Calendar events={events} now={NOW} defaultView={view} defaultDay="2026-12-31" />);
      act(() => cell("2026-12-31").focus());
      fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
      expect(focused()).toBe("2027-01-01");
      fireEvent.keyDown(document.activeElement!, { key: "Enter" });
      expect(screen.getByRole("heading", { name: "Friday, January 1, 2027" })).toBeTruthy();
      unmount();
    }
  });
  it("draws the line for now in today's column only", () => {
    const { rerender } = render(<Calendar events={events} now={NOW} />);
    const lines = document.querySelectorAll<HTMLElement>(".ds-cal__now");
    expect(lines).toHaveLength(1);
    expect(lines[0].style.top).toBe(`${11 * 44}px`);
    expect([...document.querySelectorAll(".ds-cal__col")].indexOf(lines[0].parentElement!)).toBe(2);
    rerender(<Calendar events={events} now={NOW} day="2026-12-23" />);
    expect(document.querySelector(".ds-cal__now")).toBeNull();
  });
  it("opens an event beside the calendar, with a link only when it is a web address", () => {
    const open = vi.fn();
    render(<Calendar events={events} now={NOW} defaultDay="2026-12-14" onOpenChange={open} />);
    fireEvent.click(screen.getByRole("button", { name: /^Review, 10 – 11 AM, Wednesday, December 16, 2026, with Mara/ }));
    expect(open).toHaveBeenCalledWith("Review");
    const panel = within(screen.getByRole("region", { name: "Wed, Dec 16" }));
    expect(panel.getByRole("button", { name: /^Review/ }).getAttribute("aria-expanded")).toBe("true");
    expect(panel.getByRole("link", { name: "Join Review" }).getAttribute("href")).toBe("https://meet.example.com/a");
    expect(screen.queryByRole("link", { name: "Join Call" })).toBeNull();
    fireEvent.keyDown(panel.getByRole("button", { name: /^Review/ }), { key: "Escape" });
    expect(open).toHaveBeenLastCalledWith(null);
  });
  it("has one tab stop for all events, and arrows that go to the nearest", () => {
    render(<Calendar events={events} now={NOW} />);
    const cards = [...document.querySelectorAll<HTMLElement>("[data-card]")];
    expect(cards.filter((c) => c.tabIndex === 0)).toHaveLength(1);
    act(() => cards[0].focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement!.textContent).toContain("Call");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement!.textContent).toContain("Later");
  });
  it("shows the whole day beside it after +n, also in the day view", () => {
    const many = Array.from({ length: 20 }, (_, i) => ev(`e${i}`, at("2026-12-16", 9), at("2026-12-16", 10)));
    for (const view of ["day", "week", "month"] as const) {
      const { unmount } = render(<Calendar events={many} now={NOW} defaultView={view} defaultDay={view === "day" ? "2026-12-16" : "2026-12-14"} />);
      fireEvent.click(screen.getByRole("button", { name: /^\d+ more on Wednesday, December 16, 2026/ }));
      const panel = screen.getByRole("region", { name: /^(Events|Wed, Dec 16)$/ });
      expect(within(panel).getAllByRole("listitem")).toHaveLength(20);
      expect(document.activeElement).toBe(panel.querySelector("h4"));
      unmount();
    }
  });
  it("shows one day of the week and all seven heads on a phone", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340);
    render(<Calendar events={events} now={NOW} />);
    expect(document.querySelectorAll("[data-cell]")).toHaveLength(7);
    expect(document.querySelectorAll(".ds-cal__col")).toHaveLength(1);
  });
  it("says when it is empty, loading, failed or crowded", () => {
    const { rerender } = render(<Calendar events={[]} now={NOW} />);
    expect(screen.getByText(/No events yet/)).toBeTruthy();
    rerender(<Calendar events={[]} now={NOW} loading />);
    expect(screen.queryByText(/No events yet/)).toBeNull();
    rerender(<Calendar events={[]} now={NOW} error="No answer." onRetry={() => {}} />);
    expect(screen.getByRole("alert").textContent).toContain("No answer.");
    expect(screen.queryByText(/No events yet/)).toBeNull();
    rerender(<Calendar events={Array.from({ length: 40 }, (_, i) => ev(`e${i}`, at("2026-12-16", 9), at("2026-12-16", 10)))} now={NOW} />);
    fireEvent.click(screen.getByRole("button", { name: "32 more" }));
    expect(within(screen.getByRole("region", { name: "Wed, Dec 16" })).getAllByRole("listitem")).toHaveLength(40);
  });
});
