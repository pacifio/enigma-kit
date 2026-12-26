// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/kernel";
import { AgentStateMachine, layoutMachine, mergeTransitions, type MachineState, type MachineTransition } from "./agent-state-machine";

const states: MachineState[] = [
  { id: "plan", name: "Planning", visits: 2, time: 6_000 },
  { id: "ask", name: "Waiting for you", kind: "waiting" },
  { id: "tool", name: "Calling a tool", visits: 3, time: 9_000 },
  { id: "check", name: "Checking" },
  { id: "stuck", name: "Gave up", kind: "error" },
  { id: "done", name: "Answered", kind: "final" },
];
const ways: MachineTransition[] = [
  { from: "plan", to: "ask", label: "changes data" }, { from: "plan", to: "tool", label: "only reads", count: 2 }, { from: "ask", to: "tool", label: "approved" }, { from: "ask", to: "plan", label: "declined" },
  { from: "tool", to: "tool", label: "timeout", count: 1, detail: "Slow around noon." }, { from: "tool", to: "check", label: "result", count: 2 }, { from: "tool", to: "stuck", label: "3 timeouts" }, { from: "check", to: "plan", label: "not enough", count: 1 }, { from: "check", to: "done", label: "found it" }, { from: "stuck", to: "plan", label: "restart" },
];
const card = (name: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === name)!;
const runs = (d: string) => {
  const at = [...d.matchAll(/([MLQ])([\d. -]+)/g)].map(([, , n]) => n.trim().split(/\s+/).map(Number).slice(-2));
  return at.slice(1).map((p, i) => [...at[i], ...p] as [number, number, number, number]);
};
const crosses = ([x1, y1, x2, y2]: [number, number, number, number], b: Box) => Math.max(x1, x2) > b.x + 0.5 && Math.min(x1, x2) < b.x + b.width - 0.5 && Math.max(y1, y2) > b.y + 0.5 && Math.min(y1, y2) < b.y + b.height - 0.5;

describe("layoutMachine", () => {
  const links = mergeTransitions(states, ways);
  const made = layoutMachine(states, links, { height: (id) => (id === "stuck" ? 40 : 80), label: { width: 104, height: 20 } });

  it("never runs a loop through a card, also from a card with another beside it", () => {
    expect([...made.around.keys()].sort()).toEqual(["ask plan", "check plan", "plan tool", "stuck plan", "tool tool"]);
    for (const [id, { d }] of made.around) for (const run of runs(d)) for (const [name, box] of made.boxes) expect(crosses(run, box), `${id} through ${name}`).toBe(false);
  });

  it("puts ways back on the right, ways past a level on the left, and everything inside its width", () => {
    const x = (id: string) => made.around.get(id)!.label.x;
    const column = made.boxes.get("tool")!;
    expect(x("check plan")).toBeGreaterThan(column.x + column.width);
    expect(x("plan tool")).toBeLessThan(column.x);
    for (const { label } of made.around.values()) {
      expect(label.x - 52).toBeGreaterThanOrEqual(0);
      expect(label.x + 52).toBeLessThanOrEqual(made.width);
    }
  });

  it("gives every label a place of its own", () => {
    const all = [...made.direct.values(), ...[...made.around.values()].map((r) => r.label)];
    expect(all).toHaveLength(links.length);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 104 || Math.abs(a.y - b.y) >= 20, `${JSON.stringify(a)} on ${JSON.stringify(b)}`).toBe(true)));
  });
});

it("draws transitions between the same two states once, and none to nowhere", () => {
  expect(mergeTransitions(states, [{ from: "plan", to: "tool", label: "reads", count: 2 }, { from: "plan", to: "tool", label: "searches", count: 1, detail: "More" }, { from: "plan", to: "gone", label: "x" }]))
    .toEqual([{ id: "plan tool", from: "plan", to: "tool", count: 3, labels: ["reads", "searches"], details: ["More"] }]);
});

it("marks and announces the current state, and that it needs you", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AgentStateMachine states={states} transitions={ways} current="plan" />);
  expect(card("Planning").getAttribute("aria-current")).toBe("step");
  expect(card("Planning").textContent).toContain("Running");
  rerender(<AgentStateMachine states={states} transitions={ways} current="ask" />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("Needs you: Waiting for you");
  expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
  vi.useRealTimers();
});

