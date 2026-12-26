// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lensOf, moveLens, noteFor, percentile, ToolCallLens, type LensCall } from "./tool-call-lens";

beforeAll(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 }));

// One call a second for 100 seconds, 100ms each. From 40s to 59s they take 2s and every second one fails
const calls: LensCall[] = Array.from({ length: 101 }, (_, i) => {
  const bad = i >= 40 && i < 60;
  return { id: `${i}`, name: bad ? "search" : "read", start: i * 1000, end: i * 1000 + (bad ? 2000 : 100), status: bad && i % 2 ? "failed" : "done" };
});
const figure = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement!;
const storm = { from: 40_000, to: 59_000 };

describe("the numbers", () => {
  it("takes percentiles from a sorted copy, and nothing between two values", () => {
    const values = [5, 1, 4, 2, 3];
    expect([percentile(values, 0.5), percentile(values, 0.95), percentile([], 0.5)]).toEqual([3, 5, null]);
    expect(values).toEqual([5, 1, 4, 2, 3]);
    expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 0.95)).toBe(95);
  });
  it("counts for the window only, keeps the tools in their order, and leaves out what still runs", () => {
    const all = lensOf(calls, null);
    const part = lensOf([...calls, { id: "x", name: "read", start: 45_000, status: "running" }], storm);
    expect(all.tools.map((t) => t.name)).toEqual(["read", "search"]);
    expect(part.tools.map((t) => [t.name, t.calls])).toEqual([["read", 0], ["search", 20]]);
    expect([part.in.calls, part.in.failed, part.in.p95, part.out.p95, part.running]).toEqual([20, 10, 2000, 100, 1]);
  });
  it("keeps the window in the period and never lets the edges pass each other", () => {
    const w = { from: 40, to: 60 };
    expect(moveLens(w, "move", 90, [0, 100], 1)).toEqual({ from: 80, to: 100 });
    expect(moveLens(w, "start", 90, [0, 100], 1)).toEqual({ from: 59, to: 60 });
    expect(moveLens(w, "end", -90, [0, 100], 1)).toEqual({ from: 40, to: 41 });
  });
  it("shows a note only for a window over most of it", () => {
    const note = { from: 40, to: 60, text: "x" };
    expect(noteFor([note], { from: 45, to: 90 })).toBe(note);
    expect(noteFor([note], { from: 55, to: 90 })).toBeNull();
    expect(noteFor([note], null)).toBeNull();
  });
});

describe("ToolCallLens", () => {
  it("says what the numbers are of", () => {
    render(<ToolCallLens calls={calls} defaultWindow={storm} agent={{ id: "scout", name: "Scout" }} notes={[{ ...storm, text: "Search was limited." }]} />);
    expect(screen.getByText("In this window")).toBeTruthy();
    expect(screen.getByText("0:40 to 0:59, 19s")).toBeTruthy();
    expect(figure("p95").textContent).toBe("p952.0s100ms outside");
    expect(figure("Calls").textContent).toBe("Calls20of 101");
    expect(screen.getByRole("table", { name: "Tools in this window" })).toBeTruthy();
    expect(screen.getByText("Scout's reading")).toBeTruthy();
  });

  it("clears the window with one key from anywhere in the card, and keeps the focus in the chart", () => {
    const onWindowChange = vi.fn();
    render(<ToolCallLens calls={calls} defaultWindow={storm} onWindowChange={onWindowChange} />);
    const start = screen.getByRole("slider", { name: "Start of the window" });
    start.focus();
    fireEvent.keyDown(start, { key: "Escape" });
    expect(onWindowChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByText("All calls")).toBeTruthy();
    expect(figure("Calls").textContent).toContain("101");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mark a window" }));
  });

  it("opens, moves and resizes the window with the keyboard", () => {
    const onWindowChange = vi.fn();
    render(<ToolCallLens calls={calls} onWindowChange={onWindowChange} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Mark a window" }), { key: "Enter" });
    const whole = screen.getByRole("slider", { name: "Window" });
    expect(document.activeElement).toBe(whole);
    expect(onWindowChange).toHaveBeenLastCalledWith({ from: 40_000, to: 60_000 });
    fireEvent.keyDown(whole, { key: "ArrowRight", shiftKey: true });
    expect(onWindowChange).toHaveBeenLastCalledWith({ from: 50_000, to: 70_000 });
    fireEvent.keyDown(screen.getByRole("slider", { name: "End of the window" }), { key: "ArrowLeft" });
    expect(onWindowChange).toHaveBeenLastCalledWith({ from: 50_000, to: 69_000 });
  });

  it("draws a window by dragging, and takes it back with Escape", () => {
    // The kernel swallows the click after a drag until the next tick
    vi.useFakeTimers();
    const { container } = render(<ToolCallLens calls={calls} />);
    const area = container.querySelector('[data-part="new"]')!;
    const drag = (type: string, clientX: number) => fireEvent(type === "pointerdown" ? area : window, Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX }), { pointerId: 1, isPrimary: true }));
    drag("pointerdown", 300);
    drag("pointermove", 400);
    expect(screen.getByText("In this window")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByText("All calls")).toBeTruthy();
    drag("pointerdown", 300);
    drag("pointermove", 400);
    drag("pointerup", 400);
    expect(within(figure("Calls")).getByText(/of 101/)).toBeTruthy();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("warns when a percentile is one call, and says when there is nothing", () => {
    const { rerender } = render(<ToolCallLens calls={calls.slice(0, 7)} />);
    expect(figure("p95").textContent).toContain("the slowest of 7");
    rerender(<ToolCallLens calls={[]} />);
    expect(screen.getByText(/No tool calls yet/)).toBeTruthy();
    const retry = vi.fn();
    rerender(<ToolCallLens calls={[]} error="The calls couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
