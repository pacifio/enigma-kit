// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { spansAt } from "@/kernel";
import type { Agent, Run, Span } from "@/kernel";
import { AgentBranches, AgentBranchesReplay, branchLanes, branchSlots, contextAt } from "./agent-branches";

const agents: Agent[] = [{ id: "lead", name: "Lead" }, { id: "a", name: "Ada", parentId: "lead" }, { id: "b", name: "Bo", parentId: "lead" }];
const s = (id: string, agentId: string, start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "llm", name: id, status: end === undefined ? "running" : "done", start: start * 1000, end: end === undefined ? undefined : end * 1000, ...more });
const spans: Span[] = [
  s("root", "lead", 0, 40, { kind: "agent" }), s("plan", "lead", 0, 5, { parentId: "root" }), s("write", "lead", 30, 40, { parentId: "root" }),
  s("fa", "a", 5, 20, { kind: "agent", parentId: "root" }), s("read", "a", 6, 20, { parentId: "fa", tokensIn: 4000, tokensOut: 200 }),
  s("fb", "b", 5, 30, { kind: "agent", parentId: "root" }), s("compare", "b", 6, 18, { parentId: "fb" }), s("sum up", "b", 18, 30, { parentId: "fb" }),
];
const run: Run = { id: "r", title: "Report", status: "done", startedAt: 0, agents, spans };
const lane = (now: number, id: string, list = spans) => branchLanes({ agents, spans: list }, now * 1000).find((l) => l.agent.id === id)!;
const wires = () => [...document.querySelectorAll(".ds-twires .ds-wire")];

describe("branchLanes", () => {
  it("finds where the lead waits, and for whom", () => {
    const [w, ...more] = lane(40, "lead").waits;
    expect(more).toEqual([]);
    expect([w.start, w.end, w.goesOn, w.on.map((o) => o.agent)]).toEqual([5000, 30_000, false, ["b", "a"]]);
  });
  it("doesn't call it waiting while the lead has something to do itself", () => {
    const busy = [...spans, s("mail", "lead", 10, 15, { parentId: "root" })];
    expect(lane(40, "lead", busy).waits.map((w) => [w.start / 1000, w.end / 1000])).toEqual([[5, 10], [15, 30]]);
  });
  it("doesn't blame the wait on somebody the lead went on without", () => {
    const on = [...spans.filter((x) => x.id !== "sum up"), s("sum up", "b", 18, 38, { parentId: "fb" })].map((x) => (x.id === "fb" ? { ...x, end: 38_000 } : x.id === "write" ? { ...x, start: 21_000 } : x));
    expect(lane(40, "lead", on).waits.map((w) => [w.end / 1000, w.on.map((o) => o.agent)])).toEqual([[21, ["a"]]]);
  });
  it("shows a finished run as it stood at an earlier moment", () => {
    expect(lane(12, "lead").waits[0]).toMatchObject({ end: 12_000, goesOn: true });
    expect(lane(12, "b").steps.map((x) => [x.span.id, x.goesOn, x.span.status])).toEqual([["compare", true, "running"]]);
    // The lane is there from the beginning, or the card would grow while it plays
    expect(lane(1, "b").lives).toEqual([]);
    expect(spansAt([s("ask", "lead", 0, 9, { kind: "human" })], 3000)[0]).toMatchObject({ status: "waiting", end: undefined });
  });
  it("keeps the lead's line going for a child that comes back later", () => {
    const later = [...spans.filter((x) => x.id !== "fb"), s("fb", "b", 5, 60, { kind: "agent", parentId: "root" })];
    expect(lane(60, "lead", later).tail).toBe(60_000);
    expect(lane(60, "lead").tail).toBeUndefined();
    // It is still out
    expect(lane(50, "lead", later).tail).toBe(50_000);
  });
  it("survives agents that started each other, unknown parents and a missing agent span", () => {
    const odd = branchLanes({ agents: [{ id: "x", name: "X", parentId: "y" }, { id: "y", name: "Y", parentId: "x" }, { id: "z", name: "Z", parentId: "gone" }, { id: "idle", name: "Idle" }], spans: [s("1", "x", 0, 1), s("2", "y", 0, 1), s("3", "z", 1, 2, { parentId: "gone" })] }, 9000);
    expect(odd.map((l) => l.agent.id).sort()).toEqual(["x", "y", "z"]);
    expect(odd.find((l) => l.agent.id === "z")!.lives[0].parent).toBeUndefined();
  });
  it("takes the latest call for how full a context is, not the sum", () => {
    const calls = [4000, 9000].map((t, i) => s(`${i}`, "a", i * 10, i * 10 + 10, { tokensIn: t, tokensOut: 100 }));
    expect(contextAt(calls, "a", 20_000)).toBe(9100);
    // In between it fills up from what was there
    expect(contextAt(calls, "a", 15_000)).toBe(6600);
    expect(contextAt(calls, "b", 20_000)).toBeUndefined();
  });
});

