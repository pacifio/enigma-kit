// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { stepOf, ToolActivity, type ActivityDay } from "./tool-activity";

let width = 600;
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const tools = [{ id: "a", name: "search" }, { id: "b", name: "edit" }];
const days: ActivityDay[] = [
  { day: "2026-12-01", counts: { a: 1, b: 0 } },
  { day: "2026-12-02", counts: { a: 400 } },
  { day: "2026-12-04", counts: { a: 25, b: 3 } },
];
const cells = (name: string) => within(screen.getByRole("rowheader", { name }).closest("tr")!).getAllByRole("gridcell");
const step = (el: HTMLElement) => el.querySelector("i")?.getAttribute("data-step");

describe("stepOf", () => {
  it("keeps one apart from none, however busy the busiest day was", () => {
    expect(stepOf(0, 1_000_000)).toBe(0);
    expect(stepOf(1, 1_000_000)).toBe(1);
    expect(stepOf(NaN, 5)).toBe(0);
    expect(stepOf(1, 1)).toBe(4);
  });
  it("grows with the square root, in four steps", () => expect([6, 7, 25, 26, 56, 57, 100].map((n) => stepOf(n, 100))).toEqual([1, 2, 2, 3, 3, 4, 4]));
});

describe("ToolActivity", () => {
  it("shows none, one, many and nothing recorded as four different things", () => {
    render(<ToolActivity tools={tools} days={days} />);
    expect(cells("search").slice(0, 4).map(step)).toEqual(["1", "4", undefined, "1"]);
    expect(cells("edit").slice(0, 2).map(step)).toEqual(["0", "0"]);
  });

  it("is a table with every number in it, named by tool and day", () => {
    render(<ToolActivity title="Tools of Coder" tools={tools} days={days} />);
    const table = screen.getByRole("grid", { name: "Tools of Coder" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Tool", expect.stringContaining("Dec 1, 2026"), expect.stringContaining("Dec 2, 2026"), expect.stringContaining("Dec 3, 2026"), expect.stringContaining("Today"), "Total"]);
    expect(cells("search").map((c) => c.textContent)).toEqual(["1", "400", "no data", "25", "426"]);
    expect(cells("edit").map((c) => c.textContent)).toEqual(["0", "0", "no data", "3", "3"]);
  });

  it("puts today's count and the total on top", () => {
    const { container } = render(<ToolActivity tools={tools} days={days} />);
    expect(container.querySelector(".ds-tac__sum")!.textContent).toContain("28 calls today");
    expect(container.querySelector(".ds-tac__sum")!.textContent).toContain("429 in 4 days");
    expect(cells("search")[3].hasAttribute("data-today")).toBe(true);
  });

  it("walks the days and tools from one tab stop", () => {
    const { container } = render(<ToolActivity tools={tools} days={days} />);
    expect(container.querySelectorAll('td[tabindex="0"]')).toHaveLength(1);
    const read = () => container.querySelector(".ds-tac__read")!.textContent;
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    cells("search")[0].focus();
    fireEvent.focus(document.activeElement!);
    expect(read()).toBe("search Dec 1: 1 call");
    press("ArrowDown");
    press("End");
    expect(document.activeElement).toBe(cells("edit")[3]);
    expect(read()).toBe("edit Today: 3 calls");
    press("ArrowLeft");
    expect(read()).toBe("edit Dec 3: no data");
    press("Home");
    expect(document.activeElement).toBe(cells("edit")[0]);
    press("Escape");
    expect(read()).toContain("None");
  });

  it("draws the days that fit and counts all of them", () => {
    width = 380;
    const { container } = render(<ToolActivity tools={tools} days={Array.from({ length: 28 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, counts: { a: 1 } }))} />);
    width = 600;
    expect(cells("search")).toHaveLength(12 + 1);
    expect(screen.getByText("Latest 12 of 28 days")).toBeTruthy();
    expect(container.querySelector(".ds-tac__sum")!.textContent).toContain("28 in 28 days");
  });

  it("folds the quietest tools", () => {
    render(<ToolActivity tools={[{ id: "z", name: "never" }, ...tools]} days={days} max={2} />);
    expect(screen.queryByText("never")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 quieter tool" }));
    expect(screen.getByText("never")).toBeTruthy();
  });

  it("calls no day today when the days ended earlier", () => {
    const { container } = render(<ToolActivity tools={[{ id: "a", name: "a" }]} today="2026-12-26" days={[{ day: "2026-12-19", counts: { a: 2 } }, { day: "2026-12-20", counts: { a: 3 } }]} />);
    expect(container.querySelector(".ds-tac__sum")!.textContent).toContain("3 calls on Dec 20");
    expect(container.querySelector("[data-today]")).toBeNull();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("says that there is nothing yet, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<ToolActivity tools={[]} days={[]} />);
    expect(screen.getByText(/No calls yet/)).toBeTruthy();
    rerender(<ToolActivity tools={[]} days={[]} error="The calls couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
