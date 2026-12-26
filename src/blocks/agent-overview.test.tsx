// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AgentOverview, type OverviewData } from "./agent-overview";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 });
});

const agent = { id: "s", name: "Scout" };
/** Every card carries the name of its range */
const set = (n: string): OverviewData => ({
  activity: { title: `Calls ${n}`, tools: [{ id: "t", name: "Search" }], days: [{ day: "2026-12-26", counts: { t: 3 } }] },
  timeSplit: { title: `Time ${n}`, slices: [{ id: "work", label: "Working", ms: 3_600_000 }] },
  budget: { title: `Tokens ${n}`, runs: [{ id: "1", label: "Run 1", tokens: 100 }] },
  latency: { title: `Speed ${n}`, points: [{ label: "Mon", p50: 100, p95: 200 }] },
  transit: { title: `Job ${n}`, from: { name: "A" }, to: { name: "B" }, agent },
  window: { title: `Window ${n}`, value: { start: 60, end: 300 }, now: 600 },
});
const CARDS = ["Calls", "Time", "Tokens", "Speed", "Job", "Window"];
const ranges = [{ id: "a", label: "This week" }, { id: "b", label: "Last week" }];
const base = { title: "Scout", ranges, data: { a: set("one"), b: set("two") } };
const all = (n: string) => CARDS.filter((c) => screen.queryByText(`${c} ${n}`)).length;
const grid = () => document.querySelector<HTMLElement>(".ds-overview__grid")!;

describe("AgentOverview", () => {
  it("changes every card with one switch", () => {
    render(<AgentOverview {...base} />);
    expect([all("one"), all("two")]).toEqual([6, 0]);
    fireEvent.click(screen.getByRole("radio", { name: "Last week" }));
    expect([all("one"), all("two")]).toEqual([0, 6]);
  });
  it("keeps the last range complete and marked until the next one is there", () => {
    const onRangeChange = vi.fn();
    const { rerender } = render(<AgentOverview {...base} data={{ a: set("one") }} onRangeChange={onRangeChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Last week" }));
    expect(onRangeChange).toHaveBeenCalledWith("b");
    expect(all("one")).toBe(6);
    expect(grid().dataset.old).toBe("true");
    expect(screen.getByRole("region", { name: "Scout" }).getAttribute("aria-busy")).toBe("true");
    rerender(<AgentOverview {...base} />);
    expect([all("one"), all("two")]).toEqual([0, 6]);
    expect(grid().dataset.old).toBeUndefined();
  });
  it("answers once for an agent that never ran, and keeps its window", () => {
    render(<AgentOverview {...base} isNew newAction={<button>Start</button>} data={{ a: { window: set("one").window } }} />);
    expect(screen.getByText("Scout hasn't run yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.getByText("Window one")).toBeTruthy();
    expect(grid()).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });
  it("opens each card with the range it is showing", () => {
    const onOpen = vi.fn();
    render(<AgentOverview {...base} defaultRange="b" onOpen={onOpen} />);
    const buttons = within(grid()).getAllByRole("button", { name: /^Open/ });
    expect(buttons).toHaveLength(6);
    buttons.forEach((b) => fireEvent.click(b));
    expect(onOpen.mock.calls).toEqual(["activity", "timeSplit", "budget", "latency", "transit", "window"].map((c) => [c, "b"]));
  });
  it("shows a placeholder for every card at first, and says why when a range didn't load", () => {
    const onRetry = vi.fn();
    const { rerender } = render(<AgentOverview {...base} data={{}} />);
    expect(grid().children).toHaveLength(6);
    rerender(<AgentOverview {...base} data={{}} error="It didn't load." onRetry={onRetry} />);
    expect(grid()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
  it("closes up when a card has nothing to say", () => {
    render(<AgentOverview {...base} data={{ a: { ...set("one"), transit: undefined } }} />);
    expect(grid().children).toHaveLength(5);
  });
});
