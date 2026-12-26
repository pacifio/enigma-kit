// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentObservabilityStack, fitting, healthOf, stripTop, type AgentSignal } from "./agent-observability-stack";

const signal = (id: string, more: Partial<AgentSignal> = {}): AgentSignal => ({ id, title: `Signal ${id}`, view: { type: "crew", agents: [] }, ...more });
const three = [signal("a"), signal("b"), signal("c")];
const tab = (name: string | RegExp) => screen.getByRole("tab", { name });
const open = () => screen.getByRole("tab", { selected: true }).textContent;
const box = () => document.querySelector<HTMLElement>(".ds-signals__box")!;
const pass = (ms: number) => { for (let t = 0; t < ms; t += 200) act(() => vi.advanceTimersByTime(200)); };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("helpers", () => {
  it("keeps whoever is stuck among the ones that fit, in their order", () => {
    expect(fitting([1, 2, 3], 3, () => false)).toEqual([1, 2, 3]);
    expect(fitting([1, 2, 3, 4, 5], 3, (n) => n === 5)).toEqual([1, 2, 5]);
    expect(fitting([1, 2, 3, 4], 2, () => true)).toEqual([1, 2]);
  });
  it("doesn't count what was not measured", () => {
    expect(healthOf([null, 1, 0.5])).toBe(0.75);
    expect(healthOf([null])).toBeNull();
  });
});

describe("AgentObservabilityStack", () => {
  it("is as high whichever one is open, and nothing overlaps", () => {
    render(<AgentObservabilityStack signals={three} autoPlay={false} />);
    const height = box().style.height;
    const inside = document.querySelector<HTMLElement>(".ds-signals__in")!.style.height;
    for (const [i, name] of ["Signal a", "Signal c", "Signal b"].entries()) {
      fireEvent.click(tab(name));
      expect(box().style.height).toBe(height);
      expect(document.querySelector<HTMLElement>(".ds-signals__in")!.style.height).toBe(inside);
      expect(open()).toBe(name);
      void i;
    }
    // Only the ones after the open one make room
    expect([0, 1, 2].map((i) => stripTop(i, 1))).toEqual([0, 40, 80 + parseInt(inside) - 120]);
  });

  it("is one stop for Tab with arrow keys inside, and the panel belongs to the open one", () => {
    const onOpenChange = vi.fn();
    render(<AgentObservabilityStack signals={three} autoPlay={false} onOpenChange={onOpenChange} />);
    expect(screen.getAllByRole("tab").map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    act(() => tab("Signal a").focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(open()).toBe("Signal b");
    expect(document.activeElement).toBe(tab("Signal b"));
    expect(screen.getByRole("tabpanel").id).toBe(tab("Signal b").getAttribute("aria-controls"));
    expect(screen.getByRole("tabpanel", { name: "Signal b" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(open()).toBe("Signal a");
    expect(onOpenChange.mock.calls.map(([id]) => id)).toEqual(["b", "c", "a"]);
    expect(screen.getAllByRole("tab").map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it("draws a view it has never heard of", () => {
    render(<AgentObservabilityStack signals={[signal("own", { view: () => <button type="button">My own</button>, facts: ["A fact"] })]} />);
    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getByRole("button", { name: "My own" })).toBeTruthy();
    expect(panel.getByText("A fact")).toBeTruthy();
  });

  it("goes on by itself only while nobody is there", () => {
    vi.useFakeTimers();
    render(<AgentObservabilityStack signals={three} interval={3000} />);
    pass(3600);
    expect(open()).toBe("Signal b");
    fireEvent.pointerEnter(screen.getByRole("region"));
    pass(20_000);
    expect(open()).toBe("Signal b");
    fireEvent.pointerLeave(screen.getByRole("region"));
    act(() => tab("Signal b").focus());
    pass(20_000);
    expect(open()).toBe("Signal b");
    act(() => tab("Signal b").blur());
    pass(3600);
    expect(open()).toBe("Signal c");
    fireEvent.click(screen.getByRole("button", { name: "Stand still" }));
    pass(20_000);
    expect(open()).toBe("Signal c");
  });

  it("never goes on by itself with reduced motion", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
    render(<AgentObservabilityStack signals={three} interval={3000} />);
    pass(20_000);
    expect(open()).toBe("Signal a");
  });

  it("follows `open`, and stays with its signal when others arrive or leave", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<AgentObservabilityStack signals={three} open="b" autoPlay={false} onOpenChange={onOpenChange} />);
    fireEvent.click(tab("Signal c"));
    expect(onOpenChange).toHaveBeenCalledWith("c");
    expect(open()).toBe("Signal b");
    rerender(<AgentObservabilityStack signals={[signal("new"), ...three]} open="b" autoPlay={false} />);
    expect(open()).toBe("Signal b");
    rerender(<AgentObservabilityStack signals={[three[0], three[2]]} open="b" autoPlay={false} />);
    expect(open()).toBe("Signal c");
  });

  it("says what is wrong in words, and shows whoever is stuck of a long crew", () => {
    const crew = Array.from({ length: 9 }, (_, i) => ({ agent: { id: `${i}`, name: `Agent ${i}` }, status: i === 8 ? ("failed" as const) : ("running" as const) }));
    render(<AgentObservabilityStack signals={[signal("a", { status: "waiting", value: "2", view: { type: "crew", agents: crew } })]} />);
    expect(within(tab(/Signal a/)).getByRole("img", { name: "Needs you" })).toBeTruthy();
    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getByText("Agent 8")).toBeTruthy();
    expect(panel.getByText("Failed")).toBeTruthy();
    expect(panel.getByText("5 more agents")).toBeTruthy();
  });

  it("marks limits by word, not only by color", () => {
    render(<AgentObservabilityStack signals={[signal("a", { view: { type: "limits", limits: [{ id: "1", label: "Emails", used: 200, limit: 200 }, { id: "2", label: "Searches", used: 95, limit: 100 }, { id: "3", label: "Files", used: 5, limit: 100 }] } })]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Emails200 of 200, used up", "Searches95 of 100, almost used up", "Files5 of 100"]);
  });

  it("says what will be here while there is nothing", () => {
    render(<AgentObservabilityStack signals={[]} />);
    expect(screen.getByText(/Nothing to report yet/)).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});
