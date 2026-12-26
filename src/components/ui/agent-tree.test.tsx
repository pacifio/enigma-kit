// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { agents, sampleRun } from "@/gallery/sample-run";
import { AgentTree, buildAgentTree } from "./agent-tree";

const run = sampleRun(66_000);
const item = (name: string) => screen.getAllByRole("treeitem").find((el) => el.querySelector("strong")!.textContent === name)!;

describe("AgentTree", () => {
  it("adds up branches from own costs only", () => {
    const [lead] = buildAgentTree(run.agents, run.spans);
    const all = run.spans.reduce((s, x) => s + (x.cost ?? 0), 0);
    expect(lead.branch).toBeCloseTo(all, 10);
    expect(lead.own).toBeLessThan(lead.branch);
    const coder = lead.kids.find((k) => k.agent.id === "coder")!;
    expect(coder.branch).toBeCloseTo(coder.own + coder.kids[0].own, 10);
  });

  it("shows what an agent does now when it was started more than once", () => {
    const job = (id: string, start: number, status: "done" | "failed" | "running") => ({ id, agentId: "a", kind: "agent" as const, name: id, status, start, end: status === "running" ? undefined : start + 5 });
    const agents = [{ id: "a", name: "A" }];
    expect(buildAgentTree(agents, [job("first", 0, "failed"), job("second", 10, "done")])[0]).toMatchObject({ task: "second", status: "done" });
    expect(buildAgentTree(agents, [job("outer", 0, "running"), job("inner", 10, "done")])[0]).toMatchObject({ task: "outer", status: "running" });
  });
  it("survives a parent loop and an unknown parent", () => {
    const odd = [{ id: "a", name: "A", parentId: "b" }, { id: "b", name: "B", parentId: "a" }, { id: "c", name: "C", parentId: "gone" }];
    expect(buildAgentTree(odd, []).map((n) => n.agent.id)).toEqual(["c"]);
  });

  it("moves, folds and opens like a tree", () => {
    const onSelect = vi.fn();
    render(<AgentTree run={run} now={66_000} onSelect={onSelect} />);
    expect(screen.getAllByRole("treeitem")).toHaveLength(agents.length);
    expect(screen.getAllByRole("treeitem").filter((el) => el.tabIndex === 0)).toHaveLength(1);
    item("Lead").focus();
    fireEvent.keyDown(item("Lead"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("Scout"));
    fireEvent.keyDown(item("Coder"), { key: "ArrowLeft" });
    expect(item("Coder").getAttribute("aria-expanded")).toBe("false");
    expect(item("Tester")).toBeUndefined();
    fireEvent.keyDown(item("Coder"), { key: "ArrowRight" });
    expect(item("Tester").getAttribute("aria-level")).toBe("3");
    fireEvent.keyDown(item("Tester"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(item("Coder"));
    fireEvent.keyDown(item("Coder"), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("coder");
  });

  it("folding from the button does not select the card", () => {
    const onSelect = vi.fn();
    render(<AgentTree run={run} now={66_000} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide 1 agent under Coder" }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Show 1 agent under Coder" })).toBeTruthy();
  });
});
