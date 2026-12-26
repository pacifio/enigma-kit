// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Agent, Approval, Span } from "@/kernel";
import { agentStates, MissionFrame, onlyAgents, settleRun, windowFor, type MissionRun } from "./mission-frame";

const agents: Agent[] = [{ id: "a", name: "Lead" }, { id: "b", name: "Scout", parentId: "a" }, { id: "c", name: "Coder", parentId: "b" }, { id: "d", name: "Docs" }];
const job = (id: string, agentId: string, start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "agent", name: `Job ${id}`, status: end === undefined ? "running" : "done", start, end, ...more });
const ask = (id: string, agentId: string, at: number, more: Partial<Approval> = {}): Approval => ({ id, agentId, title: `Question ${id}`, risk: "low", status: "pending", at, ...more });
const run = (more: Partial<MissionRun> = {}): MissionRun => ({ startedAt: 1_000_000, agents, spans: [job("1", "a", 0), job("2", "b", 1_000), job("3", "c", 2_000, 50_000, { status: "failed", error: "It broke" }), job("4", "d", 3_000, 60_000)], approvals: [ask("q", "b", 40_000)], ...more });
const status = (r: MissionRun) => Object.fromEntries([...agentStates(r)].map(([id, s]) => [id, s.status]));
const NONE = new Map();

describe("settleRun: approvals and spans say the same", () => {
  it("lets an agent wait whose question has no span, and asks for a span that has no approval", () => {
    expect(status(settleRun(run(), NONE, 0).run)).toEqual({ a: "running", b: "waiting", c: "failed", d: "done" });
    const own = settleRun(run({ approvals: [], spans: [...run().spans, { id: "h", agentId: "a", kind: "human", name: "Send it?", status: "waiting", start: 9_000 }] }), NONE, 0).run;
    expect(own.approvals).toMatchObject([{ id: "h", agentId: "a", title: "Send it?", status: "pending" }]);
  });
  it("shows one question of an agent at a time, the oldest, and counts the others", () => {
    const { run: r, later } = settleRun(run({ approvals: [ask("late", "b", 45_000), ask("q", "b", 40_000)] }), NONE, 0);
    expect(r.approvals.map((a) => a.id)).toEqual(["q"]);
    expect(r.spans.filter((s) => s.status === "waiting")).toHaveLength(1);
    expect(later.get("b")).toBe(1);
    expect(settleRun(run({ approvals: [ask("late", "b", 45_000), ask("q", "b", 40_000)] }), new Map([["q", { status: "approved", at: 46_000 }]]), 0).run.approvals.find((a) => a.status === "pending")!.id).toBe("late");
  });
  it("ends the wait where the answer was given", () => {
    const spans = [...run().spans, { id: "h", agentId: "b", kind: "human", name: "OK?", status: "waiting", start: 40_000 } as Span];
    const after = (s: "approved" | "denied") => settleRun(run({ spans, approvals: [ask("q", "b", 40_000, { spanId: "h" })] }), new Map([["q", { status: s, at: 47_000 }]]), 99_000).run;
    expect(after("approved").spans.find((s) => s.id === "h")).toMatchObject({ status: "done", end: 47_000 });
    expect(after("denied").spans.find((s) => s.id === "h")).toMatchObject({ status: "stopped", end: 47_000 });
    expect(status(after("approved")).b).toBe("running");
  });
  it("takes the latest job of an agent for what it is on", () => {
    const again = settleRun(run({ spans: [...run().spans, job("5", "c", 55_000)] }), NONE, 0).run;
    expect(status(again).c).toBe("running");
  });
});

it("cuts agents out and hangs their people on the next one above", () => {
  const cut = onlyAgents(run(), new Set(["a", "c", "d"]));
  expect(cut.agents.map((a) => [a.id, a.parentId])).toEqual([["a", undefined], ["c", "a"], ["d", undefined]]);
  expect(cut.spans.some((s) => s.agentId === "b")).toBe(false);
  expect(cut.approvals).toEqual([]);
  expect(onlyAgents(run(), new Set(["c"])).agents[0].parentId).toBeUndefined();
});
it("rounds the window up", () => expect([1_000, 1_860_000, 90_000_000].map(windowFor)).toEqual([300_000, 3_600_000, 172_800_000]));

/* ---------- The page ---------- */

const inbox = () => document.querySelector<HTMLElement>("[data-part='inbox']")!;
const main = () => document.querySelector<HTMLElement>("[data-part='main']")!;
/** What each part says in its own way: [all, needs you, failed] */
const said = () => ({
  tree: main().querySelector(".ds-diagram__head, .ds-fleet header")?.textContent ?? "",
  rows: [...inbox().querySelectorAll<HTMLElement>(".ds-inbox__row")].map((r) => r.textContent!),
  dots: main().querySelectorAll(".ds-recap__mark[data-lane='waiting']").length,
  filter: (name: string) => Number(screen.getByRole("radio", { name: new RegExp(`^${name}`) }).textContent!.replace(/\D/g, "") || 0),
});
const props = { now: 70_000, onDecide: vi.fn(() => Promise.resolve()) };
let widths: PropertyDescriptor;
beforeEach(() => {
  props.onDecide.mockClear();
  widths = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get(this: Element) { return this.classList.contains("ds-mission") ? 1200 : 700; } });
});
afterEach(() => void Object.defineProperty(Element.prototype, "clientWidth", widths));

