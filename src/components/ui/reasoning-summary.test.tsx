// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReasoningSummary, segments, timeSteps, type ReasonModel, type ReasonStep } from "./reasoning-summary";

const steps: ReasonStep[] = [
  { id: "a", kind: "search", title: "Searched the docs", ms: 1800, model: "small" },
  { id: "b", kind: "analyze", title: "Compared the limits", ms: 2200, model: "large" },
  { id: "c", kind: "code", title: "Wrote a retry", ms: 1600, model: "large" },
  { id: "d", kind: "search", title: "Searched the forum", ms: 2400, model: "small" },
];
const models: ReasonModel[] = [
  { id: "small", name: "Small", role: "Researching", tokensIn: 12_400, tokensOut: 800, cost: 0.004, effort: "low" },
  { id: "large", name: "Large", role: "Solving", note: "The change touches prices" },
];
const bar = () => [...document.querySelectorAll<HTMLElement>(".ds-reason__bar > i:not(.ds-reason__room)")];
const room = () => document.querySelector<HTMLElement>(".ds-reason__room");
const grow = (e: HTMLElement) => Number(e.style.flexGrow);
const lit = () => bar().map((b) => !b.dataset.dim);

describe("timeSteps", () => {
  it("adds kinds and total up from the same steps", () => {
    const { total, kinds } = timeSteps(steps, 0);
    expect(total).toBe(8000);
    expect(kinds).toEqual([{ id: "search", ms: 4200 }, { id: "analyze", ms: 2200 }, { id: "code", ms: 1600 }]);
  });

  it("counts a running step from its start, leaves out what didn't happen, and survives broken times", () => {
    const got = timeSteps([{ ...steps[0], ms: Number.NaN }, { ...steps[1], ms: undefined, status: "running", startedAt: 1000 }, { ...steps[2], status: "queued" }], 4000);
    expect(got.total).toBe(3000);
    expect(got.steps.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("does not let a step run on after the whole thing is over", () => {
    expect(timeSteps([{ ...steps[0], ms: undefined, status: "running", startedAt: 0 }], 9e9, true).steps[0]).toMatchObject({ status: "stopped", took: 0 });
  });

  it("puts hundreds of short steps into segments that can be seen, without losing time", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ id: `${i}`, kind: "read", took: 50 }));
    const got = segments(many, 20_000);
    expect(got.length).toBeLessThan(100);
    expect(got.reduce((t, s) => t + s.ms, 0)).toBe(20_000);
  });
});

describe("ReasoningSummary", () => {
  it("draws segments that add up to the time in the headline", () => {
    render(<ReasoningSummary steps={steps} status="done" defaultOpen />);
    expect(bar().reduce((t, b) => t + grow(b), 0)).toBe(8000);
    expect(room()).toBeNull();
    expect(screen.getByRole("button", { name: "Worked for 8.0s" })).toBeTruthy();
  });

  it("is one line without anything to open when it took less than a second", () => {
    render(<ReasoningSummary steps={[{ ...steps[0], ms: 480 }]} status="done" defaultOpen />);
    expect(screen.getByText("Worked for 480ms")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the room of the estimate free while it runs, and always a little", () => {
    const live: ReasonStep = { ...steps[1], ms: undefined, status: "running", startedAt: 0, doing: "Comparing the limits" };
    const { rerender } = render(<ReasoningSummary steps={[steps[0], live]} estimate={10_000} now={2200} defaultOpen />);
    expect(grow(room()!)).toBe(6000);
    rerender(<ReasoningSummary steps={[steps[0], live]} estimate={10_000} now={60_000} defaultOpen />);
    expect(grow(room()!)).toBeGreaterThan(0);
  });

  it("lights the segments of the kind in focus, as one tab stop with arrows in two columns", () => {
    render(<ReasoningSummary steps={steps} status="done" defaultOpen />);
    const kinds = screen.getAllByRole("group").filter((g) => g.className.includes("kind"));
    expect(kinds.map((k) => k.tabIndex)).toEqual([0, -1, -1]);
    act(() => kinds[0].focus());
    expect(lit()).toEqual([true, false, false, true]);
    fireEvent.keyDown(kinds[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(kinds[2]);
    expect(lit()).toEqual([false, false, true, false]);
  });

  it("lights what a model did, and opens what it used and cost", () => {
    render(<ReasoningSummary steps={steps} models={models} status="done" defaultOpen />);
    const small = screen.getByRole("button", { name: /Small.*4\.2s/ });
    act(() => small.focus());
    expect(lit()).toEqual([true, false, false, true]);
    expect(screen.getByText(/12\.4K tokens read/).closest("[inert]")).toBeTruthy();
    fireEvent.click(small);
    expect(screen.getByText("Low effort · 12.4K tokens read · 800 written · $0.004").closest("[inert]")).toBeNull();
  });

  it("opens sources as links, says how many aren't listed, and Escape closes and brings the focus back", () => {
    render(<ReasoningSummary steps={steps} status="done" defaultOpen sourceCount={24} sources={[{ id: "1", label: "docs.example", href: "https://example.com/docs" }, { id: "2", label: "notes.md", href: "javascript:alert(1)" }]} />);
    const button = screen.getByRole("button", { name: /24 sources/ });
    fireEvent.click(button);
    const link = screen.getByRole("link", { name: /docs\.example/ });
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText(/22 more/)).toBeTruthy();
    act(() => link.focus());
    fireEvent.keyDown(link, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("works controlled, and reports what a person wants", () => {
    const onOpenChange = vi.fn();
    render(<ReasoningSummary steps={steps} status="done" open={false} onOpenChange={onOpenChange} />);
    const head = screen.getByRole("button", { name: /Worked for/ });
    fireEvent.click(head);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(head.getAttribute("aria-expanded")).toBe("false");
  });

  it("says why it failed, and names a kind it doesn't know", () => {
    render(<ReasoningSummary steps={[{ ...steps[0], kind: "Negotiating" }, { ...steps[1], status: "failed" }]} status="failed" error="The search didn't answer." defaultOpen />);
    expect(screen.getByRole("button", { name: "Failed after 4.0s" })).toBeTruthy();
    expect(screen.getByText("The search didn't answer.")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Negotiating, 1.8s" })).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
  });

  it("shows only its line before the first step", () => {
    render(<ReasoningSummary steps={[]} />);
    expect(screen.getAllByText(/Thinking/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
