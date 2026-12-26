// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/kernel";
import { findRisks, layoutThreat, ThreatModel, type ThreatBoundary, type ThreatFlow, type ThreatModelProps, type ThreatNode } from "./threat-model";

const nodes: ThreatNode[] = [
  { id: "you", name: "Customer", kind: "person", col: 0, row: 0 },
  { id: "agent", name: "Agent", kind: "agent", col: 1, row: 0 },
  { id: "db", name: "Orders", kind: "store", col: 1, row: 1 },
  { id: "llm", name: "Model", kind: "service", col: 2, row: 0 },
];
const boundaries: ThreatBoundary[] = [{ id: "cloud", label: "Your cloud", nodes: ["agent", "db"] }];
const flow = (id: string, from: string, to: string, extra: Partial<ThreatFlow> = {}): ThreatFlow => ({ id, from, to, label: `Flow ${id}`, data: "personal", encrypted: true, ...extra });
const flows = [flow("in", "you", "agent"), flow("inside", "agent", "db"), flow("out", "agent", "llm", { fix: "Use placeholders." })];
const base: ThreatModelProps = { nodes, boundaries, flows, now: 0 };
const risks = (f: ThreatFlow, b = boundaries) => findRisks([f], b).map((r) => [r.level, r.title]);

describe("findings", () => {
  it("follow from what is carried, whether it is redacted, and the boundary it leaves", () => {
    expect(findRisks(flows, boundaries).map((r) => [r.flow.id, r.level, r.title, r.fix])).toEqual([["out", "high", "Personal data leaves Your cloud unredacted", "Use placeholders."]]);
    // Each of the three changed alone makes it go away
    expect(risks({ ...flows[2], redacted: true })).toEqual([]);
    expect(risks({ ...flows[2], data: "internal" })).toEqual([]);
    expect(risks(flows[2], [{ ...boundaries[0], nodes: ["agent", "db", "llm"] }])).toEqual([]);
  });
  it("counts secrets as well, and what leaves unencrypted", () => {
    expect(risks({ ...flows[2], data: "secret" })).toEqual([["high", "A secret leaves Your cloud unredacted"]]);
    expect(risks({ ...flows[2], data: "internal", encrypted: false })).toEqual([["medium", "Internal data leaves Your cloud unencrypted"]]);
    expect(risks({ ...flows[2], data: "public", encrypted: false })).toEqual([]);
    expect(risks({ ...flows[2], data: "internal", encrypted: undefined })).toEqual([]);
    expect(risks({ ...flows[2], encrypted: false })[0][1]).toBe("Personal data leaves Your cloud unredacted and unencrypted");
  });
  it("names every boundary that is left, also one inside another, and puts high first", () => {
    const zones = [...boundaries, { id: "zone", label: "Payments", nodes: ["agent"] }];
    expect(risks(flows[2], zones)[0][1]).toBe("Personal data leaves Your cloud and Payments unredacted");
    expect(risks(flows[1], zones)[0][1]).toBe("Personal data leaves Payments unredacted");
    expect(findRisks([flow("m", "agent", "llm", { data: "internal", encrypted: false }), flows[2]], boundaries).map((r) => r.level)).toEqual(["high", "medium"]);
  });
});

describe("places", () => {
  const over = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const grid = Array.from({ length: 8 }, (_, i): ThreatNode => ({ id: `n${i}`, name: "", kind: "service", col: i % 4, row: Math.floor(i / 4) }));
  const mesh = [[0, 1], [1, 0], [0, 5], [4, 1], [1, 2], [1, 6], [5, 2], [2, 3], [0, 3], [7, 4], [6, 7]].map(([a, b], i) => flow(`${i}`, `n${a}`, `n${b}`));
  it("keeps labels off the cards and off each other, and lines out of the cards", () => {
    for (const width of [760, 1100]) {
      const { cards, wires, words } = layoutThreat({ nodes: grid, boundaries: [], flows: mesh, width });
      const size = { width: words ? 82 : 28, height: 20 };
      const labels = [...wires.values()].map((w) => ({ x: w.at.x - size.width / 2, y: w.at.y - size.height / 2, ...size }));
      expect(labels.length).toBe(mesh.length);
      labels.forEach((l, i) => {
        [...cards.values()].forEach((c) => expect(over(l, c)).toBe(false));
        labels.slice(i + 1).forEach((o) => expect(over(l, o)).toBe(false));
      });
      for (const f of mesh) for (const [id, c] of cards) if (id !== f.from && id !== f.to) for (const p of wires.get(f.id)!.points) expect(over({ ...p, width: 0, height: 0 }, c)).toBe(false);
    }
  });
  it("puts a boundary around its cards and the one inside it, and nothing else", () => {
    const { cards, areas } = layoutThreat({ nodes, boundaries: [{ id: "zone", label: "", nodes: ["db"] }, ...boundaries], flows, width: 760 });
    const [outer, inner] = areas;
    expect([outer.id, inner.id]).toEqual(["cloud", "zone"]);
    const holds = (a: Box, b: Box) => a.x < b.x && a.y < b.y && a.x + a.width > b.x + b.width && a.y + a.height > b.y + b.height;
    expect([holds(outer, inner), holds(outer, cards.get("agent")!), holds(inner, cards.get("db")!)]).toEqual([true, true, true]);
    expect([over(outer, cards.get("you")!), over(outer, cards.get("llm")!), over(inner, cards.get("agent")!)]).toEqual([false, false, false]);
  });
  it("has nothing to place without nodes, and leaves out what isn't there", () => {
    expect(layoutThreat({ nodes: [], boundaries, flows, width: 700 }).height).toBe(0);
    expect(layoutThreat({ nodes, boundaries: [{ id: "x", label: "", nodes: ["gone"] }], flows: [flow("x", "agent", "gone")], width: 700 })).toMatchObject({ areas: [] });
  });
});

