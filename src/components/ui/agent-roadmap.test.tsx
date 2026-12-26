// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentRoadmap, daysBetween, outlooks, roadAxis, type RoadmapLane } from "./agent-roadmap";

const agent = { id: "m", name: "Migrator" };
const lane = (id: string, start: string, target: string, more: Partial<RoadmapLane> = {}): RoadmapLane => ({ id, name: `Work ${id}`, agent, start, target, progress: 0.5, ...more });
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const num = (v: string) => Number(v.match(/([\d.]+)%/)![1]);
const place = (id: string) => ({ start: num(bar(id).style.insetInlineStart), width: num(bar(id).style.width) });
const sum = () => document.querySelector(".ds-road__sum")!.textContent;
const look = (lanes: RoadmapLane[], today: string, id = lanes[0].id) => outlooks(lanes, today).get(id)!;

const zone = process.env.TZ;
const inZone = (tz: string) => { process.env.TZ = tz; };
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
  vi.useRealTimers();
});

describe("outlooks", () => {
  it("counts the days after the target, by the calendar", () => {
    expect(look([lane("a", "2026-03-02", "2026-05-15", { end: "2026-06-26" })], "2026-04-22")).toEqual({ status: "running", start: "2026-03-02", end: "2026-06-26", late: 42 });
    expect(look([lane("a", "2026-03-02", "2026-05-15", { end: "2026-05-01" })], "2026-04-22").late).toBe(0);
  });
  it("is late past its target, also when nobody has said so, and when the day it was expected has gone by", () => {
    expect(look([lane("a", "2026-03-02", "2026-04-17")], "2026-04-22")).toMatchObject({ end: "2026-04-22", late: 5 });
    expect(look([lane("a", "2026-03-02", "2026-04-17", { end: "2026-04-20" })], "2026-04-22").late).toBe(5);
    expect(look([lane("a", "2026-03-02", "2026-04-17", { progress: 1, end: "2026-04-19" })], "2026-04-22")).toMatchObject({ status: "done", late: 2 });
    expect(look([lane("a", "2026-03-02", "2026-04-17", { status: "failed" })], "2026-04-22").late).toBe(0);
  });
  it("makes the work behind a late lane late as well", () => {
    const lanes = [
      lane("a", "2026-04-01", "2026-04-30", { end: "2026-05-10" }),
      lane("b", "2026-05-04", "2026-05-08", { progress: 0, dependsOn: ["a"] }),
      lane("c", "2026-05-20", "2026-05-22", { progress: 0, dependsOn: ["b"] }),
    ];
    // a ends on the 10th, so b takes its five days from the 11th
    expect(look(lanes, "2026-04-22", "b")).toEqual({ status: "queued", start: "2026-05-11", end: "2026-05-15", late: 7 });
    // and c has room enough
    expect(look(lanes, "2026-04-22", "c")).toMatchObject({ start: "2026-05-20", late: 0 });
  });
  it("survives a circle, unknown ids and a target before the start", () => {
    const lanes = [lane("a", "2026-05-01", "2026-05-02", { progress: 0, dependsOn: ["b", "gone"] }), lane("b", "2026-05-01", "2026-04-01", { progress: 0, dependsOn: ["a"] })];
    expect(outlooks(lanes, "2026-04-22").size).toBe(2);
  });
});

describe("roadAxis", () => {
  const width = (t: string) => t.length * 6.2;
  it("never lets two labels meet, whatever the length and the width", () => {
    for (const px of [220, 312, 500, 900]) for (const days of [6, 20, 45, 100, 200, 400, 900, 2500]) for (const from of ["2026-01-29", "2026-02-23", "2025-12-31", "2026-06-15"]) {
      const { top, low } = roadAxis(from, days, px);
      const x = (at: number) => (at / days) * px;
      top.filter((t) => t.label).forEach((t) => {
        const next = top.find((o) => o.at > t.at);
        expect(x(t.at) + 6 + width(t.label), `${from} ${days} ${px} ${t.label}`).toBeLessThanOrEqual(next ? x(next.at) : px + 12);
      });
      // These stand centered on their line, except right at the start, where they begin on it
      low.slice(1).forEach((t, i) => expect(x(t.at) - x(low[i].at), `${from} ${days} ${px} ${t.label}`).toBeGreaterThanOrEqual(width(t.label) / 2 + width(low[i].label) / (x(low[i].at) < px * 0.03 ? 1 : 2) + 3));
    }
  });
  it("has weeks from Monday under months, and months under years when it gets tight", () => {
    expect(roadAxis("2026-04-20", 42, 600)).toEqual({ top: [{ at: 0, label: "April 2026" }, { at: 11, label: "May" }], low: [0, 7, 14, 21, 28, 35].map((at, i) => ({ at, label: ["20", "27", "4", "11", "18", "25"][i] })) });
    const { top, low } = roadAxis("2025-11-10", 500, 500);
    expect(top.map((t) => t.label)).toEqual(["2025", "2026", "2027"]);
    expect(low.map((t) => t.label).slice(0, 3)).toEqual(["Jan", "Mar", "May"]);
  });
});

