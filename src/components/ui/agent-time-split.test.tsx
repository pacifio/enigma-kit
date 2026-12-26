// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { AgentTimeSplit, splitTime, type TimeSlice } from "./agent-time-split";

const span = (id: string, kind: Span["kind"], start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, kind, agentId: "a", name: id, status: end === undefined ? "running" : "done", start, end, ...more });
const ms = (slices: TimeSlice[]) => Object.fromEntries(slices.map((s) => [s.id, s.ms]));
const ticks = () => [...document.querySelectorAll<HTMLElement>(".ds-split__strip i")];

describe("splitTime", () => {
  it("counts parallel calls once and still adds up to the whole time", () => {
    const got = ms(splitTime([span("a", "tool", 0, 100), span("b", "tool", 0, 100), span("c", "tool", 50, 150), span("m", "llm", 140, 200)], 300));
    expect(got).toEqual({ tools: 150, work: 50, wait: 0, idle: 100 });
  });

  it("counts waiting only while nothing else runs", () => {
    expect(ms(splitTime([span("h", "human", 0, 100), span("t", "tool", 0, 30)], 100))).toEqual({ tools: 30, work: 0, wait: 70, idle: 0 });
  });

  it("does not take an agent's frame for work, unless nothing else is known", () => {
    expect(ms(splitTime([span("run", "agent", 0, 100), span("t", "tool", 0, 30, { parentId: "run" })], 100)).idle).toBe(70);
    expect(ms(splitTime([span("run", "agent", 0, 100)], 100)).work).toBe(100);
  });

  it("cuts spans to the window, and an open one reaches to its end", () => {
    expect(ms(splitTime([span("a", "tool", 0, 100), span("b", "tool", 180), span("lost", "tool", 100, undefined, { status: "stopped" })], 200, 50))).toEqual({ tools: 70, work: 0, wait: 0, idle: 80 });
  });
});

describe("AgentTimeSplit", () => {
  it("prints shares that add up to 100", () => {
    const third = ["a", "b", "c"].map((id) => ({ id, label: id, ms: 1000 }));
    render(<AgentTimeSplit slices={third} />);
    const shares = [...document.querySelectorAll(".ds-split__share")].map((e) => Number.parseInt(e.textContent!));
    expect(shares).toHaveLength(3);
    expect(shares.reduce((a, b) => a + b)).toBe(100);
    expect(ticks()).toHaveLength(40);
  });

  it("keeps a tick for the smallest part and says less than 1%", () => {
    render(<AgentTimeSplit slices={[{ id: "work", label: "Working", ms: 1_000_000 }, { id: "wait", label: "Waiting on you", ms: 100 }]} />);
    expect(ticks().filter((t) => t.style.background.includes("human"))).toHaveLength(1);
    expect(screen.getByRole("group", { name: "Waiting on you, 100ms, <1%" })).toBeTruthy();
    expect(screen.getByRole("group", { name: /^Working, 16m 40s, 99%$/ })).toBeTruthy();
  });

  it("is one tab stop, and the focused part keeps its ticks while the rest steps back", () => {
    render(<AgentTimeSplit slices={[{ id: "work", label: "Working", ms: 3 }, { id: "idle", label: "Idle", ms: 1 }]} />);
    const [work, idle] = screen.getAllByRole("group");
    expect([work.tabIndex, idle.tabIndex]).toEqual([0, -1]);
    fireEvent.focus(work);
    fireEvent.keyDown(work, { key: "ArrowDown" });
    expect(document.activeElement).toBe(idle);
    expect(ticks().filter((t) => t.dataset.dim)).toHaveLength(30);
  });

  it("puts too many parts into a last row that opens, without losing time", () => {
    render(<AgentTimeSplit slices={Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, label: `Step ${i}`, ms: 1000 * (i + 1) }))} />);
    expect(screen.getByText("1m 18s")).toBeTruthy();
    const more = screen.getByRole("button", { name: /^7 more, 28s/ });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Step 0")).toBeTruthy();
  });

  it("shows empty, loading and failed, and survives broken numbers", () => {
    const retry = vi.fn();
    const { rerender } = render(<AgentTimeSplit slices={[{ id: "work", label: "Working", ms: Number.NaN }, { id: "idle", label: "Idle", ms: -5 }]} />);
    expect(screen.getByText(/No runs yet/)).toBeTruthy();
    rerender(<AgentTimeSplit slices={[]} loading />);
    expect(screen.queryByText(/No runs yet/)).toBeNull();
    rerender(<AgentTimeSplit slices={[]} error="The times couldn't be loaded." onRetry={retry} />);
    expect(screen.getByRole("alert").textContent).toContain("couldn't be loaded");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
