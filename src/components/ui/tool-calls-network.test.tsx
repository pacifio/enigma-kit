// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { nextSort, rowSlots, sortRows } from "@/kernel";
import { callPhases, ToolCallsNetwork, type NetworkCall } from "./tool-calls-network";

const agents = [{ id: "a", name: "Scout" }, { id: "b", name: "Coder" }];
const call = (id: string, start: number, took: number | null, extra: Partial<NetworkCall> = {}): NetworkCall => ({ id, agentId: "a", kind: "tool", name: `tool_${id}`, status: took === null ? "running" : "done", start, end: took === null ? undefined : start + took, ...extra });
const some = [call("one", 0, 500), call("two", 100, 9000, { kind: "llm", name: "Think", tokensIn: 900, tokensOut: 100, agentId: "b" }), call("three", 200, 2000, { status: "failed", error: "No such file", code: 404 }), call("four", 200, 100)];
const run = (spans: NetworkCall[]) => ({ agents, startedAt: 0, spans });
const shown = () => [...document.querySelectorAll("tr[data-index]")].map((r) => r.querySelector("button")!.textContent!.replace(/^(Tool|Model call) /, ""));
const head = (name: string) => screen.getByRole("button", { name });
const row = (name: RegExp) => screen.getByRole("button", { name });

describe("callPhases", () => {
  it("fills the call without gaps and stops at its end", () => {
    expect(callPhases({ start: 100, end: 1100, status: "done", phases: { queued: 200, waiting: 300 } }, 0).map((p) => [p.id, p.from, p.to])).toEqual([["queued", 100, 300], ["waiting", 300, 600], ["working", 600, 1100]]);
    expect(callPhases({ start: 100, end: 400, status: "done", phases: { queued: 200, waiting: 9000 } }, 0).map((p) => p.to)).toEqual([300, 400]);
    expect(callPhases({ start: 100, status: "queued" }, 500)).toEqual([{ id: "queued", from: 100, to: 500 }]);
  });
  it("still draws a call that took no time", () => expect(callPhases({ start: 5, end: 5, status: "done" }, 0)).toHaveLength(1));
});

describe("the shared table pieces", () => {
  it("turns a column's direction round, then gives the first order back", () => {
    const a = nextSort(null, "time", true);
    const b = nextSort(a, "time", true);
    expect([a, b, nextSort(b, "time", true)]).toEqual([{ id: "time", down: true }, { id: "time", down: false }, null]);
    expect(nextSort(a, "name")).toEqual({ id: "name", down: false });
  });
  it("sorts numbers inside names, keeps ties as they were and puts empty values last both ways", () => {
    const rows = [{ v: "a10" }, { v: null }, { v: "a2" }, { v: "A2", second: true }];
    expect(sortRows(rows, { id: "v", down: false }, (r) => r.v).map((r) => r.v)).toEqual(["a2", "A2", "a10", null]);
    expect(sortRows(rows, { id: "v", down: true }, (r) => r.v).map((r) => r.v)).toEqual(["a10", "a2", "A2", null]);
  });
  it("draws the window, the kept row, and gaps that add up to the rest", () => {
    const slots = rowSlots(1000, 500, 503, [3, 2000]);
    expect(slots).toEqual([{ from: 0, rows: 3 }, 3, { from: 4, rows: 496 }, 500, 501, 502, { from: 503, rows: 497 }]);
    expect(slots.reduce<number>((n, s) => n + (typeof s === "number" ? 1 : s.rows), 0)).toBe(1000);
  });
});

