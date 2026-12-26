// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { curveOf, lengthOf, loadOf, peakOf, RateLimitPlanner, spreadOut, startsOf, type PlannedRun } from "./rate-limit-planner";

const H = 60;
const run = (id: string, at: number, peak = 60_000, more: Partial<PlannedRun> = {}): PlannedRun => ({ id, name: `Run ${id}`, at, peak, rise: 30, hold: 60, halfLife: 45, ...more });
const rules = { limit: 100_000, buffer: 0.8, from: 6 * H, step: 15 };
const top = (runs: PlannedRun[]) => peakOf(curveOf(runs, rules.from), rules.from).value;
const bar = (name: string) => screen.getByRole("slider", { name });
const at = (name: string) => bar(name).getAttribute("aria-valuetext")!.split(",")[0];
const sum = () => document.querySelector(".ds-rlp__sum")!.textContent;
/** Repeatable, and different enough */
const dice = (seed: number) => () => ((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647);

describe("loadOf", () => {
  it("rises, holds, and halves again and again", () => {
    const r = run("a", 0, 1000);
    expect([-1, 0, 15, 30, 90, 135, 180].map((t) => loadOf(r, t))).toEqual([0, 0, 500, 1000, 1000, 500, 250]);
    expect(lengthOf(r)).toBe(180);
  });
  it("takes numbers that make no sense for nothing", () => {
    expect(loadOf(run("a", 0, NaN), 60)).toBe(0);
    expect(curveOf([run("a", NaN, -5), run("b", 0, 100, { rise: 0, halfLife: 0 })], 0).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });
});

describe("spreadOut", () => {
  it("never makes the peak worse, whatever the day looks like", () => {
    const roll = dice(7);
    for (let k = 0; k < 60; k++) {
      const runs = Array.from({ length: 1 + Math.floor(roll() * 9) }, (_, i) => run(`${i}`, Math.floor(roll() * 1440), Math.floor(roll() * 90_000), { rise: Math.floor(roll() * 90), hold: Math.floor(roll() * 200), halfLife: Math.floor(roll() * 120) }));
      const now = k % 2 ? Math.floor(roll() * 1440) : undefined;
      const next = spreadOut(runs, { ...rules, now });
      expect(top(next), JSON.stringify(runs)).toBeLessThanOrEqual(Math.max(top(runs), rules.limit * rules.buffer) + 1);
      // What is over the goal gets no higher, and what is under it is left alone
      if (top(runs) <= rules.limit * rules.buffer) expect(next).toEqual(runs);
      // Runs that already started don't move, and nothing is put before now
      next.forEach((n, i) => { if (startsOf(runs[i], { ...rules, now }).started) expect(n).toBe(runs[i]); else if (now !== undefined) expect(startsOf(n, { ...rules, now }).started).toBe(false); });
    }
  });
  it("gets under the goal and moves no more than it takes", () => {
    const runs = [run("a", 13 * H), run("b", 13 * H), run("c", 20 * H, 20_000)];
    const next = spreadOut(runs, rules);
    expect(top(runs)).toBe(120_000);
    expect(top(next)).toBeLessThanOrEqual(80_000);
    expect(next.filter((r, i) => r.at !== runs[i].at)).toHaveLength(1);
    expect(next[2]).toBe(runs[2]);
  });
  it("keeps every run inside the day, or its load would only be out of sight", () => {
    const next = spreadOut(Array.from({ length: 12 }, (_, i) => run(`${i}`, 13 * H)), rules);
    for (const r of next) expect(((r.at - rules.from + 1440) % 1440) + lengthOf(r)).toBeLessThanOrEqual(1440);
  });
});

describe("RateLimitPlanner", () => {
  const two = [run("a", 13 * H), run("b", 13 * H)];
  it("says how much is too much, when, and who makes it", () => {
    render(<RateLimitPlanner defaultRuns={two} limit={100_000} />);
    // Together over 100K from 22 minutes in until 12 minutes after they begin to fade
    expect(sum()).toBe("Peak 120K at 1:30 PM, 20% too much for 1h 20m. Run a and Run b run at the same time");
    expect(screen.getByText("Over the limit")).toBeTruthy();
  });
  it("spreads out, and the same button takes it back", () => {
    const onRunsChange = vi.fn();
    render(<RateLimitPlanner defaultRuns={two} limit={100_000} onRunsChange={onRunsChange} />);
    const button = screen.getByRole("button", { name: "Spread out" });
    button.focus();
    fireEvent.click(button);
    expect(screen.queryByText("Over the limit")).toBeNull();
    expect(top(onRunsChange.mock.calls[0][0])).toBeLessThanOrEqual(80_000);
    expect(document.activeElement!.textContent).toContain("Undo");
    fireEvent.click(document.activeElement!);
    expect(onRunsChange).toHaveBeenLastCalledWith(two);
    expect(screen.getByRole("button", { name: "Spread out" })).toBeTruthy();
  });
  it("moves a run by keyboard, and the peak answers", () => {
    render(<RateLimitPlanner defaultRuns={two} limit={100_000} />);
    const press = (key: string, more = {}) => { fireEvent.keyDown(bar("Run a"), { key, ...more }); return at("Run a"); };
    expect(press("ArrowRight")).toBe("1:15 PM");
    expect(press("ArrowLeft", { shiftKey: true })).toBe("12:15 PM");
    expect(press("PageUp")).toBe("1:15 PM");
    expect(press("Home")).toBe("6 AM");
    expect(sum()).toBe("Peak 60.2K at 1:30 PM, 60% of the limit");
    // 3 hours long, so it has to begin at 3 in the night
    expect(press("End")).toBe("3 AM");
    expect(press("ArrowRight")).toBe("3 AM");
  });
  it("leaves what has started where it is, for keys, the hand and Spread out", () => {
    vi.useFakeTimers();
    const onRunsChange = vi.fn();
    render(<RateLimitPlanner runs={two.map((r, i) => (i ? { ...r, at: 13 * H + 30 } : r))} limit={100_000} now={13 * H + 10} onRunsChange={onRunsChange} />);
    expect(bar("Run a").getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(bar("Run a"), { key: "ArrowRight" });
    fireEvent.pointerDown(bar("Run a"), { clientX: 100, clientY: 0, button: 0, isPrimary: true, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 0, pointerId: 1 });
    expect(onRunsChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Spread out" }));
    expect(onRunsChange.mock.calls[0][0][0]).toBe(two[0]);
    // The other one can't be put before now
    fireEvent.keyDown(bar("Run b"), { key: "Home" });
    expect(onRunsChange.mock.lastCall![0][1].at).toBe(13 * H + 15);
    act(() => void vi.runOnlyPendingTimers());
    vi.useRealTimers();
  });
  it("answers while a run is dragged, and saves when the hand lets go", () => {
    vi.useFakeTimers();
    const onRunsChange = vi.fn();
    render(<RateLimitPlanner defaultRuns={two} limit={100_000} onRunsChange={onRunsChange} />);
    // 500px are 24 hours
    fireEvent.pointerDown(bar("Run a"), { clientX: 200, clientY: 0, button: 0, isPrimary: true, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 0, pointerId: 1 });
    expect(at("Run a")).toBe("8:15 AM");
    expect(sum()).toContain("% of the limit");
    expect(onRunsChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { clientX: 100, clientY: 0, pointerId: 1 });
    expect(onRunsChange.mock.calls[0][0][0].at).toBe(8 * H + 15);
    act(() => void vi.runOnlyPendingTimers());
    vi.useRealTimers();
  });
  it("removes a run, goes on to the next one, and can undo it", () => {
    render(<RateLimitPlanner defaultRuns={[...two, run("c", 20 * H)]} limit={100_000} />);
    bar("Run a").focus();
    fireEvent.keyDown(bar("Run a"), { key: "Delete" });
    expect(screen.queryByRole("slider", { name: "Run a" })).toBeNull();
    expect(document.activeElement).toBe(bar("Run b"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(bar("Run a")).toBeTruthy();
  });
  it("adds a run where there is room, and opens its settings", () => {
    const onRunsChange = vi.fn();
    render(<RateLimitPlanner defaultRuns={[run("a", 6 * H, 75_000)]} limit={100_000} onRunsChange={onRunsChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Add run" }));
    const added = onRunsChange.mock.calls[0][0];
    expect(top(added)).toBeLessThanOrEqual(80_000);
    const card = screen.getByRole("dialog", { name: "Change the run" });
    fireEvent.change(within(card).getByLabelText("Name"), { target: { value: "Clean up" } });
    expect(bar("Clean up")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Remove" }));
    expect(screen.queryByRole("slider", { name: "Clean up" })).toBeNull();
  });
  it("can only be read without a way to save, and folds a long list but not who makes the peak", () => {
    const list = [...Array.from({ length: 9 }, (_, i) => run(`${i}`, 6 * H + i * 100, 1000)), run("x", 20 * H, 70_000), run("y", 20 * H, 70_000)];
    const { container } = render(<RateLimitPlanner runs={list} limit={100_000} rows={4} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add run" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Spread out" })).toBeNull();
    expect(container.querySelector('[data-bar="y"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "7 more runs" }));
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(11);
  });
  it("has words for no runs, and an outline while it loads", () => {
    const { rerender, container } = render(<RateLimitPlanner limit={100} />);
    expect(container.textContent).toContain("No runs planned yet.");
    rerender(<RateLimitPlanner limit={100} loading />);
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
  });
});
