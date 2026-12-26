// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { AgentActivityLog, logLanes, type LogEntry } from "./agent-activity-log";

const agents = [{ id: "lead", name: "Lead" }, { id: "scout", name: "Scout" }, { id: "mara", name: "Mara", person: true }];
const main = (id: string, more: Partial<LogEntry> = {}): LogEntry => ({ id, agentId: "lead", text: `did ${id}`, ...more });
const sub = (id: string, thread: string, more: Partial<LogEntry> = {}): LogEntry => ({ id, agentId: "scout", text: `did ${id}`, thread, ...more });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const items = () => screen.getAllByRole("listitem").map((li) => li.dataset.entry);
const lanesOf = (entries: LogEntry[]) => Object.fromEntries(entries.map((e) => [e.id, logLanes(entries).lane.get(e.id)]));
/** jsdom has no sizes: a log that is taller than its window, scrolled to `top` */
function scrollable(start = 700) {
  let top = start;
  const el = document.querySelector<HTMLElement>(".ds-log__frame .ds-rail")!.parentElement!.parentElement!;
  Object.defineProperties(el, { scrollHeight: { configurable: true, get: () => 1000 }, clientHeight: { configurable: true, get: () => 300 }, scrollTop: { configurable: true, get: () => top, set: (v) => (top = v) } });
  return { el, to: (v: number) => { top = v; fireEvent.scroll(el); }, at: () => top };
}

describe("logLanes", () => {
  it("keeps the main run on lane 0, also when a branch has the next row", () => {
    expect(lanesOf([main("a"), sub("b", "x"), main("c"), sub("d", "x"), main("e", { merges: ["x"] })])).toEqual({ a: 0, b: 1, c: 0, d: 1, e: 0 });
  });

  it("gives a branch that forks right after another one merged the same lane, and never crosses it", () => {
    const entries = [main("a"), sub("b", "x"), main("m", { merges: ["x"] }), sub("c", "y"), main("e", { merges: ["y"] })];
    expect(lanesOf(entries)).toMatchObject({ b: 1, c: 1 });
    // The first comes in above m and the second leaves below it: at no row are both in the lane
    const { links, joins } = logLanes(entries);
    const join = joins.get("m")![0];
    expect(join.lane).toBe(1);
    expect(links).toContainEqual(expect.objectContaining({ from: "b", to: join.id }));
    expect(links).toContainEqual(expect.objectContaining({ from: join.id, to: "m" }));
    expect(links).toContainEqual(expect.objectContaining({ from: "m", to: "c" }));
  });

  it("puts a branch that starts one row before the merge beside it", () => {
    expect(lanesOf([main("a"), sub("b", "x"), main("c"), sub("d", "y"), main("m", { merges: ["x"] }), sub("f", "y")])).toMatchObject({ b: 1, d: 2, f: 2 });
  });

  it("holds the lane of a branch that may go on, but not of a failed one", () => {
    const start = [main("a"), sub("b", "x"), main("c"), sub("d", "y")];
    expect(lanesOf(start)).toMatchObject({ b: 1, d: 2 });
    expect(lanesOf([...start, sub("e", "x")])).toMatchObject({ b: 1, d: 2, e: 1 });
    expect(lanesOf([main("a"), sub("b", "x", { status: "failed" }), main("c"), sub("d", "y")])).toMatchObject({ b: 1, d: 1 });
  });

  it("colors only the lines of who is at work", () => {
    const active = (entries: LogEntry[]) => logLanes(entries).links.filter((l) => l.active).map((l) => l.to);
    expect(active([main("a"), sub("b", "x"), main("c"), sub("d", "x", { status: "running" })])).toEqual(["b", "d"]);
    expect(active([main("a"), sub("b", "x"), main("c", { merges: ["x"], status: "running" })])).toEqual(["c"]);
    expect(active([main("a"), main("b")])).toEqual([]);
  });
});

