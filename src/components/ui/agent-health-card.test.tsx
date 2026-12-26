// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentHealthCard, healthTitle, readHealth, type HealthAgent, type HealthSlot } from "./agent-health-card";

const T0 = new Date(2026, 2, 4, 9, 0).getTime();
const HALF = 1_800_000;
/** [runs, failed] per half hour, the oldest first */
const slots = (list: [number, number][], more: Partial<HealthSlot> = {}): HealthSlot[] => list.map(([runs, failed], i) => ({ time: T0 + i * HALF, runs, failed, ms: 1000, ...more }));
const agent = (id: string, list: [number, number][], more?: Partial<HealthSlot>): HealthAgent => ({ id, name: id, slots: slots(list, more) });
const bars = (root: HTMLElement) => within(root).getAllByRole("gridcell", { hidden: true });
const states = (root: HTMLElement) => bars(root).map((b) => b.dataset.state);
const shared = () => screen.getByRole("grid", { name: /^All agents/, hidden: true });
const each = () => screen.getByRole("grid", { name: /^Agents/, hidden: true });

afterEach(() => vi.useRealTimers());

describe("readHealth", () => {
  it("counts the rate and the colored bars from the same slots", () => {
    const { all, total } = readHealth([agent("a", [[100, 0], [100, 1], [0, 0], [10, 4]]), agent("b", [[50, 0], [50, 0], [0, 0], [50, 0]])]);
    expect(all.map((c) => c.state)).toEqual(["healthy", "unstable", null, "failing"]);
    // Every failed run stands in a colored bar, also the single one out of 150
    expect(all.filter((c) => c.state === "unstable" || c.state === "failing").reduce((s, c) => s + c.failed, 0)).toBe(total.failed);
    expect(total).toMatchObject({ runs: 360, failed: 5 });
  });

  it("leaves what is older than the strip out of the numbers too", () => {
    expect(readHealth([agent("a", [[10, 10], [10, 0], [10, 0]])], 2).total.failed).toBe(0);
  });

  it("reads the state from the last three slots, so an old incident is over", () => {
    const calm: [number, number][] = [[20, 0], [20, 0], [20, 0]];
    expect(readHealth([agent("a", [[20, 20], ...calm])]).rows[0].state).toBe("healthy");
    expect(readHealth([agent("a", [...calm, [20, 2]])]).rows[0].state).toBe("unstable");
    expect(readHealth([agent("a", [...calm, [20, 9]])]).rows[0].state).toBe("failing");
    expect(readHealth([agent("a", [[20, 0], [0, 0], [0, 0], [0, 0]])]).rows[0].state).toBeNull();
  });

  it("lines agents up by time and leaves a gap where one is missing", () => {
    const late = { ...agent("b", [[5, 0]]), slots: [{ time: T0 + HALF, runs: 5, failed: 0 }] };
    expect(readHealth([agent("a", [[5, 0], [5, 0]]), late]).rows[1].cells.map((c) => c.state)).toEqual([null, "healthy"]);
  });

  it("weighs the response time by runs", () => {
    expect(readHealth([agent("a", [[30, 0]], { ms: 1000 }), agent("b", [[10, 0]], { ms: 5000 })]).total.ms).toBe(2000);
  });
});