describe("MissionFrame", () => {
  it("counts the same in the filter, the tree, the curve and the inbox, for every filter", () => {
    render(<MissionFrame run={run()} {...props} />);
    for (const [name, total, waits] of [["All", 4, 1], ["Needs you", 1, 1], ["Working", 1, 0], ["Finished", 2, 0]] as const) {
      fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
      const s = said();
      expect(s.filter(name)).toBe(total);
      expect(s.rows).toHaveLength(total);
      expect(s.rows.filter((r) => /Needs you/.test(r))).toHaveLength(waits);
      expect(s.dots).toBe(waits);
      expect(main().textContent).toContain(`${total} agent${total === 1 ? "" : "s"}`);
      expect(/1 needs you/.test(main().textContent!)).toBe(waits === 1);
    }
  });

  it("takes an answer from the inbox out of all parts in the same render, before the run says so", async () => {
    const seen: string[] = [];
    render(<MissionFrame run={run()} {...props} onUndo={() => {}} />);
    const spy = new MutationObserver(() => seen.push(`${/needs you/.test(main().textContent!)}|${said().filter("Needs you")}`));
    fireEvent.click(within(inbox()).getByRole("button", { name: /Question q/ }));
    spy.observe(document.body, { subtree: true, childList: true, characterData: true });
    await act(async () => fireEvent.click(within(inbox()).getByRole("button", { name: "Approve" })));
    expect(props.onDecide).toHaveBeenCalledExactlyOnceWith("q", "approved");
    expect(said().filter("Needs you")).toBe(0);
    expect(said().dots).toBe(0);
    expect(main().textContent).toContain("2 running");
    // The row keeps its words and offers the way back
    expect(within(inbox()).getByRole("button", { name: /Question q/ }).textContent).toContain("Approved");
    await act(async () => fireEvent.click(within(inbox()).getByRole("button", { name: "Undo" })));
    expect(said().filter("Needs you")).toBe(1);
    spy.disconnect();
    // Never a moment where one part knows and another doesn't
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.filter((x) => x !== "true|1" && x !== "false|0")).toEqual([]);
  });

  it("answers in the tree as well, once, also when both are pressed, and says why it failed", async () => {
    let fail = (_: Error) => {};
    const onDecide = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<MissionFrame run={run()} {...props} onDecide={onDecide} />);
    fireEvent.click(within(main()).getByRole("button", { name: "Approve: Question q" }));
    fireEvent.click(within(inbox()).getByRole("button", { name: /Question q/ }));
    fireEvent.click(within(inbox()).getByRole("button", { name: "Approve" }));
    expect(onDecide).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The run was stopped.")));
    expect(within(main()).getByRole("alert").textContent).toBe("The run was stopped.");
    expect(within(inbox()).getByRole("alert").textContent).toBe("The run was stopped.");
    expect(said().filter("Needs you")).toBe(1);
  });

  it("marks a chosen agent in every part, and lets go with Escape", async () => {
    const onSelectedChange = vi.fn();
    render(<MissionFrame run={run()} {...props} onSelectedChange={onSelectedChange} />);
    fireEvent.click(within(inbox()).getByRole("button", { name: /Question q/ }));
    expect(onSelectedChange).toHaveBeenLastCalledWith("b");
    expect([...document.querySelectorAll("[data-lit]")].map((e) => (e as HTMLElement).dataset.node ?? (e as HTMLElement).dataset.glide)).toEqual(expect.arrayContaining(["b", "q"]));
    fireEvent.click(screen.getByRole("radio", { name: "Clock" }));
    await act(async () => {});
    expect([...document.querySelectorAll<HTMLElement>("[data-bar][data-lit]")].map((e) => e.dataset.bar).sort()).toEqual(["2", "q"]);
    fireEvent.keyDown(main(), { key: "Escape" });
    expect(onSelectedChange).toHaveBeenLastCalledWith(null);
    expect(document.querySelectorAll("[data-lit]")).toHaveLength(0);
  });

  it("doesn't take the focus from someone who clicked next to it, but catches it when its row has gone", async () => {
    const { rerender } = render(<MissionFrame run={run()} {...props} defaultFilter="working" />);
    const row = within(inbox()).getByRole("button", { name: /Job 1/ });
    row.focus();
    row.blur();
    rerender(<MissionFrame run={run()} {...props} now={71_000} />);
    expect(document.activeElement).toBe(document.body);
    row.focus();
    rerender(<MissionFrame run={run({ spans: run().spans.map((s) => (s.id === "1" ? { ...s, status: "done", end: 71_000 } : s)), approvals: run().approvals })} {...props} now={72_000} />);
    expect(row.isConnected).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("becomes tabs on a phone, with what needs a person first", () => {
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 344 });
    render(<MissionFrame run={run()} {...props} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Inbox", "Tree", "Clock"]);
    expect(screen.getByRole("tab", { name: "Inbox" }).getAttribute("aria-selected")).toBe("true");
    expect(main().hidden).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Clock" }));
    expect(inbox().hidden).toBe(true);
    expect(main().querySelector(".ds-lanes")).toBeTruthy();
  });

  it("says when there is nothing, when it failed, and waits in its own outline", () => {
    const none = { startedAt: 0, agents: [], spans: [] };
    const { rerender } = render(<MissionFrame run={none} now={0} />);
    expect(screen.getByText("No agents yet")).toBeTruthy();
    const onReload = vi.fn();
    rerender(<MissionFrame run={none} now={0} error="No connection." onReload={onReload} />);
    expect(screen.queryByText("No agents yet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onReload).toHaveBeenCalled();
    rerender(<MissionFrame run={none} now={0} loading />);
    expect(document.querySelector("[aria-label='Loading what needs you'], .ds-mission__wait")).toBeTruthy();
    expect(screen.queryByText(/Nothing here yet/)).toBeNull();
  });
});
