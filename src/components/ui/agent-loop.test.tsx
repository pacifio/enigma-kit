// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bent, loopRoutes } from "@/kernel";
import type { Box } from "@/kernel";
import { AgentLoop, mergeLoops, type LoopBack, type LoopStep } from "./agent-loop";

const steps: LoopStep[] = [
  { id: "plan", name: "Plan", status: "done", time: 60_000, tokens: 1_000 },
  { id: "build", name: "Build", status: "done", summary: "Round once", agent: "Coder", time: 120_000, tokens: 61_000 },
  { id: "qa", name: "Test", status: "running", time: 20_000, tokens: 2_000 },
  { id: "ship", name: "Release", status: "queued" },
];
const why = ["Off by one cent", "Covers the footer", "Needs a column"];
const loops: LoopBack[] = [{ from: "qa", to: "build", label: "Checks failed", reasons: why }, { from: "qa", to: "plan" }];
const card = (name: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === name)!;
/** A row of cards, 140 wide with 24 between them */
const row = (n: number) => new Map(Array.from({ length: n }, (_, i): [string, Box] => [`${i}`, { x: i * 164, y: 0, width: 140, height: 80 }]));
/** The straight parts of a path, corners left square */
const runs = (d: string) => {
  const at = [...d.matchAll(/([MLQ])([\d. -]+)/g)].map(([, , n]) => n.trim().split(/\s+/).map(Number).slice(-2));
  return at.slice(1).map((p, i) => [...at[i], ...p] as [number, number, number, number]);
};
const crosses = ([x1, y1, x2, y2]: [number, number, number, number], b: Box) => Math.max(x1, x2) > b.x + 0.5 && Math.min(x1, x2) < b.x + b.width - 0.5 && Math.max(y1, y2) > b.y + 0.5 && Math.min(y1, y2) < b.y + b.height - 0.5;

describe("loopRoutes", () => {
  it("lays short ways back inside long ones, and side by side where they don't meet", () => {
    const { routes, depth } = loopRoutes(row(6), [{ id: "long", from: "3", to: "0" }, { id: "short", from: "2", to: "1" }, { id: "far", from: "5", to: "4" }]);
    expect([routes.get("short")!.lane, routes.get("far")!.lane, routes.get("long")!.lane]).toEqual([0, 0, 1]);
    // Both labels fit under the row
    expect(depth).toBeGreaterThanOrEqual(2 * 20 + 8);
  });

  it("gives every line its own place at a card, so none covers another", () => {
    const { routes } = loopRoutes(row(4), [{ id: "a", from: "3", to: "1" }, { id: "b", from: "3", to: "0" }, { id: "c", from: "1", to: "0" }, { id: "d", from: "1", to: "1" }]);
    const down = [...routes.values()].flatMap((r) => runs(r.d)).filter(([x1, , x2]) => x1 === x2).map(([x]) => x);
    expect(new Set(down).size).toBe(down.length);
    expect(down).toHaveLength(8);
  });

  it("never runs through a card, also not in columns with several cards", () => {
    // Three columns, two cards in the middle one
    const boxes = new Map<string, Box>([["a", { x: 0, y: 50, width: 140, height: 60 }], ["b", { x: 200, y: 0, width: 140, height: 60 }], ["c", { x: 200, y: 100, width: 140, height: 60 }], ["d", { x: 400, y: 50, width: 140, height: 60 }]]);
    for (const side of [1, -1] as const) {
      const { routes } = loopRoutes(boxes, [{ id: "1", from: "d", to: "b" }, { id: "2", from: "b", to: "a" }, { id: "3", from: "d", to: "c" }, { id: "4", from: "c", to: "a" }, { id: "5", from: "b", to: "b" }], { side });
      expect(routes.size).toBe(5);
      for (const { d } of routes.values()) for (const run of runs(d)) for (const b of boxes.values()) expect(crosses(run, b), `${d} on ${side}`).toBe(false);
    }
  });
});

it("rounds the corners of a line", () => {
  expect(bent([{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }], 8)).toBe("M0 0L0 12Q0 20 8 20L40 20");
});

