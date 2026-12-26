// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MeteringChart, usualByNow, type MeteringDay } from "./metering-chart";

beforeAll(() => {
  // No layout in jsdom, and the chart waits for a width; numbers go to their value at once
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

// Four whole days with half of each by now, then today. December 4 is missing
const days: MeteringDay[] = [
  { day: "2026-12-05", value: 400, byNow: 200 },
  { day: "2026-12-01", value: 400, byNow: 200 },
  { day: "2026-12-02", value: 400, byNow: 200 },
  { day: "2026-12-03", value: 400, byNow: 200 },
  { day: "2026-12-06", value: 220 },
];
const chart = () => screen.getByRole("slider", { name: "Calls" });

describe("usualByNow", () => {
  it("leaves out today, and needs three days", () => {
    expect(usualByNow([{ day: "a", byNow: 100 }, { day: "b", byNow: 200 }, null, { day: "c", byNow: 300 }, { day: "d", byNow: 9999 }])).toBe(200);
    expect(usualByNow([{ day: "a", byNow: 100 }, { day: "b", byNow: 200 }, { day: "c", byNow: 300 }])).toBeNull();
  });
});

describe("MeteringChart", () => {
  it("says everywhere that today isn't over", () => {
    const { container } = render(<MeteringChart title="Calls" live time="14:00" days={days} />);
    expect(screen.getByText("so far today")).toBeTruthy();
    expect(screen.getByText("Today, still counting")).toBeTruthy();
    fireEvent.keyDown(chart(), { key: "End" });
    expect(chart().getAttribute("aria-valuetext")).toBe("Today: Still counting 220, Usual by 14:00 200");
    expect([...container.querySelectorAll("svg text")].map((t) => t.textContent)).toContain("Today");
  });

  it("compares today with the same time of other days, never with whole ones", () => {
    const { rerender } = render(<MeteringChart title="Calls" live time="14:00" days={days} />);
    expect(screen.getByText("10% more than usual by 14:00")).toBeTruthy();
    rerender(<MeteringChart title="Calls" live days={days.map(({ byNow: _, ...d }) => d)} />);
    expect(screen.queryByText(/than usual/)).toBeNull();
  });

  it("leaves a slot for a missing day and says so", () => {
    const { container } = render(<MeteringChart title="Calls" live days={days} />);
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(6);
    const slot = container.querySelector('[data-bar="2026-12-04"]')!;
    expect(slot.querySelector("rect")).toBeNull();
    const x = (day: string) => Number(container.querySelector(`[data-bar="${day}"] rect`)!.getAttribute("x"));
    expect(x("2026-12-05") - x("2026-12-03")).toBeCloseTo(2 * (x("2026-12-03") - x("2026-12-02")));
    for (const key of ["Home", "ArrowRight", "ArrowRight", "ArrowRight"]) fireEvent.keyDown(chart(), { key });
    expect(chart().getAttribute("aria-valuetext")).toBe("Dec 4: No data");
  });

  it("adds up what is known, and only of the days it draws", () => {
    const { rerender } = render(<MeteringChart title="Calls" days={days} />);
    expect(screen.getByText("in 6 days").textContent).toContain("1.8K");
    expect(screen.queryByText("Live")).toBeNull();
    rerender(<MeteringChart title="Calls" days={days} max={2} />);
    expect(screen.getByText("in 2 days").textContent).toContain("620");
  });

  it("says that there is nothing yet, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<MeteringChart title="Calls" days={[]} />);
    expect(screen.getByText(/No usage yet/)).toBeTruthy();
    rerender(<MeteringChart title="Calls" days={[]} error="The usage couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
