// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentTrail, gateWord, type TrailStep } from "./agent-trail";

const steps: TrailStep[] = [
  { id: "a", title: "Read", status: "done", startedAt: 0, endedAt: 8_000, steps: [{ id: "1", title: "Opened the report" }] },
  { id: "b", title: "Patch", status: "running", startedAt: 8_000, doing: "Testing", steps: [{ id: "1", title: "Wrote the guard" }, { id: "2", title: "Running the suite", status: "running" }] },
  { id: "c", title: "Merge", status: "queued", gate: true, ask: "Merge #482 into main" },
];
const set = (id: string, change: Partial<TrailStep>) => steps.map((s) => (s.id === id ? { ...s, ...change } : s));
const row = (name: RegExp) => screen.getByRole("button", { name });
const shown = (text: string) => !screen.getByText(text).closest("[inert]");

describe("AgentTrail", () => {
  it("opens the running step by itself and folds it back when it is done", () => {
    const { rerender } = render(<AgentTrail steps={steps} now={20_000} />);
    expect(shown("Running the suite")).toBe(true);
    expect(shown("Opened the report")).toBe(false);
    rerender(<AgentTrail steps={set("b", { status: "done", endedAt: 21_000 })} now={21_000} />);
    expect(shown("Running the suite")).toBe(false);
  });

  it("leaves a step open that a person opened, and shut that a person shut", () => {
    const { rerender } = render(<AgentTrail steps={set("b", { status: "queued" })} />);
    fireEvent.click(row(/Patch/));
    for (const status of ["running", "done"] as const) {
      rerender(<AgentTrail steps={set("b", { status })} now={0} />);
      expect(shown("Wrote the guard")).toBe(true);
    }
    fireEvent.click(row(/Read/));
    fireEvent.click(row(/Read/));
    rerender(<AgentTrail steps={set("a", { status: "running" })} now={0} />);
    expect(shown("Opened the report")).toBe(false);
  });

  it("says that a step will ask before it is reached, and keeps the answer in one word", () => {
    render(<AgentTrail steps={steps} now={20_000} onApprove={() => {}} />);
    const merge = screen.getByText("Merge").closest("li")!;
    expect(merge.textContent).toContain("Will ask you");
    expect(merge.hasAttribute("data-gate")).toBe(true);
    expect(gateWord({ id: "", title: "", gate: true, status: "done" })).toBe("Approved");
    expect(gateWord({ id: "", title: "", gate: true, status: "stopped" })).toBe("Declined");
    expect(gateWord({ id: "", title: "", status: "done" })).toBeNull();
  });

  it("sends one answer, and puts the focus on the row", async () => {
    let finish = () => {};
    const onApprove = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<AgentTrail steps={set("c", { status: "waiting" })} onApprove={onApprove} onDecline={() => {}} />);
    expect(shown("Merge #482 into main")).toBe(true);
    // Being asked never takes the focus
    expect(document.activeElement).toBe(document.body);
    const yes = () => screen.getAllByRole("button", { name: /^Approve$/ })[0];
    yes().focus();
    fireEvent.click(yes());
    fireEvent.click(yes());
    expect(onApprove).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(document.activeElement).toBe(screen.getByText("Merge").closest("li"));
  });

  it("keeps the question and says why when the answer didn't get through", async () => {
    render(<AgentTrail steps={set("c", { status: "waiting" })} onDecline={() => Promise.reject(new Error("You are offline."))} />);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("You are offline.");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("goes to Approve when a person opens the question, and back with Escape", () => {
    render(<AgentTrail steps={set("c", { status: "waiting" })} onApprove={() => {}} onDecline={() => {}} />);
    fireEvent.click(row(/^Merge/));
    expect(shown("Merge #482 into main")).toBe(false);
    fireEvent.click(row(/^Merge/));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Approve" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(row(/^Merge/));
    expect(shown("Merge #482 into main")).toBe(false);
  });

  it("is one tab stop with arrows between the steps that open", () => {
    render(<AgentTrail steps={steps} now={0} />);
    row(/Read/).focus();
    fireEvent.keyDown(row(/Read/), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(/Patch/));
  });

  it("follows `open` when it is given, and reports what a person wants", () => {
    const onOpenChange = vi.fn();
    render(<AgentTrail steps={steps} now={0} open={[]} onOpenChange={onOpenChange} />);
    expect(shown("Running the suite")).toBe(false);
    fireEvent.click(row(/Read/));
    expect(onOpenChange).toHaveBeenCalledWith(["a"]);
    expect(shown("Opened the report")).toBe(false);
  });

  it("folds a long list of sub-steps around the running one", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: `Part ${i}`, status: i < 15 ? "done" as const : i === 15 ? "running" as const : "queued" as const }));
    render(<AgentTrail steps={set("b", { steps: many })} now={0} />);
    expect(screen.getByText("Part 15")).toBeTruthy();
    expect(screen.queryByText("Part 3")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "13 earlier" }));
    expect(screen.getByText("Part 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.queryByText("Part 3")).toBeNull();
  });
});
