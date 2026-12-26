// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Point } from "@/kernel";
import { AgentMetroMap, layoutMetro, reached, readMetro, runsThrough, type MetroLine, type MetroStation } from "./agent-metro-map";

const cells: [string, number, number][] = [["Brief", 0, 1], ["Split", 1, 1], ["Code", 2, 0], ["Tests", 3, 0], ["Notes", 2, 2], ["Review", 4, 1], ["Ship", 5, 1]];
const stations = cells.map(([label, col, row]): MetroStation => ({ id: label.toLowerCase(), label, col, row }));
const line = (id: string, stops: string, at?: string, status?: MetroLine["status"]): MetroLine => ({ id, name: id[0].toUpperCase() + id.slice(1), stations: stops.split(" "), at, status });
const lines = [line("planner", "brief split review ship", "review"), line("coder", "split code tests review", undefined, "done"), line("writer", "split notes review")];
const place = (s = stations, l = lines, text = 1, width = 760) => {
  const read = readMetro(s, l);
  return layoutMetro({ ...read, width, sizes: new Map(read.stations.map((x) => [x.id, { width: Math.min(108, 14 + x.label.length * 6.5) * text, height: (x.label.length > 14 ? 32 : 16) * text }])) });
};
const pieces = (p: ReturnType<typeof place>) => [...p.lines.values()].flat().flatMap((way) => way.slice(1).map((b, i): [Point, Point] => [way[i], b]));

/** Same numbers every time */
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const anyMap = (seed: number): [MetroStation[], MetroLine[]] => {
  const next = random(seed + 1);
  const s = Array.from({ length: 5 + Math.floor(next() * 12) }, (_, i): MetroStation => ({ id: `s${i}`, label: "x".repeat(3 + Math.floor(next() * 24)), col: Math.floor(next() * 7), row: Math.floor(next() * 4) }));
  const l = Array.from({ length: 1 + Math.floor(next() * 5) }, (_, i) => line(`l${i}`, s.filter(() => next() > 0.55).sort((a, b) => a.col - b.col || a.row - b.row).map((x) => x.id).join(" ")));
  return [s, l];
};

describe("the map", () => {
  it.each([1, 2])("puts no name on a line, a station or another name, with text at %i times its size", (text) => {
    for (const [s, l] of [[stations, lines], ...Array.from({ length: 80 }, (_, i) => anyMap(i))] as [MetroStation[], MetroLine[]][]) {
      const p = place(s, l, text);
      const names = [...p.labels.values()];
      for (const [i, n] of names.entries()) {
        // 2: half of what a line is wide
        expect(pieces(p).some((m) => runsThrough(m, n, 2))).toBe(false);
        for (const at of p.stations.values()) expect(Math.abs(at.x - n.x - n.width / 2) * 2 < at.width + n.width && Math.abs(at.y - n.y - n.height / 2) * 2 < at.height + n.height).toBe(false);
        for (const o of names.slice(i + 1)) expect(n.x < o.x + o.width && o.x < n.x + n.width && n.y < o.y + o.height && o.y < n.y + n.height).toBe(false);
      }
    }
  });
  it.each([1, 2])("finds a place for every name of an ordinary map, with text at %i times its size", (text) => {
    expect(place(stations, lines, text).labels.size).toBe(stations.length);
  });
  it("runs straight or at 45 degrees", () => {
    for (let seed = 0; seed < 40; seed++) for (const [a, b] of pieces(place(...anyMap(seed)))) {
      const [dx, dy] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
      expect(Math.min(dx, dy, Math.abs(dx - dy))).toBeLessThan(0.01);
    }
  });
  it("draws lines on the same stretch side by side, their width and two pixels apart", () => {
    const p = place(stations, [line("a", "brief split ship"), line("b", "brief split"), line("c", "split brief")]);
    expect(["a", "b", "c"].map((id) => p.lines.get(id)![0][0].y - p.lines.get("a")![0][0].y)).toEqual([0, 6, 12]);
    // The station is as tall as the three
    expect(p.stations.get("brief")!.height).toBe(24);
  });
  it("puts who turns off upwards above, whatever the order", () => {
    const p = place(stations, [line("down", "brief split notes"), line("up", "brief split code")]);
    expect(p.lines.get("up")![0][0].y).toBeLessThan(p.lines.get("down")![0][0].y);
  });
  it("goes around a station it doesn't call at", () => {
    const p = place(stations, [line("a", "brief ship"), line("b", "split review")]);
    const { x, y } = p.stations.get("split")!;
    expect(p.lines.get("a")![0].length).toBe(4);
    expect(p.lines.get("a")![0].slice(1).every((b, i) => !runsThrough([p.lines.get("a")![0][i], b], { x: x - 6, y: y - 6, width: 12, height: 12 }))).toBe(true);
  });
  it("shares the width, and grows past it only when the stations would touch", () => {
    expect(place().width).toBeLessThanOrEqual(760);
    expect(place(Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, label: "Stop", col: i, row: 0 })), []).width).toBeGreaterThan(760);
    expect(place([], []).width).toBe(0);
  });
});

