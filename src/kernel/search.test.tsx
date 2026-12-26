// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clockAxis, findMatch, foldText, formatRough, rankBy, useSearch } from "./index";

describe("finding", () => {
  it("ignores case and accents, and has nothing to say to an empty question", () => {
    expect(foldText("Björn")).toBe("bjorn");
    expect(findMatch("Björn Dahl", "dahl")).toEqual({ rank: 1, from: 6, to: 10 });
    expect(findMatch("Anything", "  ")).toBeNull();
    const all = ["b", "a"];
    expect(rankBy(all, " ", (label) => ({ label }))).toBe(all);
    expect(rankBy([], "x", (label: string) => ({ label }))).toEqual([]);
  });
});

describe("useSearch", () => {
  it("keeps the newest answer when an older one arrives later, and says why one failed", async () => {
    const waiting = new Map<string, { ok: (v: string[]) => void; no: (e: Error) => void }>();
    const { result } = renderHook(() => useSearch<string>((q) => new Promise((ok, no) => void waiting.set(q, { ok, no }))));
    act(() => result.current.ask("a"));
    act(() => result.current.ask("ab"));
    await act(async () => waiting.get("ab")!.ok(["new"]));
    await act(async () => waiting.get("a")!.ok(["old"]));
    expect(result.current.items).toEqual(["new"]);
    act(() => result.current.ask("abc"));
    expect(result.current).toMatchObject({ items: ["new"], pending: true });
    await act(async () => waiting.get("abc")!.no(new Error("Offline")));
    expect(result.current).toMatchObject({ pending: false, error: "Offline" });
  });
});

describe("clockAxis", () => {
  it("puts ticks on round hours of the day, inside the span", () => {
    const since = new Date(2026, 0, 14, 21, 40).getTime();
    const { ticks, label } = clockAxis(since, since + 11 * 3_600_000, 600);
    expect(ticks.length).toBeGreaterThan(2);
    for (const t of ticks) {
      expect(new Date(t).getMinutes()).toBe(0);
      expect(t >= since && t <= since + 11 * 3_600_000).toBe(true);
    }
    expect(label(new Date(2026, 0, 15, 2).getTime())).toBe("2 AM");
  });
  it("counts from the start when it is only minutes, and survives no time at all", () => {
    expect(clockAxis(5000, 5000 + 120_000, 600).label(65_000)).toBe("1:00");
    expect(clockAxis(5000, 5000, 600).ticks).toEqual([5000]);
    expect([720_000, 8_040_000].map(formatRough)).toEqual(["12m", "2h 14m"]);
  });
});
