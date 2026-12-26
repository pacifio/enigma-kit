// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentIssueStack, cyclePlaces, type AgentIssue } from "./agent-issue-stack";

const issue = (id: string, more: Partial<AgentIssue> = {}): AgentIssue => ({ id, title: `Issue ${id}`, agent: { id: "coder", name: "Coder" }, ...more });
const three = [issue("a"), issue("b"), issue("c")];
const front = () => document.querySelector(".ds-deck__card[data-front] h4, .ds-issues__card[data-at='0'] h4")?.textContent;
const region = () => screen.getByRole("region", { name: "Issues" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
// Tick by tick: the clock counts renders, and one act() would make a single one of all of them
const pass = (ms: number) => { for (let t = 0; t < ms; t += 200) act(() => vi.advanceTimersByTime(200)); };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("cyclePlaces", () => {
  const at = (n: number, front: number, forward?: boolean) => Object.fromEntries(cyclePlaces("abcdefgh".slice(0, n).split(""), front, forward).map((p) => [p.id, p.at]));
  it("puts one above, one below and one unseen on either side", () => {
    expect(at(1, 0)).toEqual({ a: 0 });
    expect(at(2, 1)).toEqual({ a: 1, b: 0 });
    expect(at(3, 0)).toEqual({ a: 0, b: 1, c: -1 });
    expect(at(4, 0)).toEqual({ a: 0, b: 1, c: -2, d: -1 });
    expect(at(4, 0, false)).toEqual({ a: 0, b: 1, c: 2, d: -1 });
    expect(at(7, 6)).toEqual({ a: 1, b: 2, e: -2, f: -1, g: 0 });
  });
});

describe("AgentIssueStack", () => {
  it.each(["stack", "cycle"] as const)("reaches every issue without waiting (%s)", (variant) => {
    const onFrontChange = vi.fn();
    render(<AgentIssueStack issues={three} variant={variant} autoPlay={false} onFrontChange={onFrontChange} />);
    fireEvent.click(button("Next issue"));
    expect(front()).toBe("Issue b");
    fireEvent.keyDown(button("Next issue"), { key: "ArrowRight" });
    expect(front()).toBe("Issue c");
    fireEvent.keyDown(button("Next issue"), { key: "Home" });
    expect(front()).toBe("Issue a");
    fireEvent.click(button("Previous issue"));
    expect(front()).toBe("Issue c");
    expect(onFrontChange.mock.calls.map(([id]) => id)).toEqual(["b", "c", "a", "c"]);
    pass(1000);
    expect(screen.getByRole("status").textContent).toBe("3 of 3: Issue c");
  });

  it("goes on by itself, quietly, and round at the end", () => {
    render(<AgentIssueStack issues={three} interval={3000} />);
    pass(3600);
    expect(front()).toBe("Issue b");
    pass(3600);
    pass(3600);
    expect(front()).toBe("Issue a");
    expect(screen.getByRole("status").textContent).not.toContain("Issue");
  });

  it("stands still under a pointer, with the focus inside, and when it is told to", () => {
    render(<AgentIssueStack issues={three} interval={3000} />);
    fireEvent.pointerEnter(region());
    pass(20_000);
    expect(front()).toBe("Issue a");
    fireEvent.pointerLeave(region());
    act(() => button("Next issue").focus());
    pass(20_000);
    expect(front()).toBe("Issue a");
    act(() => button("Next issue").blur());
    // The whole time again, not what was left of it
    pass(2000);
    expect(front()).toBe("Issue a");
    fireEvent.click(button("Stand still"));
    pass(20_000);
    expect(front()).toBe("Issue a");
    fireEvent.click(button("Go on by itself"));
    pass(3600);
    expect(front()).toBe("Issue b");
  });

  it("stands still in a hidden tab", () => {
    render(<AgentIssueStack issues={three} interval={3000} />);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    pass(60_000);
    expect(front()).toBe("Issue a");
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    expect(front()).toBe("Issue a");
    pass(3600);
    expect(front()).toBe("Issue b");
  });

  it("never goes on by itself with reduced motion, and offers no Pause then", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
    render(<AgentIssueStack issues={three} interval={3000} />);
    pass(60_000);
    expect(front()).toBe("Issue a");
    expect(screen.queryByRole("button", { name: "Stand still" })).toBeNull();
    fireEvent.click(button("Next issue"));
    expect(front()).toBe("Issue b");
  });

  it("keeps the same elements when it goes on", () => {
    render(<AgentIssueStack issues={["a", "b", "c", "d", "e", "f"].map((id) => issue(id))} variant="cycle" autoPlay={false} />);
    const seen = [...document.querySelectorAll<HTMLElement>(".ds-issues__card")].filter((c) => Math.abs(Number(c.dataset.at)) < 2);
    const next = seen.find((c) => c.dataset.at === "1")!;
    fireEvent.click(button("Next issue"));
    expect(document.querySelector("[data-at='0']")).toBe(next);
    expect(seen.every((c) => c.isConnected)).toBe(true);
    // The one that comes into sight was there already, unseen
    expect(document.querySelector("[data-at='1']")!.hasAttribute("data-jumped")).toBe(false);
  });

  it("doesn't move when issues arrive or go, except to the next when the one in front is gone", () => {
    const { rerender } = render(<AgentIssueStack issues={three} autoPlay={false} />);
    fireEvent.click(button("Next issue"));
    rerender(<AgentIssueStack issues={[issue("new"), ...three]} autoPlay={false} />);
    expect(front()).toBe("Issue b");
    rerender(<AgentIssueStack issues={[issue("new"), issue("a"), issue("c")]} autoPlay={false} />);
    expect(front()).toBe("Issue c");
  });

  it("follows `front` and asks before it changes", () => {
    const onFrontChange = vi.fn();
    const { rerender } = render(<AgentIssueStack issues={three} front="b" autoPlay={false} onFrontChange={onFrontChange} />);
    expect(front()).toBe("Issue b");
    fireEvent.click(button("Next issue"));
    expect(onFrontChange).toHaveBeenCalledWith("c");
    expect(front()).toBe("Issue b");
    rerender(<AgentIssueStack issues={three} front="c" autoPlay={false} onFrontChange={onFrontChange} />);
    expect(front()).toBe("Issue c");
  });

  it("takes the focus along when the card with the focus goes", () => {
    const onOpen = vi.fn();
    render(<AgentIssueStack issues={three} autoPlay={false} onOpen={onOpen} />);
    act(() => button("Issue a").focus());
    fireEvent.keyDown(button("Issue a"), { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("Issue b");
    fireEvent.click(button("Issue b"));
    expect(onOpen).toHaveBeenCalledWith(three[1]);
  });

  it("says what is stuck, and what will be here", () => {
    const { rerender } = render(<AgentIssueStack issues={[issue("a", { status: "waiting" })]} />);
    expect(screen.getByText("Needs you")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<AgentIssueStack issues={[]} />);
    expect(screen.getByText(/No issues yet/)).toBeTruthy();
  });
});