describe("branchSlots", () => {
  const slots = (list: Span[], who: Agent[], needs?: Parameters<typeof branchSlots>[1]) => Object.fromEntries(branchSlots(branchLanes({ agents: who, spans: list }, 90_000), needs));
  const more: Agent[] = [...agents, { id: "c", name: "Cy", parentId: "lead" }];
  const again = [...spans.map((x) => (x.id === "root" ? { ...x, end: 60_000 } : x)), s("fc", "c", 41, 50, { kind: "agent", parentId: "root" })];

  it("uses a line again once it is free, but never the lead's", () => {
    expect(slots(again, more)).toEqual({ lead: 0, a: 1, b: 2, c: 1 });
  });
  it("keeps room for a name and a join that are longer than the work", () => {
    expect(slots(again, more, (l) => ({ name: l.agent.id === "a" ? 40_000 : 0, join: 0 })).c).toBe(2);
    expect(slots(again, more, () => ({ name: 0, join: 25_000 })).c).toBe(3);
  });
  it("doesn't move anybody while the run is played", () => {
    const at = (now: number) => [...branchSlots(branchLanes({ agents: more, spans: again }, now))].sort();
    expect(at(1000)).toEqual(at(60_000));
  });
});

describe("AgentBranches", () => {
  // jsdom has no layout, so the rows get a place by hand
  const layout = () => vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(20);

  it("is the same picture at the same moment, whatever was shown before", () => {
    const { container, rerender, unmount } = render(<AgentBranches run={run} now={12_000} />);
    // Everything but the order of the attributes
    const picture = () => [...container.querySelectorAll("*")].map((el) => `${el.tagName} ${[...el.attributes].map((a) => `${a.name}=${a.value}`).sort().join(" ")} ${el.children.length ? "" : el.textContent}`).join("\n");
    const before = picture();
    for (const now of [40_000, 0, 27_000]) rerender(<AgentBranches run={run} now={now} />);
    expect(picture() === before).toBe(false);
    rerender(<AgentBranches run={run} now={12_000} />);
    expect(picture() === before).toBe(true);
    unmount();
    // And it says so without a `now` once the run is over
    render(<AgentBranches run={run} />);
    expect(document.querySelector(".ds-branch__sum")!.textContent).toBe("Lead waited 25s for others, longest for Bo");
  });

  it("draws the join of a child that outlives its parent", () => {
    layout();
    const later = { ...run, spans: spans.map((x) => (x.id === "fb" || x.id === "sum up" ? { ...x, end: 60_000 } : x)) };
    render(<AgentBranches run={later} now={50_000} />);
    // Two forks, and Ada is back
    expect(wires()).toHaveLength(3);
    document.body.innerHTML = "";
    render(<AgentBranches run={later} />);
    expect(wires()).toHaveLength(4);
    expect(document.querySelector('[data-node="tail:lead"]')!.getAttribute("data-dashed")).toBe("true");
  });

  it("says who is waited for, and until when, in the card of the wait", () => {
    render(<AgentBranches run={run} />);
    fireEvent.click(screen.getByRole("button", { name: "Lead waited for Bo and Ada, 25s" }));
    expect(screen.getByRole("dialog", { name: "Waited" }).textContent).toMatch(/Since0:05For25sBoBack at 0:30AdaBack at 0:20/);
  });

  it("is one tab stop, with arrows from bar to bar", () => {
    render(<AgentBranches run={run} />);
    expect(document.querySelectorAll('.ds-time__bar[tabindex="0"]')).toHaveLength(1);
    const first = screen.getByRole("button", { name: /^plan/ });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement!.getAttribute("aria-label")).toMatch(/^Lead waited/);
  });

  it("folds many agents, but never one at work or the ones it came from", () => {
    const many: Agent[] = [{ id: "lead", name: "Lead" }, ...Array.from({ length: 20 }, (_, i) => ({ id: `k${i}`, name: `K${i}`, parentId: i === 19 ? "k18" : "lead" }))];
    const work = [s("root", "lead", 0, undefined, { kind: "agent" }), ...many.slice(1).map((a, i) => s(`f${i}`, a.id, 1, i === 19 ? undefined : 2, { kind: "agent", parentId: i === 19 ? "f18" : "root" }))];
    render(<AgentBranches run={{ ...run, status: "running", agents: many, spans: work }} now={9000} limit={4} />);
    expect([...document.querySelectorAll(".ds-time__names li")].map((l) => l.textContent!.split(",")[0])).toEqual(["Lead", "K0", "K18", "K19"]);
    fireEvent.click(screen.getByRole("button", { name: "17 more agents" }));
    expect(document.querySelectorAll(".ds-time__names li")).toHaveLength(21);
  });

  it("lets those the lead waits for join together, and counts them", () => {
    const { rerender } = render(<AgentBranches run={run} now={12_000} />);
    const count = () => document.querySelector(".ds-branch__back")?.textContent;
    expect(count()).toBeUndefined();
    // Ada is done, but the lead waits for both
    rerender(<AgentBranches run={run} now={22_000} />);
    expect(count()).toBeUndefined();
    rerender(<AgentBranches run={run} now={35_000} />);
    expect(count()).toBe("2/2");
    // Over: everyone has arrived, however late the last one was
    rerender(<AgentBranches run={{ ...run, spans: spans.map((x) => (x.id === "fb" || x.id === "sum up" ? { ...x, end: 60_000 } : x)) }} />);
    expect(document.querySelector(".ds-branch__back [data-all]")!.textContent).toBe("2/2");
  });

  it("shows only the last stretch in a window, and what is out of it can't be focused", () => {
    render(<AgentBranches run={run} now={40_000} window={15_000} />);
    expect(screen.queryByRole("button", { name: /^plan/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^read, Ada/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^sum up, Bo/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^write, Lead/ })).toBeTruthy();
  });

  it("lets a branch that starts a little later leave outside the one above it, not through it", () => {
    layout();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
    const soon = spans.map((x) => (x.id === "fb" ? { ...x, start: 6000 } : x));
    render(<AgentBranches run={{ ...run, spans: soon }} />);
    const [ada, , bo] = wires().map((w) => Number(/^M([\d.]+)/.exec(w.querySelector("path")!.getAttribute("d")!)![1]));
    expect(bo).toBeLessThan(ada);
    vi.restoreAllMocks();
  });

  it("says in the title bar that it is over, and how it went", () => {
    render(<AgentBranches run={run} />);
    expect(document.querySelector(".ds-branch__brief")!.textContent).toBe("Done · Lead waited 25s for others, longest for Bo");
  });

  it("lights a branch by its step, and nothing once that step is gone", () => {
    const { rerender } = render(<AgentBranches run={run} now={40_000} />);
    const pale = () => [...document.querySelectorAll(".ds-branch__lane[data-dim] > ul")].map((l) => l.getAttribute("aria-label"));
    act(() => screen.getByRole("button", { name: /^read, Ada/ }).focus());
    expect(pale()).toEqual(["Lead", "Bo"]);
    rerender(<AgentBranches run={run} now={2000} />);
    expect(pale()).toEqual([]);
  });

  it("shows the end of the round before while a new one begins, for the eye alone", () => {
    const { rerender } = render(<AgentBranches run={run} now={4000} window={20_000} again={45_000} />);
    const tape = () => [...document.querySelectorAll(".ds-time__slide .ds-time__bar")].map((b) => b.getAttribute("data-bar"));
    expect(tape()).toEqual(["wait:lead:5000:gone", "write:gone", "sum up:gone", "plan"]);
    // Only what is happening now can be reached
    expect(screen.getAllByRole("button", { name: /Lead|Ada|Bo/ })).toHaveLength(1);
    rerender(<AgentBranches run={run} now={30_000} window={20_000} again={45_000} />);
    expect(tape().some((id) => id!.endsWith(":gone"))).toBe(false);
  });

  it("says in the title bar of a window who is at work", () => {
    const { rerender } = render(<AgentBranches run={run} now={12_000} window={20_000} />);
    const brief = () => document.querySelector(".ds-branch__brief")!.textContent;
    expect(brief()).toBe("2 sub-agents at work");
    rerender(<AgentBranches run={run} now={33_000} window={20_000} />);
    expect(brief()).toBe("Lead at work");
    rerender(<AgentBranches run={run} now={40_000} window={20_000} />);
    expect(brief()).toBe("Done · 2 sub-agents");
  });

  it("keeps a place in the context list for an agent that hasn't started", () => {
    const { rerender } = render(<AgentBranches run={run} now={2000} contextLimit={10_000} />);
    const list = () => [...document.querySelectorAll(".ds-branch__fill li")].map((l) => l.textContent);
    expect(list()).toEqual([expect.stringContaining("Nothing yet")]);
    rerender(<AgentBranches run={run} contextLimit={10_000} />);
    expect(list()).toEqual([expect.stringContaining("42% full")]);
  });

  it("says that nobody started, and counts a failure in words", () => {
    const { rerender } = render(<AgentBranches run={{ ...run, spans: [] }} />);
    expect(screen.getByText(/No agents yet/)).toBeTruthy();
    rerender(<AgentBranches run={{ ...run, spans: spans.map((x) => (x.id === "compare" ? { ...x, status: "failed" } : x)) }} />);
    expect(screen.getByText("1 failed")).toBeTruthy();
  });
});