it("flags a move it doesn't know, and forgets it with the next good one", () => {
  const { rerender } = render(<AgentStateMachine states={states} transitions={ways} current="plan" />);
  rerender(<AgentStateMachine states={states} transitions={ways} current="done" />);
  expect(screen.getByText("It went from Planning to Answered. There is no such transition.")).toBeTruthy();
  rerender(<AgentStateMachine states={states} transitions={[...ways, { from: "done", to: "plan", label: "next" }]} current="plan" />);
  expect(screen.queryByText(/no such transition/)).toBeNull();
});

it("lists where each state leads when there is no room", () => {
  const { container } = render(<AgentStateMachine states={states} transitions={ways} current="tool" renderDetails={(s) => <p>More about {s.name}</p>} />);
  expect(container.querySelector(".ds-wire")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^1× Again\s*timeout$/ }));
  expect(screen.getByRole("dialog", { name: "timeout" }).textContent).toContain("Calling a tool again, taken onceSlow around noon.");
  fireEvent.click(card("Calling a tool"));
  const text = screen.getByRole("dialog", { name: "Calling a tool" }).textContent!;
  for (const t of ["3 times", "9.0s", "Itself, timeout", "Checking, result", "Gave up, 3 timeouts", "More about Calling a tool"]) expect(text).toContain(t);
});

it("cuts a long list, but not the current state", () => {
  const many = Array.from({ length: 20 }, (_, i): MachineState => ({ id: `${i}`, name: `Step ${i}` }));
  render(<AgentStateMachine states={many} transitions={[]} current="15" limit={4} />);
  expect(screen.getAllByRole("button", { name: /Step/ })).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "15 more" }));
  expect(screen.getAllByRole("button", { name: /Step/ })).toHaveLength(20);
});

it("shows none and none yet", () => {
  const { container, rerender } = render(<AgentStateMachine states={[]} transitions={[]} />);
  expect(screen.getByText(/No states yet/)).toBeTruthy();
  rerender(<AgentStateMachine states={[]} transitions={[]} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(4);
});

describe("in a wide place", () => {
  let width = 760;
  beforeEach(() => {
    width = 760;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  });
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const lights = (c: HTMLElement) => [...c.querySelectorAll(".ds-wire-light")];

  it("sends one light along the way it took, straight or around, and none for an unknown move", () => {
    const { container, rerender } = render(<AgentStateMachine states={states} transitions={ways} current="tool" previous="plan" />);
    expect(lights(container)).toHaveLength(0);
    rerender(<AgentStateMachine states={states} transitions={ways} current="check" previous="plan" />);
    expect(lights(container)).toHaveLength(1);
    rerender(<AgentStateMachine states={states} transitions={ways} current="plan" />);
    expect(lights(container)).toHaveLength(1);
    rerender(<AgentStateMachine states={states} transitions={ways} current="done" />);
    expect(lights(container)).toHaveLength(0);
    // The same state again shows only in its count
    rerender(<AgentStateMachine states={states} transitions={ways.map((w) => (w.label === "timeout" ? { ...w, count: 2 } : w))} current="done" />);
    expect(lights(container)).toHaveLength(1);
  });

  it("writes trigger and count on each wire and opens it", () => {
    render(<AgentStateMachine states={states} transitions={ways} current="tool" />);
    const label = screen.getByRole("button", { name: "only reads: Planning to Calling a tool, 2 times" });
    expect(label.textContent).toBe("only reads2×");
    fireEvent.click(label);
    expect(screen.getByRole("dialog", { name: "only reads" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "approved: Waiting for you to Calling a tool, never" }).textContent).toBe("approved");
  });

  it("falls back to counts alone, then to a list", () => {
    width = 600;
    const { container, unmount } = render(<AgentStateMachine states={states} transitions={ways} />);
    expect(container.querySelector("[data-wide]")).toBeTruthy();
    expect(screen.queryByText("only reads")).toBeNull();
    unmount();
    width = 540;
    const { container: narrow } = render(<AgentStateMachine states={states} transitions={ways} />);
    expect(narrow.querySelector("[data-wide]")).toBeNull();
  });

  it("starts the keyboard at the current state, one stop for states and one for transitions", () => {
    render(<AgentStateMachine states={states} transitions={ways} current="tool" />);
    expect(screen.getAllByRole("button").filter((b) => b.tabIndex === 0).map((b) => b.dataset.node ?? "wire")).toEqual(["tool", "wire"]);
    card("Calling a tool").focus();
    fireEvent.keyDown(card("Calling a tool"), { key: "ArrowUp" });
    expect(document.activeElement).toBe(card("Waiting for you"));
  });
});