describe("when the clocks change", () => {
  // New York loses an hour on March 8 and gains one on November 1. In Cairo April 24 has no midnight at all
  it.each([["America/New_York", "2026-03-08"], ["America/New_York", "2026-11-01"], ["Africa/Cairo", "2026-04-24"], ["Australia/Lord_Howe", "2026-04-05"], ["UTC", "2026-03-08"]])("keeps every day as long as the others in %s around %s", (tz, day) => {
    inZone(tz);
    const [y, m, d] = day.split("-").map(Number);
    const at = (n: number) => new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
    render(<AgentRoadmap today={at(0)} lanes={[-2, -1, 0, 1, 2].map((n) => lane(`d${n + 2}`, at(n), at(n), { progress: 0, status: "queued", end: at(n) })).concat(lane("week", at(-2), at(4)))} />);
    const days = [0, 1, 2, 3, 4].map((n) => place(`d${n}`));
    for (const [i, p] of days.entries()) {
      expect(p.width).toBeCloseTo(days[0].width, 2);
      if (i) expect(p.start - days[i - 1].start).toBeCloseTo(days[0].width, 2);
    }
    expect(place("week").width).toBeCloseTo(7 * days[0].width, 2);
    expect(num(document.querySelector<HTMLElement>(".ds-tmark")!.style.insetInlineStart)).toBeCloseTo(days[2].start, 2);
  });

  it("knows the day it is there, on both sides of midnight", () => {
    inZone("America/New_York");
    vi.useFakeTimers({ now: Date.parse("2026-03-08T23:59:30-04:00") });
    render(<AgentRoadmap lanes={[lane("a", "2026-03-02", "2026-03-20")]} />);
    const line = () => document.querySelector<HTMLElement>(".ds-tmark")!.style.insetInlineStart;
    const before = num(line());
    expect(screen.getByText("Sun, Mar 8")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText("Mon, Mar 9")).toBeTruthy();
    expect(num(line()) - before).toBeCloseTo(place("a").width / 19, 2);
  });

  it("counts the same days between two dates everywhere", () => {
    for (const tz of ["America/New_York", "Asia/Kolkata", "Pacific/Apia"]) {
      inZone(tz);
      expect([daysBetween("2026-03-07", "2026-03-09"), daysBetween("2026-10-31", "2026-11-02"), daysBetween("2026-02-28", "2026-03-01")]).toEqual([2, 2, 1]);
    }
  });
});

describe("AgentRoadmap", () => {
  const lanes = [lane("a", "2026-03-02", "2026-05-15", { end: "2026-06-26", progress: 0.42, progressLabel: "539 of 1,284 repos" }), lane("b", "2026-06-01", "2026-06-19", { progress: 0, dependsOn: ["a"] })];

  it("says by how many days a lane is late, next to it, on top and in its name", () => {
    render(<AgentRoadmap today="2026-04-22" lanes={lanes} />);
    expect(sum()).toBe("Work a will land 42 days late, and 1 more is late");
    expect(screen.getByText("42 days late", { selector: ".ds-time__label em" })).toBeTruthy();
    expect(bar("a").getAttribute("aria-label")).toBe("Work a, Migrator, Running, 42% done, due May 15, 2026, 42 days late");
    expect(document.querySelectorAll("[data-late]")).toHaveLength(2);
  });

  it("says one day as one day, and doesn't promise an end for what is overdue", () => {
    render(<AgentRoadmap today="2026-04-22" lanes={[lane("a", "2026-04-01", "2026-04-21")]} />);
    expect(sum()).toBe("Work a is already 1 day late");
  });

  it("opens a card with the plan, the end and what waits for what", () => {
    const onOpen = vi.fn();
    render(<AgentRoadmap today="2026-04-22" lanes={lanes} onOpen={onOpen} />);
    fireEvent.click(bar("a"));
    expect(screen.getByRole("dialog", { name: "Work a" }).textContent).toMatch(/Done539 of 1,284 reposPlannedMar 2 – May 15, 2026ExpectedJun 26, 2026, 42 days lateHolds upWork b/);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpen).toHaveBeenCalledWith(lanes[0]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.click(bar("b"));
    expect(screen.getByRole("dialog", { name: "Work b" }).textContent).toMatch(/Waits forWork aCan start onJun 27, 2026/);
  });

  it("is one tab stop with arrows from lane to lane", () => {
    render(<AgentRoadmap today="2026-04-22" lanes={lanes} />);
    expect(document.querySelectorAll('button[tabindex="0"]')).toHaveLength(1);
    act(() => bar("a").focus());
    fireEvent.keyDown(bar("a"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(bar("b"));
    fireEvent.keyDown(bar("b"), { key: "Home" });
    expect(document.activeElement).toBe(bar("a"));
  });

  it("folds many lanes, but none that is late or needs somebody", () => {
    const many = Array.from({ length: 20 }, (_, i) => lane(`l${i}`, "2026-04-01", i === 15 ? "2026-04-10" : "2026-05-10", i === 17 ? { needs: "Which one?" } : {}));
    render(<AgentRoadmap today="2026-04-22" lanes={many} limit={4} />);
    expect([bar("l15"), bar("l17")]).not.toContain(null);
    fireEvent.click(screen.getByRole("button", { name: "16 more lanes" }));
    expect(bar("l19")).toBeTruthy();
  });

  it("survives lanes without dates, and no lanes", () => {
    const { rerender } = render(<AgentRoadmap today="2026-04-22" lanes={[lane("a", "", "soon", { progress: 0 })]} />);
    expect(screen.getByRole("button", { name: "Work a, Migrator, no dates yet" })).toBeTruthy();
    rerender(<AgentRoadmap today="2026-04-22" lanes={[]} />);
    expect(screen.getByText(/Nothing planned yet/)).toBeTruthy();
  });
});