describe("AgentActivityLog", () => {
  it("reads as sentences, with a link only where it is safe", () => {
    render(<AgentActivityLog agents={agents} entries={[main("a", { text: "opened", object: { label: "#482", href: "https://example.com/482" }, after: "+6 −9" }), main("b", { text: "opened", object: { label: "bad", href: "javascript:alert(1)" } })]} />);
    expect(screen.getAllByRole("listitem")[0].querySelector("p")!.lastChild!.textContent).toBe(" +6 −9");
    expect(screen.getByRole("link").textContent).toBe("#482");
    expect(screen.getByText("bad").tagName).toBe("SPAN");
  });

  it("puts the answer into the very box the buttons were in", async () => {
    const onAnswer = vi.fn();
    function Log() {
      const [entries, set] = useState([main("a", { text: "wants to merge", status: "waiting", quote: "All green." })]);
      return <AgentActivityLog agents={agents} entries={entries} onAnswer={(e, answer) => { onAnswer(e.id, answer); set([{ ...entries[0], status: "done", answer }]); }} />;
    }
    render(<Log />);
    const approve = button("Approve: Lead wants to merge");
    const box = approve.parentElement!;
    const parts = () => [...screen.getByRole("listitem").children].map((c) => c.className);
    const before = parts();
    approve.focus();
    fireEvent.click(approve);
    await act(async () => {});
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith("a", "approved");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Approved")).toBe(box);
    // Nothing was added or taken away around it, and the box has a fixed height
    expect(parts()).toEqual(before);
    expect([...document.querySelectorAll("style")].some((s) => /\.ds-log__reply \{[^}]*[; ]height: 36px/.test(s.textContent!))).toBe(true);
    expect(document.activeElement).toBe(box);
  });

  it("sends an answer once, and says why when it didn't arrive", async () => {
    let fail = (_: Error) => {};
    const onAnswer = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<AgentActivityLog agents={agents} entries={[main("a", { status: "waiting", action: "Merge" })]} onAnswer={onAnswer} />);
    fireEvent.click(button(/^Merge/));
    fireEvent.click(button(/^Decline/));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The run has ended.")));
    expect(screen.getByRole("alert").textContent).toBe("The run has ended.");
    expect(button(/^Merge/)).toBeTruthy();
  });

  it("shows a question without buttons when nobody can answer here", () => {
    render(<AgentActivityLog agents={agents} entries={[main("a", { status: "waiting" })]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Needs you")).toBeTruthy();
  });

  it("keeps the reader in place who has scrolled up, and leads back to the end", () => {
    const { rerender } = render(<AgentActivityLog agents={agents} entries={[main("a"), main("b")]} />);
    const view = scrollable();
    view.to(100);
    rerender(<AgentActivityLog agents={agents} entries={[main("a"), main("b"), main("c")]} />);
    expect(view.at()).toBe(100);
    expect(items()).toEqual(["a", "b", "c"]);
    fireEvent.click(button("Show 1 new"));
    expect(view.at()).toBe(1000);
  });

  it("holds new entries back while someone points at the log, but not changes to old ones", () => {
    const { rerender } = render(<AgentActivityLog agents={agents} entries={[main("a", { status: "running" })]} />);
    const area = document.querySelector(".ds-log__frame")!.firstElementChild!;
    fireEvent.pointerEnter(area);
    rerender(<AgentActivityLog agents={agents} entries={[main("a", { status: "failed", error: "No disk space" }), main("b")]} />);
    expect(items()).toEqual(["a"]);
    expect(screen.getByText("No disk space")).toBeTruthy();
    expect(button("Show 1 new")).toBeTruthy();
    fireEvent.pointerLeave(area);
    expect(items()).toEqual(["a", "b"]);
  });

  it("draws only the end of a very long log and adds the rest in parts", () => {
    render(<AgentActivityLog agents={agents} limit={10} entries={Array.from({ length: 35 }, (_, i) => main(`${i}`))} />);
    expect(items()).toHaveLength(10);
    expect(items()[9]).toBe("34");
    fireEvent.click(button("25 earlier"));
    expect(items()).toHaveLength(20);
    expect(button("15 earlier")).toBeTruthy();
  });

  it("follows the entries for its state unless the run's is given, and says when there is nothing", () => {
    const { rerender } = render(<AgentActivityLog agents={agents} entries={[main("a", { status: "running" })]} />);
    expect(screen.getByText("Running")).toBeTruthy();
    rerender(<AgentActivityLog agents={agents} entries={[main("a")]} status="running" />);
    expect(screen.getByText("Running")).toBeTruthy();
    rerender(<AgentActivityLog agents={agents} entries={[main("a", { status: "failed" })]} />);
    expect(screen.getByText("Failed")).toBeTruthy();
    rerender(<AgentActivityLog agents={agents} entries={[]} />);
    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
  });
});
