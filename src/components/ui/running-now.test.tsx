// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { pillOf, RunningNow, stepsOf, type RunningTask } from "./running-now";

const task = (id: string, status: RunningTask["status"], more: Partial<RunningTask> = {}): RunningTask => ({ id, title: `Task ${id}`, agent: { id: "a", name: "Scout" }, status, startedAt: 0, ...more });
const pill = () => screen.getByRole("button", { name: /^Background tasks/ });
const row = (id: string) => screen.getByRole("button", { name: new RegExp(`^Task ${id}`) });
const titles = () => [...document.querySelectorAll(".ds-now__title")].map((e) => e.textContent!.replace("Task ", ""));

describe("the pill", () => {
  it("gives its one place to the most urgent fact", () => {
    const all = [task("1", "paused"), task("2", "running"), task("3", "running"), task("4", "failed"), task("5", "waiting"), task("6", "done")];
    expect(pillOf(all)?.label).toBe("1 needs you");
    expect(pillOf(all.slice(0, 4))?.label).toBe("1 failed");
    expect(pillOf(all.slice(0, 3))?.label).toBe("2 running");
    expect(pillOf(all.slice(0, 1))?.label).toBe("1 paused");
    expect(pillOf([all[5]])).toBeNull();
  });
  it("says the whole summary to a screen reader", () => {
    render(<RunningNow tasks={[task("1", "running"), task("2", "waiting")]} onOpen={() => {}} />);
    expect(pill().getAttribute("aria-label")).toBe("Background tasks: 1 needs you, 1 running");
    expect(pill().textContent).toBe("1 needs you");
  });
  it("goes quiet or hides with nothing running, as configured", () => {
    const { rerender, container } = render(<RunningNow tasks={[task("1", "done")]} onOpen={() => {}} />);
    expect(pill().textContent).toBe("Nothing running");
    expect(pill().hasAttribute("data-status")).toBe(false);
    rerender(<RunningNow tasks={[task("1", "done")]} onOpen={() => {}} whenIdle="hide" />);
    expect(container.innerHTML).toBe("");
    rerender(<RunningNow tasks={[task("1", "running")]} onOpen={() => {}} whenIdle="hide" />);
    expect(pill().textContent).toBe("1 running");
  });
});

it("counts steps that are over, of all that are planned", () => {
  const steps = [{ id: "1", label: "a" }, { id: "2", label: "b", status: "failed" as const }, { id: "3", label: "c", status: "running" as const }];
  expect(stepsOf(task("1", "running", { steps }))).toEqual({ done: 2, total: 3 });
  expect(stepsOf(task("1", "running", { steps, total: 7 }))).toEqual({ done: 2, total: 7 });
  expect(stepsOf(task("1", "running"))).toEqual({ done: 0, total: 0 });
});

describe("the list", () => {
  it("keeps its order while open and sorts again the next time", () => {
    const { rerender } = render(<RunningNow tasks={[task("a", "waiting"), task("b", "running")]} onOpen={() => {}} />);
    fireEvent.click(pill());
    expect(titles()).toEqual(["a", "b"]);
    rerender(<RunningNow tasks={[task("a", "running", { startedAt: -5 }), task("b", "waiting"), task("c", "running", { startedAt: -9 })]} onOpen={() => {}} />);
    expect(titles()).toEqual(["a", "b", "c"]);
    fireEvent.click(pill());
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(pill());
    expect(titles()).toEqual(["b", "a", "c"]);
  });

  it("pauses and resumes on the row without closing, and keeps the focus on the button", async () => {
    const calls = vi.fn();
    function Live() {
      const [status, set] = useState<RunningTask["status"]>("running");
      const go = (to: RunningTask["status"]) => async () => { calls(to); await Promise.resolve(); set(to); };
      return <RunningNow tasks={[task("a", status), task("b", "running")]} onOpen={() => {}} onPause={go("paused")} onResume={go("running")} />;
    }
    render(<Live />);
    fireEvent.click(pill());
    const button = screen.getByRole("button", { name: "Pause: Task a" });
    button.focus();
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(calls).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Resume: Task a" }));
    await act(async () => fireEvent.click(document.activeElement!));
    expect(calls).toHaveBeenLastCalledWith("running");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says in the row why pausing failed", async () => {
    render(<RunningNow defaultOpen tasks={[task("a", "running")]} onOpen={() => {}} onPause={() => Promise.reject(new Error("It is in the middle of a payment."))} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Pause: Task a" })));
    expect(screen.getByRole("alert").textContent).toBe("It is in the middle of a payment.");
  });

  it("opens with the arrows, moves with them from row and button, and is one tab stop", () => {
    render(<RunningNow tasks={[task("a", "waiting"), task("b", "running"), task("c", "running", { startedAt: -5 })]} onOpen={() => {}} onPause={() => {}} />);
    fireEvent.keyDown(pill(), { key: "ArrowUp" });
    expect(document.activeElement).toBe(row("c"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(row("a"));
    expect([...document.querySelectorAll<HTMLElement>("[role=dialog] button")].filter((b) => b.tabIndex === 0).map((b) => b.textContent)).toEqual([expect.stringContaining("Task a"), "Open"]);
    screen.getByRole("button", { name: "Open: Task a" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("b"));
  });

  it("keeps the focus in the list when a task finishes under it", () => {
    const { rerender } = render(<RunningNow defaultOpen tasks={[task("a", "running"), task("b", "running")]} onOpen={() => {}} onPause={() => {}} />);
    act(() => screen.getByRole("button", { name: "Pause: Task b" }).focus());
    rerender(<RunningNow defaultOpen tasks={[task("a", "running"), task("b", "done")]} onOpen={() => {}} onPause={() => {}} />);
    expect(document.activeElement).toBe(row("b"));
    rerender(<RunningNow defaultOpen tasks={[task("a", "running")]} onOpen={() => {}} onPause={() => {}} />);
    expect(document.activeElement).toBe(row("a"));
  });

  it("closes on Escape and gives the focus back", () => {
    render(<RunningNow tasks={[task("a", "running")]} onOpen={() => {}} />);
    fireEvent.click(pill());
    expect(document.activeElement).toBe(row("a"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(pill());
  });

  it("opens a task and closes, and offers no button without a handler", () => {
    const onOpen = vi.fn();
    render(<RunningNow defaultOpen tasks={[task("a", "running"), task("b", "paused")]} onOpen={onOpen} />);
    expect(screen.queryByRole("button", { name: /^(Pause|Resume):|All tasks/ })).toBeNull();
    fireEvent.click(row("b"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a handful of many, and a sentence for none", () => {
    const { rerender } = render(<RunningNow defaultOpen tasks={Array.from({ length: 40 }, (_, i) => task(String(i), "running", { startedAt: -i }))} onOpen={() => {}} />);
    expect(titles()).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show 32 more" }));
    expect(titles()).toHaveLength(40);
    rerender(<RunningNow defaultOpen tasks={[]} onOpen={() => {}} />);
    expect(screen.getByText(/Nothing here/)).toBeTruthy();
  });
});
