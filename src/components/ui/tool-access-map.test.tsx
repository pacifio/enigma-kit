// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callsByTool, parseInput, ToolAccessMap, type AccessTool, type MapAgent, type ToolCall } from "./tool-access-map";

const tools: AccessTool[] = [
  { id: "files", name: "Files", what: "Reads files", writes: false },
  { id: "tests", name: "Tests", writes: false },
  { id: "mail", name: "Mail", writes: true },
  { id: "deploy", name: "Deploy", what: "Releases", writes: true },
  { id: "orders", name: "Orders" },
];
const agents: MapAgent[] = [
  { id: "coder", name: "Coder", status: "done", tools: ["files", "tests", "mail", "deploy"] },
  { id: "scout", name: "Scout", status: "running", tools: ["files", "orders"] },
];
const call = (id: string, name: string, extra: Partial<ToolCall> = {}): ToolCall => ({ id, agentId: "coder", kind: "tool", name, status: "done", start: 1_000, end: 1_400, input: { path: id }, ...extra });
const spans = [call("a", "files"), call("c", "files", { start: 3_000, end: 3_200, status: "failed", error: "No such file" }), call("b", "files", { start: 2_000 }), call("m", "mail", { input: { to: "the customer" } }), call("n", "orders", { agentId: "scout", input: "all" })];
const card = (name: string) => screen.getAllByRole("listitem").find((l) => l.querySelector(".ds-node__name")?.textContent === name)!;
const settle = () => act(async () => {});
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("sorts calls by tool and time, for one agent", () => {
  expect([...callsByTool(spans, "coder")].map(([k, v]) => [k, v.map((c) => c.id)])).toEqual([["files", ["a", "b", "c"]], ["mail", ["m"]]]);
});

it("reads changed input the way the original was", () => {
  expect(parseInput("{ a", "text")).toEqual({ input: "{ a" });
  expect(parseInput('{"a":1}', {})).toEqual({ input: { a: 1 } });
  expect("error" in parseInput("{ a", {})).toBe(true);
  expect(parseInput(" ", undefined)).toEqual({ input: undefined });
});

it("tells used, unused and out of reach apart, and names what was never used", () => {
  render(<ToolAccessMap run={{ agents, spans }} tools={tools} />);
  expect(card("Files").textContent).toContain("3 calls, 1 failed");
  expect(card("Deploy").textContent).toContain("Never used");
  expect(within(card("Orders")).queryByRole("button")).toBeNull();
  expect(card("Orders").textContent).toContain("No access");
  expect(screen.getByText("Never used: Tests and Deploy.")).toBeTruthy();
  expect(screen.getByText("Coder can reach 4 of 5 tools, used 2")).toBeTruthy();
  expect(card("Mail").textContent).toContain("1 call");
  // Without a handler nothing offers to remove them
  expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  // While it still runs, never would be a guess
  fireEvent.click(screen.getByRole("tab", { name: "Scout" }));
  expect(screen.getByText("Not used yet: Files.")).toBeTruthy();
});

it("removes unused rights, once, and keeps them if that fails", async () => {
  let fail = (_: Error) => {};
  const onRevoke = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
  const { rerender } = render(<ToolAccessMap run={{ agents, spans }} tools={tools} onRevoke={onRevoke} />);
  press("Remove all 2");
  fireEvent.click(screen.getByRole("button", { name: /Remove all 2/ }));
  expect(onRevoke.mock.calls).toEqual([["coder", ["tests", "deploy"]]]);
  await act(async () => fail(new Error("Only an admin can do that")));
  expect(screen.getByRole("alert").textContent).toBe("Only an admin can do that");
  expect(card("Deploy").textContent).toContain("Never used");
  const one = vi.fn();
  rerender(<ToolAccessMap run={{ agents, spans }} tools={tools} onRevoke={one} />);
  fireEvent.click(within(card("Deploy")).getByRole("button"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove access" }));
  await settle();
  expect(one.mock.calls).toEqual([["coder", ["deploy"]]]);
  expect(card("Deploy").textContent).toContain("No access");
  expect(screen.getByText("Never used: Tests.")).toBeTruthy();
});

it("keeps every tool in its place when the agent changes", () => {
  const { container } = render(<ToolAccessMap run={{ agents, spans }} tools={tools} />);
  const names = () => [...container.querySelectorAll("li .ds-node__name")].map((n) => n.textContent);
  const before = names();
  fireEvent.click(screen.getByRole("tab", { name: "Scout" }));
  expect(names()).toEqual(before);
  expect(screen.getByRole("tabpanel", { name: "Tools of Scout" })).toBeTruthy();
});

it("shows the calls newest first, and walks them with the arrows", () => {
  render(<ToolAccessMap run={{ agents, spans }} tools={tools} defaultOpen="files" />);
  const rows = () => within(screen.getByRole("list", { name: "Calls of Files" })).getAllByRole("button");
  expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("path: c"), expect.stringContaining("path: b"), expect.stringContaining("path: a")]);
  expect(screen.getByText("No such file")).toBeTruthy();
  rows()[0].focus();
  fireEvent.keyDown(rows()[0], { key: "ArrowDown" });
  expect(document.activeElement).toBe(rows()[1]);
  expect(rows()[1].getAttribute("aria-current")).toBe("true");
  expect(screen.queryByText("No such file")).toBeNull();
});