it("leaves out what can't be drawn, and knows how far a train is", () => {
  const read = readMetro([...stations, { id: "brief", label: "Again", col: 9, row: 9 }, { id: "nowhere", label: "", col: NaN, row: 0 }, { id: "same", label: "", col: 0, row: 1 }], [line("a", "brief gone brief nowhere split"), line("a", "ship")]);
  expect(read.stations.map((s) => s.id)).toEqual([...stations.map((s) => s.id), "same"]);
  expect(read.stations.at(-1)!.row).toBe(2);
  expect(read.lines.map((l) => l.stations)).toEqual([["brief", "split"]]);
  expect([lines[0], lines[1], lines[2], line("x", "brief split", "gone")].map(reached)).toEqual([2, 3, -1, 0]);
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("names every line in the legend, and says where it is", () => {
    render(<AgentMetroMap stations={stations} lines={lines} />);
    const names = within(screen.getByRole("list", { name: "Lines" })).getAllByRole("button");
    expect(names.map((b) => b.getAttribute("aria-label"))).toEqual(["Planner line, At Review, 3 stations of 4", "Coder line, Done, 4 stations of 4", "Writer line, Not started, 0 stations of 3"]);
    expect(names.map((b) => b.textContent)).toEqual(["PlannerAt Review", "CoderDone", "WriterNot started"]);
  });
  it("reads a station with its lines and its train", () => {
    render(<AgentMetroMap stations={stations} lines={lines} />);
    expect(screen.getByRole("button", { name: "Review, interchange, Planner, Coder and Writer lines, Planner is here" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tests, Coder line, Done" })).toBeTruthy();
    expect(document.querySelectorAll(".ds-metro__train").length).toBe(1);
  });
  it("rides on when the train is at another station, and not when it is drawn for the first time", () => {
    const { rerender } = render(<AgentMetroMap stations={stations} lines={lines} />);
    expect(document.querySelector("[data-ride], .ds-metro__fill")).toBeNull();
    rerender(<AgentMetroMap stations={stations} lines={[{ ...lines[0], at: "ship" }, ...lines.slice(1)]} />);
    expect(document.querySelectorAll(".ds-metro__train[data-ride]").length).toBe(1);
    expect(document.querySelectorAll(".ds-metro__fill").length).toBe(1);
    // The way it still has to go stays there, pale
    expect(document.querySelector(".ds-metro__way > g")!.children.length).toBe(1);
  });
  it("fades what doesn't belong to the line pointed at", () => {
    render(<AgentMetroMap stations={stations} lines={lines} />);
    fireEvent.pointerEnter(screen.getByRole("button", { name: /^Coder line/ }));
    expect([...document.querySelectorAll("li[data-dim]")].map((li) => li.querySelector("b")!.textContent)).toEqual(["Brief", "Notes", "Ship"]);
    fireEvent.pointerLeave(screen.getByRole("button", { name: /^Coder line/ }));
    expect(document.querySelector("[data-dim]")).toBeNull();
  });
  it("is one stop for the stations, and arrows go to the one that lies there", () => {
    render(<AgentMetroMap stations={stations} lines={lines} />);
    const map = within(screen.getByRole("list", { name: "Stations" }));
    expect(map.getAllByRole("button").filter((b) => b.tabIndex === 0).length).toBe(1);
    fireEvent.keyDown(map.getByRole("button", { name: /^Code/ }), { key: "ArrowRight" });
    expect(document.activeElement).toBe(map.getByRole("button", { name: /^Tests/ }));
  });
  it("opens a line with its stations, and from there a station", () => {
    const onOpenChange = vi.fn();
    render(<AgentMetroMap stations={stations} lines={lines} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: /^Planner line/ }));
    const stops = within(within(screen.getByRole("dialog", { name: "Planner" })).getByRole("list", { name: "Its stations" })).getAllByRole("button");
    expect(stops.map((b) => b.textContent)).toEqual(["Brief, Done", "Split, Done", "Review, Now", "Ship, Ahead"]);
    fireEvent.click(stops[3]);
    expect(screen.getByRole("dialog", { name: "Ship" })).toBeTruthy();
    expect(onOpenChange.mock.calls).toEqual([[{ line: "planner" }], [{ station: "ship" }]]);
  });
  it("asks at a waiting station, says why it didn't go through, and closes once it did", async () => {
    const waiting = stations.map((s) => (s.id === "review" ? { ...s, status: "waiting" as const } : s));
    const onApprove = vi.fn(() => Promise.resolve());
    const { rerender } = render(<AgentMetroMap stations={waiting} lines={lines} />);
    expect(screen.getByText("3 lines, 1 needs you", { selector: ".ds-diagram__sum" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Review/ }));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    rerender(<AgentMetroMap stations={waiting} lines={lines} onApprove={onApprove} onReject={() => Promise.reject(new Error("Not you."))} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Reject" })));
    expect(screen.getByRole("alert").textContent).toBe("Not you.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Approve" })));
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(waiting[5]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Review/ }));
  });
});

it("is a strip per line in a narrow place, and holds back when there are many", () => {
  const { rerender } = render(<AgentMetroMap stations={stations} lines={lines} />);
  const strip = within(screen.getByRole("list", { name: "Stations of Writer" })).getAllByRole("button");
  expect(strip.map((b) => b.querySelector("b")!.textContent)).toEqual(["Split", "Notes", "Review"]);
  expect(strip[0].textContent).toContain("With Planner and Coder");
  expect(document.querySelectorAll('[data-at][tabindex="0"]').length).toBe(1);
  rerender(<AgentMetroMap stations={stations} lines={Array.from({ length: 9 }, (_, i) => line(`l${i}`, "brief split"))} />);
  expect(screen.getAllByRole("list").length).toBe(4);
  fireEvent.click(screen.getByRole("button", { name: "5 more lines" }));
  expect(screen.getAllByRole("list").length).toBe(9);
});

it("is empty, and loads without words", () => {
  const { rerender } = render(<AgentMetroMap stations={[]} lines={[]} />);
  expect(screen.getByText(/^No lines yet/)).toBeTruthy();
  rerender(<AgentMetroMap stations={[]} lines={[]} loading />);
  expect(screen.queryByText(/No lines/)).toBeNull();
  expect(screen.queryAllByRole("button")).toEqual([]);
});
