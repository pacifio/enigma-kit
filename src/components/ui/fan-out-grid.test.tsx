// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FanOutGrid, tally, timeLeft, type FanOutStatus, type FanOutTask } from "./fan-out-grid";

const task = (i: number, status: FanOutStatus, more: Partial<FanOutTask> = {}): FanOutTask => ({ id: `t${i}`, label: `Page ${i}`, status, ...more });
const done = (i: number, ms = 10_000) => task(i, "done", { start: 0, end: ms, cost: 0.01 });
/** 40 columns wide, as before the first layout */
const mixed = [done(0), task(1, "failed", { start: 0, end: 2000, error: "No price" }), task(2, "running", { start: 1000 }), task(3, "retrying", { start: 1000, attempt: 2 }), task(4, "failed", { start: 0, end: 4000, error: "Timed out" }), ...Array.from({ length: 95 }, (_, i) => task(i + 5, "queued"))];
const grid = () => screen.getByRole("grid");
const active = () => document.getElementById(grid().getAttribute("aria-activedescendant")!)?.getAttribute("aria-label");
const press = (key: string) => fireEvent.keyDown(grid(), { key });

beforeEach(() => void Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {} }));
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("timeLeft", () => {
  const job = (finished: number, total: number, running = 0) => Array.from({ length: total }, (_, i) => (i < finished ? done(i) : i < finished + running ? task(i, "running", { start: 0 }) : task(i, "queued")));

  it("stays quiet until enough tasks finished", () => {
    expect(timeLeft(job(2, 100), 1, 0)).toBeNull();
    expect(timeLeft(job(3, 100), 1, 0)).not.toBeNull();
    // With 16 at once the first three back are the short ones
    expect(timeLeft(job(15, 100), 16, 0)).toBeNull();
    expect(timeLeft(job(16, 100), 16, 0)).not.toBeNull();
  });

  it("divides what is left among the workers", () => {
    expect(timeLeft(job(20, 100), 10, 0)).toBe(80_000);
    expect(timeLeft(job(20, 100), 1, 0)).toBe(800_000);
  });

  it("takes off what running ones have done already, and knows when it is over", () => {
    expect(timeLeft(job(10, 20, 10), 10, 4000)).toBe(6000);
    expect(timeLeft(job(20, 20), 10, 0)).toBeNull();
  });

  it("adds everything up in one pass", () => {
    expect(tally(mixed)).toMatchObject({ done: 1, failed: 2, running: 1, retrying: 1, queued: 95, cost: 0.01, timed: 3, took: 16_000 });
  });
});

