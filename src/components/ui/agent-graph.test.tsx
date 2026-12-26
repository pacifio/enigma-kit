// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boxStep } from "@/kernel";
import type { Box } from "@/kernel";
import { AgentGraph, graphLinks, layoutGraph, type GraphCall, type GraphNode } from "./agent-graph";

const nodes: GraphNode[] = [
  { id: "lead", kind: "agent", name: "Lead", status: "running", activity: "Reading" },
  { id: "scout", kind: "agent", name: "Scout", status: "running", activity: "Comparing" },
  { id: "writer", kind: "agent", name: "Writer", status: "waiting", activity: "May it send?" },
  { id: "web", kind: "tool", name: "Web", detail: "Reads the public web" },
  { id: "files", kind: "tool", name: "Notes" },
  { id: "you", kind: "person", name: "You" },
];
const links: [string, string][] = [["lead", "scout"], ["lead", "writer"], ["scout", "web"], ["scout", "files"], ["writer", "files"], ["lead", "you"]];
const size = (id: string) => (["lead", "scout", "writer"].includes(id) || id.startsWith("a") ? { width: 196, height: 58 } : { width: 144, height: 40 });
const call = (id: string, from: string, to: string, extra: Partial<GraphCall> = {}): GraphCall => ({ id, from, to, at: 1_000, status: "running", ...extra });
const card = (name: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === name)!;

describe("layoutGraph", () => {
  it("gives the same picture for the same data, whatever order the calls came in", () => {
    const calls = [call("1", "scout", "web"), call("2", "writer", "files"), call("3", "lead", "scout")];
    const one = graphLinks(nodes, calls, links.slice(1));
    const two = graphLinks(nodes, [...calls].reverse(), [...links.slice(1)].reverse());
    expect(two).toEqual(one);
    expect(layoutGraph(nodes, two, { width: 760, size })).toEqual(layoutGraph(nodes, one, { width: 760, size }));
  });

  it("keeps the lead in the middle and no card on another, for few and many", () => {
    for (const [agents, tools] of [[0, 1], [1, 2], [2, 4], [4, 6], [6, 6]]) {
      const some: GraphNode[] = [{ id: "a0", kind: "agent", name: "" }, ...Array.from({ length: agents }, (_, i): GraphNode => ({ id: `a${i + 1}`, kind: "agent", name: "" })), ...Array.from({ length: tools }, (_, i): GraphNode => ({ id: `t${i}`, kind: "tool", name: "" }))];
      const pairs: [string, string][] = [...some.slice(1, agents + 1).map((a): [string, string] => ["a0", a.id]), ...Array.from({ length: tools }, (_, i): [string, string] => [`a${agents ? (i % agents) + 1 : 0}`, `t${i}`])];
      const place = layoutGraph(some, pairs, { width: 760, size });
      expect(place, `${agents} agents, ${tools} tools`).not.toBeNull();
      const lead = place!.at.get("a0")!;
      expect(lead.x + lead.width / 2).toBeCloseTo(place!.width / 2);
      expect(place!.width).toBeLessThanOrEqual(760);
      const all = [...place!.at.values()];
      const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(apart(a, b)).toBe(true)));
    }
  });

  it("puts a tool next to the agent that calls it", () => {
    const { at } = layoutGraph(nodes, links, { width: 760, size })!;
    const far = (a: string, b: string) => Math.hypot(at.get(a)!.x - at.get(b)!.x, at.get(a)!.y - at.get(b)!.y);
    expect(far("web", "scout")).toBeLessThan(far("web", "writer"));
    expect(far("web", "scout")).toBeLessThan(120);
  });

  it("gives up when there are too many or too little room", () => {
    expect(layoutGraph(Array.from({ length: 9 }, (_, i): GraphNode => ({ id: `a${i}`, kind: "agent", name: "" })), [], { width: 760, size })).toBeNull();
    expect(layoutGraph(nodes, links, { width: 420, size })).toBeNull();
  });
});

it("steps to the nearest card in a direction", () => {
  const box = (x: number, y: number): Box => ({ x, y, width: 100, height: 40 });
  const boxes = new Map([["a", box(0, 0)], ["b", box(200, 10)], ["c", box(0, 100)], ["d", box(200, 200)]]);
  expect(["ArrowRight", "ArrowDown", "ArrowUp", "ArrowLeft", "End"].map((k) => boxStep(k, "a", ["a", "b", "c", "d"], boxes))).toEqual(["b", "c", undefined, undefined, "d"]);
});

