// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupMemories, MemoryPanel, type Memory } from "./memory-panel";

const memory = (id: string, category = "Work", more: Partial<Memory> = {}): Memory => ({ id, text: `Fact ${id}`, category, source: "Chat", at: 0, ...more });
const three = [memory("a"), memory("b"), memory("c")];
const HOUR = 3_600_000;
const row = (id: string) => screen.getByRole("button", { name: new RegExp(`^Fact ${id}`) });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const texts = () => [...document.querySelectorAll(".ds-memory__title")].map((e) => e.textContent!.replace("Fact ", ""));
// Tick by tick, as it happens on a page
const later = (ms: number) => { for (let t = 0; t < ms; t += 250) act(() => void vi.advanceTimersByTime(250)); };
const forget = (id: string) => { fireEvent.click(row(id)); fireEvent.click(button("Forget")); };

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

it("groups in the given order, then as they appear", () => {
  const list = [memory("1", "Work"), memory("2", "Home"), memory("3", "Work"), memory("4", "Taste")];
  expect(groupMemories(list, ["Taste", "Empty"]).map((g) => [g.category, g.items.map((m) => m.id)])).toEqual([["Taste", ["4"]], ["Work", ["1", "3"]], ["Home", ["2"]]]);
});

describe("forgetting", () => {
  it("waits for Undo to pass before it calls the backend", () => {
    const onForget = vi.fn();
    render(<MemoryPanel memories={three} now={0} onForget={onForget} undoFor={5000} />);
    forget("b");
    // In its place, with its result and the way back under the focus
    expect(texts()).toEqual(["a", "b", "c"]);
    expect(screen.getByText("Forgotten")).toBeTruthy();
    expect(document.activeElement).toBe(button(/^Undo/));
    later(4000);
    expect(onForget).not.toHaveBeenCalled();
    later(1500);
    expect(onForget).toHaveBeenCalledExactlyOnceWith(three[1]);
    expect(texts()).toEqual(["a", "c"]);
    expect(document.activeElement).toBe(row("c"));
  });

  it("restores the entry at its old place, and the backend never hears of it", () => {
    const onForget = vi.fn();
    render(<MemoryPanel memories={three} now={0} onForget={onForget} undoFor={5000} />);
    forget("b");
    later(3000);
    fireEvent.click(button(/^Undo/));
    expect(texts()).toEqual(["a", "b", "c"]);
    expect(document.activeElement).toBe(row("b"));
    later(20_000);
    expect(onForget).not.toHaveBeenCalled();
    // A second time starts from the full time again
    forget("b");
    later(4000);
    expect(onForget).not.toHaveBeenCalled();
  });

  it("still forgets when the panel is closed before the time is over", () => {
    const onForget = vi.fn();
    const { unmount } = render(<MemoryPanel memories={three} now={0} onForget={onForget} />);
    forget("a");
    unmount();
    expect(onForget).toHaveBeenCalledExactlyOnceWith(three[0]);
  });

  it("brings the entry back when it didn't work, and says why", async () => {
    render(<MemoryPanel memories={three} now={0} onForget={() => Promise.reject(new Error("A plan uses it."))} undoFor={1000} />);
    forget("b");
    later(1500);
    await act(async () => {});
    expect(texts()).toEqual(["a", "b", "c"]);
    expect(screen.getByRole("alert").textContent).toBe("It is still remembered. A plan uses it.");
  });
});

describe("off", () => {
  it("is not deleted: everything stays, and it says so", () => {
    const onForget = vi.fn();
    const onEnabledChange = vi.fn();
    render(<MemoryPanel memories={three} now={0} onForget={onForget} onEnabledChange={onEnabledChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Use memory" }));
    expect(onEnabledChange).toHaveBeenCalledWith(false);
    expect(document.querySelector(".ds-memory__off")!.textContent).toContain("All 3 entries are kept.");
    expect(document.querySelector(".ds-memory__off")!.closest(".ds-fold")!.hasAttribute("inert")).toBe(false);
    expect(texts()).toEqual(["a", "b", "c"]);
    expect(screen.queryByText("Forgotten")).toBeNull();
    later(60_000);
    expect(onForget).not.toHaveBeenCalled();
  });
});

describe("an entry", () => {
  it("says where and when it was learned", () => {
    render(<MemoryPanel memories={[memory("a", "Work", { source: "Chat about the cart" }), memory("b", "Work", { source: undefined, at: undefined })]} now={3 * HOUR} />);
    expect(screen.getByText("Chat about the cart, 3h ago")).toBeTruthy();
    expect(screen.getByText("Origin unknown")).toBeTruthy();
  });

  it("is edited in place: Enter saves, Escape doesn't, and the focus stays with it", async () => {
    const onEdit = vi.fn();
    function Live() {
      const [list, set] = useState(three);
      return <MemoryPanel memories={list} now={0} onEdit={(m, text) => { onEdit(m.id, text); set((l) => l.map((x) => (x.id === m.id ? { ...x, text } : x))); }} />;
    }
    render(<Live />);
    fireEvent.click(row("b"));
    fireEvent.click(button("Edit"));
    const field = () => screen.getByRole("textbox", { name: "What to remember" });
    expect(document.activeElement).toBe(field());
    fireEvent.change(field(), { target: { value: "Something else" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(onEdit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(row("b"));
    fireEvent.click(button("Edit"));
    fireEvent.change(field(), { target: { value: "  " } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(screen.getByRole("alert").textContent).toContain("nothing left to remember");
    fireEvent.change(field(), { target: { value: "Fact b, corrected" } });
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    expect(onEdit).not.toHaveBeenCalled();
    await act(async () => void fireEvent.keyDown(field(), { key: "Enter" }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("b", "Fact b, corrected");
    expect(texts()).toEqual(["a", "b, corrected", "c"]);
    expect(document.activeElement).toBe(row("b"));
  });

  it("can be paused once at a time, and offers only what has a handler", async () => {
    let finish = () => {};
    const onPause = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<MemoryPanel memories={[memory("a"), memory("b", "Work", { paused: true })]} now={0} onPause={onPause} />);
    expect(row("b").textContent).toContain("Paused");
    fireEvent.click(row("a"));
    expect(screen.queryByRole("button", { name: /Edit|Forget/ })).toBeNull();
    fireEvent.click(button("Pause"));
    fireEvent.click(button("Pause"));
    expect(onPause).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "a" }), true);
    await act(async () => finish());
  });
});

describe("the list", () => {
  it("filters by category and moves with the arrows across groups", () => {
    render(<MemoryPanel memories={[memory("a", "Work"), memory("b", "Home"), memory("c", "Work")]} now={0} />);
    act(() => row("a").focus());
    fireEvent.keyDown(row("a"), { key: "End" });
    expect(document.activeElement).toBe(row("b"));
    expect([...document.querySelectorAll<HTMLElement>("[data-memory]")].filter((e) => e.tabIndex === 0)).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: "Work 2" }));
    expect(texts()).toEqual(["a", "c"]);
  });

  it("shows a handful per group, and a sentence for none", () => {
    const { rerender } = render(<MemoryPanel memories={Array.from({ length: 60 }, (_, i) => memory(String(i)))} now={0} />);
    expect(texts()).toHaveLength(5);
    fireEvent.click(button("Show 55 more: Work"));
    expect(texts()).toHaveLength(60);
    expect(document.activeElement).toBe(row("5 "));
    rerender(<MemoryPanel memories={[]} now={0} />);
    expect(screen.getByText(/Nothing is remembered yet/)).toBeTruthy();
  });
});
