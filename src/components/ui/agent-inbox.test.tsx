// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { sampleRun } from "@/gallery/sample-run";
import { AgentInbox, keepOrder, sortTasks, taskFromRun, type InboxTask } from "./agent-inbox";

const task = (id: string, status: InboxTask["status"], startedAt = 0): InboxTask => ({ id, title: `Task ${id}`, agent: { id: "a", name: "Scout" }, status, startedAt });
const titles = () => [...document.querySelectorAll(".ds-inbox__title")].map((e) => e.textContent!.replace("Task ", ""));
const row = (id: string) => screen.getByRole("button", { name: new RegExp(`Task ${id}`) });

describe("the order", () => {
  const all = [task("done", "done"), task("run", "running"), task("ask", "waiting"), task("bad", "failed")];
  it("puts what needs a person first", () => expect(sortTasks(all)).toEqual(["ask", "bad", "run", "done"]));
  it("keeps every place, drops what is gone, adds new ones to the end of their group", () => {
    const later = [task("done", "done"), task("run", "waiting"), task("ask", "running"), task("new", "waiting", 9), task("last", "done", 9)];
    expect(keepOrder(["ask", "bad", "run", "done"], later)).toEqual(["ask", "run", "new", "done", "last"]);
  });
});

describe("AgentInbox", () => {
  it("doesn't move a row when its state changes, marks it, and sorts when asked", () => {
    const { rerender } = render(<AgentInbox now={0} tasks={[task("1", "waiting"), task("2", "running"), task("3", "running", -5)]} />);
    expect(titles()).toEqual(["1", "2", "3"]);
    rerender(<AgentInbox now={0} tasks={[task("1", "running"), task("2", "running"), task("3", "waiting", -5)]} />);
    expect(titles()).toEqual(["1", "2", "3"]);
    expect(screen.getAllByRole("img", { name: /Changed since/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Sort again" }));
    expect(titles()).toEqual(["3", "1", "2"]);
    expect(screen.queryByRole("img", { name: /Changed since/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sort again" })).toBeNull();
  });

  it("sends one decision, keeps the row in its tab, and can take it back", async () => {
    let finish = () => {};
    const onApprove = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const onUndo = vi.fn();
    const props = { now: 0, onApprove, onReject: () => {}, onUndo, defaultView: "you" as const };
    const { rerender } = render(<AgentInbox {...props} tasks={[task("1", "waiting")]} />);
    fireEvent.click(row("1"));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    rerender(<AgentInbox {...props} tasks={[task("1", "running")]} />);
    await act(async () => finish());
    expect(screen.getByText("Approved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), "approve");
  });

  it("asks again when a task that was answered comes back with a new question", () => {
    const props = { now: 0, onApprove: () => {}, defaultView: "all" as const };
    const { rerender } = render(<AgentInbox {...props} tasks={[task("1", "waiting")]} />);
    fireEvent.click(row("1"));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    rerender(<AgentInbox {...props} tasks={[task("1", "running")]} />);
    expect(screen.getByText("Approved")).toBeTruthy();
    rerender(<AgentInbox {...props} tasks={[task("1", "waiting")]} />);
    expect(screen.queryByText("Approved")).toBeNull();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  });

  it("says why an action failed, in the row it belongs to", async () => {
    render(<AgentInbox now={0} tasks={[task("1", "failed")]} onRetry={() => Promise.reject(new Error("No access."))} />);
    fireEvent.click(row("1"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("No access.");
  });

  it("counts in the tabs and says what would be in an empty one", () => {
    render(<AgentInbox now={0} tasks={[task("1", "running"), task("2", "failed")]} />);
    fireEvent.click(screen.getByRole("radio", { name: "Needs you" }));
    expect(screen.getByText(/Nothing needs you/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Finished 1" }));
    expect(titles()).toEqual(["2"]);
  });

  it("moves with the arrows, closes on Escape and gives the focus back", () => {
    render(<AgentInbox now={0} tasks={[task("1", "waiting"), task("2", "running")]} onApprove={() => {}} />);
    row("1").focus();
    fireEvent.keyDown(row("1"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("2"));
    fireEvent.click(row("1"));
    screen.getByRole("button", { name: "Approve" }).focus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Approve" }), { key: "Escape" });
    expect(row("1").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(row("1"));
  });

  it("shows a handful of many", () => {
    render(<AgentInbox now={0} tasks={Array.from({ length: 200 }, (_, i) => task(String(i), "done", i))} />);
    expect(titles()).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Show 180 more" }));
    expect(titles()).toHaveLength(200);
  });

  it("turns a run into a task", () => {
    const t = taskFromRun(sampleRun(88_000));
    expect(t).toMatchObject({ title: "Fix the checkout total", detail: "Merge #482 into main", status: "waiting", agent: { id: "lead" } });
    expect(t.steps!.at(-1)).toMatchObject({ label: "Merge to main", status: "waiting" });
  });
});
