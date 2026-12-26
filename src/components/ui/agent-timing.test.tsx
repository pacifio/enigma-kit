// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { AgentTiming, signalOf, signalPath, timingStep, timingSteps, type AgentTimingProps } from "./agent-timing";

const span = (id: string, agentId: string, kind: Span["kind"], start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind, name: id, start, end, status: end === undefined ? (kind === "human" ? "waiting" : "running") : "done", ...more });
const agents = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder" }];
const run = (spans: Span[], more: Partial<AgentTimingProps["run"]> = {}): AgentTimingProps["run"] => ({ title: "Fix it", status: "running", startedAt: 0, agents, spans, ...more });
const step = (id: string) => document.querySelector<HTMLElement>(`[data-step="${id}"]`)!;
const lane = (id: string) => document.querySelector<HTMLElement>(`[data-lane="${id}"]`)!;
const levels = (spans: Span[], now: number) => signalOf(timingSteps(spans, "lead", now), now).map((p) => [p.start, p.end, p.level]);
afterEach(() => vi.useRealTimers());

describe("signalOf", () => {
  it("steps up for thinking, higher for a tool, and is low in between", () => {
    expect(levels([span("a", "lead", "llm", 1000, 3000), span("b", "lead", "tool", 3000, 5000), span("c", "lead", "llm", 7000)], 9000)).toEqual([[0, 1000, 0], [1000, 3000, 1], [3000, 5000, 2], [5000, 7000, 0], [7000, 9000, 1]]);
  });
  it("shows the highest of two at once, and joins what goes on at the same level", () => {
    expect(levels([span("a", "lead", "llm", 0, 8000), span("b", "lead", "tool", 2000, 4000), span("c", "lead", "tool", 3000, 5000), span("d", "lead", "llm", 8000, 9000)], 10_000)).toEqual([[0, 2000, 1], [2000, 5000, 2], [5000, 9000, 1], [9000, 10_000, 0]]);
  });
  it("stays low while it waits for a person, and leaves out the span that holds the others", () => {
    expect(levels([span("all", "lead", "agent", 0), span("ask", "lead", "human", 1000)], 5000)).toEqual([[0, 5000, 0]]);
    expect(levels([span("all", "lead", "agent", 0)], 5000)).toEqual([[0, 5000, 1]]);
  });
  it("draws what is final without the clock in it", () => {
    const path = (now: number) => signalPath(signalOf(timingSteps([span("a", "lead", "llm", 1000, 3000), span("b", "lead", "tool", 4000)], "lead", now), now));
    expect(path(5000)).toBe("M0 2H1000V1H3000V2H4000V0");
    expect(path(60_000)).toBe(path(5000));
  });
});

describe("timingStep", () => {
  const rows = [[{ id: "a", start: 0 }, { id: "b", start: 50 }], [], [{ id: "c", start: 10 }, { id: "d", start: 40 }]];
  it("goes along the row, and to the closest step above or below", () => {
    expect([timingStep("ArrowRight", "a", rows), timingStep("ArrowLeft", "a", rows), timingStep("End", "a", rows), timingStep("Home", "d", rows)]).toEqual(["b", undefined, "b", "c"]);
    expect([timingStep("ArrowDown", "b", rows), timingStep("ArrowDown", "a", rows), timingStep("ArrowUp", "d", rows), timingStep("ArrowDown", "c", rows)]).toEqual(["d", "c", "b", undefined]);
  });
});

