// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Agent, Span } from "@/kernel";
import { branchOf, errorsOf, RunInspector, spansOf, type RunInspectorProps } from "./run-inspector";

const agents: Agent[] = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder", parentId: "lead" }, { id: "tester", name: "Tester", parentId: "coder" }, { id: "writer", name: "Writer", parentId: "lead" }, { id: "eye", name: "Auditor" }];
const span = (id: string, agentId: string, parentId: string | undefined, start: number, end: number, more: Partial<Span> = {}): Span => ({ id, agentId, parentId, kind: "tool", name: `call ${id}`, status: "done", start, end, cost: 0.1, tokensIn: 100, ...more });
const run: RunInspectorProps["run"] = {
  id: "r", title: "Fix the total", status: "done", startedAt: 0, endedAt: 60_000, agents,
  spans: [
    span("L", "lead", undefined, 0, 60_000, { kind: "agent", cost: 0, tokensIn: 0 }), span("l1", "lead", "L", 1_000, 5_000),
    span("C", "coder", "L", 6_000, 50_000, { kind: "agent", cost: 0, tokensIn: 0 }), span("c1", "coder", "C", 7_000, 9_000),
    span("T", "tester", "C", 10_000, 40_000, { kind: "agent", cost: 0, tokensIn: 0, status: "failed" }), span("t1", "tester", "T", 11_000, 20_000, { status: "failed", error: "41.61 is wrong", input: { suite: "cart" } }),
    span("W", "writer", "L", 12_000, 30_000, { kind: "agent", cost: 0, tokensIn: 0 }), span("w1", "writer", "W", 13_000, 29_000),
    span("A", "eye", undefined, 0, 60_000, { kind: "agent", cost: 0, tokensIn: 0 }), span("a1", "eye", "A", 20_000, 21_000, { status: "failed", error: "No budget is set" }),
  ],
};
const root = () => document.querySelector<HTMLElement>(".ds-inspector")!;
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`);
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-call="${id}"]`)!;
const totals = () => {
  const list = root().querySelector("dl")!;
  return { of: document.getElementById(list.getAttribute("aria-labelledby")!)!.textContent, ...Object.fromEntries([...list.children].map((d) => [d.firstChild!.textContent, d.lastChild!.textContent])) };
};

describe("cutting a run", () => {
  it("takes everyone under an agent, also when the parents go in circles", () => {
    expect([...branchOf(agents, "coder")]).toEqual(["coder", "tester"]);
    expect([...branchOf([{ id: "a", name: "", parentId: "b" }, { id: "b", name: "", parentId: "a" }], "a")]).toEqual(["a", "b"]);
  });
  it("hangs steps on the next one above that is left, and leaves alone who waits for a parent", () => {
    expect(spansOf(run.spans, new Set(["lead", "tester"])).find((s) => s.id === "T")!.parentId).toBe("L");
    expect(spansOf(run.spans, new Set(["tester"])).map((s) => [s.id, s.parentId])).toEqual([["T", undefined], ["t1", "T"]]);
    expect(spansOf([span("x", "a", "later", 0, 1)], new Set(["a"]))[0].parentId).toBe("later");
  });
  it("counts an error once, where it happened", () => expect(errorsOf(run.spans).map((s) => s.id)).toEqual(["t1", "a1"]));
});

