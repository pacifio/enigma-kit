// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { AgentSwimlaneCard, flattenSteps, swimLanes } from "./agent-swimlane-card";

const SEC = 1000;
const agents = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder" }];
const step = (id: string, agentId: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "agent", name: `Do ${id}`, status: to === undefined ? "running" : "done", start: from * SEC, end: to === undefined ? undefined : to * SEC, ...more });
const spans = [step("plan", "lead", 0, 5), step("fix", "coder", 6, undefined, { dependsOn: ["plan"] }), step("merge", "lead", 20, 25, { status: "queued", dependsOn: ["fix"] })];
const run = { title: "Fix the total", status: "running" as const, startedAt: 0, agents, spans };
const toggle = () => screen.getByRole("button", { name: "Fix the total" });
const count = () => document.querySelector(".ds-swim__count")!.textContent;
const strip = () => document.querySelector(".ds-swim__strip")!.innerHTML;
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const heights = () => [...document.querySelectorAll<HTMLElement>(".ds-time__names > li")].map((l) => l.style.getPropertyValue("--rows"));

describe("swimLanes", () => {
  it("lets an overdue step wait at now, and pushes the next one", () => {
    const late = swimLanes({ agents, spans: [step("a", "lead", 5, 10, { status: "queued" }), step("b", "lead", 11, 15, { status: "queued" })] }, 20 * SEC)[0];
    expect(late.steps.map((s) => [s.start / SEC, s.end / SEC])).toEqual([[20, 25], [25, 29]]);
  });
  it("has the same number of rows at any moment", () => {
    const two = { agents, spans: [step("a", "lead", 0), step("b", "lead", 3), step("c", "lead", 30, 40, { status: "queued" })] };
    expect([3, 30, 90].map((t) => swimLanes(two, t * SEC)[0].rows)).toEqual([2, 2, 2]);
  });
});

describe("flattenSteps", () => {
  it("shows what matters most where steps overlap, and leaves gaps open", () => {
    expect(flattenSteps([{ start: 0, end: 10, status: "done" }, { start: 5, end: 20, status: "failed" }, { start: 8, end: 12, status: "running" }, { start: 30, end: 40, status: "queued" }])).toEqual([
      { start: 0, end: 5, status: "done" }, { start: 5, end: 20, status: "failed" }, { start: 30, end: 40, status: "queued" },
    ]);
  });
});

describe("AgentSwimlaneCard", () => {
  it("shows the same progress folded and open", () => {
    render(<AgentSwimlaneCard run={run} now={12 * SEC} />);
    const before = [count(), strip()];
    expect(count()).toBe("1 of 3 steps");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect([count(), strip()]).toEqual(before);
    // What the lanes call over is what the count calls over
    expect(["plan", "fix", "merge"].filter((id) => bar(id).getAttribute("aria-label")!.endsWith("Done"))).toHaveLength(1);
  });

  it("has its lanes laid out before it opens, and keeps their height while the run goes on", () => {
    const { rerender } = render(<AgentSwimlaneCard run={run} now={12 * SEC} />);
    expect(document.querySelector(".ds-fold")!.hasAttribute("inert")).toBe(true);
    const before = heights();
    expect(before).toEqual(["1", "1"]);
    fireEvent.click(toggle());
    expect(heights()).toEqual(before);
    rerender(<AgentSwimlaneCard run={run} now={60 * SEC} />);
    expect(heights()).toEqual(before);
  });

  it("never shrinks a bar: a second is always as wide", () => {
    const px = () => (parseFloat(bar("plan").style.width.match(/([\d.]+)%/)![1]) / 100) * parseFloat(document.querySelector<HTMLElement>(".ds-swim__in")!.style.width);
    const { rerender } = render(<AgentSwimlaneCard run={run} now={12 * SEC} open />);
    const before = px();
    expect(before).toBeCloseTo(5000 / 60);
    rerender(<AgentSwimlaneCard run={run} now={300 * SEC} open />);
    expect(px()).toBeCloseTo(before);
  });

  it("follows now until someone looks back, and offers the way back", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    const { rerender } = render(<AgentSwimlaneCard run={run} now={100 * SEC} open />);
    const box = document.querySelector<HTMLElement>(".ds-swim__scroll")!;
    const at = box.scrollLeft;
    expect(at).toBeCloseTo(14 + 100_000 / 60 - 180);
    rerender(<AgentSwimlaneCard run={run} now={106 * SEC} open />);
    expect(box.scrollLeft - at).toBeCloseTo(100);
    box.scrollLeft = 0;
    fireEvent.scroll(box);
    rerender(<AgentSwimlaneCard run={run} now={112 * SEC} open />);
    expect(box.scrollLeft).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    expect(box.scrollLeft - at).toBeCloseTo(200);
    expect(screen.queryByRole("button", { name: "Back to now" })).toBeNull();
    vi.restoreAllMocks();
  });

  it("says who handed a step over, folds with Escape and keeps the focus", () => {
    const onOpenStep = vi.fn();
    render(<AgentSwimlaneCard run={run} now={12 * SEC} defaultOpen onOpenStep={onOpenStep} />);
    fireEvent.click(bar("fix"));
    expect(screen.getByRole("dialog", { name: "Do fix" }).textContent).toContain("Handed over byLead");
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpenStep).toHaveBeenCalledWith(spans[1]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    act(() => bar("fix").focus());
    fireEvent.keyDown(bar("fix"), { key: "Escape" });
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle());
  });

  it("can be controlled, and has a menu only when there is something in it", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<AgentSwimlaneCard run={run} now={0} open={false} onOpenChange={onOpenChange} />);
    fireEvent.click(toggle());
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /^Actions/ })).toBeNull();
    rerender(<AgentSwimlaneCard run={run} now={0} menu={[{ label: "Pause" }]} />);
    expect(screen.getByRole("button", { name: "Actions for Fix the total" })).toBeTruthy();
  });

  it("keeps its own clock, and says so when there is nothing yet", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { rerender } = render(<AgentSwimlaneCard run={{ ...run, startedAt: 988_000 }} />);
    expect(document.querySelector(".ds-swim__time")!.textContent).toBe("12s");
    act(() => void vi.advanceTimersByTime(3000));
    expect(document.querySelector(".ds-swim__time")!.textContent).toBe("15s");
    vi.useRealTimers();
    rerender(<AgentSwimlaneCard run={{ ...run, spans: [] }} />);
    expect(screen.getByText(/^No steps yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fix the total" })).toBeNull();
  });
});
