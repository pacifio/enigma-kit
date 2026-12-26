// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentFindings, checkStatus, newestFirst, rowText, type Finding, type FindingAgent } from "./agent-findings";

const agents: FindingAgent[] = [
  { id: "a", name: "Scout", done: 4, total: 10, step: "Reading the rules" },
  { id: "b", name: "Tester", done: 8, total: 8 },
  { id: "c", name: "Coder", status: "failed", error: "Lost access", done: 2, total: 5 },
];
const f = (n: number, agentId = "a", more: Partial<Finding> = {}): Finding => ({ id: `f${n}`, agentId, title: `Finding ${n}`, severity: "note", at: n * 60_000, ...more });
const some = (n: number, agentId?: string) => Array.from({ length: n }, (_, i) => f(i + 1, agentId));
const feed = () => document.querySelector<HTMLElement>(".ds-find__list")!;
const titles = () => [...feed().querySelectorAll(".ds-find__title")].map((e) => e.textContent);
const agentRow = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

describe("helpers", () => {
  it("sorts the newest first, the later report first within one moment", () => {
    expect(newestFirst([f(1), f(3), f(2), f(9, "a", { at: 3 * 60_000 })]).map((x) => x.id)).toEqual(["f9", "f3", "f2", "f1"]);
  });
  it("knows when an agent is done without being told", () => {
    expect(agents.map(checkStatus)).toEqual(["running", "done", "failed"]);
    expect(checkStatus({ id: "x", name: "X" })).toBe("running");
  });
  it("says what an agent found, also when that is nothing", () => {
    expect(rowText(agents[1], 0)).toBe("Found nothing in 8 checks");
    expect(rowText(agents[1], 1)).toBe("1 finding in 8 checks");
    expect(rowText(agents[0], 3)).toBe("Reading the rules");
    expect(rowText(agents[2], 0)).toBe("Lost access");
  });
});

describe("AgentFindings", () => {
  it("grows until its rows are full and then keeps its height", () => {
    const { rerender } = render(<AgentFindings agents={agents} findings={[]} rows={3} now={0} />);
    const heights: string[] = [];
    for (const n of [0, 1, 2, 3, 4, 12, 1]) {
      rerender(<AgentFindings agents={agents} findings={some(n)} rows={3} now={0} />);
      heights.push(feed().style.height);
    }
    expect(heights).toEqual(["52px", "52px", "100px", "148px", "148px", "148px", "148px"]);
  });

  it("shows one agent's findings from its row, without getting smaller, and all again", () => {
    const onSelectedChange = vi.fn();
    render(<AgentFindings agents={agents} findings={[...some(3), f(4, "c")]} now={0} onSelectedChange={onSelectedChange} />);
    const before = feed().style.height;
    fireEvent.click(agentRow("Coder"));
    expect(titles()).toEqual(["Finding 4"]);
    expect(agentRow("Coder").getAttribute("aria-pressed")).toBe("true");
    expect(feed().style.height).toBe(before);
    fireEvent.click(agentRow("Coder"));
    expect(titles()).toHaveLength(4);
    fireEvent.click(agentRow("Tester"));
    expect(feed().textContent).toContain("Tester is done and reported nothing.");
    fireEvent.click(screen.getByRole("button", { name: "Show all agents" }));
    expect(titles()).toHaveLength(4);
    expect(onSelectedChange.mock.calls.map(([id]) => id)).toEqual(["c", null, "b", null]);
  });

  it("can be controlled", () => {
    render(<AgentFindings agents={agents} findings={[f(1), f(2, "c")]} now={0} selected="a" />);
    fireEvent.click(agentRow("Coder"));
    expect(titles()).toEqual(["Finding 1"]);
  });

  it("puts new findings on top, but not under a pointer", () => {
    const { rerender } = render(<AgentFindings agents={agents} findings={some(2)} now={0} onOpen={() => {}} />);
    rerender(<AgentFindings agents={agents} findings={some(3)} now={0} onOpen={() => {}} />);
    expect(titles()[0]).toBe("Finding 3");
    fireEvent.pointerEnter(document.querySelector(".ds-find__feed")!);
    rerender(<AgentFindings agents={agents} findings={some(5)} now={0} onOpen={() => {}} />);
    expect(titles()[0]).toBe("Finding 3");
    fireEvent.click(screen.getByRole("button", { name: "Show 2 new" }));
    expect(titles()[0]).toBe("Finding 5");
    expect(document.activeElement!.textContent).toContain("Finding 5");
    fireEvent.pointerEnter(document.querySelector(".ds-find__feed")!);
    rerender(<AgentFindings agents={agents} findings={some(6)} now={0} onOpen={() => {}} />);
    expect(titles()[0]).toBe("Finding 5");
    act(() => (document.activeElement as HTMLElement).blur());
    expect(titles()[0]).toBe("Finding 6");
  });

  it("opens a finding, and is one tab stop per list with arrow keys inside", () => {
    const onOpen = vi.fn();
    render(<AgentFindings agents={agents} findings={some(3)} now={0} onOpen={onOpen} />);
    const rows = within(feed()).getAllByRole("button");
    expect(rows.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.click(rows[1]);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "f2" }));
    act(() => agentRow("Scout").focus());
    fireEvent.keyDown(agentRow("Scout"), { key: "End" });
    expect(document.activeElement).toBe(agentRow("Coder"));
  });

  it("has no buttons in the feed without a handler", () => {
    render(<AgentFindings agents={agents} findings={some(2)} now={0} />);
    expect(within(feed()).queryAllByRole("button")).toHaveLength(0);
  });

  it("says the severity in words", () => {
    render(<AgentFindings agents={agents} findings={[f(1, "a", { severity: "critical" }), f(2, "a", { severity: "warning" }), f(3)]} now={0} />);
    for (const word of ["Critical", "Warning", "Note"]) expect(within(feed()).getByText(word)).toBeTruthy();
  });

  it("keeps a crowd short and says what is hidden", () => {
    const crowd = Array.from({ length: 9 }, (_, i): FindingAgent => ({ id: `x${i}`, name: `Checker ${i}`, status: i === 8 ? "failed" : "running" }));
    render(<AgentFindings agents={crowd} findings={some(150, "x0")} now={0} />);
    expect(titles()).toHaveLength(100);
    expect(feed().textContent).toContain("50 older ones are left out");
    const more = screen.getByRole("button", { name: "Show 3 more, 1 failed" });
    act(() => more.focus());
    fireEvent.click(more);
    expect(document.activeElement).toBe(agentRow("Checker 6"));
  });

  it("says when it is loading, empty, and done without a finding", () => {
    const { rerender } = render(<AgentFindings agents={[]} findings={[]} loading />);
    expect(screen.getByRole("region", { name: "Checks" }).getAttribute("aria-busy")).toBe("true");
    rerender(<AgentFindings agents={[]} findings={[]} />);
    expect(screen.getByText(/No agent is checking anything yet/)).toBeTruthy();
    rerender(<AgentFindings agents={[agents[1]]} findings={[]} />);
    expect(screen.getByText("The agents are done. Nothing was found.")).toBeTruthy();
  });
});

describe("what is said", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("is a new finding, not the progress", () => {
    const said = () => screen.getByRole("status").textContent;
    const { rerender } = render(<AgentFindings agents={agents} findings={some(1)} now={0} />);
    rerender(<AgentFindings agents={agents.map((a) => ({ ...a, done: 5 }))} findings={some(1)} now={60_000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("");
    rerender(<AgentFindings agents={agents} findings={[...some(1), f(2, "a", { severity: "critical" })]} now={0} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("2 findings. Newest: Critical, Finding 2");
  });
});
