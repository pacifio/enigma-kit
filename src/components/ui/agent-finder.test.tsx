// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Agent, Span } from "@/kernel";
import { AgentFinder, fileTree, inOrder, movedTo, typedName, type AgentFinderProps, type FinderFolder } from "./agent-finder";

// jsdom knows <dialog> but not how to open it, and no popovers
beforeEach(() => {
  HTMLDialogElement.prototype.show ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(() => Promise.resolve()) } });
});

const agents: Agent[] = [{ id: "lead", name: "Lead" }, { id: "scout", name: "Scout", parentId: "lead" }, { id: "coder", name: "Coder", parentId: "lead" }];
const step = (id: string, agentId: string, start: number, extra: Partial<Span> = {}): Span => ({ id, agentId, kind: "tool", name: id, status: "done", start, end: start + 1000, ...extra });
const spans: Span[] = [
  step("job", "lead", 0, { kind: "agent", name: "Fix the total", status: "running", end: undefined }),
  step("plan", "lead", 10, { kind: "llm", name: "Plan", cost: 0.02, tokensIn: 100 }),
  step("search", "scout", 20, { cost: 0.01, input: { query: "coupon" }, output: { matches: 11 } }),
  step("t1", "coder", 30, { name: "run_tests", status: "failed", error: "Expected 41.60", input: { suite: "cart" } }),
  step("t2", "coder", 40, { name: "run_tests", cost: 0.05 }),
];
const run = { title: "Checkout", agents, spans, startedAt: 0 };
const show = (props: Partial<AgentFinderProps> = {}) => render(<AgentFinder run={run} now={5000} defaultFolder="lead" {...props} />);
const box = () => screen.getByRole("listbox");
const names = () => screen.getAllByRole("option").map((o) => o.getAttribute("aria-label")!.split(",")[0]);
const item = (name: RegExp) => screen.getByRole("option", { name });
const chosen = () => document.querySelector('[aria-selected="true"]')?.getAttribute("data-key") ?? null;
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });
const menuOf = (el: Element) => { fireEvent.contextMenu(el); return screen.getByRole("menu"); };

describe("fileTree", () => {
  it("nests agents, puts files behind them in the order they began, and adds up what is inside", () => {
    const root = fileTree(run);
    const lead = root.holds[0] as FinderFolder;
    expect(root.holds.map((x) => x.id)).toEqual(["agent/lead"]);
    expect(lead.holds.map((x) => x.name)).toEqual(["Scout", "Coder", "Plan"]);
    expect(lead.cost).toBeCloseTo(0.08);
    expect((lead.holds[1] as FinderFolder).holds.map((x) => x.name)).toEqual(["run_tests", "run_tests 2"]);
  });
  it("loses nobody: a missing parent, a loop and an unknown agent stand at the top", () => {
    const root = fileTree({ agents: [{ id: "a", name: "A", parentId: "gone" }, { id: "b", name: "B", parentId: "c" }, { id: "c", name: "C", parentId: "b" }], spans: [step("x", "who", 0)] });
    expect(root.holds.map((x) => x.name)).toEqual(["A", "B", "C", "x"]);
  });
  it("says of a folder that something in it needs a person", () => {
    const lead = fileTree({ agents, spans: [step("job", "lead", 0, { kind: "agent" }), step("ask", "coder", 1, { kind: "human", status: "waiting" })] }).holds[0] as FinderFolder;
    expect([lead.status, lead.waits]).toEqual(["done", true]);
  });
});

