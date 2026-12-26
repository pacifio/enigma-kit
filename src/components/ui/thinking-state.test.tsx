// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { happened, ThinkingState, type ThinkingStep } from "./thinking-state";

const steps: ThinkingStep[] = [
  { id: "a", title: "Searched the web", doing: "Searching the web", sources: Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, label: `site${i}.org`, href: `https://site${i}.org` })) },
  { id: "b", title: "Compared both", doing: "Comparing both", status: "running" },
  { id: "c", title: "Wrote a draft", status: "queued" },
];
const head = () => screen.getByRole("button", { expanded: undefined, name: /Thinking|Worked|Comparing|Failed|Stopped/i });
const root = () => screen.getByRole("region", { name: "Thinking" });

describe("ThinkingState", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("never shows a step that didn't happen, however long it takes", () => {
    render(<ThinkingState steps={steps} startedAt={0} />);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.queryByText("Wrote a draft")).toBeNull();
    expect(root().querySelectorAll("ol > li")).toHaveLength(2);
    expect(happened(steps, "running").map((s) => s.status)).toEqual(["done", "running"]);
  });

  it("invents nothing while there is nothing: a header, and no list to open", () => {
    render(<ThinkingState steps={[]} startedAt={0} now={4_000} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(root().querySelectorAll("li")).toHaveLength(0);
    expect(root().textContent).toContain("4s");
  });

  it("doesn't keep a step running after the end", () => {
    expect(happened(steps, "done")[1].status).toBe("done");
    expect(happened(steps, "stopped")[1].status).toBe("stopped");
  });

  it("folds in one frame when it ends by itself, and glides only for a person", () => {
    const { rerender } = render(<ThinkingState steps={steps} startedAt={0} now={12_000} />);
    expect(head().getAttribute("aria-expanded")).toBe("true");
    rerender(<ThinkingState steps={steps} status="done" startedAt={0} endedAt={12_000} />);
    expect(head().textContent).toContain("Worked for 12s");
    expect(head().getAttribute("aria-expanded")).toBe("false");
    // data-auto switches the fold's transition off
    expect(root().hasAttribute("data-auto")).toBe(true);
    expect(document.head.textContent).toMatch(/\.ds-think\[data-auto\] > \.ds-fold \{ transition: none; \}/);
    fireEvent.click(head());
    expect(head().getAttribute("aria-expanded")).toBe("true");
    expect(root().hasAttribute("data-auto")).toBe(false);
  });

  it("stays as a person left it when the end comes", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<ThinkingState steps={steps} startedAt={0} now={0} onOpenChange={onOpenChange} />);
    fireEvent.click(head());
    // Shut, the header says what it does
    expect(head().textContent).toContain("Comparing both");
    fireEvent.click(head());
    expect(onOpenChange.mock.calls).toEqual([[false], [true]]);
    rerender(<ThinkingState steps={steps} status="done" />);
    expect(head().getAttribute("aria-expanded")).toBe("true");
  });

  it("isn't pulled away from someone who is on a source", () => {
    const { rerender } = render(<ThinkingState steps={steps} />);
    screen.getByRole("link", { name: /site1/ }).focus();
    rerender(<ThinkingState steps={steps} status="done" />);
    expect(head().getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the first sources and a count for the rest", () => {
    render(<ThinkingState steps={steps} />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: /\+3 more/ }));
    expect(screen.getAllByRole("link")).toHaveLength(7);
  });

  it("doesn't link to anything that isn't a web page", () => {
    render(<ThinkingState steps={[{ id: "a", title: "Read", sources: [{ id: "1", label: "odd", href: "javascript:alert(1)" }] }]} />);
    expect(screen.getByText("odd")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says why it failed without being opened", () => {
    render(<ThinkingState steps={steps} status="failed" error="The search is down." startedAt={0} endedAt={3_000} />);
    expect(screen.getByText("The search is down.").closest("[inert]")).toBeNull();
    expect(head().textContent).toContain("Failed after 3.0s");
  });
});
