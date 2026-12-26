// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layerState, ModelPull, paceOf, type ModelPullProps, type PullLayer } from "./model-pull";

afterEach(() => (cleanup(), vi.useRealTimers()));
const GB = 1e9;
const files = (a: number, b = 0): PullLayer[] => [{ id: "a", label: "Weights", part: "1 of 2", size: 2 * GB, done: a * GB }, { id: "b", label: "Weights", part: "2 of 2", size: 2 * GB, done: b * GB }];
const pull = (props: Partial<ModelPullProps> = {}) => <ModelPull model={{ name: "Coder 7B" }} layers={files(1)} phase="pulling" {...props} />;
const wait = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };
const pace = () => document.querySelector(".ds-pull__pace")!.textContent!;
const bars = () => [...document.querySelectorAll<HTMLElement>(".ds-pull__bar > i")].map((b) => b.style.transform);
const sum = () => document.querySelector(".ds-pull__sum")!.textContent!;

describe("paceOf", () => {
  it("waits for two seconds, then averages", () => {
    expect(paceOf([{ at: 0, done: 0 }, { at: 1000, done: 50 }])).toBeNull();
    expect(paceOf([{ at: 0, done: 0 }, { at: 1000, done: 90 }, { at: 4000, done: 200 }])).toBe(50);
    expect(paceOf([{ at: 0, done: 70 }, { at: 4000, done: 70 }])).toBe(0);
  });
});

describe("layerState", () => {
  it("follows from the bytes and the phase", () => {
    const [a, b] = files(1);
    expect([layerState(a, "pulling"), layerState(a, "failed"), layerState(b, "pulling"), layerState({ ...a, done: a.size }, "verifying"), layerState({ ...a, done: a.size }, "ready"), layerState({ ...a, status: "failed" }, "failed")]).toEqual(["pulling", "stopped", "queued", "pulled", "checked", "failed"]);
  });
});

describe("ModelPull", () => {
  it("doesn't let the time left flicker while the speed wobbles", () => {
    vi.useFakeTimers();
    const { rerender } = render(pull({ speed: 10e6 }));
    const seen = new Set<string>();
    for (const speed of [10.7e6, 9.3e6, 10.8e6, 9.2e6, 10.5e6]) {
      rerender(pull({ speed }));
      wait(3000);
      seen.add(pace().split("/s")[1]);
    }
    expect([...seen]).toEqual(["about 5 minutes left"]);
    rerender(pull({ speed: 30e6 }));
    wait(3000);
    expect(pace()).toBe("30 MB/sabout 2 minutes left");
  });

  it("measures the speed itself, over a few seconds", () => {
    vi.useFakeTimers();
    const { rerender } = render(pull());
    let done = 1;
    for (let s = 0; s < 8; s++) {
      done += s % 2 ? 0.01 : 0.03; // 10 and 30 MB a second
      rerender(pull({ layers: files(done) }));
      if (s === 0) expect(pace()).toBe("");
      wait(1000);
    }
    expect(Number(pace().match(/^(\d+)/)![1])).toBeGreaterThan(15);
    expect(Number(pace().match(/^(\d+)/)![1])).toBeLessThan(26);
    wait(9000);
    expect(pace()).toBe("No data is coming in");
  });

  it("resumes from the bytes already there, and doesn't count them as fast ones", () => {
    vi.useFakeTimers();
    const onResume = vi.fn();
    const { rerender } = render(pull({ phase: "failed", error: "The connection was lost.", onResume }));
    expect(sum()).toBe("Stopped at 25%1.0 of 4 GB are here and stay");
    expect(screen.getByRole("alert").textContent).toBe("The connection was lost.");
    const before = bars();
    expect(before).toEqual(["scaleX(0.5)", "scaleX(0)"]);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(onResume).toHaveBeenCalledTimes(1);
    rerender(pull({ phase: "pulling" }));
    expect(bars()).toEqual(before);
    expect(sum()).toContain("25%1.0 of 4 GB, went on from 1 GB");
    for (let s = 1; s <= 5; s++) { rerender(pull({ layers: files(1 + s * 0.02) })); wait(1000); }
    expect(pace()).toMatch(/^(1\d|2\d) MB\/s/);
  });

  it("has words for each phase, and the current step", () => {
    const current = () => document.querySelector('[aria-current="step"]')!.textContent;
    const { rerender } = render(pull());
    expect(current()).toBe("Download");
    rerender(pull({ phase: "verifying", layers: files(2, 2).map((l, i) => ({ ...l, status: i ? "checking" : "checked" })) }));
    expect([current(), sum()]).toEqual(["Check", "Checking the files1 of 2 checked"]);
    rerender(pull({ phase: "loading", layers: files(2, 2), loaded: 0.625 }));
    expect([current(), sum()]).toEqual(["Load", "Loading into memory62%"]);
    rerender(pull({ phase: "ready", layers: files(2, 2) }));
    expect([current(), sum()]).toEqual(["Ready", "Ready to run4 GB on this machine"]);
  });

  it("offers Run once it is ready, and says why that didn't work", async () => {
    const onRun = vi.fn().mockRejectedValue(new Error("There is not enough free memory."));
    const { rerender } = render(pull({ onRun }));
    expect(screen.queryByRole("button")).toBeNull();
    rerender(pull({ onRun, phase: "ready", layers: files(2, 2) }));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect((await screen.findByRole("alert")).textContent).toBe("There is not enough free memory.");
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("copes with numbers that can't be, and folds a long list around the file at work", () => {
    const { rerender } = render(pull({ layers: [{ id: "a", label: "A", size: 100, done: 900 }, { id: "a", label: "again", size: 5, done: 0 }, { id: "b", label: "B", size: NaN, done: 5 }] }));
    expect(bars()).toEqual(["scaleX(1)", "scaleX(0)"]);
    rerender(pull({ layers: Array.from({ length: 24 }, (_, i) => ({ id: `${i}`, label: `File ${i}`, size: 10, done: i < 12 ? 10 : 0 })) }));
    expect(screen.getByText("File 12")).toBeTruthy();
    expect(screen.queryByText("File 0")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 24 files" }));
    expect(screen.getByText("File 0")).toBeTruthy();
    rerender(pull({ layers: [] }));
    expect(screen.getByText(/aren't listed yet/)).toBeTruthy();
  });
});