describe("order and typing", () => {
  it("keeps what was put somewhere and adds what is new at the end", () => {
    const of = (...ids: string[]) => ids.map((id) => ({ id }));
    expect(inOrder(of("a", "b", "c", "d"), ["c", "a"]).map((x) => x.id)).toEqual(["c", "a", "b", "d"]);
    expect(movedTo(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
  });
  it("goes on with the same letter and stays while a longer name fits", () => {
    const all = ["Scout", "Coder", "search", "Élan"];
    expect([typedName(all, "s", 0), typedName(all, "s", 2), typedName(all, "se", 0), typedName(all, "e", 0), typedName(all, "x", 0)]).toEqual([2, 0, 2, 3, -1]);
  });
});

describe("AgentFinder", () => {
  it("opens with Enter, goes up with Backspace and lands on the folder it came from", () => {
    const onFolderChange = vi.fn();
    show({ onFolderChange });
    box().focus();
    press("c");
    expect(chosen()).toBe("agent/coder");
    press("Enter");
    expect(names()).toEqual(["run_tests", "run_tests 2"]);
    expect(document.activeElement).toBe(box());
    press("Backspace");
    expect(onFolderChange.mock.calls).toEqual([["coder"], ["lead"]]);
    expect(document.activeElement).toBe(item(/^Coder/));
    press("[", { metaKey: true });
    expect(names()).toEqual(["run_tests", "run_tests 2"]);
    press("[", { ctrlKey: true });
    press("]", { ctrlKey: true });
    expect(names()).toEqual(["run_tests", "run_tests 2"]);
  });

  it("walks back over the path", () => {
    show({ defaultFolder: "coder" });
    fireEvent.click(within(screen.getByRole("navigation", { name: "Folders" })).getByRole("button", { name: "Lead" }));
    expect(chosen()).toBe("agent/coder");
    expect(document.activeElement).toBe(item(/^Coder/));
  });

  it("looks inside with Space, goes on with the arrows and closes with Space, back on what was looked at last", () => {
    show({ defaultFolder: "coder" });
    box().focus();
    press("ArrowDown");
    press(" ");
    const look = screen.getByRole("dialog", { name: /run_tests/ });
    expect(look.textContent).toContain("Expected 41.60");
    expect(look.textContent).toContain('"suite"');
    press("ArrowRight");
    expect(look.textContent).toContain("2 of 2");
    press(" ");
    expect(document.activeElement).toBe(item(/^run_tests 2/));
  });

  it("does with a key what the pointer does, and the menu names the key", () => {
    show();
    item(/^Scout/).focus();
    fireEvent.click(item(/^Scout/));
    press("ArrowRight", { altKey: true });
    expect(names()).toEqual(["Coder", "Scout", "Plan"]);
    expect(chosen()).toBe("agent/scout");
    press("2", { altKey: true, code: "Digit2" });
    expect(screen.getByRole("treegrid").contains(document.activeElement)).toBe(true);
    press("1", { altKey: true, code: "Digit1" });
    const menu = menuOf(item(/^Scout/));
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^Go/ }), { detail: 1 });
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^View/ }), { detail: 1 });
    const text = [...document.querySelectorAll("[role^=menuitem]")].map((m) => m.textContent).join("|");
    expect(text).toMatch(/Open↵/);
    expect(text).toMatch(/Look insideSpace/);
    expect(text).toMatch(/As a list(Alt |⌥)2/);
  });

  it("lists the keys for moving, going and showing", () => {
    show();
    for (const [name, wanted] of [["Move", /Earlier(Alt |⌥)←.*Later(Alt |⌥)→.*Up a row(Alt |⌥)↑.*Down a row(Alt |⌥)↓/], ["Go", /Back(Ctrl |⌘)\[.*Forward(Ctrl |⌘)\].*Up to Checkout(Ctrl |⌘)↑/]] as const) {
      const menu = menuOf(item(/^Coder/));
      fireEvent.click(within(menu).getByRole("menuitem", { name }), { detail: 1 });
      expect(screen.getAllByRole("menu").at(-1)!.textContent).toMatch(wanted);
    }
  });

  it("drags an icon to another place and leaves it there", () => {
    vi.useFakeTimers();
    const onArrangedChange = vi.fn();
    show({ onArrangedChange });
    vi.spyOn(box(), "getBoundingClientRect").mockReturnValue({ left: 0, right: 600, top: 0, width: 600, height: 124 } as DOMRect);
    const down = new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 50, clientY: 20 });
    Object.assign(down, { isPrimary: true, pointerId: 1, pointerType: "mouse" });
    const move = (type: string, x: number) => Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 20 }), { pointerId: 1 });
    act(() => void item(/^Scout/).dispatchEvent(down));
    act(() => void window.dispatchEvent(move("pointermove", 250)));
    act(() => void window.dispatchEvent(move("pointerup", 250)));
    expect(names()).toEqual(["Coder", "Plan", "Scout"]);
    expect(onArrangedChange).toHaveBeenCalledWith({ lead: ["agent/coder", "step/plan", "agent/scout"] });
    // useDrag swallows the click that follows, until the next turn
    act(() => void vi.runAllTimers());
    vi.useRealTimers();
  });

  it("unfolds and folds in the list with the arrows, and sorts", () => {
    show({ defaultView: "list" });
    const rows = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getByRole("rowheader").textContent);
    screen.getByRole("treegrid").focus();
    press("Home");
    press("ArrowDown");
    press("ArrowRight");
    expect(rows()).toEqual(["Scout", "Coder", "run_tests", "run_tests 2", "Plan"]);
    press("ArrowRight");
    expect(chosen()).toBe("step/t1");
    press("ArrowLeft");
    expect(chosen()).toBe("agent/coder");
    fireEvent.click(screen.getByRole("button", { name: "Cost" }));
    expect(rows()).toEqual(["Coder", "run_tests 2", "run_tests", "Plan", "Scout"]);
    press("ArrowLeft");
    expect(rows()).toEqual(["Coder", "Plan", "Scout"]);
  });

  it("opens a folder of 400 files by drawing only what can be seen, and still reaches the last one", () => {
    const many = { ...run, spans: Array.from({ length: 400 }, (_, i) => step(`f${i}`, "scout", i)) };
    for (const [view, role] of [["icons", "option"], ["list", "row"]] as const) {
      const { unmount } = render(<AgentFinder run={many} now={5000} defaultFolder="lead" defaultView={view} defaultSelected="agent/scout" />);
      const first = document.querySelector<HTMLElement>('[data-key="agent/scout"]')!;
      first.focus();
      press("Enter");
      expect(screen.getAllByRole(role).length).toBeLessThan(150);
      press("End");
      expect(document.activeElement!.getAttribute("data-key")).toBe("step/f399");
      expect(screen.getAllByRole(role).length).toBeLessThan(150);
      unmount();
    }
  });

  it("copies what came back, tries again once and says why it didn't work", async () => {
    let fail: (e: Error) => void = () => {};
    const onRetry = vi.fn(() => new Promise((_, no) => { fail = no; }));
    show({ defaultFolder: "coder", defaultSelected: "step/t1", onRetry });
    item(/^run_tests,/).focus();
    await act(async () => void press("c", { metaKey: true }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Expected 41.60");
    fireEvent.click(within(menuOf(item(/^run_tests,/))).getByRole("menuitem", { name: "Try again" }));
    expect(screen.getByText("Trying again run_tests")).toBeTruthy();
    expect(within(menuOf(item(/^run_tests,/))).getByRole("menuitem", { name: "Try again" }).getAttribute("aria-disabled")).toBe("true");
    await act(async () => fail(new Error("The run is over.")));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe("run_tests: The run is over.");
  });

  it("offers nothing that has no handler", () => {
    show();
    expect(menuOf(item(/^Scout/)).textContent).not.toMatch(/Pause|Stop|Try again/);
  });

  it("names every item with its status and what it holds", () => {
    show();
    expect(item(/^Coder/).getAttribute("aria-label")).toBe("Coder, Agent, Done, 2 files");
  });

  it("explains an empty folder, a run on its way and one that failed to load", () => {
    const none = { ...run, agents: [agents[0]], spans: [] };
    const { rerender } = render(<AgentFinder run={none} defaultFolder="lead" />);
    expect(screen.getByText("Nothing in here yet")).toBeTruthy();
    rerender(<AgentFinder run={none} loading />);
    expect(screen.getByRole("status", { name: "Loading Checkout" })).toBeTruthy();
    const onReload = vi.fn();
    rerender(<AgentFinder run={none} error="It didn't load." onReload={onReload} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onReload).toHaveBeenCalled();
  });
});
