// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Agent } from "@/kernel";
import { AgentTaskCard, taskProgress, taskState, type TaskSubtask } from "./agent-task-card";
import { around } from "@/kernel";

const agents: Agent[] = [{ id: "s", name: "Scout" }, { id: "c", name: "Coder" }, { id: "w", name: "Writer" }];
const subtasks: TaskSubtask[] = [
  { id: "1", title: "Find it", status: "done", agentId: "s", startedAt: 0, endedAt: 24_000 },
  { id: "2", title: "Fix it", status: "running", agentId: "c", progress: 0.5, activity: ["Reading", "Writing"], startedAt: 24_000 },
  { id: "3", title: "Note it", status: "queued", agentId: "w" },
  { id: "4", title: "Ship it", status: "queued" },
];
const card = (props: Partial<Parameters<typeof AgentTaskCard>[0]> = {}) => <AgentTaskCard title="Fix the total" status="in-progress" agents={agents} subtasks={subtasks} startedAt={0} now={65_000} {...props} />;
const bar = () => Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"));
const toggle = () => screen.getByRole("button", { name: /Fix the total/ });

describe("AgentTaskCard", () => {
  it("counts finished subtasks plus the share of the running one", () => {
    expect(taskProgress(subtasks)).toBe(0.375);
    expect(taskProgress([])).toBe(0);
    expect(taskProgress([{ id: "a", title: "", status: "running", progress: NaN }, { id: "b", title: "", status: "running", progress: 7 }])).toBe(0.5);
  });

  it("never moves the bar back, after a retry or when a subtask is added", () => {
    const { rerender } = render(card());
    expect(bar()).toBe(37);
    rerender(card({ subtasks: subtasks.map((s) => (s.id === "2" ? { ...s, progress: 0.05, attempt: 2 } : s)) }));
    expect(bar()).toBe(37);
    rerender(card({ subtasks: [...subtasks, { id: "5", title: "Tell people", status: "queued" }] }));
    expect(bar()).toBe(37);
    rerender(card({ subtasks: subtasks.map((s) => (s.id === "2" ? { ...s, progress: 0.9 } : s)) }));
    expect(bar()).toBe(47);
    rerender(card({ status: "todo", subtasks: subtasks.map((s) => ({ ...s, status: "queued" as const })) }));
    expect(bar()).toBe(0);
  });

  it("says who works and how long while it is shut", () => {
    render(card());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    // Only the one at work, not everybody with a part in it
    expect(toggle().textContent).toContain("Coder");
    expect(toggle().textContent).not.toContain("Scout");
    expect(toggle().textContent).toContain("1m 05s");
    expect(screen.getByText("Find it").closest("[inert]")).toBeTruthy();
  });

  it("lets a subtask that stands still outweigh the task", () => {
    expect(taskState("in-progress", [{ id: "a", title: "", status: "running" }, { id: "b", title: "", status: "waiting" }])).toBe("waiting");
    expect(taskState("in-progress", [{ id: "a", title: "", status: "failed" }])).toBe("failed");
    expect(taskState("in-progress", [])).toBe("running");
    expect(taskState("in-review", subtasks)).toBe("waiting");
    render(card({ status: "in-review" }));
    expect(screen.getByText("Needs you")).toBeTruthy();
  });

  it("opens with a click, folds with Escape, and reports both", () => {
    const onOpenChange = vi.fn();
    render(card({ onOpenChange }));
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(screen.getByText("Find it"), { key: "Escape" });
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle());
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it("stays as it is when it is controlled", () => {
    render(card({ open: false }));
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("takes turns with what the agent does, on the given clock", () => {
    const { rerender } = render(card({ defaultOpen: true, now: 0 }));
    expect(screen.getByText("Reading")).toBeTruthy();
    rerender(card({ defaultOpen: true, now: 3_000 }));
    expect(screen.queryByText("Reading")).toBeNull();
    expect(screen.getByText("Writing")).toBeTruthy();
  });

  it("shows a retry as a count in the row, with its reason", () => {
    render(card({ defaultOpen: true, subtasks: [{ ...subtasks[1], attempt: 3, retryReason: "2 type errors" }] }));
    const rows = within(screen.getByRole("list", { name: "Subtasks" })).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("Tried again 2 times: 2 type errors");
  });

  it("folds a long list around the running subtask", () => {
    expect(around(9, 0, 8)).toEqual([0, 9]);
    expect(around(40, 20, 8)).toEqual([16, 24]);
    expect(around(40, 39, 8)).toEqual([32, 40]);
    // One hidden row would take as much room as the button that opens it
    expect(around(12, 5, 8)).toEqual([0, 9]);
    const many = Array.from({ length: 40 }, (_, i): TaskSubtask => ({ id: `${i}`, title: `Part ${i}`, status: i < 20 ? "done" : i === 20 ? "running" : "queued" }));
    render(card({ defaultOpen: true, subtasks: many }));
    expect(screen.getByText("Part 20")).toBeTruthy();
    expect(screen.queryByText("Part 2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "16 more" }));
    expect(screen.getByText("Part 2")).toBeTruthy();
  });

  it("offers no menu without items, and says so when there is nothing", () => {
    render(card({ defaultOpen: true, subtasks: [] }));
    expect(screen.queryByRole("button", { name: /Actions/ })).toBeNull();
    expect(screen.getByText(/No subtasks yet/)).toBeTruthy();
  });
});
