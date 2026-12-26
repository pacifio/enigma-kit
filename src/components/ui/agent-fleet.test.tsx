// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatCost, type Agent, type Run, type RunStatus, type Span } from "@/kernel";
import { AgentFleet, branchCounts } from "./agent-fleet";
import { buildAgentTree } from "./agent-tree";

const line = (id: string, parentId: string | undefined, status: RunStatus, cost: number): { agent: Agent; spans: Span[] } => ({
  agent: { id, name: id, parentId },
  spans: [{ id: `${id}-job`, agentId: id, kind: "agent", name: `Job of ${id}`, status: status === "waiting" ? "running" : status, start: 1_000, end: status === "done" ? 5_000 : undefined }, { id: `${id}-1`, agentId: id, kind: "llm", name: `Step of ${id}`, status, start: 1_000, end: status === "done" ? 5_000 : undefined, cost }],
});
const all = [line("Launch", undefined, "running", 0.5), line("Copy", "Launch", "waiting", 0.25), line("Facts", "Copy", "failed", 0.125), line("Price", "Launch", "running", 0.2), line("Support", undefined, "done", 1), line("Sorter", "Support", "done", 0.11), line("Watcher", undefined, "running", 0.3)];
const run: Pick<Run, "agents" | "spans" | "startedAt"> = { agents: all.map((a) => a.agent), spans: all.flatMap((a) => a.spans), startedAt: 0 };
const main = (name: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === name)!;
const openTrees = () => screen.queryAllByRole("tree").filter((t) => !t.closest("[inert]"));

const pages = [["narrow", 0], ["wide", 760]] as const;
describe.each(pages)("AgentFleet, %s", (_, width) => {
  beforeEach(() => void Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("has one tree open at a time, the first one to begin with, and Escape folds it", () => {
    const onOpenChange = vi.fn();
    render(<AgentFleet run={run} now={9_000} onOpenChange={onOpenChange} />);
    expect(openTrees().map((t) => t.getAttribute("aria-label"))).toEqual(["Sub-agents of Launch"]);
    fireEvent.click(main("Support"));
    expect(openTrees().map((t) => t.getAttribute("aria-label"))).toEqual(["Sub-agents of Support"]);
    expect([main("Launch"), main("Support"), main("Watcher")].map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "true", null]);
    const sorter = within(openTrees()[0]).getByRole("treeitem");
    sorter.focus();
    fireEvent.keyDown(sorter, { key: "Escape" });
    expect(openTrees()).toHaveLength(0);
    expect(document.activeElement).toBe(main("Support"));
    expect(onOpenChange.mock.calls).toEqual([["Support"], [null]]);
  });

  it("shows costs that add up: a branch is its agent plus the cards in its tree", () => {
    render(<AgentFleet run={run} now={9_000} />);
    const cards = within(openTrees()[0]).getAllByRole("treeitem").map((c) => Number(c.querySelector(".ds-node__meta")!.textContent!.split("$")[1]));
    expect(cards).toEqual([0.25, 0.13, 0.2]);
    expect(main("Launch").querySelector(".ds-fleet__cost")!.textContent).toBe(formatCost(0.5 + 0.25 + 0.125 + 0.2));
    expect(screen.getByRole("heading").parentElement!.textContent).toContain(formatCost(1.075 + 1.11 + 0.3));
  });

  it("walks with the arrows between agents, into the tree and back", () => {
    render(<AgentFleet run={run} now={9_000} defaultOpen={null} />);
    expect(openTrees()).toHaveLength(0);
    main("Launch").focus();
    fireEvent.keyDown(main("Launch"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(main("Support"));
    fireEvent.keyDown(main("Support"), { key: "Home" });
    fireEvent.keyDown(main("Launch"), { key: "ArrowRight" });
    fireEvent.keyDown(main("Launch"), { key: "ArrowRight" });
    const items = within(openTrees()[0]).getAllByRole("treeitem");
    expect(items.map((i) => [i.tabIndex, i.getAttribute("aria-level")])).toEqual([[0, "1"], [-1, "2"], [-1, "1"]]);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: "ArrowLeft" });
    fireEvent.keyDown(items[0], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(main("Launch"));
  });

  it("opens a sub-agent's steps, and its extra button is its own", () => {
    const onSelect = vi.fn();
    const approve = vi.fn();
    render(<AgentFleet run={run} now={9_000} onSelect={onSelect} renderExtra={(a, s) => s === "waiting" && <button type="button" onClick={() => approve(a.id)}>Approve</button>} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approve).toHaveBeenCalledWith("Copy");
    expect(onSelect).not.toHaveBeenCalled();
    const price = within(openTrees()[0]).getAllByRole("treeitem")[2];
    price.focus();
    fireEvent.keyDown(price, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("Price");
    expect(screen.getByRole("dialog", { name: "Price" }).textContent).toContain("Step of Price8s");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    // Escape closed the steps, not the tree around them
    expect(openTrees()).toHaveLength(1);
  });
});

it("says about a branch what is urgent first, the agent itself included", () => {
  const [launch, support] = buildAgentTree(run.agents, run.spans);
  expect(branchCounts(launch)).toEqual([{ status: "waiting", count: 1 }, { status: "failed", count: 1 }, { status: "running", count: 2 }]);
  expect(branchCounts(support)).toEqual([]);
  render(<AgentFleet run={run} now={9_000} />);
  expect(screen.getByText("1 needs you")).toBeTruthy();
  expect(main("Support").textContent).toContain("Done");
});

it("can be controlled", () => {
  const onOpenChange = vi.fn();
  render(<AgentFleet run={run} now={0} open={null} onOpenChange={onOpenChange} />);
  fireEvent.click(main("Launch"));
  expect(onOpenChange).toHaveBeenCalledWith("Launch");
  expect(openTrees()).toHaveLength(0);
});

it("cuts a long narrow list after the open one and says who waits behind the button", () => {
  const many = Array.from({ length: 14 }, (_, i) => line(`Agent ${i}`, undefined, i === 13 ? "waiting" : "running", 0));
  render(<AgentFleet run={{ agents: many.map((a) => a.agent), spans: many.flatMap((a) => a.spans), startedAt: 0 }} now={0} defaultOpen="Agent 9" />);
  expect(main("Agent 9")).toBeTruthy();
  expect(main("Agent 10")).toBeUndefined();
  fireEvent.click(screen.getByRole("button", { name: "4 more, 1 needs you" }));
  expect(main("Agent 13")).toBeTruthy();
});

it("stays calm with nothing in it", () => {
  const { rerender, container } = render(<AgentFleet run={{ agents: [], spans: [], startedAt: 0 }} />);
  expect(screen.getByText(/No agents yet/)).toBeTruthy();
  rerender(<AgentFleet run={{ agents: [], spans: [], startedAt: 0 }} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(3);
});