describe("ToolCallsNetwork", () => {
  it("draws only the rows in sight of 2,000 calls, at any place in the list", () => {
    const many = Array.from({ length: 2000 }, (_, i) => call(`c${i}`, i * 10, 5));
    render(<ToolCallsNetwork run={run(many)} />);
    const drawn = () => document.querySelectorAll("tr[data-index]").length;
    expect(drawn()).toBeLessThan(60);
    expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("2001");
    const box = document.querySelector<HTMLElement>(".ds-table")!;
    box.scrollTop = 1500 * 32;
    fireEvent.scroll(box);
    expect(document.querySelector('[data-index="1505"]')).toBeTruthy();
    expect(drawn()).toBeLessThan(60);
    // Drawn rows and gaps together are as high as all rows
    const gaps = [...document.querySelectorAll<HTMLElement>(".ds-table__gap")].reduce((n, g) => n + parseInt(g.style.height), 0);
    expect(gaps + drawn() * 32).toBe(2000 * 32);
  });

  it("goes to a row that isn't drawn yet, with the focus", () => {
    render(<ToolCallsNetwork run={run(Array.from({ length: 2000 }, (_, i) => call(`c${i}`, i * 10, 5)))} />);
    const first = row(/tool_c0 ?$/);
    first.focus();
    fireEvent.keyDown(first, { key: "End" });
    expect(document.activeElement!.closest("tr")!.dataset.index).toBe("1999");
    expect(document.querySelectorAll('tbody button[tabindex="0"]')).toHaveLength(1);
  });

  it("brings the original order back when sorted by start, from any other order", () => {
    // They come in mixed up, and two of them start together
    render(<ToolCallsNetwork run={run([some[1], some[2], some[3], some[0]])} />);
    const before = shown();
    expect(before.map((t) => t.slice(0, 6))).toEqual(["tool_o", "Think", "tool_t", "tool_f"]);
    fireEvent.click(head("Time"));
    expect(shown()[0]).toBe("Think");
    fireEvent.click(head("Start"));
    expect(shown()).toEqual(before);
    fireEvent.click(head("Start"));
    expect(screen.getByRole("columnheader", { name: /Start/ }).getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(head("Start"));
    expect(shown()).toEqual(before);
    for (let i = 0; i < 3; i++) fireEvent.click(head("Tokens"));
    expect(shown()).toEqual(before);
  });

  it("keeps the order somebody asked for while calls change and arrive, and offers to sort again", () => {
    const { rerender } = render(<ToolCallsNetwork run={run([call("a", 0, 5000), call("b", 1, null)])} now={3000} />);
    fireEvent.click(head("Time"));
    expect(shown()).toEqual(["tool_a", "tool_b"]);
    rerender(<ToolCallsNetwork run={run([call("a", 0, 5000), call("b", 1, 90_000), call("c", 2, 70_000)])} now={99_000} />);
    expect(shown()).toEqual(["tool_a", "tool_b", "tool_c"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort again" }));
    expect(shown()).toEqual(["tool_b", "tool_c", "tool_a"]);
    expect(screen.queryByRole("button", { name: "Sort again" })).toBeNull();
  });

  it("keeps the open call open through filters and sorting, and says when it isn't in the list", () => {
    const onOpenChange = vi.fn();
    render(<ToolCallsNetwork run={run(some)} defaultOpenId="three" onOpenChange={onOpenChange} />);
    fireEvent.click(head("Time"));
    fireEvent.click(screen.getByRole("radio", { name: "Model" }));
    expect(shown()).toEqual(["Think"]);
    expect(screen.getByText("No such file")).toBeTruthy();
    expect(screen.getByText(/Not in the list/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Failed" }));
    expect(screen.queryByText(/Not in the list/)).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("finds calls by name, input or agent", async () => {
    render(<ToolCallsNetwork run={run([...some, call("five", 300, 10, { input: { path: "cart/total.ts" } })])} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "total" } });
    await waitFor(() => expect(shown()).toHaveLength(1));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "coder" } });
    await waitFor(() => expect(shown()).toEqual(["Think"]));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByText("Nothing matches “zzz”.")).toBeTruthy());
  });

  it("opens with a click, follows the arrows, and gives the focus back on Escape", () => {
    render(<ToolCallsNetwork run={run(some)} />);
    fireEvent.click(row(/tool_one/));
    const details = () => screen.getByRole("group", { name: /Details of/ });
    expect(details().getAttribute("aria-label")).toBe("Details of tool_one");
    row(/tool_one/).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(details().getAttribute("aria-label")).toBe("Details of Think");
    expect(document.activeElement!.textContent).toContain("Think");
    within(details()).getByRole("button", { name: "Close details" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("group", { name: /Details of/ })).toBeNull();
    expect(document.activeElement!.textContent).toContain("Think");
  });

  it("shows request, response and the tries before", () => {
    const tried = call("x", 5000, 100, { input: { q: 1 }, output: "fine", retries: [{ start: 0, end: 900, code: 429, error: "Too many requests" }] });
    render(<ToolCallsNetwork run={run([tried, ...some])} defaultOpenId="x" />);
    expect(screen.getByRole("tabpanel").textContent).toContain('"q"');
    fireEvent.click(screen.getByRole("tab", { name: "Response" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("fine");
    fireEvent.click(screen.getByRole("tab", { name: "Retries" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("Too many requests");
    expect(row(/tool_x/).textContent).toContain("try 2");
  });

  it("starts a big answer with its beginning", () => {
    render(<ToolCallsNetwork run={run([call("x", 0, 1, { input: `${"a".repeat(15_000)}END` })])} defaultOpenId="x" />);
    expect(screen.getByRole("tabpanel").textContent).not.toContain("END");
    fireEvent.click(screen.getByRole("button", { name: /Show all 15K characters/ }));
    expect(screen.getByRole("tabpanel").textContent).toContain("END");
  });

  it("can't be retried twice and says why it failed", async () => {
    let fail = (_: Error) => {};
    const onRetry = vi.fn(() => new Promise((_, no) => { fail = no; }));
    render(<ToolCallsNetwork run={run(some)} defaultOpenId="three" onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The run is over.")));
    expect(screen.getByRole("alert").textContent).toBe("The run is over.");
  });

  it("moves between the heads with left and right, as one tab stop", () => {
    render(<ToolCallsNetwork run={run(some)} />);
    head("Name").focus();
    fireEvent.keyDown(head("Name"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(head("Status"));
    expect(document.querySelectorAll('thead button[tabindex="0"]')).toHaveLength(1);
  });

  it("leaves out agents and people, and says what will be here before the first call", () => {
    const { rerender } = render(<ToolCallsNetwork run={run([call("x", 0, 1, { kind: "agent" }), call("y", 0, 1, { kind: "human" })])} />);
    expect(screen.getByText(/No calls yet/)).toBeTruthy();
    rerender(<ToolCallsNetwork run={run([])} error="Not reachable." onReload={() => {}} />);
    expect(screen.getByRole("alert").textContent).toContain("Not reachable.");
    expect(screen.queryByText(/No calls yet/)).toBeNull();
  });
});