it("lists the findings with their fix, and takes them away when the data changes", () => {
  const { rerender } = render(<ThreatModel {...base} />);
  expect(screen.getByText("3 flows, 1 to fix")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^High ?Personal data leaves Your cloud unredacted/ }).textContent).toContain("Flow out, Agent to Model. Use placeholders.");
  rerender(<ThreatModel {...base} flows={flows.map((f) => ({ ...f, redacted: true }))} />);
  expect(screen.queryByText("Findings")).toBeNull();
  expect(screen.getByText("3 flows, nothing to fix")).toBeTruthy();
});

it("asks what was done before it is marked as fixed, and keeps the words", async () => {
  const onResolve = vi.fn(() => Promise.resolve());
  const { rerender } = render(<ThreatModel {...base} onResolve={onResolve} />);
  const row = () => screen.getByRole("button", { name: /^High/ });
  fireEvent.click(row());
  const details = within(screen.getByRole("dialog", { name: "Flow out" }));
  fireEvent.click(details.getByRole("button", { name: "Mark as fixed" }));
  fireEvent.click(details.getByRole("button", { name: "Mark as fixed" }));
  expect(onResolve).not.toHaveBeenCalled();
  expect(details.getByText("Write a few words, so others can check it.")).toBeTruthy();
  expect(document.activeElement).toBe(details.getByRole("textbox"));
  fireEvent.change(details.getByRole("textbox", { name: "What was done?" }), { target: { value: "  Names are placeholders now " } });
  await act(async () => void fireEvent.click(details.getByRole("button", { name: "Mark as fixed" })));
  expect(onResolve).toHaveBeenCalledExactlyOnceWith("out", "Names are placeholders now");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(row());
  // The data still says otherwise, so it stays, quieter
  rerender(<ThreatModel {...base} onResolve={onResolve} flows={flows.map((f) => (f.id === "out" ? { ...f, fixed: { note: "Names are placeholders now", by: "Ada" } } : f))} />);
  expect(screen.getByText("Marked as fixed by Ada: Names are placeholders now")).toBeTruthy();
  expect(screen.getByText("3 flows, nothing to fix")).toBeTruthy();
});

it("says why it couldn't be saved and keeps the draft", async () => {
  render(<ThreatModel {...base} defaultOpen="out" onResolve={() => Promise.reject(new Error("Not allowed."))} />);
  fireEvent.click(screen.getByRole("button", { name: "Mark as fixed" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Done" } });
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Mark as fixed" })));
  expect(screen.getByRole("alert").textContent).toBe("Not allowed.");
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Done");
});

it("has the same flows as a list, under the names of the boundaries", () => {
  render(<ThreatModel {...base} />);
  expect(within(screen.getByRole("list", { name: "Your cloud" })).getAllByRole("button").map((b) => b.querySelector(".ds-node__name")!.textContent)).toEqual(["Agent", "Orders"]);
  expect(within(screen.getByRole("list", { name: "Flows" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Flow inCustomer to AgentPersonal, encrypted", "Flow insideAgent to OrdersPersonal, encrypted", "Flow outHighAgent to ModelPersonal, encrypted"]);
  expect(screen.queryByRole("button", { name: "Mark as fixed" })).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("says on each line what it carries, and reads out the rest", () => {
    render(<ThreatModel {...base} />);
    expect(screen.getByRole("button", { name: "Flow out, Agent to Model. Personal, encrypted. High: Personal data leaves Your cloud unredacted" }).textContent).toBe("Personal");
  });
  it("puts the lines of what is pointed at on top without moving them in the page", () => {
    render(<ThreatModel {...base} />);
    const wires = () => [...document.querySelectorAll<SVGElement>(".ds-wires > svg")];
    const before = wires();
    expect(before.map((w) => Number(w.style.zIndex))).toEqual([1, 1, 3]);
    fireEvent.pointerEnter(screen.getByRole("button", { name: /^Customer/ }));
    expect(wires()).toEqual(before);
    expect(before.map((w) => Number(w.style.zIndex))).toEqual([5, 1, 3]);
  });
  it("opens a node with its flows, and each of these", () => {
    render(<ThreatModel {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /^Agent/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Agent" })).getByRole("button", { name: /^Flow out/ }));
    expect(screen.getByRole("dialog", { name: "Flow out" }).textContent).toMatch(/LeavesYour cloud.*RedactedNo/);
  });
  it("is one stop for Tab, and arrows go from card to label to card", () => {
    render(<ThreatModel {...base} />);
    expect(document.querySelectorAll('[data-at][tabindex="0"]').length).toBe(1);
    fireEvent.keyDown(screen.getByRole("button", { name: /^Customer/ }), { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("data-at")).toBe("flow in");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("data-at")).toBe("node agent");
  });
});

it("is empty, loads, and says when there is nothing to leave", () => {
  const { rerender } = render(<ThreatModel nodes={[]} flows={[]} />);
  expect(screen.getByText(/^Nothing drawn yet/)).toBeTruthy();
  rerender(<ThreatModel nodes={[]} flows={[]} loading />);
  expect(screen.queryByText(/Nothing/)).toBeNull();
  rerender(<ThreatModel {...base} boundaries={[]} />);
  expect(screen.getByText(/^There are no trust boundaries/)).toBeTruthy();
});
