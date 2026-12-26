// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayhead } from "@/kernel";

describe("usePlayhead", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 5_000_000 }));
  afterEach(() => void vi.useRealTimers());
  const pass = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };

  it("stops at the end", () => {
    const { result } = renderHook(() => usePlayhead(1000, { autoPlay: true }));
    pass(3000);
    expect([result.current.at, result.current.playing]).toEqual([1000, false]);
  });
  it("with loop rests at the end, then starts over", () => {
    const { result } = renderHook(() => usePlayhead(1000, { autoPlay: true, loop: 2000 }));
    pass(2000);
    expect([result.current.at, result.current.playing]).toEqual([1000, true]);
    expect(result.current.rested).toBeGreaterThan(500);
    pass(1600);
    expect(result.current.at).toBeLessThan(1000);
    expect(result.current.rested).toBe(0);
  });
  it("with loop and nothing to play stands still", () => {
    const { result } = renderHook(() => usePlayhead(0, { autoPlay: true, loop: 100 }));
    pass(500);
    expect([result.current.at, result.current.playing]).toEqual([0, false]);
  });
});
