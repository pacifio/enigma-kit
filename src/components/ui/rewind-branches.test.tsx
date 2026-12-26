// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RewindBranches, RewindBranchesReplay, rewindRows, type RewindAttempt } from "./rewind-branches";

const S = 1000;
const step = (id: string, start: number, end: number | undefined, more: object = {}): RewindAttempt["steps"][number] => ({ id, name: `Step ${id}`, kind: "tool", status: end === undefined ? "running" : "done", start: start * S, end: end === undefined ? undefined : end * S, ...more });
/** 20s, back to second 14 at second 23, and from what that one saved at 30 on to a third attempt at 43 */
const run: RewindAttempt[] = [
  { id: "a", name: "First", steps: [step("a1", 0, 14), step("a2", 14, 20, { status: "failed", tokensIn: 7000 })], checkpoints: [{ id: "c0", title: "Read", at: 6 * S }, { id: "c1", title: "Written", at: 14 * S }], result: { ok: false, label: "12 tests fail" } },
  { id: "b", name: "Second", parentId: "a", checkpointId: "c1", steps: [step("b1", 23, 30), step("b2", 30, 41, { tokensIn: 4000 })], checkpoints: [{ id: "c2", title: "Filled", at: 30 * S }], result: { ok: false, label: "Too slow" } },
  { id: "c", name: "Third", parentId: "b", checkpointId: "c2", steps: [step("c1x", 43, 49)], result: { ok: true, label: "Tests pass" } },
];
const row = (rows: ReturnType<typeof rewindRows>, id: string) => rows.find((r) => r.attempt.id === id)!;
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const left = (el: Element) => (el as HTMLElement).style.insetInlineStart;
const spot = (selector: string) => document.querySelector(selector)!.closest<HTMLElement>(".ds-time__spot")!;
const calm = (on: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: on, addEventListener() {}, removeEventListener() {} }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("rewindRows", () => {
  it("moves each retry under its checkpoint, also a retry of a retry", () => {
    const rows = rewindRows(run, 100 * S);
    expect(rows.map((r) => [r.start / S, r.end / S])).toEqual([[0, 20], [14, 32], [21, 27]]);
    expect(row(rows, "b").from).toEqual({ row: "a", at: 14 * S, title: "Written" });
  });
  it("throws away what came after the checkpoint, and nothing of the way that counts", () => {
    const rows = rewindRows(run, 100 * S);
    expect(rows.flatMap((r) => r.steps.filter((s) => s.lost).map((s) => s.span.id))).toEqual(["a2", "b2"]);
  });
  it("finds a checkpoint from before its parent began, and throws the parent away altogether", () => {
    const rows = rewindRows([...run.slice(0, 2), { ...run[2], checkpointId: "c0" }], 100 * S);
    expect(row(rows, "c")).toMatchObject({ start: 6 * S, from: { row: "a", at: 6 * S } });
    expect(row(rows, "b").steps.every((s) => s.lost)).toBe(true);
    expect(row(rows, "a").saves.map((s) => s.lost)).toEqual([false, true]);
  });
  it("starts the parent over when the checkpoint is unknown, and survives a circle", () => {
    expect(row(rewindRows([run[0], { ...run[1], checkpointId: "gone" }], 100 * S), "b").start).toBe(0);
    expect(rewindRows([{ ...run[0], parentId: "b" }, run[1]], 100 * S)).toHaveLength(2);
    expect(rewindRows([{ id: "x", name: "X", steps: [] }], 0)[0]).toMatchObject({ begun: false, start: 0, end: 0 });
  });
  it("throws nothing away before the run went back", () => {
    const rows = rewindRows(run, 21 * S);
    expect(rows.map((r) => r.begun)).toEqual([true, false, false]);
    expect(row(rows, "a").steps.some((s) => s.lost)).toBe(false);
    expect(row(rows, "a").verdict).toEqual({ status: "failed", label: "12 tests fail" });
    expect(row(rows, "b").verdict).toBeUndefined();
  });
  it("has a verdict also when nobody gave one", () => {
    const bare = run.map(({ result: _, ...a }) => a);
    expect(rewindRows(bare, 100 * S).map((r) => r.verdict?.label)).toEqual(["Failed", "Stopped", "Done"]);
  });
});

