// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Run, Span } from "@/kernel";
import { CriticalPath, replan } from "./critical-path";

const span = (id: string, agentId: string, start: number, end: number | undefined, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "tool", name: `Step ${id}`, status: end === undefined ? "running" : "done", start, end, ...more });
/** plan 0-10, then a long and a short way, then join 42-50. `short` has 18s to spare */
const spans: Span[] = [
  span("plan", "lead", 0, 10_000),
  span("long", "coder", 12_000, 40_000, { dependsOn: ["plan"] }),
  span("short", "scout", 11_000, 22_000, { dependsOn: ["plan"] }),
  span("join", "lead", 42_000, 50_000, { dependsOn: ["long", "short"] }),
];
const run: Pick<Run, "agents" | "spans" | "startedAt"> = { startedAt: 0, agents: [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder" }, { id: "scout", name: "Scout" }], spans };
const at = (plan: ReturnType<typeof replan>, id: string) => plan.steps.find((s) => s.id === id)!;
const bar = (name: RegExp | string) => screen.getByRole("button", { name });
const sum = () => document.querySelector(".ds-crit__sum")!.textContent;

describe("replan", () => {
  it("is exactly the run when nothing changed, waits included", () => {
    const plan = replan(spans);
    expect(plan.steps.map((s) => [s.id, s.start, s.end]).sort()).toEqual(spans.map((s) => [s.id, s.start, s.end]).sort());
    expect(plan).toMatchObject({ end: 50_000, path: ["plan", "long", "join"] });
    expect(plan.steps.map((s) => [s.id, s.slack])).toEqual([["plan", 0], ["short", 18_000], ["long", 0], ["join", 0]]);
  });
  it("changes the end by 0 when a step off the path is shorter, or longer by less than it has to spare", () => {
    for (const ms of [0, 1000, 5500, 28_999]) expect(replan(spans, { short: ms }).end).toBe(50_000);
    expect(replan(spans, { short: 29_000 + 3000 }).end).toBe(53_000);
  });
  it("moves what waits, and hands the path over when another chain decides", () => {
    const some = replan(spans, { long: 20_000 });
    expect(some).toMatchObject({ end: 42_000, path: ["plan", "long", "join"] });
    const all = replan(spans, { long: 0 });
    // From then on the short way decides: 22 + 2 + 8
    expect(all).toMatchObject({ end: 32_000, path: ["plan", "short", "join"] });
    expect(at(all, "long").slack).toBe(10_000);
  });
  it("time to spare is exactly what a step can take without the end moving, also along a chain", () => {
    const chain = [...spans, span("more", "scout", 23_000, 25_000)];
    const plan = replan(chain);
    expect(at(plan, "more").deps).toEqual(["short"]);
    for (const s of plan.steps) {
      const took = s.end - s.start;
      expect(replan(chain, { [s.id]: took + s.slack }).end, s.id).toBe(plan.end);
      expect(replan(chain, { [s.id]: took + s.slack + 100 }).end, s.id).toBe(plan.end + 100);
    }
  });
  it("does not make up a wait between two steps that ran at the same time", () => {
    const both = [span("a", "x", 0, 10_000), span("b", "x", 5000, 20_000)];
    expect(replan(both, { a: 1000 })).toMatchObject({ end: 20_000, path: ["b"] });
  });
  it("takes an agent for all it did, and survives circles, unknown ids and steps that never ran", () => {
    const odd = [
      span("job", "scout", 0, 9000, { kind: "agent" }), span("in", "scout", 0, 9000, { parentId: "job", dependsOn: ["out", "gone"] }),
      span("out", "lead", 10_000, 12_000, { dependsOn: ["job"] }), span("later", "lead", 0, undefined, { status: "queued" }),
    ];
    expect(replan(odd)).toMatchObject({ end: 12_000, path: ["in", "out"] });
    expect(replan(odd, { in: 4000 }).end).toBe(7000);
    expect(replan([])).toEqual({ steps: [], end: 0, path: [] });
  });
  it("lets a running step reach to now", () => expect(replan([span("a", "x", 1000, undefined)], {}, 8000).end).toBe(8000));
});

describe("CriticalPath", () => {
  it("says what decided the end, and marks it in the name of each bar", () => {
    render(<CriticalPath run={run} />);
    expect(sum()).toBe("It took 50s. 3 steps in a row decided that, most of all Step long");
    expect(bar("Step long, 28s, on the critical path")).toBeTruthy();
    expect(bar("Step short, 11s, 18s to spare")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Critical path" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Step plan10s", "Step long28s", "Step join8.0s"]);
  });
  it("asks what if by keyboard, and Reset takes all of it back and keeps the focus in the timeline", () => {
    const onWhatIfChange = vi.fn();
    render(<CriticalPath run={run} step={4000} onWhatIfChange={onWhatIfChange} />);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    bar(/^Step long/).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft", shiftKey: true });
    expect(onWhatIfChange).toHaveBeenLastCalledWith({ long: 24_000 });
    expect(sum()).toBe("It would take 46s instead of 50s");
    expect(bar(/^Step long, 24s, was 28s/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(onWhatIfChange).toHaveBeenLastCalledWith({});
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    expect(document.activeElement).toBe(bar(/^Step long/));
  });
  it("says that nothing changes for a step off the path", () => {
    render(<CriticalPath run={run} step={4000} />);
    fireEvent.keyDown(bar(/^Step short/), { key: "ArrowLeft", shiftKey: true });
    expect(sum()).toBe("It would still take 50s, because Step short doesn’t decide it");
    expect(document.querySelector('[data-bar="join"]')!.getAttribute("aria-label")).toBe("Step join, 8.0s, on the critical path");
  });
  it("is one tab stop: along a lane, to the nearest one on the next, and R takes the changes back", () => {
    render(<CriticalPath run={run} />);
    const bars = () => [...document.querySelectorAll<HTMLElement>("button[data-bar]")];
    expect(bars().filter((b) => b.tabIndex === 0)).toHaveLength(1);
    bar(/^Step plan/).focus();
    const press = (key: string, more = {}) => { fireEvent.keyDown(document.activeElement!, { key, ...more }); return document.activeElement!.getAttribute("data-bar"); };
    expect([press("ArrowRight"), press("ArrowRight"), press("ArrowDown"), press("ArrowDown"), press("ArrowUp"), press("ArrowUp"), press("End"), press("Home")]).toEqual(["join", "join", "long", "short", "long", "join", "join", "plan"]);
    press("ArrowRight", { shiftKey: true });
    expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();
    press("r");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });
  it("drags the end of a bar, and Escape puts it back", () => {
    // A drag swallows clicks until the next tick, also those of the next test
    vi.useFakeTimers();
    const onWhatIfChange = vi.fn();
    render(<CriticalPath run={run} step={1000} onWhatIfChange={onWhatIfChange} />);
    const grip = () => bar(/^Step long/).closest("li")!.querySelector(".ds-crit__end i")!;
    // 500px stand for 51s
    fireEvent.pointerDown(grip(), { clientX: 300, clientY: 0, button: 0, isPrimary: true, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 251, clientY: 0, pointerId: 1 });
    expect(sum()).toBe("It would take 45s instead of 50s");
    expect(onWhatIfChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { clientX: 251, clientY: 0, pointerId: 1 });
    expect(onWhatIfChange).toHaveBeenLastCalledWith({ long: 23_000 });
    fireEvent.pointerDown(grip(), { clientX: 251, clientY: 0, button: 0, isPrimary: true, pointerId: 2 });
    fireEvent.pointerMove(window, { clientX: 151, clientY: 0, pointerId: 2 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onWhatIfChange).toHaveBeenCalledTimes(1);
    act(() => void vi.runOnlyPendingTimers());
    vi.useRealTimers();
  });
  it("offers the same in the card, and forgets a change that is back at what it was", () => {
    const onWhatIfChange = vi.fn();
    render(<CriticalPath run={run} onWhatIfChange={onWhatIfChange} />);
    fireEvent.click(bar(/^Step long/));
    const card = screen.getByRole("dialog", { name: "Step long" });
    fireEvent.click(within(card).getByText("Half as long"));
    expect(onWhatIfChange).toHaveBeenLastCalledWith({ long: 14_000 });
    expect(card.textContent).toContain("The run would end 14s sooner");
    const input = within(card).getByLabelText("What if it had taken");
    fireEvent.change(input, { target: { value: "28" } });
    fireEvent.blur(input);
    expect(onWhatIfChange).toHaveBeenLastCalledWith({});
  });
  it("can't change what is only shown, nor a step that still runs", () => {
    const { rerender } = render(<CriticalPath run={run} whatIf={{ long: 14_000 }} />);
    expect(sum()).toBe("It would take 36s instead of 50s");
    expect(document.querySelector(".ds-crit__end")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    const onWhatIfChange = vi.fn();
    rerender(<CriticalPath run={{ ...run, spans: [span("a", "lead", 0, 3000), span("b", "lead", 3500, undefined)] }} now={9000} onWhatIfChange={onWhatIfChange} />);
    expect(document.querySelectorAll(".ds-crit__end")).toHaveLength(1);
    fireEvent.keyDown(bar(/^Step b/), { key: "ArrowLeft", shiftKey: true });
    expect(onWhatIfChange).not.toHaveBeenCalled();
  });
  it("folds agents away, but none that is on the path", () => {
    const agents = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, name: `Agent ${i}` }));
    const many = [...agents.map((a, i) => span(`s${i}`, a.id, 0, 1000 + i)), span("last", "n11", 2000, 9000)];
    render(<CriticalPath run={{ startedAt: 0, agents, spans: many }} limit={3} />);
    expect(screen.getByRole("list", { name: "Agent 11" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Agent 8" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "9 more agents" }));
    expect(screen.getByRole("list", { name: "Agent 8" })).toBeTruthy();
  });
  it("announces what a change did once it landed", () => {
    vi.useFakeTimers();
    render(<CriticalPath run={run} step={4000} />);
    fireEvent.keyDown(bar(/^Step long/), { key: "ArrowLeft", shiftKey: true });
    act(() => void vi.advanceTimersByTime(800));
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("The run would end 4.0s sooner. Critical path: Step plan, Step long and Step join");
    vi.useRealTimers();
  });
  it("has words for no steps, and an outline while it loads", () => {
    const { rerender, container } = render(<CriticalPath run={{ ...run, spans: [] }} />);
    expect(container.textContent).toContain("No steps yet.");
    rerender(<CriticalPath run={{ ...run, spans: [] }} loading />);
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
  });
});
