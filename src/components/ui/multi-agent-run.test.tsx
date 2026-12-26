// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunStatus, Span } from "@/kernel";
import { groupsOf, MultiAgentRun, whatStops, type MultiAgentRunProps } from "./multi-agent-run";

type R = MultiAgentRunProps["run"];
const agents = ["lead", "scout", "coder", "tester", "writer"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
const span = (id: string, agentId: string, parentId: string | undefined, status: RunStatus, start = 0, end?: number, more: Partial<Span> = {}): Span => ({ id, agentId, parentId, kind: "agent", name: `Work ${id}`, status, start, end, ...more });
const base: Span[] = [
  span("a", "lead", undefined, "running", 0, undefined, { cost: 0.1, tokensIn: 1000 }), span("a1", "scout", "a", "done", 1000, 4000, { cost: 0.05 }), span("a2", "coder", "a", "running", 5000),
  span("b", "writer", undefined, "done", 2000, 9000, { output: "Two drafts are ready" }), span("b1", "tester", "b", "done", 3000, 8000),
];
const run = (status: RunStatus = "running", spans = base): R => ({ title: "Launch", status, startedAt: 0, endedAt: status === "running" ? undefined : 60_000, agents, spans });
const lead = (name: string) => screen.getByRole("button", { name: new RegExp(name) });
const button = (name: string) => screen.getByRole("button", { name });
const frame = () => [...screen.getByRole("region", { name: "Launch" }).children].filter((e) => !e.matches("style, [role=status]")).map((e) => e.className || e.tagName);

describe("groupsOf", () => {
  it("takes the agents without a parent as leads, with everyone below them", () => {
    expect(groupsOf(run()).map((g) => [g.id, g.status, g.under.map((u) => u.node.id)])).toEqual([["a", "running", ["a1", "a2"]], ["b", "done", ["b1"]]]);
  });
  it("looks below one agent that started everything, but only if there are leads below it", () => {
    const top = [span("top", "lead", undefined, "running"), ...base.map((s) => (s.parentId ? s : { ...s, parentId: "top" }))];
    expect(groupsOf(run("running", top)).map((g) => g.id)).toEqual(["a", "b"]);
    expect(groupsOf(run("running", base.slice(0, 3))).map((g) => g.id)).toEqual(["a"]);
  });
  it("forgives a failure below once an agent is done, and passes a wait up", () => {
    const tool = (status: RunStatus): Span => ({ ...span("t", "tester", "b1", status), kind: "tool" });
    expect(groupsOf(run("running", [...base, tool("failed")]))[1].status).toBe("done");
    expect(groupsOf(run("running", [...base, { ...tool("waiting"), parentId: "a2" }]))[0].status).toBe("waiting");
  });
  it("leaves nobody at work in a run that was stopped", () => {
    expect(groupsOf(run("stopped"))[0].under.map((u) => u.status)).toEqual(["done", "stopped"]);
  });
});

describe("whatStops", () => {
  it("names who is cut off", () => {
    expect(whatStops(groupsOf(run()))).toBe("Lead and Coder stop in the middle of the work, and that part is lost. What is finished stays.");
    expect(whatStops([])).toMatch(/^Nobody/);
  });
});

describe("MultiAgentRun", () => {
  it("has the same frame whatever comes in, is asked or goes wrong", async () => {
    const many = Array.from({ length: 80 }, (_, i) => span(`x${i}`, "lead", undefined, "running", i));
    const { rerender } = render(<MultiAgentRun run={run()} now={10_000} height={200} onStop={() => Promise.reject(new Error("No answer"))} />);
    const before = frame();
    const height = () => document.querySelector<HTMLElement>(".ds-multi__view")!.style.height;
    fireEvent.click(button("Stop"));
    expect(frame()).toEqual(before);
    await act(async () => fireEvent.click(button("Stop all")));
    expect(screen.getByRole("alert").textContent).toBe("No answer");
    // The question and the error lie over the list instead of under it
    expect(document.querySelector(".ds-multi__frame")!.contains(screen.getByRole("alert"))).toBe(true);
    expect(frame()).toEqual(before);
    rerender(<MultiAgentRun run={run("running", many)} now={10_000} height={200} onStop={() => {}} />);
    expect(frame()).toEqual(before);
    expect(height()).toBe("200px");
  });

  it("says what stopping does before it stops, and a double click changes nothing", async () => {
    const onStop = vi.fn(async () => {});
    render(<MultiAgentRun run={run()} now={10_000} onStop={onStop} />);
    act(() => button("Stop").focus());
    fireEvent.click(button("Stop"));
    expect(screen.getByText(/Lead and Coder stop in the middle/)).toBeTruthy();
    // The same button, still focused, now means no
    expect(document.activeElement).toBe(button("Keep going"));
    fireEvent.click(document.activeElement!);
    expect(screen.queryByRole("button", { name: "Stop all" })).toBeNull();
    fireEvent.click(button("Stop"));
    fireEvent.keyDown(button("Stop all"), { key: "Escape" });
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.click(button("Stop"));
    const yes = button("Stop all");
    await act(async () => { fireEvent.click(yes); fireEvent.click(yes); });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("says why it didn't start again, until someone closes the message", async () => {
    render(<MultiAgentRun run={run("done")} now={1} onRestart={() => Promise.reject(new Error("The budget is used up."))} />);
    await act(async () => fireEvent.click(button("Run again")));
    expect(screen.getByRole("alert").textContent).toBe("The budget is used up.");
    fireEvent.click(button("Close the message"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("shows a failure below a finished lead, and what a waiting one asks", () => {
    const spans = [...base.map((s) => (s.id === "b1" ? { ...s, status: "failed" as const } : s)), { ...span("q", "coder", "a2", "waiting"), kind: "human" as const, name: "Which list counts?" }];
    render(<MultiAgentRun run={run("running", spans)} now={10_000} />);
    expect(lead("Work b").textContent).toContain("1 failed");
    expect(lead("Work a").textContent).toContain("Which list counts?");
  });

  it("uses your own words for what stopping does", () => {
    render(<MultiAgentRun run={run()} now={10_000} onStop={() => {}} stopNote="Drafts are kept for a week." />);
    fireEvent.click(button("Stop"));
    expect(screen.getByText("Drafts are kept for a week.")).toBeTruthy();
  });

  it("folds a finished group to its result, but not under a pointer", () => {
    const { rerender } = render(<MultiAgentRun run={run()} now={10_000} />);
    expect(lead("Work b").getAttribute("aria-expanded")).toBe("false");
    expect(lead("Work b").textContent).toContain("Two drafts are ready");
    expect(lead("Work a").getAttribute("aria-expanded")).toBe("true");
    const view = document.querySelector(".ds-multi__view")!;
    fireEvent.pointerEnter(view);
    const over = run("running", base.map((s) => (s.id === "b" ? s : { ...s, status: "done" as const, end: 12_000 })));
    rerender(<MultiAgentRun run={over} now={13_000} />);
    expect(lead("Work a").getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerLeave(view);
    expect(lead("Work a").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(lead("Work a"));
    expect(lead("Work a").getAttribute("aria-expanded")).toBe("true");
  });

  it("follows the end only while the reader is there", () => {
    const { rerender } = render(<MultiAgentRun run={run()} now={10_000} />);
    const view = document.querySelector(".ds-multi__view [tabindex], .ds-multi__leads")!.closest(".ds-multi__view")!;
    const scroller = [...view.querySelectorAll<HTMLElement>("*")].find((e) => e.contains(document.querySelector(".ds-multi__leads")) && e.parentElement === view)!;
    let top = 700;
    Object.defineProperties(scroller, { scrollHeight: { get: () => 1000 }, clientHeight: { get: () => 300 }, scrollTop: { get: () => top, set: (v) => (top = v) } });
    fireEvent.scroll(scroller);
    expect(screen.queryByRole("button", { name: "Show the newest" })).toBeNull();
    top = 100;
    fireEvent.scroll(scroller);
    expect(button("Show the newest")).toBeTruthy();
    rerender(<MultiAgentRun run={run("running", [...base, span("c", "scout", undefined, "running", 9000)])} now={10_000} />);
    expect(top).toBe(100);
    fireEvent.click(button("Show 1 new agent"));
    expect(top).toBe(1000);
    expect(screen.queryByRole("button", { name: /new agent|newest/ })).toBeNull();
  });

  it("shows time, cost and tokens, and stops the clock at the end", () => {
    const { rerender } = render(<MultiAgentRun run={run()} now={42_000} />);
    expect(screen.getByRole("contentinfo", { hidden: true }).textContent).toBe("Time0:42Cost$0.151K tokens");
    rerender(<MultiAgentRun run={run("done")} now={99_000} onStop={() => {}} onRestart={() => {}} />);
    expect(screen.getByRole("contentinfo", { hidden: true }).textContent).toContain("1:00");
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(button("Run again")).toBeTruthy();
  });

  it("is one tab stop with arrow keys, and a lead without agents isn't a button", () => {
    render(<MultiAgentRun run={run("running", [...base, span("c", "scout", undefined, "running", 9000)])} now={10_000} />);
    expect(screen.queryByRole("button", { name: /Work c/ })).toBeNull();
    act(() => lead("Work a").focus());
    fireEvent.keyDown(lead("Work a"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(lead("Work b"));
    expect([lead("Work a").tabIndex, lead("Work b").tabIndex]).toEqual([-1, 0]);
  });

  it("says when it is loading and when nobody has started", () => {
    const { rerender } = render(<MultiAgentRun run={run()} loading onStop={() => {}} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    rerender(<MultiAgentRun run={run("queued", [])} now={0} />);
    expect(screen.getByText(/No agent has started yet/)).toBeTruthy();
  });
});

describe("what is said", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("is the end, not every step", () => {
    const said = () => screen.getByText((_, e) => e?.getAttribute("role") === "status").textContent;
    const { rerender } = render(<MultiAgentRun run={run("running", base.slice(0, 3))} now={1000} />);
    rerender(<MultiAgentRun run={run()} now={2000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("");
    rerender(<MultiAgentRun run={run("done")} now={60_000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("Launch: Done");
  });
});