it("replays a read at once, with the input that was changed", async () => {
  const onReplay = vi.fn();
  render(<ToolAccessMap run={{ agents, spans }} tools={tools} defaultOpen="files" onReplay={onReplay} />);
  press("Replay");
  await settle();
  expect(onReplay).toHaveBeenLastCalledWith(spans[1], { path: "c" });
  expect(screen.getByText("Sent again")).toBeTruthy();
  press("Edit input");
  const field = screen.getByRole("textbox", { name: "Input" });
  fireEvent.change(field, { target: { value: "{ path: d" } });
  press("Replay with this");
  expect(screen.getByText(/isn't valid JSON/)).toBeTruthy();
  expect(onReplay).toHaveBeenCalledTimes(1);
  fireEvent.change(field, { target: { value: '{ "path": "d" }' } });
  fireEvent.keyDown(field, { key: "Enter", metaKey: true });
  await settle();
  expect(onReplay).toHaveBeenLastCalledWith(spans[1], { path: "d" });
});

it("asks before it replays a write, or what might be one", async () => {
  const onReplay = vi.fn(() => Promise.reject(new Error("Mail is down")));
  const { rerender } = render(<ToolAccessMap run={{ agents, spans }} tools={tools} defaultOpen="mail" onReplay={onReplay} />);
  press("Replay");
  expect(onReplay).not.toHaveBeenCalled();
  expect(screen.getByText(/it will happen again/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  press("Cancel");
  expect(screen.queryByRole("button", { name: "Replay anyway" })).toBeNull();
  press("Replay");
  press("Replay anyway");
  await settle();
  expect(onReplay).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("alert").textContent).toBe("Mail is down");
  rerender(<ToolAccessMap key="unknown" run={{ agents, spans }} tools={tools} defaultAgent="scout" defaultOpen="orders" onReplay={onReplay} />);
  press("Replay");
  expect(onReplay).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/isn't known/)).toBeTruthy();
});

it("leaves a call that still runs alone", () => {
  render(<ToolAccessMap run={{ agents, spans: [call("r", "files", { status: "running", end: undefined })] }} tools={tools} defaultOpen="files" onReplay={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Replay" })).toBeNull();
  expect(card("Files").querySelector('[aria-label="In use"]')).toBeTruthy();
});

it("is one tab stop with arrow keys that skips what is out of reach", () => {
  render(<ToolAccessMap run={{ agents, spans }} tools={tools} />);
  const buttons = screen.getAllByRole("listitem").flatMap((l) => within(l).queryAllByRole("button"));
  expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
  buttons[0].focus();
  fireEvent.keyDown(buttons[0], { key: "End" });
  expect(document.activeElement!.textContent).toContain("Deploy");
});

it("cuts too many, but nothing that was called, by whomever", () => {
  const many = Array.from({ length: 20 }, (_, i): AccessTool => ({ id: `t${i}`, name: `Tool ${i}` }));
  render(<ToolAccessMap run={{ agents, spans: [call("z", "t17", { agentId: "scout" })] }} tools={many} limit={4} />);
  expect(screen.getAllByRole("listitem").map((l) => l.querySelector(".ds-node__name")!.textContent)).toEqual(["Tool 0", "Tool 1", "Tool 2", "Tool 3", "Tool 17"]);
  press("15 more");
  expect(screen.getAllByRole("listitem")).toHaveLength(20);
});

it("shows none, none yet, and an agent alone", () => {
  const { container, rerender } = render(<ToolAccessMap run={{ agents: [], spans: [] }} tools={[]} />);
  expect(screen.getByText(/No agents yet/)).toBeTruthy();
  rerender(<ToolAccessMap run={{ agents: [], spans: [] }} tools={[]} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(7);
  rerender(<ToolAccessMap run={{ agents: [agents[0]], spans: [] }} tools={[]} />);
  expect(screen.getByText("This run has no tools.")).toBeTruthy();
  expect(screen.queryByRole("tablist")).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => void Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("wires only what it can reach, dashed if unused, and sends one light per call", () => {
    const { container, rerender } = render(<ToolAccessMap run={{ agents, spans }} tools={tools} />);
    const wires = () => [...container.querySelectorAll(".ds-wire > path:first-child")];
    expect(wires()).toHaveLength(4);
    expect(wires().filter((w) => w.hasAttribute("stroke-dasharray"))).toHaveLength(2);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<ToolAccessMap run={{ agents, spans: [...spans, call("new", "tests", { status: "running", start: 9_000, end: undefined })] }} tools={tools} />);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
    // Another agent's calls are no news
    fireEvent.click(screen.getByRole("tab", { name: "Scout" }));
    expect(container.querySelector(".ds-wire-light")).toBeNull();
  });
});
