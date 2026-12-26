// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentCrew, crewOrder, handoffRoute, type CrewAgent } from "./agent-crew";

const crew: CrewAgent[] = [
  { id: "lead", name: "Lead", status: "running", context: 0.2 },
  { id: "scout", name: "Scout", parentId: "lead", status: "done", context: 0.79 },
  { id: "coder", name: "Coder", parentId: "lead", status: "running", activity: "Editing cart.ts", context: 0.8, contextLimit: 200_000, task: "Round once", start: 1_000, cost: 0.08, tools: ["edit_file"] },
  { id: "tester", name: "Tester", parentId: "coder", status: "waiting", context: 0.95 },
];
const item = (name: string) => screen.getAllByRole("treeitem").find((el) => el.querySelector(".ds-node__name")!.textContent === name)!;

describe("handoffRoute", () => {
  it("goes through the closest agent above both", () => {
    expect(handoffRoute(crew, "scout", "tester")).toEqual(["scout", "lead", "coder", "tester"]);
    expect(handoffRoute(crew, "tester", "scout")).toEqual(["tester", "coder", "lead", "scout"]);
    expect(handoffRoute(crew, "coder", "tester")).toEqual(["coder", "tester"]);
    expect(handoffRoute(crew, "tester", "lead")).toEqual(["tester", "coder", "lead"]);
  });
  it("has no way between strangers, to oneself, or out of a loop", () => {
    expect(handoffRoute(crew, "scout", "nobody")).toEqual([]);
    expect(handoffRoute(crew, "scout", "scout")).toEqual([]);
    expect(handoffRoute([{ id: "a", name: "A", parentId: "b" }, { id: "b", name: "B", parentId: "a" }, { id: "c", name: "C" }], "a", "c")).toEqual([]);
  });
});

it("reads the crew branch by branch, without loops, and keeps agents whose parent is unknown", () => {
  expect(crewOrder([crew[3], crew[0], crew[1], crew[2]]).map((n) => [n.agent.id, n.depth])).toEqual([["lead", 0], ["scout", 1], ["coder", 1], ["tester", 2]]);
  expect(crewOrder([{ id: "a", name: "A", parentId: "b" }, { id: "b", name: "B", parentId: "a" }, { id: "c", name: "C", parentId: "gone" }]).map((n) => n.agent.id)).toEqual(["c"]);
});

describe("AgentCrew", () => {
  it("changes the context bar at 80% and 95% and says the number", () => {
    render(<AgentCrew agents={[...crew, { id: "odd", name: "Odd", status: "queued", context: NaN }]} />);
    const level = (name: string) => item(name).querySelector(".ds-crew__bar")!.getAttribute("data-level");
    expect(["Lead", "Scout", "Coder", "Tester", "Odd"].map(level)).toEqual([null, null, "high", "full", null]);
    expect(item("Coder").textContent).toContain("Context80%");
    expect(item("Tester").textContent).toContain("Context95%");
    expect(item("Odd").textContent).toContain("Context–");
  });

  it("is one tab stop, walks like a tree, and opens the details next to the card", () => {
    const onOpenChange = vi.fn();
    render(<AgentCrew agents={crew} now={62_000} onOpenChange={onOpenChange} renderDetails={(a) => <button type="button">Pause {a.name}</button>} />);
    expect(screen.getAllByRole("treeitem").map((el) => el.tabIndex)).toEqual([0, -1, -1, -1]);
    item("Lead").focus();
    fireEvent.keyDown(item("Lead"), { key: "End" });
    expect(document.activeElement).toBe(item("Tester"));
    fireEvent.keyDown(item("Tester"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(item("Coder"));
    expect(item("Coder").tabIndex).toBe(0);
    fireEvent.keyDown(item("Coder"), { key: "Enter" });
    const box = screen.getByRole("dialog", { name: "Coder" });
    expect(box.textContent).toContain("160K of 200K tokens");
    expect(box.textContent).toContain("1m 01s");
    expect(within(box).getByRole("button", { name: "Pause Coder" })).toBeTruthy();
    expect(box.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(item("Coder"));
    expect(onOpenChange.mock.calls).toEqual([["coder"], [null]]);
  });

  it("can be controlled", () => {
    const onOpenChange = vi.fn();
    render(<AgentCrew agents={crew} open="scout" onOpenChange={onOpenChange} />);
    fireEvent.click(item("Scout"));
    expect(onOpenChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole("dialog", { name: "Scout" })).toBeTruthy();
  });

  it("says who handed over to whom, also without the light", () => {
    vi.useFakeTimers();
    const one = [{ id: "1", from: "lead", to: "scout", at: 0 }];
    const { rerender, container } = render(<AgentCrew agents={crew} handoffs={one} />);
    rerender(<AgentCrew agents={crew} handoffs={[...one, { id: "2", from: "scout", to: "tester", at: 1, task: "The order that fails" }]} />);
    expect(screen.getByText("Scout handed over to Tester: The order that fails")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1_000));
    expect([...container.querySelectorAll("[role=status]")].map((s) => s.textContent)).toContain("Scout handed over to Tester");
    vi.useRealTimers();
  });

  it("cuts a large crew after its parents and says when someone hidden needs you", () => {
    render(<AgentCrew agents={[...crew.slice(0, 1), ...Array.from({ length: 8 }, (_, i): CrewAgent => ({ id: `${i}`, name: `Region ${i}`, parentId: "lead", status: i === 7 ? "waiting" : "running" }))]} limit={3} />);
    expect(screen.getAllByRole("treeitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "6 more, 1 needs you" }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(9);
  });

  it("shows one agent, none, and none yet", () => {
    const { rerender, container } = render(<AgentCrew agents={crew.slice(0, 1)} />);
    expect(screen.getByText("1 agent, 1 running")).toBeTruthy();
    rerender(<AgentCrew agents={[]} />);
    expect(screen.getByText(/No agents yet/)).toBeTruthy();
    rerender(<AgentCrew agents={[]} loading />);
    expect(container.querySelectorAll(".ds-node")).toHaveLength(4);
    expect(screen.queryByRole("tree")).toBeNull();
  });
});

describe("in a wide place", () => {
  let width = 760;
  beforeEach(() => {
    width = 760;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  });
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("sends a new handoff along one unbroken line through the lead, and none for what was there before", () => {
    const old = [{ id: "1", from: "lead", to: "scout", at: 0 }];
    const { container, rerender } = render(<AgentCrew agents={crew} handoffs={old} />);
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(3);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<AgentCrew agents={crew} handoffs={[...old, { id: "2", from: "scout", to: "tester", at: 1 }]} />);
    const d = container.querySelector(".ds-wire-light")!.getAttribute("d")!;
    expect(d.match(/M/g)).toHaveLength(1);
    // Up from Scout, over the level gap at y 98, down behind Coder to the top of Tester
    expect(d).toMatch(/^M106 116V.*L220 80V.*V116L.*V232$/);
  });

  it("becomes a list when the tree is wider than its place", () => {
    const { container, unmount } = render(<AgentCrew agents={crew} />);
    expect(container.querySelector("[data-wide]")).toBeTruthy();
    unmount();
    width = 600;
    const four = [...crew, { id: "w", name: "Writer", parentId: "lead", status: "queued" as const }];
    const { container: narrow } = render(<AgentCrew agents={four} />);
    expect(narrow.querySelector("[data-wide]")).toBeNull();
    expect(narrow.querySelector(".ds-wire")).toBeNull();
  });
});
