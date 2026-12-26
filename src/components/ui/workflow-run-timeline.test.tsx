// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { phasesOf, runSpan, WorkflowRunTimeline, type WorkflowRun } from "./workflow-run-timeline";

const [MIN, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const now = new Date(2026, 11, 3, 14, 20).getTime();
const span = (id: string, start: number, end: number | undefined, more: Partial<Span> = {}): Span => ({ id, agentId: "a", kind: "tool", name: `Do ${id}`, status: end === undefined ? "running" : "done", start, end, ...more });
const run = (id: string, ago: number, took: number, more: Partial<WorkflowRun> = {}): WorkflowRun => ({ id, title: `Run ${id}`, status: "done", startedAt: now - ago, endedAt: now - ago + took, ...more });
const asks = run("ask", 4 * DAY, 0, { status: "waiting", endedAt: undefined, spans: [span("x", 0, HOUR), span("y", HOUR, undefined, { kind: "human", status: "waiting", detail: "18% off?" })] });
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const place = (id: string) => [parseFloat(bar(id).style.insetInlineStart), parseFloat(bar(id).style.width.match(/([\d.]+)%/)![1])];
const labels = () => [...document.querySelectorAll<HTMLElement>(".ds-time__tick")].map((t) => [parseFloat(t.style.insetInlineStart), t.textContent]);

let width = 500;
beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width));
afterEach(() => { width = 500; vi.restoreAllMocks(); });

describe("phasesOf and runSpan", () => {
  it("takes the steps below a single root, and none that never began", () => {
    expect(phasesOf([span("root", 0, 9), span("b", 5, 9, { parentId: "root" }), span("a", 0, 5, { parentId: "root" }), span("deep", 1, 2, { parentId: "a" }), span("c", 9, 9, { parentId: "root", status: "queued" })]).map((s) => s.id)).toEqual(["a", "b"]);
    expect(phasesOf([span("a", 0, 5), span("b", 5, 9)]).map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("lets a planned run that is late wait at now", () => {
    expect(runSpan(run("p", HOUR, MIN, { status: "queued" }), now)).toEqual([now, now + MIN]);
    expect(runSpan(asks, now)).toEqual([now - 4 * DAY, now]);
  });
});

describe("WorkflowRunTimeline", () => {
  it("isn't squeezed by a run that waits for days", () => {
    const { rerender } = render(<WorkflowRunTimeline runs={[run("a", 3 * HOUR, HOUR)]} now={now} />);
    const alone = place("a");
    expect(alone[1]).toBeCloseTo(100 / 24);
    rerender(<WorkflowRunTimeline runs={[run("a", 3 * HOUR, HOUR), asks]} now={now} />);
    expect(place("a")).toEqual(alone);
    // It reaches out of the field on the left, but not by miles
    expect(place("ask")[0]).toBe(-20);
    expect(bar("ask").textContent).toBe("Needs you4d 0h");
  });

  it("puts a label only where there is room, at any range", () => {
    const some = Array.from({ length: 12 }, (_, i) => run(`${i}`, i * 2 * HOUR + 5 * MIN, 5 * MIN + i * 9 * MIN));
    for (const px of [200, 330, 700]) for (const length of [HOUR, 6 * HOUR, DAY, 9 * DAY]) {
      width = px;
      const { unmount } = render(<WorkflowRunTimeline runs={some} now={now} range={[now - length, now]} />);
      for (const el of document.querySelectorAll<HTMLElement>("button.ds-time__bar .ds-time__label")) {
        const [start, wide] = place(el.closest<HTMLElement>(".ds-time__bar")!.dataset.bar!).map((p) => (p / 100) * px);
        const text = el.textContent!.length * 6;
        if (el.dataset.side === "after") expect(start + wide + 6 + text).toBeLessThanOrEqual(px + 16);
        else expect(start - 6 - text).toBeGreaterThanOrEqual(0);
      }
      unmount();
    }
    render(<WorkflowRunTimeline runs={some} now={now} />);
    expect(document.querySelectorAll("button.ds-time__bar .ds-time__label").length).toBeGreaterThan(8);
  });

  it("keeps the scale when the range moves, and finds back to now", () => {
    const onRangeChange = vi.fn();
    render(<WorkflowRunTimeline runs={[run("a", 8 * HOUR, HOUR)]} now={now} onRangeChange={onRangeChange} />);
    const before = labels();
    const back = screen.getByRole("button", { name: "Now" }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Earlier" }));
    const [from, to] = onRangeChange.mock.lastCall![0];
    expect([to - from, to]).toEqual([DAY, now + 6 * HOUR - DAY / 2]);
    expect(place("a")[1]).toBeCloseTo(100 / 24);
    fireEvent.click(screen.getByRole("button", { name: "Earlier" }));
    expect(screen.getByText(/^No run between/)).toBeTruthy();
    fireEvent.click(back);
    expect(onRangeChange).toHaveBeenLastCalledWith(null);
    expect(labels()).toEqual(before);
  });

  it("draws a planned run as an outline at its planned time", () => {
    render(<WorkflowRunTimeline runs={[run("p", -2 * HOUR, HOUR, { status: "queued" })]} now={now} />);
    const ghost = document.querySelector<HTMLElement>('[data-ghost="p"]')!.parentElement!;
    expect(parseFloat(ghost.style.insetInlineStart)).toBeCloseTo(75 + 200 / 24);
    fireEvent.click(bar("p"));
    expect(screen.getByRole("dialog").textContent).toContain("Planned forDec 3, 4:20 PM");
  });

  it("answers a run that waits, once, and tells when it didn't arrive", async () => {
    let fail = (_: Error) => {};
    const onApprove = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<WorkflowRunTimeline runs={[asks]} now={now} onApprove={onApprove} />);
    fireEvent.click(bar("ask"));
    expect(screen.getByRole("dialog").textContent).toContain("18% off?");
    const approve = screen.getByRole("button", { name: "Approve" });
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(asks);
    await act(async () => fail(new Error("The run is gone.")));
    expect(screen.getByRole("alert").textContent).toBe("The run is gone.");
  });

  it("walks from run to run and shades the one in focus", () => {
    render(<WorkflowRunTimeline runs={[run("a", 3 * HOUR, HOUR), run("b", 6 * HOUR, HOUR)]} now={now} />);
    expect(document.querySelectorAll('button.ds-time__bar[tabindex="0"]')).toHaveLength(1);
    act(() => bar("a").focus());
    const shade = () => parseFloat(document.querySelector<HTMLElement>(".ds-wrt__lit")!.style.insetInlineStart);
    expect(shade()).toBeCloseTo(75 - 300 / 24);
    fireEvent.keyDown(bar("a"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(bar("b"));
    expect(shade()).toBeCloseTo(75 - 600 / 24);
    expect(bar("b").getAttribute("aria-label")).toBe("Run b, Done, Dec 3, 8:20 AM, took 1h 00m");
  });

  it("folds what is too much, but never what needs somebody", () => {
    const some = [...Array.from({ length: 9 }, (_, i) => run(`${i}`, (i + 1) * HOUR, MIN)), asks];
    render(<WorkflowRunTimeline runs={some} now={now} limit={3} />);
    expect(document.querySelectorAll("button.ds-time__bar")).toHaveLength(3);
    expect(bar("ask")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "7 more runs" }));
    expect(document.querySelectorAll("button.ds-time__bar")).toHaveLength(10);
  });

  it("says what will be here when there is nothing", () => {
    render(<WorkflowRunTimeline runs={[]} now={now} />);
    expect(screen.getByText(/^It hasn't run yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Earlier" })).toBeNull();
  });
});
