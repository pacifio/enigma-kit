// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inferenceNumbers, InferenceTrace, speedText, type InferenceStep } from "./inference-trace";

const step = (id: string, phase: InferenceStep["phase"], start: number, end?: number, more: Partial<InferenceStep> = {}): InferenceStep => ({ id, name: id, phase, start, end, status: end === undefined ? "running" : "done", ...more });
const cold = [step("load", "load", 0, 820), step("prefill", "prefill", 820, 1190), step("decode", "decode", 1190, 3190), step("stream", "stream", 1200, 3200)];
const warm = [step("prefill", "prefill", 0, 370), step("decode", "decode", 370, 2370)];
const model = { name: "Small 8B" };
const fact = (label: RegExp) => screen.getByText(label, { selector: "dt" }).nextElementSibling!.textContent;
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
afterEach(() => vi.useRealTimers());

describe("inferenceNumbers", () => {
  it("keeps the loading out of the time to the first token", () => {
    expect(inferenceNumbers(cold, 5000, { tokens: 84 })).toEqual({ load: 820, firstAt: 1190, first: 370, speed: 42 });
    expect(inferenceNumbers(warm, 5000, { tokens: 84 })).toEqual({ load: 0, firstAt: 370, first: 370, speed: 42 });
  });
  it("counts parallel loading once, and none that comes after the first token", () => {
    const steps = [step("a", "load", 0, 500), step("b", "load", 100, 600), step("decode", "decode", 700, 1700), step("draft", "load", 800, 900)];
    expect(inferenceNumbers(steps, 2000)).toMatchObject({ load: 700, first: 100 });
  });
  it("knows nothing before it happened", () => {
    expect(inferenceNumbers(cold, 1000, { firstToken: 1190, tokens: 0 })).toEqual({ load: 820, firstAt: null, first: null, speed: null });
    expect(inferenceNumbers([step("decode", "decode", 0)], 40, { tokens: 9 }).speed).toBeNull();
    expect(inferenceNumbers([], 0)).toEqual({ load: 0, firstAt: null, first: null, speed: null });
  });
  it("measures the speed while it writes up to now", () => {
    expect(inferenceNumbers([step("decode", "decode", 1000)], 3000, { tokens: 20 }).speed).toBe(10);
    expect([8.44, 42.3, 128.4, 1234].map(speedText)).toEqual(["8.4", "42.3", "128", "1.2K"]);
  });
});

describe("InferenceTrace", () => {
  it("shows load and first token as two numbers, and the line where the token came", () => {
    render(<InferenceTrace model={model} steps={cold} status="done" tokens={84} span={4000} />);
    expect(fact(/^Load$/)).toBe("820ms");
    expect(fact(/^Then first token$/)).toBe("370ms");
    expect(fact(/^Speed$/)).toBe("42.0 tokens/s");
    expect(document.querySelector<HTMLElement>(".ds-tmark")!.style.insetInlineStart).toBe(`${(1190 / 4000) * 100}%`);
  });

  it("starts warm at 0, with a word instead of a load of 0ms", () => {
    render(<InferenceTrace model={model} steps={warm} status="done" tokens={84} />);
    expect(fact(/^Load$/)).toBe("Already in memory");
    expect(fact(/^First token$/)).toBe("370ms");
    expect(bar("prefill").style.insetInlineStart).toBe("0%");
  });

  it("gives phases that overlap rows of their own, and leaves steps that wait without a bar", () => {
    render(<InferenceTrace model={model} steps={[...cold, step("cleanup", "other", 9000, undefined, { status: "queued" })]} status="running" now={3000} />);
    const row = (id: string) => bar(id).style.getPropertyValue("--at");
    expect(row("decode")).not.toBe(row("stream"));
    expect(bar("cleanup")).toBeNull();
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toContain("cleanup, Queued");
  });

  it("holds the axis still while it runs", () => {
    const at = (now: number) => <InferenceTrace model={model} steps={[step("load", "load", 0, 820), step("decode", "decode", 1190)]} status="running" now={now} />;
    const { rerender } = render(at(1500));
    const before = [bar("load").style.width, bar("decode").style.insetInlineStart, bar("decode").style.width];
    rerender(at(7000));
    expect([bar("load").style.width, bar("decode").style.insetInlineStart]).toEqual(before.slice(0, 2));
    expect(bar("decode").style.width).not.toBe(before[2]);
  });

  it("keeps its own clock while it runs, and the speed readable", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const at = (tokens: number) => <InferenceTrace model={model} steps={[step("decode", "decode", 0)]} status="running" startedAt={1_000_000} tokens={tokens} />;
    const { rerender } = render(at(1));
    act(() => void vi.advanceTimersByTime(1000));
    rerender(at(40));
    const shown: (string | null)[] = [];
    for (let i = 0; i < 20; i++) {
      act(() => void vi.advanceTimersByTime(100));
      shown.push(fact(/^Speed$/));
    }
    expect(new Set(shown).size).toBeGreaterThan(1);
    expect(new Set(shown).size).toBeLessThan(4);
    expect(bar("decode").textContent).toBe("3.0s");
  });

  it("says what failed and why, and folds many steps but never the one that runs", () => {
    const { unmount } = render(<InferenceTrace model={model} steps={[step("load", "load", 0, 900, { status: "failed", error: "It needs 74 GB, 31 GB are free." })]} status="failed" />);
    expect(screen.getByText("load failed: It needs 74 GB, 31 GB are free.")).toBeTruthy();
    unmount();
    render(<InferenceTrace model={model} steps={Array.from({ length: 20 }, (_, i) => step(`s${i}`, "prefill", i * 100, i === 15 ? undefined : i * 100 + 90))} status="running" now={2000} limit={3} />);
    expect(bar("s15")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "17 more steps" }));
    expect(document.querySelectorAll("[data-bar]")).toHaveLength(20);
  });

  it("survives no steps, repeated ids and a wrong order of times", () => {
    const { rerender } = render(<InferenceTrace model={model} steps={[]} status="queued" />);
    expect(screen.getByText(/No steps yet/)).toBeTruthy();
    rerender(<InferenceTrace model={model} steps={[step("a", "load", 500, 100), step("a", "load", 0, 100), step("b", "decode", -50, 100)]} status="done" />);
    expect(document.querySelectorAll("[data-bar]")).toHaveLength(2);
    expect(bar("a").style.width).toBe("max(3px, 0%)");
    expect(bar("b").style.insetInlineStart).toBe("0%");
  });
});