describe("RewindBranches", () => {
  it("draws checkpoint, line and first step of a retry at the very same place", () => {
    render(<RewindBranches title="Move" attempts={run} />);
    for (const [save, retry, first] of [["c1", "b", "b1"], ["c2", "c", "c1x"]]) {
      expect(parseFloat(left(bar(first)))).toBeGreaterThan(0);
      expect(left(spot(`[data-save="${save}"]`))).toBe(left(bar(first)));
      expect(left(spot(`[data-fork="${retry}"]`))).toBe(left(bar(first)));
    }
  });
  it("shows every attempt's result at the end, and says it to a screen reader", () => {
    render(<RewindBranches title="Move" attempts={run} />);
    expect([...document.querySelectorAll("[data-verdict]")].map((v) => [v.getAttribute("data-verdict"), v.textContent])).toEqual([["failed", "12 tests fail"], ["failed", "Too slow"], ["done", "Tests pass"]]);
    expect(document.querySelector(".ds-time__names li")!.textContent).toContain("12 tests fail, partly thrown away, saved: Read, Written");
    expect(document.querySelector(".ds-rewind__sum")!.textContent).toBe("Worked on attempt 3. 17s and 11K tokens thrown away");
  });
  it("marks what was thrown away, in the picture and in the name", () => {
    render(<RewindBranches title="Move" attempts={run} />);
    expect(bar("a2").closest("li")!.hasAttribute("data-lost")).toBe(true);
    expect(bar("a2").getAttribute("aria-label")).toBe("Step a2, First, Failed, 6s, thrown away");
    expect(bar("a1").closest("li")!.hasAttribute("data-lost")).toBe(false);
  });
  it("lights the way to the attempt that is pointed at", () => {
    render(<RewindBranches title="Move" attempts={run} />);
    const on = () => [...document.querySelectorAll("[data-fork][data-on]")].map((f) => f.getAttribute("data-fork"));
    expect(on()).toEqual(["b", "c"]);
    fireEvent.pointerEnter(bar("a1"));
    expect(on()).toEqual([]);
  });
  it("opens a card per step, and is one tab stop", () => {
    const onOpen = vi.fn();
    render(<RewindBranches title="Move" attempts={run} onOpen={onOpen} />);
    expect(document.querySelectorAll('button[tabindex="0"]')).toHaveLength(1);
    act(() => bar("a1").focus());
    fireEvent.keyDown(bar("a1"), { key: "End" });
    expect(document.activeElement).toBe(bar("c1x"));
    fireEvent.click(bar("b2"));
    expect(screen.getByRole("dialog", { name: "Step b2" }).textContent).toMatch(/Second.*Started0:30Took11sTokens4K?.*Thrown away/);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpen).toHaveBeenCalledWith(run[1].steps[1], run[1]);
  });
  it("folds many attempts, but not the first, the last or one that worked", () => {
    const many: RewindAttempt[] = [run[0], ...Array.from({ length: 20 }, (_, i): RewindAttempt => ({ id: `r${i}`, name: `Try ${i}`, parentId: "a", checkpointId: "c1", steps: [step(`r${i}s`, 30 + i * 10, 35 + i * 10)], result: { ok: i === 12, label: "x" } }))];
    render(<RewindBranches title="Move" attempts={many} limit={4} />);
    for (const id of ["a1", "r12s", "r19s"]) expect(bar(id)).toBeTruthy();
    expect(bar("r15s")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "17 more attempts" }));
    expect(bar("r15s")).toBeTruthy();
  });
  it("grows with the clock while a step runs", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(<RewindBranches title="Move" startedAt={1_000_000 - 34 * S} attempts={[run[0], { ...run[1], result: undefined, steps: [step("b1", 23, undefined)] }]} />);
    const width = () => parseFloat(bar("b1").style.width.match(/([\d.]+)%/)![1]);
    const before = width();
    act(() => void vi.advanceTimersByTime(2000));
    expect(width()).toBeGreaterThan(before);
  });
  it("says what will be here when nothing has run", () => {
    render(<RewindBranches title="Move" attempts={[]} />);
    expect(screen.getByText(/Nothing has run yet/)).toBeTruthy();
  });
});

describe("RewindBranchesReplay", () => {
  it("stands at the end until somebody plays it, and then goes through it", () => {
    calm(false);
    vi.useFakeTimers({ now: 5_000_000 });
    render(<RewindBranchesReplay title="Move" attempts={run} />);
    expect(document.querySelectorAll("[data-verdict]")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(document.querySelectorAll("[data-verdict]")).toHaveLength(0);
    for (let i = 0; i < 160; i++) act(() => void vi.advanceTimersByTime(100));
    expect(document.querySelectorAll("[data-verdict]")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });
  it("never plays with reduced motion, but can be moved by hand", () => {
    calm(true);
    render(<RewindBranchesReplay title="Move" attempts={run} autoPlay />);
    expect(screen.queryByRole("button", { name: /Play|Pause/ })).toBeNull();
    expect(document.querySelectorAll("[data-verdict]")).toHaveLength(3);
    fireEvent.change(screen.getByRole("slider"), { target: { value: `${21 * S}` } });
    expect(document.querySelectorAll("[data-verdict]")).toHaveLength(1);
  });
});
