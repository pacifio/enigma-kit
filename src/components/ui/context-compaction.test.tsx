// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContextPart } from "@/kernel";
import { ContextCompaction, slices, type ContextEntry } from "./context-compaction";

const old: ContextPart[] = [
  { id: "u1", kind: "chat", label: "The total is off by a cent", tokens: 4_000 },
  { id: "f1", kind: "files", label: "total.ts", tokens: 30_000 },
  { id: "r1", kind: "results", label: "run_tests", tokens: 50_000 },
];
const sys: ContextEntry = { id: "s", kind: "system", label: "System prompt", tokens: 6_000 };
const now: ContextEntry = { id: "u2", kind: "chat", label: "Round once, at the end", tokens: 10_000 };
const before = [sys, ...old, now];
const summary: ContextEntry = { id: "sum", kind: "summary", label: "What was found so far", tokens: 6_000, replaces: old, kept: "The coupon is rounded **twice**." };
const after = [sys, summary, now];
const bar = () => [...document.querySelectorAll<HTMLElement>(".ds-cpx__bar > i")];
const width = (e: HTMLElement) => Number.parseFloat(e.style.width);

afterEach(() => vi.useRealTimers());

describe("slices", () => {
  it("puts neighbors that are too thin into one, without losing a token", () => {
    const many: ContextEntry[] = Array.from({ length: 500 }, (_, i) => ({ id: `e${i}`, kind: "chat", label: "", tokens: 100 }));
    const got = slices([sys, ...many, summary], 100_000);
    expect(got.length).toBeLessThan(70);
    expect(got.reduce((s, x) => s + x.tokens, 0)).toBe(6_000 + 50_000 + 6_000);
    expect(got.flatMap((x) => x.ids)).toHaveLength(502);
    expect(got[got.length - 1].ids).toEqual(["sum"]);
  });
});

describe("ContextCompaction", () => {
  it("draws every entry as wide as its share of the window", () => {
    render(<ContextCompaction entries={before} limit={200_000} />);
    expect(bar().map(width)).toEqual([3, 2, 15, 25, 5]);
    expect(screen.getByRole("meter").getAttribute("aria-valuetext")).toBe("100K of 200K tokens");
  });

  it("shows how much it was and how much it is", () => {
    render(<ContextCompaction entries={after} limit={200_000} />);
    const row = screen.getByRole("button", { name: "Summary: What was found so far, 84K before, 6K now" });
    expect(row.textContent).toContain("84K → 6K");
  });

  it("opens the summary to read what was kept and what it replaced", () => {
    const onOpenChange = vi.fn();
    render(<ContextCompaction entries={after} limit={200_000} onOpenChange={onOpenChange} />);
    const row = screen.getByRole("button", { name: /^Summary/ });
    const text = screen.getByText("twice");
    expect(text.closest("[inert]")).toBeTruthy();
    fireEvent.click(row);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(["sum"]);
    expect(text.closest("[inert]")).toBeNull();
    expect(screen.getByText(/^Saved 78K tokens/)).toBeTruthy();
    expect(within(row.closest("li")!).getByText("total.ts")).toBeTruthy();
  });

  it("starts the summary's slice at the width of what it swallowed, and lets the old rows go when that is over", () => {
    const { rerender } = render(<ContextCompaction entries={before} limit={200_000} compacting={old.map((o) => o.id)} />);
    expect(bar().map((b) => !!b.dataset.busy)).toEqual([false, true, true, true, false]);
    rerender(<ContextCompaction entries={after} limit={200_000} />);
    const slice = bar()[1];
    expect(slice.style.getPropertyValue("--was")).toBe("42%");
    expect(width(slice)).toBe(3);
    const ghosts = document.querySelector(".ds-cpx__ghosts")!;
    expect(ghosts.textContent).toContain("run_tests");
    // jsdom has no AnimationEvent, so React listens to the old name there
    fireEvent(ghosts, new Event("webkitAnimationEnd", { bubbles: true }));
    expect(document.querySelector(".ds-cpx__ghosts")).toBeNull();
    expect(bar()[1].dataset.folding).toBeUndefined();
  });

  it("does not replay an old compaction when it is first shown", () => {
    render(<ContextCompaction entries={after} limit={200_000} />);
    expect(document.querySelector(".ds-cpx__ghosts")).toBeNull();
  });

  it("marks where it compacts by itself, also when it is over the limit", () => {
    const { rerender } = render(<ContextCompaction entries={before} limit={200_000} />);
    const mark = () => document.querySelector<HTMLElement>(".ds-cpx__mark");
    expect(mark()!.style.insetInlineStart || mark()!.getAttribute("style")).toContain("80%");
    expect(screen.getByText("Compacts by itself at 160K")).toBeTruthy();
    rerender(<ContextCompaction entries={before} limit={80_000} />);
    expect(screen.getByText("20K over")).toBeTruthy();
    expect(mark()!.getAttribute("style")).toContain("64%");
    rerender(<ContextCompaction entries={before} limit={200_000} threshold={null} />);
    expect(mark()).toBeNull();
  });

  it("is one tab stop that starts at the newest entry and lights up its slice", () => {
    render(<ContextCompaction entries={before} limit={200_000} />);
    const rows = screen.getAllByRole("group");
    expect(rows.filter((r) => r.tabIndex === 0)).toEqual([rows[4]]);
    act(() => rows[4].focus());
    fireEvent.keyDown(rows[4], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[3]);
    expect(bar().map((b) => !!b.dataset.dim)).toEqual([true, true, true, false, true]);
  });

  it("can't compact twice, and says why it failed", async () => {
    let fail = (_: Error) => {};
    const onCompact = vi.fn(() => new Promise((_, no) => { fail = no; }));
    render(<ContextCompaction entries={before} limit={200_000} onCompact={onCompact} />);
    const button = screen.getByRole("button", { name: /Compact now/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onCompact).toHaveBeenCalledOnce();
    await act(async () => fail(new Error("The model is busy.")));
    expect(screen.getByRole("alert").textContent).toBe("The model is busy.");
  });

  it("announces the result as a sentence", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ContextCompaction entries={before} limit={200_000} />);
    rerender(<ContextCompaction entries={after} limit={200_000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("3 entries became one summary, from 84K to 6K tokens");
  });

  it("survives an empty window, broken numbers and no limit", () => {
    const { rerender } = render(<ContextCompaction entries={[]} limit={0} />);
    expect(screen.getByText(/Nothing in here yet/)).toBeTruthy();
    rerender(<ContextCompaction entries={[{ ...now, tokens: Number.NaN }, sys]} limit={100_000} />);
    expect(bar().map(width)).toEqual([6]);
    rerender(<ContextCompaction entries={[]} limit={100_000} loading />);
    expect(screen.queryByText(/Nothing in here yet/)).toBeNull();
  });
});
