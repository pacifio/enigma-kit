// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { differs, timeLeft } from "@/kernel";
import { RunTransit, type RunTransitProps } from "./run-transit";

afterEach(() => (cleanup(), vi.useRealTimers()));
const MIN = 60_000;
const job = (props: Partial<RunTransitProps> = {}) => <RunTransit title="Move the customers" from={{ name: "Old shop" }} to={{ name: "New shop" }} agent={{ id: "mover", name: "Mover" }} progress={0.624} {...props} />;
// One tick at a time, as the clock does it
const wait = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };
const pill = () => document.querySelector(".ds-transit__pill")!.textContent;
const bar = () => screen.getByRole("progressbar", { name: "Mover on the way from Old shop to New shop" });

describe("RunTransit", () => {
  it("rounds the time left and says so", () => {
    expect([20_000, 70_000, 4.4 * MIN, 59 * MIN, 130 * MIN].map(timeLeft)).toEqual(["less than a minute left", "about 1 minute left", "about 4 minutes left", "about 59 minutes left", "about 2h 10m left"]);
    expect([differs(100, 91), differs(100, 124), differs(100, 89), differs(100, 126), differs(undefined, 5), differs(undefined, undefined)]).toEqual([false, false, true, true, true, false]);
  });

  it("doesn't let a wobbling estimate jump up and down", () => {
    vi.useFakeTimers();
    const { rerender } = render(job({ eta: 10 * MIN }));
    const seen = new Set<string | null>();
    for (const eta of [9.4, 10.6, 9.2, 10.8, 9.1, 10.9]) {
      rerender(job({ eta: eta * MIN }));
      wait(3000);
      seen.add(pill());
    }
    expect([...seen]).toEqual(["About 10 minutes left"]);
    rerender(job({ eta: 8 * MIN }));
    wait(3000);
    expect(pill()).toBe("About 8 minutes left");
    // Even a wild one changes the words only every two seconds
    rerender(job({ eta: 20 * MIN }));
    wait(300);
    rerender(job({ eta: 5 * MIN }));
    wait(300);
    expect(pill()).toBe("About 20 minutes left");
    wait(3000);
    expect(pill()).toBe("About 5 minutes left");
    rerender(job({ eta: 5 * MIN, status: "paused" }));
    expect(pill()).toBe("Paused"); // what matters doesn't wait
  });

  it("only counts down while a job with a trembling estimate gets done", () => {
    vi.useFakeTimers();
    const { rerender } = render(job({ eta: 5 * MIN }));
    const seen: number[] = [];
    for (let s = 0; s < 280; s += 2) {
      rerender(job({ eta: (300 - s) * 1000 * (1 + 0.09 * Math.sin(s)) }));
      wait(2000);
      seen.push(Number(pill()!.match(/\d+/)?.[0] ?? 0));
    }
    expect(seen).toEqual([...seen].sort((a, b) => b - a));
    expect(new Set(seen).size).toBeGreaterThan(3);
  });

  it("is a progress bar with a value and words", () => {
    const { rerender } = render(job({ eta: 4 * MIN }));
    expect(bar().getAttribute("aria-valuenow")).toBe("62");
    expect(bar().getAttribute("aria-valuetext")).toBe("62%, about 4 minutes left");
    rerender(job({ progress: undefined }));
    expect(bar().hasAttribute("aria-valuenow")).toBe(false);
    rerender(job({ progress: Number.NaN }));
    expect(bar().hasAttribute("aria-valuenow")).toBe(false);
    rerender(job({ progress: 1.4 }));
    expect(bar().getAttribute("aria-valuenow")).toBe("100");
  });

  it("keeps the place where it failed, and fills when done", () => {
    const { rerender } = render(job({ status: "failed", note: "The new shop stopped answering." }));
    expect(bar().getAttribute("aria-valuenow")).toBe("62");
    expect(bar().getAttribute("aria-valuetext")).toBe("Stopped at 62%");
    expect(screen.getByText("The new shop stopped answering.")).toBeTruthy();
    expect(document.querySelector<HTMLElement>(".ds-transit__rider")!.style.transform).toContain("62.4cqw");
    expect(document.querySelector("[data-working]")).toBeNull();
    rerender(job({ status: "done", took: 492_000 }));
    expect(bar().getAttribute("aria-valuenow")).toBe("100");
    expect(pill()).toBe("Done in 8m 12s");
  });

  it("opens the run", () => {
    const onOpen = vi.fn();
    render(job({ onOpen }));
    fireEvent.click(screen.getByRole("button", { name: "Open Move the customers" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