describe("FanOutGrid", () => {
  it("draws a cell per task, and shows the time left only once it can be known", () => {
    const { rerender } = render(<FanOutGrid tasks={[done(0), task(1, "queued"), task(2, "queued"), task(3, "queued"), task(4, "queued")]} workers={1} />);
    expect(document.querySelectorAll(".ds-fan__cells i")).toHaveLength(5);
    expect(screen.queryByText(/left$/)).toBeNull();
    rerender(<FanOutGrid tasks={[done(0, 90_000), done(1, 90_000), done(2, 90_000), task(3, "queued"), task(4, "queued")]} workers={1} />);
    expect(screen.getByText("about 3 minutes left")).toBeTruthy();
  });

  it("is one tab stop, walks the cells and reads each one out", () => {
    render(<FanOutGrid tasks={mixed} now={5000} />);
    act(() => grid().focus());
    expect(active()).toBe("Page 0 · Done · 10s");
    press("ArrowRight");
    expect(active()).toBe("Page 1 · Failed · 2.0s · No price");
    press("ArrowDown");
    expect(active()).toBe("Page 41 · Queued");
    press("ArrowUp");
    press("ArrowUp");
    expect(active()).toMatch(/^Page 1 /);
    press("End");
    expect(active()).toBe("Page 99 · Queued");
    press("ArrowRight");
    expect(active()).toBe("Page 99 · Queued");
    expect(grid().querySelectorAll("[tabindex]")).toHaveLength(0);
  });

  it("shows one state only, and the arrows skip the others", () => {
    render(<FanOutGrid tasks={mixed} />);
    const failed = screen.getByRole("button", { name: "Failed 2" });
    fireEvent.click(failed);
    expect(failed.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelectorAll(".ds-fan__cells i:not([data-dim])")).toHaveLength(2);
    act(() => grid().focus());
    expect(active()).toMatch(/^Page 1 /);
    press("ArrowRight");
    expect(active()).toMatch(/^Page 4 /);
  });

  it("keeps the details open with Enter, takes them along, and lets go with Escape", () => {
    const onSelectedChange = vi.fn();
    render(<FanOutGrid tasks={mixed} now={5000} onSelectedChange={onSelectedChange} />);
    act(() => grid().focus());
    press("ArrowRight");
    press("Enter");
    expect(screen.getByRole("dialog", { name: "Page 1" }).textContent).toContain("No price");
    press("ArrowRight");
    expect(screen.getByRole("dialog", { name: "Page 2" }).textContent).toContain("Running for4s");
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onSelectedChange.mock.calls).toEqual([["t1"], ["t2"], [null]]);
    expect(document.activeElement).toBe(grid());
  });

  it("closes the details when their cell is clicked again", () => {
    render(<FanOutGrid tasks={mixed} />);
    const at = (el: Element, x: number) => { fireEvent.pointerDown(el, { clientX: x, clientY: 5 }); fireEvent.click(el, { clientX: x, clientY: 5 }); };
    at(grid(), 15);
    expect(screen.getByRole("dialog", { name: "Page 1" })).toBeTruthy();
    at(grid(), 5);
    expect(screen.getByRole("dialog", { name: "Page 0" })).toBeTruthy();
    // The marked cell lies on top, so it is what the pointer hits
    at(screen.getByRole("gridcell", { selected: true }), 5);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("retries all failed tasks at once, not twice, and says why it didn't work", async () => {
    let fail = (_: Error) => {};
    const onRetry = vi.fn((_: string[]) => new Promise((_ok, no) => { fail = no; }));
    render(<FanOutGrid tasks={mixed} onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: /Retry failed/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledExactlyOnceWith(["t1", "t4"]);
    await act(async () => fail(new Error("No worker is free.")));
    expect(screen.getByRole("alert").textContent).toBe("No worker is free.");
  });

  it("paints 5,000 tasks on one canvas, with one path per state and no element per task", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(478);
    const fill = vi.fn();
    vi.stubGlobal("Path2D", class { roundRect() {} rect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform() {}, clearRect() {}, fill } as unknown as CanvasRenderingContext2D);
    // Starts empty, as every job does: the width is only there to measure once the first task is
    const { rerender } = render(<FanOutGrid tasks={[]} />);
    rerender(<FanOutGrid tasks={Array.from({ length: 5000 }, (_, i) => (i % 3 ? done(i) : task(i, "queued")))} />);
    expect(document.querySelectorAll(".ds-fan i")).toHaveLength(2);
    expect(document.querySelectorAll(".ds-fan *").length).toBeLessThan(60);
    expect(document.querySelector("canvas")!.style.width).toBe("478px");
    // Twice: once before the width is known to React, once after
    expect(fill.mock.calls.length).toBeLessThanOrEqual(10);
    act(() => grid().focus());
    press("ArrowDown");
    expect(active()).toMatch(/^Page 60 /);
  });

  it("announces tenths, and the end", () => {
    vi.useFakeTimers();
    const at = (n: number) => <FanOutGrid title="Translate" tasks={Array.from({ length: 100 }, (_, i) => (i < n ? done(i) : task(i, "running")))} />;
    const { rerender } = render(at(1));
    const heard = () => { act(() => void vi.advanceTimersByTime(1000)); return screen.getByRole("status").textContent; };
    rerender(at(21));
    expect(heard()).toBe("Translate: 20% through");
    rerender(at(29));
    expect(heard()).toBe("Translate: 20% through");
    rerender(at(100));
    expect(heard()).toBe("Translate: 100 tasks finished");
  });

  it("doesn't call a job done that left failed tasks behind", () => {
    const { rerender } = render(<FanOutGrid tasks={[done(0), task(1, "failed")]} />);
    expect(screen.getByRole("heading").parentElement!.textContent).toContain("1 failed");
    rerender(<FanOutGrid tasks={[done(0), done(1)]} />);
    expect(screen.getByRole("heading").parentElement!.textContent).toContain("Done");
  });

  it("shows empty and loading", () => {
    const { rerender } = render(<FanOutGrid tasks={[]} />);
    expect(screen.getByText(/No tasks yet/)).toBeTruthy();
    rerender(<FanOutGrid tasks={[]} loading />);
    expect(screen.queryByText(/No tasks yet/)).toBeNull();
    expect(screen.queryByRole("grid")).toBeNull();
  });
});
