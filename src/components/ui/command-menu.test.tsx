// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arrange, CommandMenu, holdStill, weigh, type Command } from "./command-menu";

// jsdom knows <dialog> but not how to open it
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

const commands: Command[] = [
  { id: "merge", label: "Merge pull request", group: "Run" },
  { id: "pause", label: "Pause run", group: "Run" },
  { id: "open", label: "Open project", group: "Go to", page: { commands: [{ id: "p1", label: "Checkout" }, { id: "p2", label: "Website" }] } },
  { id: "home", label: "Home", group: "Go to", keywords: "start" },
];
const DAY = 86_400_000;
const field = () => screen.getByRole("combobox") as HTMLInputElement;
const names = () => screen.queryAllByRole("option").map((o) => o.querySelector(".ds-cmdk__text")!.textContent);
const active = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "")?.querySelector(".ds-cmdk__text")?.textContent ?? null;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const key = (k: string, more = {}) => fireEvent.keyDown(field(), { key: k, ...more });
const ids = (rows: ReturnType<typeof arrange>) => rows.map((r) => r.key);

describe("arrange", () => {
  it("orders by match first, then by how often and how recently a command was used", () => {
    const list = [{ id: "a", label: "Remove run" }, { id: "b", label: "Run tests" }, { id: "c", label: "Run again" }];
    expect(ids(arrange(list, { query: "run", now: 100 * DAY, usage: { a: { count: 99, last: 100 * DAY }, c: { count: 1, last: 99 * DAY } } }))).toEqual(["c", "b", "a"]);
    expect(weigh({ count: 4, last: 0 }, 7 * DAY)).toBe(2);
    // Thirty times, but ten weeks ago, is less than twice yesterday
    expect(weigh({ count: 30, last: 0 }, 70 * DAY)).toBeLessThan(weigh({ count: 2, last: 69 * DAY }, 70 * DAY));
  });
  it("has sections only while nothing is typed, and no command twice", () => {
    const rows = arrange(commands, { now: DAY, usage: { home: { count: 3, last: DAY } } });
    expect(rows.map((r) => [r.section, r.key])).toEqual([["Suggested", "home"], ["Run", "merge"], ["Run", "pause"], ["Go to", "open"]]);
    expect(new Set(arrange(commands, { query: "e" }).map((r) => r.section))).toEqual(new Set([""]));
  });
  it("puts what was found elsewhere below, and keeps the row someone is on in place", () => {
    expect(ids(arrange(commands, { query: "merge", found: [{ id: "x", label: "Merge x" }, { id: "merge", label: "again" }] }))).toEqual(["merge", "x"]);
    const r = (...keys: string[]) => keys.map((k) => ({ key: k }));
    expect(holdStill(r("a", "b", "c"), r("x", "y", "z", "b"), "b")).toEqual(r("x", "b", "y", "z"));
    expect(holdStill(r("a", "b"), r("x"), "b")).toEqual(r("x", "b"));
    expect(holdStill(r("a", "b"), r("x"), null)).toEqual(r("x"));
  });
});

describe("CommandMenu", () => {
  it("opens a thousand commands with only the first few drawn, and reaches the last", () => {
    render(<CommandMenu commands={Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, label: `Run ${i}` }))} />);
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    expect(names().length).toBeLessThan(100);
    expect(screen.getAllByRole("option")[0].getAttribute("aria-setsize")).toBe("1000");
    key("ArrowUp");
    expect(active()).toBe("Run 999");
  });

  it("opens from anywhere and gives the focus back to where it was", () => {
    render(<><input aria-label="Elsewhere" /><CommandMenu commands={commands} /></>);
    const elsewhere = screen.getByLabelText("Elsewhere");
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: "k", ctrlKey: true });
    // jsdom has no layout, so the dialog can't tell which control is visible
    act(() => field().focus());
    key("Escape");
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("clears with Escape first, then closes", () => {
    const onOpenChange = vi.fn();
    render(<CommandMenu commands={commands} open onOpenChange={onOpenChange} />);
    type("mer");
    key("Escape");
    expect(field().value).toBe("");
    expect(onOpenChange).not.toHaveBeenCalled();
    key("Escape");
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("opens a page to pick from, and goes back with Backspace to what was typed", () => {
    const onRun = vi.fn();
    render(<CommandMenu commands={commands} onRun={onRun} inline />);
    type("proj");
    key("Enter");
    expect(names()).toEqual(["Checkout", "Website"]);
    key("Backspace");
    expect(field().value).toBe("proj");
    expect(active()).toBe("Open project");
    key("Enter");
    key("ArrowDown");
    key("Enter");
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun.mock.calls[0][0].id).toBe("p2");
    expect(onRun.mock.calls[0][1].map((c: Command) => c.id)).toEqual(["open"]);
  });

  it("loads a page once, says why it failed, and tries again", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("Offline.")).mockResolvedValueOnce([{ id: "p", label: "Checkout" }]);
    render(<CommandMenu commands={[{ id: "open", label: "Open project", page: { commands: load } }]} inline />);
    await act(async () => void key("Enter"));
    expect(screen.getByRole("alert").textContent).toContain("Offline.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(names()).toEqual(["Checkout"]);
    type("ch");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("doesn't move the chosen row when results come in", async () => {
    let answer = (_: Command[]) => {};
    render(<CommandMenu commands={commands} onSearch={() => new Promise((ok) => (answer = ok))} onAsk={() => {}} inline />);
    type("run");
    await act(async () => answer([{ id: "f1", label: "run.ts" }, { id: "f2", label: "runner.ts" }]));
    type("runn");
    // The old results are still there; someone goes to the second one
    key("ArrowDown");
    key("ArrowDown");
    expect(active()).toBe("runner.ts");
    const was = names().indexOf("runner.ts");
    await act(async () => answer([{ id: "f0", label: "a-runner.ts" }, { id: "f3", label: "b-runner.ts" }, { id: "f2", label: "runner.ts" }]));
    expect(active()).toBe("runner.ts");
    expect(names().indexOf("runner.ts")).toBe(was);
  });

  it("runs once, waits, stays open when it fails and says why", async () => {
    let fail = (_: Error) => {};
    const onRun = vi.fn(() => new Promise((_, no) => (fail = no)));
    const onOpenChange = vi.fn();
    render(<CommandMenu commands={commands} open onOpenChange={onOpenChange} onRun={onRun} />);
    key("Enter");
    key("Enter");
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    await act(async () => fail(new Error("The branch is protected.")));
    expect(screen.getByRole("alert").textContent).toBe("The branch is protected.");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("runs a suggestion by its number, jumps between sections with Tab, and hands text to an agent", () => {
    const onRun = vi.fn();
    const onAsk = vi.fn();
    const { rerender } = render(<CommandMenu open commands={commands} usage={{ home: { count: 3, last: 0 } }} now={0} onRun={onRun} onAsk={onAsk} />);
    key("Tab");
    expect(active()).toBe("Merge pull request");
    key("Tab");
    expect(active()).toBe("Open project");
    key("Tab", { shiftKey: true });
    expect(active()).toBe("Merge pull request");
    key("1", { metaKey: true });
    expect(onRun.mock.calls[0][0].id).toBe("home");
    rerender(<CommandMenu open commands={commands} onAsk={onAsk} />);
    type("why is it a cent off");
    expect(names()).toEqual(["Ask the agent “why is it a cent off”"]);
    key("Enter", { isComposing: true });
    expect(onAsk).not.toHaveBeenCalled();
    key("Enter");
    expect(onAsk).toHaveBeenCalledExactlyOnceWith("why is it a cent off");
  });
});
