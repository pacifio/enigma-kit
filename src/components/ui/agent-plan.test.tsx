// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentPlan, dropIndex, moveStep, retryNote, type PlanStep } from "./agent-plan";

const steps: PlanStep[] = [
  { id: "a", title: "Search" },
  { id: "b", title: "Fix" },
  { id: "c", title: "Test" },
];
const items = () => within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
const order = () => items().map((li) => li.dataset.step);
const row = (name: string) => screen.getByRole("listitem", { name: new RegExp(`: ${name}$`) });
const key = (el: Element, k: string, more = {}) => fireEvent.keyDown(el, { key: k, ...more });

describe("AgentPlan", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const said = () => {
    act(() => void vi.advanceTimersByTime(1000));
    return screen.getByRole("status").textContent;
  };

  it("moves a step to a place, and knows where a dragged one belongs", () => {
    expect(moveStep(steps, "a", 2).map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(moveStep(steps, "c", -4).map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(moveStep(steps, "a", 0)).toBe(steps);
    const rows = [{ id: "a", top: 0, height: 32 }, { id: "b", top: 32, height: 52 }, { id: "c", top: 84, height: 32 }];
    expect(dropIndex(rows, "a", 50)).toBe(0);
    expect(dropIndex(rows, "a", 60)).toBe(1);
    expect(dropIndex(rows, "a", 101)).toBe(2);
    expect(dropIndex(rows, "c", -10)).toBe(0);
  });

  it("reorders with Alt and the arrows, says so, and keeps the focus on the step", () => {
    const onStepsChange = vi.fn();
    render(<AgentPlan title="Plan" defaultSteps={steps} onStepsChange={onStepsChange} />);
    row("Search").focus();
    key(row("Search"), "ArrowDown", { altKey: true });
    expect(order()).toEqual(["b", "a", "c"]);
    expect(document.activeElement).toBe(row("Search"));
    expect(said()).toBe("Moved “Search” to position 2 of 3");
    key(row("Search"), "ArrowDown", { altKey: true });
    // Already last: nothing to report
    key(row("Search"), "ArrowDown", { altKey: true });
    expect(onStepsChange).toHaveBeenCalledTimes(2);
  });

  it("has the same rows, handles and footers before and after Run", () => {
    const shape = () => [document.querySelectorAll(".ds-plan li").length, document.querySelectorAll(".ds-plan__end").length, document.querySelectorAll(".ds-plan__hands button").length, document.querySelectorAll(".ds-plan__foot").length, document.querySelectorAll(".ds-plan__add").length];
    const { rerender } = render(<AgentPlan title="Plan" steps={steps} onStepsChange={() => {}} onRun={() => {}} />);
    const before = shape();
    const same = items();
    rerender(<AgentPlan title="Plan" steps={steps.map((s, i) => ({ ...s, status: i ? "queued" as const : "running" as const, startedAt: i ? undefined : 0 }))} now={5_000} status="running" onStepsChange={() => {}} onRun={() => {}} />);
    expect(shape()).toEqual(before);
    expect(items()).toEqual(same);
    // What belongs to the draft is still there for its size, and out of reach
    expect(screen.getByLabelText("Add a step").closest("[inert]")).toBeTruthy();
    expect(screen.getByRole("listitem", { current: "step" }).textContent).toContain("Search");
  });

  it("renames in place: Enter saves, Escape doesn't, an empty name is ignored", () => {
    render(<AgentPlan title="Plan" defaultSteps={steps} />);
    const type = (name: string, text: string, end: string) => {
      key(row(name), "Enter");
      fireEvent.change(screen.getByRole("textbox", { name: /Rename/ }), { target: { value: text } });
      key(screen.getByRole("textbox", { name: /Rename/ }), end);
    };
    type("Fix", "Fix the rounding", "Enter");
    expect(document.activeElement).toBe(row("Fix the rounding"));
    type("Test", "Nothing", "Escape");
    expect(row("Test")).toBeTruthy();
    type("Test", "   ", "Enter");
    expect(row("Test")).toBeTruthy();
  });

  it("removes with one key, moves on to the next step, and brings it back to its place", () => {
    render(<AgentPlan title="Plan" defaultSteps={steps} />);
    key(row("Fix"), "Delete");
    expect(order()).toEqual(["a", "c"]);
    expect(document.activeElement).toBe(row("Test"));
    expect(said()).toContain("Removed “Fix”");
    fireEvent.click(screen.getByRole("button", { name: "Undo remove" }));
    expect(order()).toEqual(["a", "b", "c"]);
    expect(document.activeElement).toBe(row("Fix"));
    key(row("Fix"), "Backspace");
    key(row("Test"), "z", { metaKey: true });
    expect(order()).toEqual(["a", "b", "c"]);
  });

  it("adds at the end and keeps the field ready", () => {
    const onRun = vi.fn();
    render(<AgentPlan title="Plan" defaultSteps={steps} onRun={onRun} />);
    const field = screen.getByLabelText("Add a step") as HTMLInputElement;
    for (const text of ["Tell people", "  ", "Archive"]) {
      fireEvent.change(field, { target: { value: text } });
      fireEvent.submit(field.form!);
    }
    expect(order()).toHaveLength(5);
    expect(new Set(order()).size).toBe(5);
    fireEvent.click(screen.getByRole("button", { name: "Run plan" }));
    expect(onRun.mock.calls[0][0].map((s: PlanStep) => s.title)).toEqual(["Search", "Fix", "Test", "Tell people", "Archive"]);
  });

  it("can't be changed while it runs, or without anywhere to report to", () => {
    const { rerender } = render(<AgentPlan title="Plan" defaultSteps={steps} status="running" />);
    key(items()[0], "Delete");
    key(items()[0], "ArrowDown", { altKey: true });
    expect(order()).toEqual(["a", "b", "c"]);
    rerender(<AgentPlan title="Plan" steps={steps} />);
    key(items()[0], "Delete");
    expect(order()).toEqual(["a", "b", "c"]);
    expect(screen.queryByLabelText("Add a step")).toBeNull();
  });

  it("says before a retry what will run again", async () => {
    const run: PlanStep[] = [{ ...steps[0], status: "done" }, { ...steps[1], status: "failed", error: "No access." }, { ...steps[2], status: "done" }];
    expect(retryNote(run, "b")).toBe("“Test” will run again too");
    expect(retryNote([...run.slice(0, 2), { ...steps[2], status: "queued" }], "b")).toBe("Then it goes on with the last step");
    expect(retryNote(run, "c")).toBe("");
    const onRetry = vi.fn(() => Promise.reject(new Error("Still no access.")));
    render(<AgentPlan title="Plan" steps={run} status="running" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry from here" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry from here" }));
    await act(async () => {});
    expect(onRetry).toHaveBeenCalledExactlyOnceWith("b");
    expect(screen.getByRole("alert").textContent).toBe("Still no access.");
  });

  it("puts the focus on the list when Run goes away", () => {
    const { rerender } = render(<AgentPlan title="Plan" steps={steps} onRun={() => {}} />);
    screen.getByRole("button", { name: "Run plan" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Run plan" }));
    rerender(<AgentPlan title="Plan" steps={steps} status="running" onRun={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("list", { name: "Steps" }));
  });
});
