// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentOverlapMap, placeOverlaps, pushApart, sortConflicts, type AgentOverlapMapProps, type OverlapConflict } from "./agent-overlap-map";

const people = ["Ada Lind", "Ben Okafor", "🦊 Chi Nguyen", "Dana Roth"].map((name, i) => ({ id: `p${i}`, name, note: `Part ${i}` }));
const conflict = (id: string, severity: OverlapConflict["severity"], ...who: number[]): OverlapConflict => ({ id, label: `Label ${id}`, title: `Title ${id}`, severity, sides: who.map((p) => ({ personId: `p${p}`, agentName: "Builder" })) });
const base: AgentOverlapMapProps = { people, conflicts: [conflict("a", "low", 0, 1), conflict("b", "high", 1, 2), conflict("c", "medium", 0, 1)] };
const crowd = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}` }));
const fifteen = Array.from({ length: 15 }, (_, i) => conflict(`x${i}`, (["low", "high", "medium"] as const)[i % 3], (i * 7) % 20, (i * 3 + 5) % 20));
const node = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;

describe("placing", () => {
  it("sorts the worst first, and leaves out who nobody knows", () => {
    expect(sortConflicts(people, base.conflicts).map((c) => c.id)).toEqual(["b", "c", "a"]);
    const odd = sortConflicts(people, [{ ...conflict("x", "high", 9), id: "gone" }, conflict("twice", "low", 0, 0, 9)]);
    expect(odd.map((c) => [c.id, c.agents.length])).toEqual([["twice", 1]]);
  });
  it("pushes apart as little as possible", () => {
    expect(pushApart([], 10)).toEqual([]);
    expect(pushApart([0, 50], 10)).toEqual([0, 50]);
    expect(pushApart([20, 20], 10)).toEqual([15, 25]);
    expect(pushApart([0, 0, 0, 100], 10)).toEqual([-10, 0, 10, 100]);
  });
  it("puts two that collide across from each other, their badge between them", () => {
    const { left, right, badges } = placeOverlaps(sortConflicts(people, [base.conflicts[1]]));
    expect([left.length, right.length]).toEqual([1, 1]);
    expect(badges[0].y).toBe(left[0].y);
    expect(right[0].y).toBe(left[0].y);
  });
  it("keeps fifteen badges and twenty agents apart and inside", () => {
    const { left, right, badges, height } = placeOverlaps(sortConflicts(crowd, fifteen));
    for (const [list, size, gap] of [[left, 44, 8], [right, 44, 8], [badges, 28, 8]] as const) {
      const ys = list.map((e) => e.y);
      ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(size + gap - 0.01));
      expect(ys[0] - size / 2).toBeGreaterThanOrEqual(0);
      expect(ys[ys.length - 1] + size / 2).toBeLessThanOrEqual(height + 0.01);
    }
    expect(badges.length).toBe(15);
  });
  it("has nothing to place without conflicts", () => expect(placeOverlaps([])).toEqual({ left: [], right: [], badges: [], height: 0 }));
});

it("lists them in a narrow place, the severity written on each", () => {
  render(<AgentOverlapMap {...base} />);
  const rows = within(screen.getByRole("list", { name: "Overlaps" })).getAllByRole("button");
  expect(rows.map((r) => r.textContent)).toEqual(["Label bHighBen’s Builder and Chi’s Builder", "Label cMediumAda’s Builder and Ben’s Builder", "Label aLowAda’s Builder and Ben’s Builder"]);
  expect(screen.getByText("No overlaps: Dana Roth")).toBeTruthy();
});

it("cuts a long list, says what it leaves out, and calls nobody free who isn't", () => {
  render(<AgentOverlapMap people={people} conflicts={[...base.conflicts, conflict("d", "high", 0, 3), conflict("e", "low", 2, 3)]} limit={1} />);
  expect(screen.getAllByRole("button").length).toBe(2);
  expect(screen.queryByText(/^No overlaps/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "4 more, 1 high" }));
  expect(within(screen.getByRole("list", { name: "Overlaps" })).getAllByRole("button").length).toBe(5);
});

it("has no conflicts, nobody, and loads", () => {
  const { rerender } = render(<AgentOverlapMap people={people} conflicts={[]} />);
  expect(screen.getByText(/No overlaps right now/)).toBeTruthy();
  rerender(<AgentOverlapMap people={[]} conflicts={[]} />);
  expect(screen.getByText(/Nobody is here yet/)).toBeTruthy();
  rerender(<AgentOverlapMap people={[]} conflicts={[]} loading />);
  expect(screen.queryByText(/yet|right now/)).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("writes the severity on the badge", () => {
    render(<AgentOverlapMap {...base} />);
    expect(["conflict a", "conflict b", "conflict c"].map((id) => node(id).textContent)).toEqual(["LowLabel a", "HighLabel b", "MediumLabel c"]);
    expect(node("conflict b").getAttribute("aria-label")).toBe("High: Label b. Title b");
  });

  it("brings up what is pointed at among fifteen, and nothing else", () => {
    const onHighlight = vi.fn();
    render(<AgentOverlapMap people={crowd} conflicts={fifteen} onHighlight={onHighlight} />);
    const up = () => [...document.querySelectorAll<HTMLElement>("[data-node]:not([data-far])")].map((n) => n.dataset.node).sort();
    const everything = up().length;
    fireEvent.pointerEnter(node("conflict x1"));
    expect(up()).toEqual(["agent p7 Builder", "agent p8 Builder", "conflict x1"]);
    expect(onHighlight).toHaveBeenLastCalledWith("x1");
    fireEvent.pointerLeave(node("conflict x1"));
    expect(onHighlight).toHaveBeenLastCalledWith(null);
    expect(up().length).toBe(everything);
  });

  it("follows a highlight from outside", () => {
    render(<AgentOverlapMap {...base} highlighted="b" />);
    expect(node("conflict a").dataset.far).toBe("");
    expect(node("conflict b").dataset.far).toBeUndefined();
  });

  it("opens a conflict with its sentence and sides, and an agent with all of its overlaps", () => {
    const onOpenChange = vi.fn();
    render(<AgentOverlapMap {...base} onOpenChange={onOpenChange} />);
    fireEvent.click(node("conflict b"));
    expect(onOpenChange).toHaveBeenLastCalledWith("b");
    expect(screen.getByRole("dialog", { name: "Label b" }).textContent).toMatch(/High Title b.*Ben’s Builder.*Part 1/);
    fireEvent.click(screen.getByRole("button", { name: "Ben Okafor’s Builder, 3 overlaps" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(null);
    const list = screen.getByRole("dialog", { name: "Ben Okafor’s Builder" });
    expect(within(list).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["HighTitle b", "MediumTitle c", "LowTitle a"]);
  });

  it("is one stop for Tab", () => {
    render(<AgentOverlapMap people={crowd} conflicts={fifteen} />);
    expect(document.querySelectorAll('[data-node][tabindex="0"]').length).toBe(1);
  });
});