it("adds up ways back between the same steps and leaves out what makes no sense", () => {
  expect(mergeLoops(steps, [...loops, { from: "qa", to: "build", count: 2, reasons: ["Again"] }, { from: "plan", to: "qa" }, { from: "gone", to: "plan" }, { from: "ship", to: "qa", count: 0 }]))
    .toEqual([{ id: "qa build", from: "qa", to: "build", count: 5, reasons: [...why, "Again"], label: "Checks failed" }, { id: "qa plan", from: "qa", to: "plan", count: 1, reasons: [], label: undefined }]);
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("opens the three reasons of an arc that says 3×", () => {
    render(<AgentLoop steps={steps} loops={loops} />);
    const arc = screen.getByRole("button", { name: "3×, Test back to Build: Checks failed" });
    expect(arc.textContent).toBe("3×");
    fireEvent.click(arc);
    const box = screen.getByRole("dialog", { name: "Test back to Build" });
    expect(within(box).getAllByRole("listitem").map((l) => l.textContent)).toEqual(why);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps cards, wires and arcs of eight steps in one box that scrolls", () => {
    const eight = Array.from({ length: 8 }, (_, i): LoopStep => ({ id: `${i}`, name: `Step ${i}`, status: "done" }));
    const { container } = render(<AgentLoop steps={eight} loops={[{ from: "7", to: "0" }]} />);
    const view = container.querySelector(".ui-sac__viewport")!;
    const inside = view.querySelector(".ds-loop__canvas")!;
    expect(inside.querySelectorAll(".ds-node")).toHaveLength(8);
    expect(inside.querySelectorAll(".ds-wire")).toHaveLength(8);
    expect(inside.contains(screen.getByRole("button", { name: "1×, Step 7 back to Step 0" }))).toBe(true);
  });

  it("sends a light along an arc when the run goes back once more", () => {
    const { container, rerender } = render(<AgentLoop steps={steps} loops={loops} />);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<AgentLoop steps={steps} loops={[...loops, { from: "qa", to: "build" }]} />);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^4×/ })).toBeTruthy();
  });

  it("has one tab stop for the steps and one for the arcs", () => {
    render(<AgentLoop steps={steps} loops={loops} />);
    expect(screen.getAllByRole("button").filter((b) => b.tabIndex === 0)).toHaveLength(2);
    card("Plan").focus();
    fireEvent.keyDown(card("Plan"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(card("Build"));
    fireEvent.keyDown(card("Build"), { key: "End" });
    expect(document.activeElement).toBe(card("Release"));
  });

  it("marks only the step at work as the current one", () => {
    const { container } = render(<AgentLoop steps={steps} />);
    expect([...container.querySelectorAll("[aria-current=step]")]).toEqual([card("Test")]);
  });
});

it("says the ways back in words where there is no room for arcs", () => {
  const { container } = render(<AgentLoop steps={steps} loops={[...loops, { from: "build", to: "build", count: 2 }]} />);
  expect(container.querySelector(".ds-wire")).toBeNull();
  expect(screen.getByRole("button", { name: "2× Tried again" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "1× Back to Plan" }));
  expect(screen.getByRole("dialog", { name: "Test back to Plan" }).textContent).toContain("No reason is known.");
});

it("adds up time and tokens, and tells a step's facts", () => {
  render(<AgentLoop steps={steps} loops={loops} renderDetails={(s) => <p>Made by {s.name}</p>} />);
  expect(screen.getByText("At step 3 of 4, went back 4 times")).toBeTruthy();
  expect(screen.getByText("3m 20s")).toBeTruthy();
  expect(screen.getByText("64K tokens")).toBeTruthy();
  fireEvent.click(card("Build"));
  const box = screen.getByRole("dialog", { name: "Build" });
  for (const t of ["Coder", "61,000", "from Test, 3 times", "Made by Build"]) expect(box.textContent).toContain(t);
});

it("announces the step, shows none and none yet", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AgentLoop steps={steps} />);
  rerender(<AgentLoop steps={steps.map((s): LoopStep => (s.id === "qa" ? { ...s, status: "failed", error: "Gave up" } : s))} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("Test: Failed");
  expect(card("Test").textContent).toContain("Gave up");
  vi.useRealTimers();
  rerender(<AgentLoop steps={[]} />);
  expect(screen.getByText(/No steps yet/)).toBeTruthy();
  rerender(<AgentLoop steps={[]} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(4);
});
