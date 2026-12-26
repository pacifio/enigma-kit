// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { forecast, gapInWords, PlanVsActual, type PlanStep } from "./plan-vs-actual";

const MIN = 60_000;
const plan: PlanStep[] = [
  { id: "a", name: "Read", length: 2 * MIN },
  { id: "b", name: "Fix", length: 4 * MIN, dependsOn: ["a"] },
  { id: "c", name: "Note", length: MIN, dependsOn: ["a"] },
  { id: "d", name: "Merge", length: MIN, dependsOn: ["b", "c"] },
];
const span = (id: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId: "x", kind: "agent", name: id, status: to === undefined ? "running" : "done", start: from * MIN, end: to === undefined ? undefined : to * MIN, ...more });
const run = (...spans: Span[]) => ({ spans, startedAt: 0, status: "running" as const });
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const ghosts = () => [...document.querySelectorAll<HTMLElement>("[data-ghost]")].map((g) => g.parentElement!.getAttribute("style"));
const sum = () => document.querySelector(".ds-plan__sum")!.textContent;

describe("forecast", () => {
  it("lets the steps after a slow one slide, and leaves the plan alone", () => {
    const { rows, finish } = forecast(plan, run(span("a", 0, 5)), 5 * MIN);
    expect(rows.map((r) => [r.planned.start / MIN, r.start! / MIN, r.end! / MIN])).toEqual([[0, 0, 5], [2, 5, 9], [2, 5, 6], [6, 9, 10]]);
    expect(finish).toEqual({ planned: 7 * MIN, expected: 10 * MIN });
  });
  it("moves the finish with a step that is running too long, and lets an early one pull it forward", () => {
    expect(forecast(plan, run(span("a", 0, 2), span("b", 2), span("c", 2, 3)), 9 * MIN).finish.expected).toBe(10 * MIN);
    expect(forecast(plan, run(span("a", 0, 1)), MIN).finish.expected).toBe(6 * MIN);
  });
  it("doesn't expect a step to start before now", () => {
    expect(forecast(plan, run(span("a", 0, 2)), 3 * MIN).rows[1].start).toBe(3 * MIN);
  });
  it("doesn't guess behind a step that failed", () => {
    const { rows, finish } = forecast(plan, run(span("a", 0, 2), span("b", 2, 3, { status: "failed" }), span("c", 2, 3)), 3 * MIN);
    expect(rows[3].start).toBeNull();
    expect(finish.expected).toBeNull();
  });
  it("survives loops, unknown ids and an empty plan", () => {
    const loop = [{ id: "a", name: "A", length: MIN, dependsOn: ["b", "gone"] }, { id: "b", name: "B", length: MIN, dependsOn: ["a"] }];
    expect(forecast(loop, run(), 0).finish.planned).toBe(2 * MIN);
    expect(forecast([], run(), 0).finish).toEqual({ planned: 0, expected: null });
  });
});

describe("gapInWords", () => {
  it("reads like a person says it", () => {
    expect([25_000, -61_000, 3 * MIN, 59.6 * MIN, 65 * MIN].map(gapInWords)).toEqual(["25 sec", "1 min", "3 min", "59m 36s", "1h 05m"]);
  });
});