describe("AgentHealthCard", () => {
  const two = [agent("Scout", [[10, 0], [0, 0], [10, 5]], { note: "Search timed out" }), agent("Coder", [[10, 0], [10, 0], [10, 0]])];

  it("draws a stretch without runs as a gap", () => {
    render(<AgentHealthCard agents={[two[0]]} />);
    expect(states(shared())).toEqual(["healthy", "none", "failing"]);
    expect(bars(shared())[1].getAttribute("aria-label")).toBe("09:30 · no runs");
  });

  it("names the one in trouble", () => {
    expect(healthTitle([{ name: "A", state: "failing" }, { name: "B", state: "unstable" }])).toBe("A is failing");
    expect(healthTitle([{ name: "A", state: "unstable" }, { name: "B", state: "unstable" }])).toBe("2 agents are unstable");
    expect(healthTitle([{ name: "A", state: "healthy" }, { name: "B", state: "healthy" }])).toBe("All agents healthy");
    expect(healthTitle([{ name: "A", state: "healthy" }, { name: "B", state: null }])).toBe("1 of 2 agents healthy, the rest didn't run");
  });

  it("opens from one strip to a strip per agent, controlled or not", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<AgentHealthCard agents={two} onOpenChange={onOpenChange} />);
    const head = screen.getByRole("button", { name: /^Scout is failing\s*90% of 50 runs succeeded · 1.0s on average/ });
    expect(each().closest("[inert]")).toBeTruthy();
    fireEvent.click(head);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(each().closest("[inert]")).toBeNull();
    expect(shared().closest("[inert]")).toBeTruthy();
    expect(within(each()).getAllByRole("row")).toHaveLength(2);
    rerender(<AgentHealthCard agents={two} open={false} />);
    expect(each().closest("[inert]")).toBeTruthy();
  });

  it("is one tab stop that starts at the newest bar, with arrows in time and between agents", () => {
    render(<AgentHealthCard agents={two} defaultOpen />);
    const all = bars(each());
    expect(all.filter((b) => b.tabIndex === 0)).toEqual([all[2]]);
    act(() => all[2].focus());
    expect(document.querySelector(".ds-health__read")!.textContent).toBe("Scout 10:00 · 5 of 10 failed · Search timed out · 1.0s");
    fireEvent.keyDown(all[2], { key: "ArrowRight" });
    expect(document.activeElement).toBe(all[2]);
    fireEvent.keyDown(all[2], { key: "ArrowDown" });
    expect(document.activeElement).toBe(all[5]);
    fireEvent.keyDown(all[5], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(all[4]);
    fireEvent.keyDown(all[4], { key: "Escape" });
    expect(document.querySelector(".ds-health__read")).toBeNull();
  });

  it("stays on the same bar when a new one arrives", () => {
    const { rerender } = render(<AgentHealthCard agents={[agent("a", [[1, 0], [2, 0], [3, 0]])]} bars={3} />);
    act(() => bars(shared())[1].focus());
    rerender(<AgentHealthCard agents={[agent("a", [[1, 0], [2, 0], [3, 0], [4, 0]])]} bars={3} />);
    expect(document.activeElement!.getAttribute("aria-label")).toMatch(/^09:30 · none of 2 failed/);
    expect(document.querySelector(".ds-health__read")!.textContent).toContain("09:30");
  });

  it("keeps too many agents behind a button, but not one that is in trouble", () => {
    const { unmount } = render(<AgentHealthCard defaultOpen agents={Array.from({ length: 20 }, (_, i) => agent(`a${i}`, [[10, i < 7 ? 8 : 0]]))} />);
    expect(screen.getByRole("button", { name: "14 more agents, 1 failing" })).toBeTruthy();
    unmount();
    render(<AgentHealthCard defaultOpen agents={Array.from({ length: 20 }, (_, i) => agent(`a${i}`, [[10, i === 15 ? 8 : 0]]))} />);
    expect(within(each()).getAllByRole("row")).toHaveLength(6);
    expect(within(each()).getAllByRole("row")[5].textContent).toContain("a15");
    fireEvent.click(screen.getByRole("button", { name: "14 more agents" }));
    expect(within(each()).getAllByRole("row")).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(within(each()).getAllByRole("row")).toHaveLength(6);
  });

  it("announces a change of state, not a new bar", () => {
    vi.useFakeTimers();
    const { rerender } = render(<AgentHealthCard agents={[agent("Scout", [[10, 0]])]} />);
    rerender(<AgentHealthCard agents={[agent("Scout", [[10, 0], [10, 0]])]} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<AgentHealthCard agents={[agent("Scout", [[10, 0], [10, 0], [10, 9]])]} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("Scout is failing");
  });

  it("shows empty, loading and failed without a strip to walk through", () => {
    const retry = vi.fn();
    const { rerender } = render(<AgentHealthCard agents={[]} />);
    expect(screen.getByText(/No runs yet/)).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();
    rerender(<AgentHealthCard agents={[]} loading />);
    expect(screen.queryByText(/No runs yet/)).toBeNull();
    rerender(<AgentHealthCard agents={[]} error="The numbers couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
