// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Run, RunStatus, Span } from "@/kernel";
import { AgentMonitor, workedFor } from "./agent-monitor";

const step = (id: string, status: RunStatus, start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, agentId: "a", kind: "tool", name: `Step ${id}`, status, start, end, ...more });
const run = (status: RunStatus, more: Partial<Run> = {}): Run => ({
  id: "r", title: "Fix the total", status, startedAt: 0, agents: [{ id: "a", name: "Lead", role: "Merges" }],
  spans: [step("all", "running", 0, undefined, { kind: "agent", cost: 0.5 }), step("1", "done", 0, 2_000, { cost: 0.1 }), step("2", "failed", 2_000, 5_000, { cost: 0.02, error: "Expected 41.60" }), step("3", "running", 5_000)],
  approvals: status === "waiting" ? [{ id: "ap", agentId: "a", title: "Merge into main", detail: "All tests pass", risk: "medium", status: "pending", at: 5_000 }] : [], ...more,
});
const card = () => screen.getByRole("region", { name: /^Lead/ });
const button = (name: string) => screen.getByRole("button", { name });
const clock = () => document.querySelector(".ds-mon__clock")!.textContent!.replace("Time at work", "");

describe("workedFor", () => {
  it("leaves pauses out", () => {
    expect(workedFor(run("running"), 60_000, 20_000)).toBe(40_000);
    expect(workedFor(run("paused"), 90_000, 0, 30_000)).toBe(30_000);
    expect(workedFor(run("paused"), 90_000, 10_000, 30_000)).toBe(20_000);
    expect(workedFor(run("done", { endedAt: 50_000 }), 90_000, 10_000)).toBe(40_000);
    expect(workedFor(run("queued"), 90_000)).toBe(0);
  });
});

describe("AgentMonitor", () => {
  it("shows the current step, the finished ones with the newest first, and the bill", () => {
    render(<AgentMonitor run={run("running")} now={42_000} />);
    expect(document.querySelector(".ds-mon__head")!.textContent).toContain("Step 3");
    expect(clock()).toBe("0:42");
    expect([...document.querySelectorAll(".ds-mon__step")].map((e) => e.textContent)).toEqual(["Step 23.0s", "Step 12.0s"]);
    // Every span's own cost, the agent's included
    expect(screen.getByRole("contentinfo", { hidden: true }).textContent).toContain("$0.62 so far");
  });

  it.each(["queued", "running", "waiting", "paused", "done", "failed", "stopped"] as const)("has the same frame when it is %s", (status) => {
    render(<AgentMonitor run={run(status)} now={9} command="merge" />);
    // Their heights are fixed in the CSS; nothing else may take up room
    expect([...card().children].filter((e) => !e.matches("style, [role=status]")).map((e) => e.className.split(" ").at(-1) || e.tagName)).toEqual(["HEADER", "ds-mon__well", "ds-mon__steps", "ds-fold", "FOOTER"]);
    expect(card().querySelector(".ds-fold")!.hasAttribute("data-open")).toBe(false);
  });

  it("shows the exact command and answers with Enter and Escape, only on the focused card", () => {
    const onAllow = vi.fn();
    const onDecline = vi.fn();
    const command = "gh pr merge 482 --squash";
    const { rerender } = render(<><button type="button">Elsewhere</button><AgentMonitor run={run("waiting")} now={9} command={command} onAllow={onAllow} onDecline={onDecline} /></>);
    expect(card().querySelector("code")!.textContent).toBe(command);
    // Nothing took the focus, and keys pressed elsewhere do nothing
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(button("Elsewhere"), { key: "Enter" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    // Enter on Decline must not allow
    fireEvent.keyDown(button("Decline"), { key: "Enter" });
    expect(onAllow).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
    fireEvent.keyDown(card(), { key: "Escape" });
    expect(onDecline).toHaveBeenCalledWith(expect.objectContaining({ id: "ap" }));
    expect(screen.getByText("Declined")).toBeTruthy();
    fireEvent.keyDown(card(), { key: "Enter" });
    expect(onAllow).not.toHaveBeenCalled();
    rerender(<AgentMonitor key="2" run={run("waiting")} now={9} command={command} onAllow={onAllow} />);
    act(() => card().focus());
    fireEvent.keyDown(card(), { key: "Enter" });
    fireEvent.keyDown(card(), { key: "Enter" });
    expect(onAllow).toHaveBeenCalledTimes(1);
  });

  it("does nothing on Enter while it runs", () => {
    const onAllow = vi.fn();
    render(<AgentMonitor run={run("running")} now={9} onAllow={onAllow} />);
    expect(card().tabIndex).toBe(-1);
    fireEvent.keyDown(card(), { key: "Enter" });
    expect(onAllow).not.toHaveBeenCalled();
  });

  it("sends an answer once, says why it didn't arrive, and keeps the focus on the card", async () => {
    let fail = (_: Error) => {};
    const onAllow = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    const { rerender } = render(<AgentMonitor run={run("waiting")} now={9} onAllow={onAllow} onDecline={() => {}} />);
    act(() => button("Allow").focus());
    fireEvent.click(button("Allow"));
    fireEvent.click(button("Allow"));
    fireEvent.click(button("Decline"));
    expect(onAllow).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The connection broke.")));
    expect(screen.getByRole("alert").textContent).toBe("The connection broke.");
    rerender(<AgentMonitor run={run("running")} now={9} onAllow={onAllow} />);
    expect(document.activeElement).toBe(card());
  });

  it("offers what fits the state, and only with a handler", () => {
    const all = { onPause: () => {}, onResume: () => {}, onStop: () => {}, onRetry: () => {}, onAllow: () => {}, onDecline: () => {} };
    const names = () => within(card()).queryAllByRole("button").map((b) => b.textContent);
    const { rerender } = render(<AgentMonitor run={run("running")} now={9} {...all} />);
    expect(names()).toEqual(["Stop", "Pause"]);
    for (const [status, want] of [["paused", ["Stop", "Resume"]], ["waiting", ["Decline", "Allow"]], ["failed", ["Retry"]], ["done", []]] as const) {
      rerender(<AgentMonitor run={run(status)} now={9} {...all} />);
      expect(names()).toEqual(want);
    }
    rerender(<AgentMonitor run={run("running")} now={9} />);
    expect(names()).toEqual([]);
  });

  it("says what failed", () => {
    render(<AgentMonitor run={run("failed")} now={9} />);
    expect(screen.getByText("Expected 41.60")).toBeTruthy();
    // Once, in the well
    expect(screen.getAllByText("Step 2")).toHaveLength(1);
  });
});

describe("what is said", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("is a change of state, not the clock", () => {
    const said = () => screen.getByRole("status").textContent;
    const { rerender } = render(<AgentMonitor run={run("running")} now={1_000} />);
    for (const now of [2_000, 3_000, 4_000]) {
      rerender(<AgentMonitor run={run("running")} now={now} />);
      act(() => void vi.advanceTimersByTime(1000));
      expect(said()).toBe("");
    }
    rerender(<AgentMonitor run={run("waiting")} now={5_000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("Lead: Needs you. Merge into main");
  });
});
