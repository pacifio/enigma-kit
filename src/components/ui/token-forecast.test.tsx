// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fanOf, lastMeasured, TokenForecast, type ForecastPoint } from "./token-forecast";

beforeAll(() => {
  // No layout in jsdom, and the chart waits for a width; numbers go to their value at once
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});

const points: ForecastPoint[] = [
  { label: "Week 1", value: 100 },
  { label: "Week 2", value: null },
  { label: "Week 3", value: 180 },
  { label: "Week 4", value: 200 },
  { label: "Week 5", forecast: 230, likely: [220, 240], possible: [260, 200] },
  { label: "Week 6", forecast: 260, likely: [240, 280], possible: [190, 330] },
];
const method = { name: "Trend of 12 weeks", likely: "5 in 10 land here", possible: "9 in 10 land here" };
const chart = () => screen.getByRole("slider", { name: "Tokens" });
const corners = (d: string) => [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe("fanOf", () => {
  it("opens from the last measured point, and gets the ends the right way round", () => {
    expect(fanOf(points, "possible")).toEqual([{ at: 3, low: 200, high: 200 }, { at: 4, low: 200, high: 260 }, { at: 5, low: 190, high: 330 }]);
  });
  it("is none without ranges, and ignores ranges of weeks that were measured", () => {
    expect(fanOf(points.slice(0, 4), "likely")).toEqual([]);
    expect(fanOf([{ label: "a", value: 1, likely: [0, 2] }, { label: "b", value: 2 }], "likely")).toEqual([]);
    expect(lastMeasured([{ label: "a", value: null }])).toBe(-1);
  });
});

describe("TokenForecast", () => {
  it("draws the fan and the dashed line exactly from where the measured line ends", () => {
    const { container } = render(<TokenForecast title="Tokens" points={points} method={method} />);
    const measured = [...container.querySelectorAll("[data-measured]")].at(-1)!;
    const end = corners(measured.getAttribute("d")!).at(-1);
    for (const part of ['[data-fan="likely"]', '[data-fan="possible"]', "[data-forecast]"]) expect(corners(container.querySelector(part)!.getAttribute("d")!)[0]).toEqual(end);
    // Closed at the same point
    expect(corners(container.querySelector('[data-fan="possible"]')!.getAttribute("d")!).at(-1)).toEqual(end);
    expect(measured.getAttribute("stroke-dasharray")).toBeNull();
    expect(container.querySelector("[data-forecast]")!.getAttribute("stroke-dasharray")).toBeTruthy();
  });

  it("defines likely and possible in words, also when nobody said how the forecast was made", () => {
    const { rerender } = render(<TokenForecast title="Tokens" points={points} method={method} />);
    expect(screen.getByText("Likely: 5 in 10 land here")).toBeTruthy();
    expect(screen.getByText("Possible: 9 in 10 land here")).toBeTruthy();
    rerender(<TokenForecast title="Tokens" points={points} />);
    expect(screen.getByText(/^Likely: where/)).toBeTruthy();
    expect(screen.getByText(/^Possible: how far/)).toBeTruthy();
  });

  it("starts at now, and reads out each week with its ranges, events and method", () => {
    render(<TokenForecast title="Tokens" points={points} method={method} events={[{ at: 3, label: "New model" }, { at: 99, label: "Never" }]} />);
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(chart().getAttribute("aria-valuetext")).toBe("Week 4: Used 200, New model");
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(chart().getAttribute("aria-valuetext")).toBe("Week 5: Forecast 230, Likely 220 to 240, Possible 200 to 260, Trend of 12 weeks");
    fireEvent.keyDown(chart(), { key: "Home" });
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(chart().getAttribute("aria-valuetext")).toBe("Week 2: No data");
    fireEvent.keyDown(chart(), { key: "End" });
    expect(chart().getAttribute("aria-valuenow")).toBe("5");
    expect(document.querySelector(".ds-tip")!.textContent).toContain("Trend of 12 weeks");
    fireEvent.keyDown(chart(), { key: "Escape" });
    expect(document.querySelector(".ds-tip")).toBeNull();
  });

  it("switches the period", () => {
    const change = vi.fn();
    render(<TokenForecast title="Tokens" points={points} periods={[{ id: "6", label: "6 months" }, { id: "12", label: "12 months" }]} onPeriodChange={change} />);
    fireEvent.click(screen.getByRole("radio", { name: "12 months" }));
    expect(change).toHaveBeenCalledWith("12");
  });

  it("has a word for no forecast, no usage and no answer", () => {
    const retry = vi.fn();
    const { rerender } = render(<TokenForecast title="Tokens" points={points.slice(0, 1)} />);
    expect(screen.getByText("No forecast yet")).toBeTruthy();
    rerender(<TokenForecast title="Tokens" points={[]} />);
    expect(screen.getByText(/No usage yet/)).toBeTruthy();
    rerender(<TokenForecast title="Tokens" points={[]} error="The usage couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