describe("AgentBranchesReplay", () => {
  it("plays with its own clock, stops at the end and starts over", () => {
    vi.useFakeTimers({ now: 5_000_000 });
    const pass = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };
    const onAtChange = vi.fn();
    render(<AgentBranchesReplay run={run} speed={10} defaultAt={10_000} onAtChange={onAtChange} />);
    const slider = screen.getByRole<HTMLInputElement>("slider");
    pass(2000);
    expect(onAtChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    pass(1000);
    const at = onAtChange.mock.lastCall![0] as number;
    expect(at).toBeGreaterThan(18_000);
    expect(at).toBeLessThan(23_000);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    pass(1000);
    expect(onAtChange.mock.lastCall![0]).toBe(at);
    fireEvent.change(slider, { target: { value: "39000" } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    pass(1000);
    expect(slider.getAttribute("aria-valuetext")).toBe("0:40 of 0:40");
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onAtChange.mock.lastCall![0]).toBeLessThan(5000);
    vi.useRealTimers();
  });

  it("starts over after a rest, if it is told to", () => {
    vi.useFakeTimers({ now: 5_000_000 });
    const pass = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };
    const onAtChange = vi.fn();
    render(<AgentBranchesReplay run={run} speed={10} defaultAt={39_000} onAtChange={onAtChange} autoPlay loop />);
    pass(1000);
    expect(onAtChange.mock.lastCall![0]).toBe(40_000);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    pass(2000);
    expect(onAtChange.mock.lastCall![0]).toBeLessThan(20_000);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const at = onAtChange.mock.lastCall![0];
    pass(3000);
    expect(onAtChange.mock.lastCall![0]).toBe(at);
    vi.useRealTimers();
  });
});