describe("PlanVsActual", () => {
  it("prints how much later than planned, and both finishes", () => {
    const { rerender } = render(<PlanVsActual plan={plan} run={run(span("a", 0, 5))} now={5 * MIN} />);
    expect(sum()).toBe("Expected to finish 3 min later than planned");
    expect(screen.getByText(/^Planned 7:00/)).toBeTruthy();
    expect(screen.getByText(/^Expected$/).textContent).toBe("Expected 10:00");
    rerender(<PlanVsActual plan={plan} run={run(span("a", 0, 2))} now={2 * MIN} />);
    expect(sum()).toBe("Expected to finish on plan");
    rerender(<PlanVsActual plan={plan} run={run(span("a", 0, 1))} now={MIN} />);
    expect(sum()).toBe("Expected to finish 1 min earlier than planned");
  });

  it("never moves a planned outline", () => {
    const { rerender } = render(<PlanVsActual plan={plan} run={run(span("a", 0))} now={MIN} />);
    const before = ghosts();
    expect(before).toHaveLength(4);
    rerender(<PlanVsActual plan={plan} run={run(span("a", 0, 3), span("b", 3), span("c", 3, 3.5))} now={6 * MIN} />);
    expect(ghosts()).toEqual(before);
    expect(bar("d").style.insetInlineStart).not.toBe("");
    rerender(<PlanVsActual plan={plan} run={{ ...run(span("a", 0, 3), span("b", 3, 8), span("c", 3, 3.5), span("d", 8, 9)), status: "done" }} />);
    expect(ghosts()).toEqual(before);
  });

  it("marks only the step that took too long, not the ones it made late", () => {
    render(<PlanVsActual plan={plan} run={run(span("a", 0, 5), span("b", 5, 9), span("c", 5, 6), span("d", 9))} now={9.5 * MIN} />);
    expect([...document.querySelectorAll('[data-bar$="/over"]')].map((b) => b.getAttribute("data-bar"))).toEqual(["a/over"]);
    expect(bar("a").getAttribute("aria-label")).toContain("3 min over");
  });

  it("draws the lines of the step that has the focus, and says them in its card", () => {
    render(<PlanVsActual plan={plan} run={run(span("a", 0, 5))} now={5 * MIN} />);
    expect(document.querySelectorAll(".ds-twires .ds-wire")).toHaveLength(0);
    act(() => bar("b").focus());
    expect(document.querySelectorAll(".ds-twires .ds-wire")).toHaveLength(2);
    fireEvent.click(bar("b"));
    expect(screen.getByRole("dialog", { name: "Fix" }).textContent).toMatch(/Planned2:00 to 6:00Expected5:00 to 9:00Waits forReadHolds upMerge/);
  });

  it("is one tab stop with arrows from step to step", () => {
    render(<PlanVsActual plan={plan} run={run(span("a", 0, 5))} now={5 * MIN} />);
    expect(document.querySelectorAll('button[tabindex="0"]')).toHaveLength(1);
    act(() => bar("a").focus());
    fireEvent.keyDown(bar("a"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(bar("b"));
    fireEvent.keyDown(bar("b"), { key: "End" });
    expect(document.activeElement).toBe(bar("d"));
  });

  it("says why there is no finish, and that a plan is only a plan", () => {
    const { rerender } = render(<PlanVsActual plan={plan} run={run(span("a", 0, 2, { status: "failed", error: "No access" }))} now={2 * MIN} />);
    expect(sum()).toBe("Nobody can say when it finishes, because “Read” failed");
    expect(screen.queryByText(/^Expected$/)).toBeNull();
    rerender(<PlanVsActual plan={plan} run={{ ...run(span("a", 0, 2), span("b", 2, 3, { status: "failed" })), status: "failed" }} />);
    expect(sum()).toBe("Failed with 1 of 4 steps done");
    rerender(<PlanVsActual plan={plan} run={{ spans: [], startedAt: 0, status: "queued" }} />);
    expect(sum()).toBe("Planned to take 7 min");
    rerender(<PlanVsActual plan={[]} run={{ spans: [], startedAt: 0, status: "queued" }} />);
    expect(screen.getByText(/No plan yet/)).toBeTruthy();
  });

  it("folds a long plan and keeps the slow step in sight", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, name: `Step ${i}`, length: MIN }));
    render(<PlanVsActual plan={many} run={run(span("s15", 0, 4))} now={4 * MIN} limit={3} />);
    expect(bar("s15")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "17 more steps" }));
    expect(document.querySelectorAll("[data-ghost]")).toHaveLength(20);
  });

  it("keeps its own clock while the run goes on", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(<PlanVsActual plan={plan} run={{ spans: [span("a", 0)], startedAt: 1_000_000 - 2 * MIN, status: "running" }} />);
    expect(sum()).toBe("Expected to finish on plan");
    act(() => void vi.advanceTimersByTime(3 * MIN));
    expect(sum()).toBe("Expected to finish 3 min later than planned");
    vi.useRealTimers();
  });
});