describe("AgentTiming", () => {
  it("names the three levels at the left of each row", () => {
    render(<AgentTiming run={run([span("a", "lead", "llm", 0, 1000)])} now={2000} />);
    const names = [...document.querySelectorAll(".ds-timing__levels")].map((l) => [...l.children].map((c) => c.textContent));
    expect(names).toEqual([["Tool", "Thinking", "Idle"], ["Tool", "Thinking", "Idle"]]);
    expect(names).toHaveLength(document.querySelectorAll("[data-lane]").length);
  });

  it("moves the live edge without touching a finished part", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(<AgentTiming run={run([span("a", "lead", "llm", 0, 2000), span("b", "lead", "tool", 2500, 4000), span("c", "coder", "tool", 4000)], { startedAt: 1_000_000 - 5000 })} />);
    const live = lane("coder").querySelector<HTMLElement>(".ds-timing__live")!;
    const before = [live.style.width, step("c").parentElement!.style.width];
    const seen: Node[] = [];
    const watch = new MutationObserver((all) => seen.push(...all.map((m) => m.target)));
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    act(() => void vi.advanceTimersByTime(3000));
    seen.push(...watch.takeRecords().map((m) => m.target));
    watch.disconnect();
    expect([live.style.width, step("c").parentElement!.style.width]).not.toEqual(before);
    // Neither the line of any agent nor a step that is over
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.some((n) => n instanceof SVGElement)).toBe(false);
    expect(seen.some((n) => [step("a"), step("b")].some((s) => s.parentElement!.contains(n)))).toBe(false);
  });

  it("says who works, who waits for a person, and what was lost when it is over", () => {
    const { rerender } = render(<AgentTiming run={run([span("a", "lead", "llm", 0, 1000), span("b", "coder", "tool", 1000)])} now={3000} />);
    const sum = () => document.querySelector(".ds-timing__sum")!.textContent;
    expect(sum()).toBe("Coder at work");
    rerender(<AgentTiming run={run([span("a", "lead", "llm", 0, 1000), span("Merge?", "lead", "human", 1000)])} now={3000} />);
    expect(sum()).toBe("Lead needs your answer: Merge?");
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("LeadNeeds you".replace("Lead", "Lead, "));
    expect(step("Merge?").getAttribute("aria-label")).toBe("Merge?, Waiting for a person, Needs you, from 0:01 for 2s");
    rerender(<AgentTiming run={run([span("a", "lead", "llm", 0, 3000), span("b", "coder", "tool", 2000, 5000), span("c", "lead", "human", 6000, 10_000)], { status: "done" })} />);
    expect(sum()).toBe("Somebody was at work for 5s, and it waited 4s for a person");
  });

  it("draws a handoff straight at its moment, and tells it in words and in the card", () => {
    render(<AgentTiming run={run([span("a", "lead", "llm", 0, 4000), span("b", "coder", "tool", 5000, 9000)], { status: "done", handoffs: [{ id: "h", from: "lead", to: "coder", at: 4500, task: "Round once" }] })} />);
    expect(within(screen.getByRole("list", { name: "Handoffs" })).getByText("Lead to Coder: Round once, at 0:04")).toBeTruthy();
    const line = document.querySelector<HTMLElement>(".ds-timing__hand > i")!;
    expect(line.parentElement!.style.insetInlineStart).toMatch(/^49\.0/);
    expect([line.style.getPropertyValue("--d-lanes"), line.style.getPropertyValue("--d-rows")]).toEqual(["1", "2"]);
    fireEvent.click(step("b"));
    expect(screen.getByRole("dialog", { name: "b" }).textContent).toContain("Sent byLeadTaskRound once");
  });

  it("is one tab stop, moves with the arrows and gives the focus back after Escape", () => {
    render(<AgentTiming run={run([span("a", "lead", "llm", 0, 1000), span("b", "lead", "tool", 1000, 2000), span("c", "coder", "tool", 2000, 3000)], { status: "done" })} />);
    expect(document.querySelectorAll('[data-step][tabindex="0"]')).toHaveLength(1);
    act(() => step("a").focus());
    fireEvent.keyDown(step("a"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(step("b"));
    fireEvent.keyDown(step("b"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(step("c"));
    fireEvent.click(step("c"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(step("c"));
  });

  it("shows eight rows at most, those that matter among them, and leads to the rest", () => {
    const lot = Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, name: `Reader ${i}` }));
    const onShowAll = vi.fn();
    const all = run(lot.map((r, i) => span(`s${i}`, r.id, "tool", 0, i === 17 ? undefined : 1000, i === 13 ? { status: "failed" } : {})), { agents: lot });
    const { rerender } = render(<AgentTiming run={all} now={2000} onShowAll={onShowAll} />);
    expect(document.querySelectorAll("[data-lane]")).toHaveLength(8);
    expect([lane("r17"), lane("r13")]).not.toContain(null);
    fireEvent.click(screen.getByRole("button", { name: "Show all 20" }));
    expect(onShowAll).toHaveBeenCalledOnce();
    rerender(<AgentTiming run={all} now={2000} />);
    expect(screen.getByText(/12 more agents/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("shows a finished run as it stood at an earlier now", () => {
    render(<AgentTiming run={run([span("a", "lead", "llm", 0, 4000), span("b", "lead", "tool", 5000, 9000)], { status: "done" })} now={2000} />);
    expect(step("b")).toBeNull();
    expect(step("a").getAttribute("aria-label")).toContain("Running");
  });

  it("says so when nobody has started", () => {
    render(<AgentTiming run={run([])} now={0} />);
    expect(screen.getByText(/Nobody has started yet/)).toBeTruthy();
  });
});