describe("as a list", () => {
  it("says the same: who, their state, their tools, and who shares one", () => {
    render(<AgentGraph nodes={nodes} links={links} />);
    const all = screen.getAllByRole("button").map((b) => b.textContent);
    expect(all).toHaveLength(6);
    expect(card("Scout").textContent).toContain("Running");
    expect(card("Writer").textContent).toContain("Needs you");
    expect(card("Web").textContent).toContain("Reads the public web");
    expect(card("Web").textContent).toContain("used by Scout");
    expect(card("Notes").textContent).toContain("Used by Scout, Writer");
    // Lead, You under it, then each agent with its tools
    expect(screen.getAllByRole("button").map((b) => b.dataset.node)).toEqual(["lead", "you", "scout", "web", "files", "writer"]);
    expect(card("Web").closest("li")!.style.marginInlineStart).toBe("36px");
  });

  it("is one tab stop, opens the details with the last calls, and gives the focus back", () => {
    const onOpenChange = vi.fn();
    render(<AgentGraph nodes={nodes} links={links} calls={[call("1", "scout", "web", { end: 1_820, status: "done", label: "pricing pages" }), call("2", "lead", "scout", { at: 5_000 })]} now={9_000} onOpenChange={onOpenChange} />);
    expect(screen.getAllByRole("button").filter((b) => b.tabIndex === 0)).toHaveLength(1);
    card("Lead").focus();
    fireEvent.keyDown(card("Lead"), { key: "ArrowDown" });
    fireEvent.keyDown(card("You"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(card("Scout"));
    fireEvent.click(card("Scout"));
    const box = screen.getByRole("dialog", { name: "Scout" });
    expect(box.textContent).toContain("From Lead4s");
    expect(box.textContent).toContain("Webpricing pages820ms");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onOpenChange.mock.calls).toEqual([["scout"], [null]]);
  });

  it("can be controlled", () => {
    const { rerender } = render(<AgentGraph nodes={nodes} links={links} open="web" />);
    fireEvent.click(card("Web"));
    expect(screen.getByRole("dialog", { name: "Web" })).toBeTruthy();
    rerender(<AgentGraph nodes={nodes} links={links} open={null} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("cuts a long list, but never whoever needs you", () => {
    const many: GraphNode[] = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, kind: "agent", name: `Agent ${i}`, status: i === 10 ? "waiting" : "running" }));
    render(<AgentGraph nodes={many} limit={3} />);
    expect(card("Agent 10")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "8 more" }));
    expect(screen.getAllByRole("button")).toHaveLength(12);
  });

  it("shows none, and none yet", () => {
    const { rerender, container } = render(<AgentGraph nodes={[]} />);
    expect(screen.getByText(/No agents yet/)).toBeTruthy();
    rerender(<AgentGraph nodes={[]} loading />);
    expect(container.querySelectorAll(".ds-node")).toHaveLength(8);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("as a graph", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const lights = (c: HTMLElement) => c.querySelectorAll(".ds-wire-light");

  it("sends one light per call and one for its answer, at most one per wire", () => {
    const old = [call("1", "scout", "web")];
    const { container, rerender } = render(<AgentGraph nodes={nodes} links={links} calls={old} />);
    expect(container.querySelector("[data-wide]")).toBeTruthy();
    expect(lights(container)).toHaveLength(0);
    rerender(<AgentGraph nodes={nodes} links={links} calls={[{ ...old[0], status: "done", end: 2_000 }]} />);
    expect(lights(container)).toHaveLength(1);
    // Four at once on one wire: only the newest shows
    rerender(<AgentGraph nodes={nodes} links={links} calls={[{ ...old[0], status: "done", end: 2_000 }, ...["2", "3", "4", "5"].map((id) => call(id, "scout", "web"))]} />);
    expect(lights(container)).toHaveLength(1);
  });

  it("runs the answer back on the same line", () => {
    const { container, rerender } = render(<AgentGraph nodes={nodes} links={links} calls={[]} />);
    const ends = () => [...lights(container)].at(-1)!.getAttribute("d")!.split(/[MC ]+/).filter(Boolean).map(Number);
    rerender(<AgentGraph nodes={nodes} links={links} calls={[call("1", "writer", "files")]} />);
    const there = ends();
    rerender(<AgentGraph nodes={nodes} links={links} calls={[call("1", "writer", "files", { status: "done", end: 2_000 })]} />);
    const back = ends();
    expect([6, 7, 4, 5, 2, 3, 0, 1].map((i) => back[i])).toEqual(there);
  });

  it("doesn't move a card when a call comes on a known wire", () => {
    const { container, rerender } = render(<AgentGraph nodes={nodes} links={links} calls={[]} />);
    const places = () => [...container.querySelectorAll<HTMLElement>("li")].map((l) => l.style.cssText);
    const before = places();
    rerender(<AgentGraph nodes={nodes} links={links} calls={[call("9", "scout", "web")]} />);
    expect(places()).toEqual(before);
  });

  it("brings up the wires of the card under the pointer", () => {
    const { container } = render(<AgentGraph nodes={nodes} links={links} />);
    fireEvent.pointerEnter(card("Scout"));
    expect([...container.querySelectorAll(".ds-node[data-near]")].map((e) => e.getAttribute("data-node"))).toEqual(["lead", "web", "files"]);
    expect([...container.querySelectorAll<SVGGElement>(".ds-wire")].filter((w) => w.style.opacity === "0.45")).toHaveLength(3);
  });
});

it("announces who needs you", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AgentGraph nodes={nodes.slice(0, 2)} />);
  rerender(<AgentGraph nodes={nodes} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("3 agents, 2 tools, 2 running, 1 needs you");
  vi.useRealTimers();
});
