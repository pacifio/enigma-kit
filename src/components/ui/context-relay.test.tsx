// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ContextRelay, passOn, relayWindow, type RelayInstance, type RelayTask } from "./context-relay";

const instance = (n: number, more: Partial<RelayInstance> = {}): RelayInstance => ({ id: `r${n}`, name: `Reader ${n}`, status: "working", used: 20_000, limit: 200_000, ...more });
const task = (id: string, owner: string, status: RelayTask["status"]): RelayTask => ({ id, title: `Task ${id}`, owner, status });
const tasks = [task("a", "r1", "done"), task("b", "r1", "failed"), task("c", "r1", "running"), task("d", "r1", "queued")];
const titles = (name: string) => within(screen.getByRole("list", { name: `Tasks of ${name}` })).getAllByRole("listitem").map((l) => l.querySelector("[title]")!.textContent);

describe("passOn", () => {
  it("leaves what is over with the instance that did it, and starts the rest anew in the same order", () => {
    expect(passOn(tasks, "r1", "r2").map((t) => [t.id, t.owner, t.status])).toEqual([["a", "r1", "done"], ["b", "r1", "failed"], ["c", "r2", "queued"], ["d", "r2", "queued"]]);
  });
});

describe("relayWindow", () => {
  it("keeps the number of columns while instances come, the empty slot included", () => {
    const three = (n: number) => Array.from({ length: n }, () => ({ status: "working" as const }));
    // With 3 columns: 1 and a slot, 2 and a slot, then always the last 2 and a slot
    expect([1, 2, 3, 7].map((n) => relayWindow(three(n), 3).hidden)).toEqual([0, 0, 1, 5]);
    expect(relayWindow([{ status: "retired" }, { status: "retired" }, { status: "done" }], 3)).toEqual({ hidden: 0, slot: false });
    expect(relayWindow(three(7), 3, true).hidden).toBe(0);
  });
});

describe("ContextRelay", () => {
  const after = passOn(tasks, "r1", "r2");
  const two = [instance(1, { status: "retired", used: 174_000 }), instance(2, { used: 9000 })];
  it("shows each task with who has it or did it", () => {
    const { rerender } = render(<ContextRelay instances={[instance(1)]} tasks={tasks} />);
    expect(titles("Reader 1")).toEqual(["Task a", "Task b", "Task c", "Task d"]);
    rerender(<ContextRelay instances={two} tasks={after} handoffs={[{ from: "r1", to: "r2", note: "Two of four are over." }]} />);
    expect(titles("Reader 1")).toEqual(["Task a", "Task b"]);
    expect(titles("Reader 2")).toEqual(["Task c", "Task d"]);
  });
  it("carries what the old instance knew as one line on top of the new one", () => {
    const { container } = render(<ContextRelay instances={two} tasks={after} handoffs={[{ from: "r1", to: "r2", note: "Two of four are over.", tokens: 3100 }]} />);
    const note = container.querySelector<HTMLElement>(".ds-crelay__note")!;
    expect(note.textContent).toBe("Note from Reader 13.1KTwo of four are over.");
    // On top of the new queue, not of the old one
    expect(note.nextElementSibling!.getAttribute("aria-label")).toBe("Tasks of Reader 2");
    // It fits, so there is nothing to press
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("opens a note that doesn't fit into its line", () => {
    const wide = vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(900);
    render(<ContextRelay instances={two} tasks={after} handoffs={[{ from: "r1", to: "r2", note: "Two of four are over." }]} />);
    const note = screen.getByRole("button", { name: /^Note from Reader 1/ });
    fireEvent.click(note);
    expect(note.getAttribute("aria-expanded")).toBe("true");
    wide.mockRestore();
  });
  it("says so when no note was left", () => {
    render(<ContextRelay instances={two} tasks={after} handoffs={[{ from: "r1", to: "r2" }]} />);
    expect(screen.getByText("Nothing was written down")).toBeTruthy();
  });
  it("marks the handover on the bar, and says how full each window is", () => {
    const { container } = render(<ContextRelay instances={[instance(1, { used: 172_000 })]} tasks={[]} handoverAt={0.8} />);
    expect(container.querySelector<HTMLElement>(".ds-crelay__bar b")!.style.insetInlineStart).toBe("80%");
    expect(container.querySelector(".ds-crelay__bar")!.getAttribute("data-look")).toBe("late");
    expect(screen.getByRole("group", { name: "Reader 1, Running, 172K of 200K tokens used" }).textContent).toContain("86%");
  });
  it("has a word for every status", () => {
    for (const [status, word] of [["working", "Running"], ["handing-off", "Handing over"], ["retired", "Retired"], ["idle", "Idle"], ["done", "Done"]] as const) {
      const { unmount } = render(<ContextRelay instances={[instance(1, { status })]} tasks={[]} />);
      expect(screen.getByRole("group", { name: new RegExp(`^Reader 1, ${word}`) }).textContent).toContain(word);
      unmount();
    }
  });
  it("keeps a place free for the next one until the work is done", () => {
    const { rerender } = render(<ContextRelay instances={[instance(1)]} tasks={[]} />);
    expect(screen.getByText("Room for the next one, at 80%")).toBeTruthy();
    rerender(<ContextRelay instances={[instance(1, { status: "handing-off" })]} tasks={[]} />);
    expect(screen.getByText("The next one is about to start")).toBeTruthy();
    rerender(<ContextRelay instances={[instance(1, { status: "done" })]} tasks={[]} />);
    expect(screen.queryByText(/next one/)).toBeNull();
  });
  it("folds earlier instances and long queues, but never what failed or needs somebody", () => {
    const list = Array.from({ length: 6 }, (_, i) => instance(i + 1, { status: i === 5 ? "working" : "retired" }));
    const long = [...Array.from({ length: 9 }, (_, i) => task(`${i}`, "r6", "queued")), task("ask", "r6", "waiting")];
    render(<ContextRelay instances={list} tasks={long} slots={3} limit={3} />);
    expect(screen.queryByRole("group", { name: /^Reader 4/ })).toBeNull();
    expect(titles("Reader 6")).toEqual(["Task 0", "Task 1", "Task ask"]);
    fireEvent.click(screen.getByRole("button", { name: "7 more" }));
    expect(titles("Reader 6")).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "4 earlier" }));
    expect(screen.getByRole("group", { name: /^Reader 1/ })).toBeTruthy();
  });
  it("announces a handover once, in a sentence", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ContextRelay instances={[instance(1)]} tasks={tasks} />);
    const said = () => { act(() => void vi.advanceTimersByTime(800)); return screen.getByRole("status").textContent; };
    rerender(<ContextRelay instances={[instance(1, { status: "handing-off" })]} tasks={tasks} />);
    expect(said()).toBe("Reader 1 is handing over");
    rerender(<ContextRelay instances={two} tasks={after} handoffs={[{ from: "r1", to: "r2" }]} />);
    expect(said()).toBe("Reader 2 goes on with what Reader 1 left");
    vi.useRealTimers();
  });
  it("has words for nobody, and says when a task belongs to no one here", () => {
    const { container, rerender } = render(<ContextRelay instances={[]} tasks={[]} />);
    expect(container.textContent).toContain("Nobody works on it yet.");
    rerender(<ContextRelay instances={[instance(1)]} tasks={[task("x", "gone", "queued")]} />);
    expect(container.textContent).toContain("1 task belongs to nobody in this list");
    rerender(<ContextRelay instances={[]} tasks={[]} loading />);
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
  });
});
