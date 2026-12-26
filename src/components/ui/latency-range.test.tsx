// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { LatencyRange, rangeOf, type LatencyPoint } from "./latency-range";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 500 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 160 });
});

const hour = (h: number, p50: number | null = 800, p95: number | null = 2000, requests?: number): LatencyPoint => ({ label: `${h}:00`, p50, p95, requests });
const bar = (c: HTMLElement, id: string) => c.querySelector(`[data-bar="${id}"]`)!;
const x = (r: Element) => Number(r.getAttribute("x"));

describe("rangeOf", () => {
  it("turns a swapped pair round, and takes half a range for none", () => {
    expect(rangeOf(hour(1, 900, 400))).toEqual({ p50: 400, p95: 900 });
    expect(rangeOf(hour(1, 900, null))).toBeNull();
    expect(rangeOf(hour(1, NaN, 100))).toBeNull();
  });
});

describe("LatencyRange", () => {
  it("labels the target on the chart, at its line", () => {
    const { container } = render(<LatencyRange points={[hour(1), hour(2)]} target={2500} />);
    const label = [...container.querySelectorAll("text")].find((t) => t.textContent === "Target")!;
    expect(label.closest("g")!.textContent).toBe("Target2.5s");
    expect(label.closest("g")!.querySelector("line")).toBeTruthy();
  });

  it("leaves a gap for an empty hour and keeps its place", () => {
    const { container } = render(<LatencyRange points={[hour(1), hour(2, null, null, 0), hour(3)]} target={2500} />);
    expect(bar(container, "2:00").querySelector("rect")).toBeNull();
    const [a, c] = ["1:00", "3:00"].map((id) => x(bar(container, id).querySelector("rect")!));
    const { container: full } = render(<LatencyRange points={[hour(1), hour(2), hour(3)]} target={2500} />);
    expect([a, c]).toEqual(["1:00", "3:00"].map((id) => x(bar(full, id).querySelector("rect")!)));
    expect(screen.getAllByText("0 of 2 hours over the target")).toHaveLength(1);
  });

  it("starts a bar at the median and not at zero", () => {
    const { container } = render(<LatencyRange points={[hour(1, 1000, 2000)]} target={2000} />);
    const r = bar(container, "1:00").querySelector("rect")!;
    const [y, h] = ["y", "height"].map((a) => Number(r.getAttribute(a)));
    // The plot is 128 high for 0 to 2 seconds, and ends 24 above the bottom
    expect(y).toBeCloseTo(8);
    expect(h).toBeCloseTo(64);
  });

  it("reads the newest hour that has numbers in large type", () => {
    render(<LatencyRange points={[hour(13), hour(14, 640, 2400), hour(15, null, null)]} />);
    expect(screen.getByText("640ms").tagName).toBe("STRONG");
    expect(screen.getByText("2.4s").tagName).toBe("STRONG");
    expect(screen.getByText("at 14:00")).toBeTruthy();
  });

  it("draws an hour with few requests paler and says what that means", () => {
    const { container, rerender } = render(<LatencyRange points={[hour(1, 1, 2, 9), hour(2, 1, 2, 90)]} />);
    expect(bar(container, "1:00").getAttribute("opacity")).toBe("0.4");
    expect(bar(container, "2:00").getAttribute("opacity")).toBeNull();
    expect(screen.getByText(/fewer than 20 requests/)).toBeTruthy();
    rerender(<LatencyRange points={[hour(2, 1, 2, 90)]} />);
    expect(screen.queryByText(/fewer than/)).toBeNull();
  });

  it("walks through the hours, also the empty ones", () => {
    render(<LatencyRange title="Speed" points={[hour(1, 900, 3000, 1200), hour(2, null, null), hour(3)]} target={2500} />);
    const s = screen.getByRole("slider", { name: "Speed" });
    fireEvent.keyDown(s, { key: "Home" });
    expect(s.getAttribute("aria-valuetext")).toBe("1:00: p50 900ms, p95 3.0s, Over target 500ms, Requests 1,200");
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s.getAttribute("aria-valuetext")).toBe("2:00: No requests");
  });

  it("keeps yesterday's 14:00 apart from today's by id", () => {
    const at = (id: string, h: number) => ({ ...hour(h), id });
    const { container, rerender } = render(<LatencyRange points={[at("a14", 14), at("a15", 15)]} />);
    const old = bar(container, "a14");
    rerender(<LatencyRange points={[at("a15", 15), at("b14", 14)]} />);
    expect(old.hasAttribute("data-gone")).toBe(true);
    expect(bar(container, "b14")).not.toBe(old);
  });

  it("is honest about nothing, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<LatencyRange points={[]} target={1} />);
    expect(screen.getByText(/No requests yet/)).toBeTruthy();
    rerender(<LatencyRange points={[]} error="Couldn't load." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
