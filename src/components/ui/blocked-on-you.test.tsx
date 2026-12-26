// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fits, lanePlaces, pickLanes, stretch } from "@/kernel";
import type { Span } from "@/kernel";
import { blocked, BlockedOnYou } from "./blocked-on-you";

const MIN = 60_000;
const NOW = 300 * MIN;
const agents = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder" }, { id: "free", name: "Nobody" }];
const span = (id: string, agentId: string, kind: Span["kind"], from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind, name: `Do ${id}`, status: to !== undefined ? "done" : kind === "human" ? "waiting" : "running", start: from * MIN, end: to === undefined ? undefined : to * MIN, ...more });
const spans = [
  span("w1", "lead", "agent", 0, 60), span("a1", "lead", "human", 60, 90), span("a2", "lead", "human", 270, undefined, { detail: "It can't be taken back." }),
  span("w2", "coder", "agent", 30, 80), span("a3", "coder", "human", 80, 120), span("a4", "coder", "human", 240),
];
const run = (all = spans) => ({ agents, spans: all, startedAt: new Date(2026, 11, 11, 9).getTime() });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const total = () => document.querySelector("strong")!.textContent;

describe("blocked", () => {
  it("counts a minute once, however many waited in it", () => {
    // 60–120 is one stretch, 240–300 the other
    expect(blocked(spans, NOW).total).toBe(120 * MIN);
    expect(blocked([], NOW).total).toBe(0);
  });
  it("lets an open wait grow to now, and starts with `from`", () => {
    expect(blocked(spans, NOW + 5 * MIN).total).toBe(125 * MIN);
    expect(blocked(spans, NOW, { from: 100 * MIN }).total).toBe(80 * MIN);
    expect(blocked(spans, NOW, { ended: { a4: 250 * MIN } }).lanes.get("coder")!.waits[1]).toMatchObject({ end: 250 * MIN, open: false });
  });
  it("draws work from the steps, joined, and cuts the waits out of a frame without steps", () => {
    const work = (all: Span[], join = 0) => blocked(all, NOW, { join }).lanes.get("lead")!.work.map((w) => [w.start / MIN, w.end / MIN]);
    expect(work([span("f", "lead", "agent", 0, 100), span("h", "lead", "human", 40, 60)])).toEqual([[0, 40], [60, 100]]);
    expect(work([span("f", "lead", "agent", 0, 100), span("t", "lead", "tool", 10, 20, { parentId: "f" }), span("u", "lead", "llm", 21, 30, { parentId: "f" })], MIN)).toEqual([[10, 30]]);
    // A frame that waits at its very end isn't at work
    expect(blocked([span("f", "lead", "agent", 0), span("h", "lead", "human", 40)], NOW).lanes.get("lead")!.work).toMatchObject([{ end: 40 * MIN, live: false }]);
  });
  it("leaves out what hasn't begun", () => {
    expect(blocked([span("x", "lead", "human", 400), span("q", "lead", "agent", 1, 2, { status: "queued" })], NOW).lanes.size).toBe(0);
  });
});

describe("the lanes", () => {
  it("knows what lies above each lane", () => {
    expect([...lanePlaces([{ id: "a", label: "", rows: 2 }, { id: "b", label: "" }, { id: "c", label: "" }]).values()]).toEqual([{ lanes: 0, rows: 0 }, { lanes: 1, rows: 2 }, { lanes: 2, rows: 3 }]);
  });
  it("never hides a lane that must be seen, nor only one", () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(pickLanes(all, 3, (n) => n === 6)).toEqual([0, 1, 6]);
    expect(pickLanes(all, 7, () => false)).toHaveLength(8);
    expect(pickLanes(all, 1, (n) => n > 5)).toEqual([6, 7]);
  });
  it("writes a stretch without seconds nobody needs", () => {
    expect([12_000, 12 * MIN, 72 * MIN].map(stretch)).toEqual(["12s", "12m", "1h 12m"]);
    expect(fits("12m", 40)).toBe(true);
    expect(fits("12m", 20)).toBe(false);
  });
});

describe("BlockedOnYou", () => {
  it("says what it cost, in one sentence", () => {
    render(<BlockedOnYou run={run()} now={NOW} />);
    expect(total()).toBe("2h 00m");
    expect(screen.getByText(/You cost them/).textContent).toBe("You cost them 2h 00m today");
  });

  it("has the open waits first in the tab order, longest first, and one stop for the others", () => {
    render(<BlockedOnYou run={run()} now={NOW} onApprove={() => {}} />);
    const stops = [...document.querySelectorAll<HTMLElement>("button")].filter((b) => b.tabIndex === 0).map((b) => b.dataset.bar);
    expect(stops).toEqual(["a4", "a2", "a1"]);
    bar("a1").focus();
    fireEvent.keyDown(bar("a1"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(bar("a3"));
  });

  it("stops at the moment it is answered, before the data says so", async () => {
    const onApprove = vi.fn();
    const { rerender } = render(<BlockedOnYou run={run()} now={NOW} onApprove={onApprove} onReject={() => {}} />);
    fireEvent.click(button(/^Coder needs you: Do a4/));
    expect(document.querySelector("dl")!.textContent).toContain("Waited1h 00m");
    fireEvent.click(button("Approve"));
    await act(async () => {});
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(spans[5]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button(/^Coder waited: Do a4, 1 hour/)).toBeTruthy();
    const width = bar("a4").style.width;
    rerender(<BlockedOnYou run={run()} now={NOW + 1000} onApprove={onApprove} />);
    expect(bar("a4").style.width).toBe(width);
  });

  it("keeps asking and says why when the answer didn't arrive", async () => {
    render(<BlockedOnYou run={run()} now={NOW} onApprove={() => Promise.reject(new Error("The run was stopped."))} />);
    fireEvent.click(bar("a2"));
    expect(screen.getByRole("dialog").textContent).toContain("It can't be taken back.");
    fireEvent.click(button("Approve"));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("The run was stopped.");
    expect(button(/^Lead needs you/)).toBeTruthy();
  });

  it("has no answers without handlers, and none for a wait that is over", () => {
    const { rerender } = render(<BlockedOnYou run={run()} now={NOW} />);
    fireEvent.click(bar("a2"));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(bar("a2"));
    rerender(<BlockedOnYou run={run()} now={NOW} onApprove={() => {}} />);
    fireEvent.click(bar("a1"));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("dialog").textContent).toMatch(/Answered10:30/);
  });

  it("keeps bars where they are while a wait gets a little longer", () => {
    const { rerender } = render(<BlockedOnYou run={run()} now={NOW} />);
    const left = bar("a4").style.insetInlineStart;
    const width = bar("a4").style.width;
    rerender(<BlockedOnYou run={run()} now={NOW + 5 * MIN} />);
    expect(bar("a4").style.insetInlineStart).toBe(left);
    expect(bar("a4").style.width).not.toBe(width);
  });

  it("speaks up when there is nothing, and when nobody waited", () => {
    const { rerender } = render(<BlockedOnYou run={run([])} now={0} />);
    expect(screen.getByText(/No agent has worked yet/)).toBeTruthy();
    rerender(<BlockedOnYou run={run([spans[0]])} now={NOW} />);
    expect(screen.getByText("Nobody had to wait for you today")).toBeTruthy();
  });

  it("goes on counting by itself while somebody waits", () => {
    vi.useFakeTimers({ now: run().startedAt + NOW });
    render(<BlockedOnYou run={run()} />);
    act(() => void vi.advanceTimersByTime(5 * MIN));
    expect(total()).toBe("2h 05m");
    vi.useRealTimers();
  });
});