describe("opening an error", () => {
  it("takes one click from the page's top, and shows input and error under its row, with the focus there", () => {
    const onCallChange = vi.fn();
    render(<RunInspector run={{ ...run, agents: agents.slice(0, 4), spans: run.spans.slice(0, 8) }} now={60_000} onCallChange={onCallChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Show the error" }));
    expect(onCallChange).toHaveBeenCalledWith("t1");
    expect(row("t1")!.parentElement!.textContent).toContain("41.61 is wrong");
    expect(row("t1")!.parentElement!.textContent).toContain("suite");
    expect(document.activeElement).toBe(row("t1"));
    // Escape closes the call first, before it touches the choice
    fireEvent.keyDown(row("t1")!, { key: "Escape" });
    expect(onCallChange).toHaveBeenLastCalledWith(null);
  });
  it("goes from one to the next, also out of the scope and over to the supervisor", () => {
    render(<RunInspector run={run} supervisor="eye" now={60_000} defaultSelected="writer" />);
    expect(row("t1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 2 errors" }));
    expect(row("t1")!.hasAttribute("data-open")).toBe(true);
    expect(totals().of).toBe("Whole run, without Auditor");
    fireEvent.click(screen.getByRole("button", { name: "Error 1 of 2, show next" }));
    expect(row("a1")!.hasAttribute("data-open")).toBe(true);
    expect(totals().of).toBe("Only Auditor");
  });
  it("works from the card: its bar and its red line both open the call, without choosing the agent", () => {
    const onSelectedChange = vi.fn();
    render(<RunInspector run={run} now={60_000} onSelectedChange={onSelectedChange} />);
    fireEvent.click(within(card("tester")).getByRole("button", { name: "41.61 is wrong" }));
    expect(row("t1")!.hasAttribute("data-open")).toBe(true);
    expect(bar("t1").hasAttribute("data-on")).toBe(true);
    fireEvent.click(bar("w1"));
    expect(row("w1")!.hasAttribute("data-open")).toBe(true);
    expect(onSelectedChange).not.toHaveBeenCalled();
  });
  it("unfolds the way there in a long run, and lets it be folded again", () => {
    const more = Array.from({ length: 70 }, (_, i) => span(`x${i}`, "writer", "W", 13_000 + i, 14_000 + i));
    render(<RunInspector run={{ ...run, spans: [...run.spans, ...more] }} now={60_000} />);
    expect(row("t1")).toBeNull();
    fireEvent.click(bar("t1"));
    expect(document.activeElement).toBe(row("t1"));
    fireEvent.click(within(row("C")!).getByRole("button", { name: /^Hide/ }));
    expect(row("t1")).toBeNull();
    expect(row("C")).toBeTruthy();
  });
  it("lets a folded card speak for the errors below it", () => {
    render(<RunInspector run={run} supervisor="eye" now={60_000} />);
    expect(within(card("coder")).queryByRole("button", { name: "41.61 is wrong" })).toBeNull();
    fireEvent.click(within(card("coder")).getByRole("button", { name: /^Hide 1 agent/ }));
    expect(within(card("coder")).getByRole("button", { name: "41.61 is wrong" })).toBeTruthy();
  });
});

describe("totals", () => {
  it("say what they are for, and agree with the card and the list", () => {
    const onSelectedChange = vi.fn();
    render(<RunInspector run={run} supervisor="eye" now={90_000} onSelectedChange={onSelectedChange} />);
    expect(totals()).toEqual({ of: "Whole run, without Auditor", Time: "1m 00s", Cost: "$0.40", Tokens: "400", Calls: "41 failed", Agents: "4" });
    expect(document.querySelector(".ds-tree__total")!.textContent).toBe("$0.40");
    expect(row("a1")).toBeNull();
    fireEvent.click(card("coder"));
    expect(onSelectedChange).toHaveBeenLastCalledWith("coder");
    expect(totals()).toEqual({ of: "Coder and 1 agent under it", Time: "44s", Cost: "$0.20", Tokens: "200", Calls: "21 failed", Agents: "2" });
    expect(card("coder").textContent).toContain("$0.20");
    expect([...document.querySelectorAll<HTMLElement>("[data-row]")].map((r) => r.dataset.row)).toEqual(["C", "c1", "T", "t1"]);
    expect(card("writer").querySelector("[data-out]")).toBeTruthy();
    expect(card("tester").querySelector("[data-out]")).toBeNull();
    // Three ways back: the button, the card again, Escape
    fireEvent.click(screen.getByRole("button", { name: "Show the whole run" }));
    expect(totals().of).toMatch(/^Whole run/);
    fireEvent.keyDown(card("writer"), { key: "Enter" });
    expect(totals().of).toBe("Only Writer");
    fireEvent.keyDown(card("writer"), { key: "Enter" });
    expect(totals().of).toMatch(/^Whole run/);
    fireEvent.keyDown(card("writer"), { key: "Enter" });
    fireEvent.keyDown(card("writer"), { key: "Escape" });
    expect(totals().of).toMatch(/^Whole run/);
  });
  it("grow with one clock while the run works", () => {
    const live: RunInspectorProps["run"] = { ...run, status: "running", endedAt: undefined, agents: agents.slice(0, 1), spans: [span("L", "lead", undefined, 0, 0, { kind: "agent", status: "running", end: undefined })] };
    const { rerender } = render(<RunInspector run={live} now={10_000} />);
    expect(totals().Time).toBe("10s");
    rerender(<RunInspector run={live} now={12_000} />);
    expect(totals().Time).toBe("12s");
    expect(card("lead").textContent).toContain("12s");
  });
});

describe("the supervisor", () => {
  const old = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
  afterEach(() => void Object.defineProperty(Element.prototype, "clientWidth", old));
  it("stands beside the tree and not in it", () => {
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 1000 });
    render(<RunInspector run={run} supervisor="eye" now={60_000} />);
    const [tree, watch] = screen.getAllByRole("tree");
    expect(within(tree).queryByText("Auditor")).toBeNull();
    expect(watch.getAttribute("aria-label")).toBe("Watches the run");
    expect(within(watch).getByText("Auditor")).toBeTruthy();
    expect(document.querySelector(".ds-inspector__map")!.hasAttribute("data-beside")).toBe(true);
  });
});

it("says when there is nothing, when it failed, and waits in outline", () => {
  const none = { ...run, status: "queued" as const, endedAt: undefined, agents: [], spans: [] };
  const onReload = vi.fn();
  const { rerender } = render(<RunInspector run={none} now={0} />);
  expect(screen.getByText("Nothing has run yet")).toBeTruthy();
  rerender(<RunInspector run={none} now={0} error="No connection." onReload={onReload} />);
  expect(screen.queryByText("Nothing has run yet")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(onReload).toHaveBeenCalled();
  rerender(<RunInspector run={none} now={0} loading />);
  expect(document.querySelector("[aria-label='Loading the run']")).toBeTruthy();
});
