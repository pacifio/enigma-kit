// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { slidingTicks } from "@/kernel";
import type { Handoff, Span } from "@/kernel";
import { AgentLanes, agentLanes, handoffEnds } from "./agent-lanes";

const MIN = 60_000;
const NOW = 60 * MIN;
const agents = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder" }, { id: "idle", name: "Writer" }];
const task = (id: string, agentId: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "agent", name: `Do ${id}`, status: to === undefined ? "running" : "done", start: from * MIN, end: to === undefined ? undefined : to * MIN, ...more });
const spans = [task("a", "lead", 35, 45), task("b", "lead", 46, undefined, { kind: "human", status: "waiting", detail: "Six lines." }), task("c", "coder", 45.5), task("d", "idle", 40, 50, { status: "failed", error: "No disk space" })];
const handoffs: Handoff[] = [{ id: "h", from: "lead", to: "coder", at: 45 * MIN }];
const run = { agents, spans, handoffs, startedAt: new Date(2026, 11, 11, 9).getTime() };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const bar = (id: string) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
const lane = (name: string) => [...document.querySelectorAll(".ds-time__names > li")].find((l) => l.querySelector("[title]")!.textContent === name)!;

describe("agentLanes", () => {
  it("knows what each agent is at, and lets go of what has left the window", () => {
    const [lead, coder, idle] = agentLanes(agents, spans, 46 * MIN, NOW);
    expect([lead.state, coder.state, idle.state]).toEqual(["waiting", "running", "free"]);
    expect(lead.tasks.map((t) => t.span.id)).toEqual(["b"]);
  });
  it("gives overlapping tasks rows, and keeps the row when the first one has left", () => {
    const two = [task("x", "lead", 0, 20), task("y", "lead", 10)];
    expect(agentLanes(agents, two, 0, NOW)[0].tasks.map((t) => t.row)).toEqual([0, 1]);
    expect(agentLanes(agents, two, 30 * MIN, NOW)[0].tasks).toMatchObject([{ row: 1, span: { id: "y" } }]);
  });
  it("leaves out steps inside a task and what is still ahead", () => {
    expect(agentLanes(agents, [task("s", "lead", 1, 2, { kind: "tool" }), task("q", "lead", 1, undefined, { status: "queued" })], 0, NOW)[0].tasks).toEqual([]);
  });
});

describe("handoffEnds", () => {
  it("joins what the sender was on with what the receiver began", () => {
    expect(handoffEnds(handoffs, spans, 0).map((w) => [w.from.id, w.to.id, w.at / MIN])).toEqual([["a", "c", 45]]);
    expect(handoffEnds([{ id: "x", from: "coder", to: "lead", at: 59 * MIN }], spans, 0)).toEqual([]);
  });
});

describe("slidingTicks", () => {
  it("stays on the same round times while the window moves", () => {
    const at = (from: number) => slidingTicks(run.startedAt, from * MIN, (from + 30) * MIN, 400);
    expect(at(33).ticks.filter((t) => t <= 60 * MIN)).toEqual(at(30).ticks.filter((t) => t >= 33 * MIN));
    expect(at(30).label(at(30).ticks[0])).toMatch(/^9:30/);
    const short = slidingTicks(run.startedAt, 61_000, 181_000, 300);
    expect(short.ticks.map((t) => short.label(t))).toEqual(["1:30", "2:00", "2:30", "3:00"]);
  });
});

describe("AgentLanes", () => {
  it("lets a second pass by moving two layers and touching no bar", () => {
    const { rerender } = render(<AgentLanes run={run} now={NOW} onApprove={() => {}} />);
    const layers = [...document.querySelectorAll<HTMLElement>(".ds-time__slide")];
    expect(layers.map((l) => l.style.transform)).toEqual(["translateX(0%)", "translateX(0%)"]);
    const inside = new MutationObserver(() => {});
    for (const l of layers) inside.observe(l, { subtree: true, childList: true, attributes: true, characterData: true });
    rerender(<AgentLanes run={run} now={NOW + 18_000} onApprove={() => {}} />);
    const changed = inside.takeRecords();
    expect(changed.map((r) => [layers.includes(r.target as HTMLElement), r.attributeName])).toEqual([[true, "style"], [true, "style"]]);
    expect(layers[1].style.transform).toBe("translateX(-1%)");
  });

  it("says who is free, and what the others are on since when", () => {
    render(<AgentLanes run={run} now={NOW} />);
    expect(lane("Writer").querySelector("small")!.textContent).toBe("Free");
    expect(lane("Coder").querySelector("small")).toBeNull();
    expect(lane("Coder").lastElementChild!.textContent).toBe(", Running");
    expect(document.querySelector('[data-now="c"]')!.textContent).toBe("Do c15m");
    expect(document.querySelector('[data-now="b"]')!.textContent).toBe("Needs you14m");
  });

  it("carries the answers on the bar when it is long enough, otherwise in its card", () => {
    const { rerender } = render(<AgentLanes run={run} now={NOW} onApprove={() => {}} onReject={() => {}} />);
    expect(button("Approve: Do b")).toBeTruthy();
    rerender(<AgentLanes run={run} now={48 * MIN} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.queryByRole("button", { name: "Approve: Do b" })).toBeNull();
    fireEvent.click(bar("b"));
    expect(screen.getByRole("dialog").textContent).toContain("Six lines.");
    expect(button("Approve")).toBeTruthy();
    expect(button("Reject")).toBeTruthy();
  });

  it("sends an answer once and opens the card with the reason when it fails", async () => {
    let fail = (_: Error) => {};
    const onApprove = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<AgentLanes run={run} now={NOW} onApprove={onApprove} />);
    fireEvent.click(button("Approve: Do b"));
    fireEvent.click(button("Approve: Do b"));
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(spans[1]);
    await act(async () => fail(new Error("The run was stopped.")));
    expect(screen.getByRole("alert").textContent).toBe("The run was stopped.");
    expect(screen.getByRole("dialog", { name: "Do b" })).toBeTruthy();
  });

  it("opens any block, with its error and Open, and has no answers for what is over", () => {
    const onOpen = vi.fn();
    render(<AgentLanes run={run} now={NOW} onApprove={() => {}} onOpen={onOpen} />);
    fireEvent.click(button(/^Writer, Failed: Do d, 10 minutes/));
    expect(screen.getByRole("dialog").textContent).toContain("No disk space");
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    fireEvent.click(button("Open"));
    expect(onOpen).toHaveBeenCalledWith(spans[3]);
  });

  it("gives the focus back to the block on Escape", () => {
    render(<AgentLanes run={run} now={NOW} onApprove={() => {}} />);
    bar("b").focus();
    fireEvent.click(bar("b"));
    screen.getByRole("dialog").focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bar("b"));
  });

  it("is one tab stop with arrows from block to block", () => {
    render(<AgentLanes run={run} now={NOW} />);
    expect(document.querySelectorAll('button[tabindex="0"]')).toHaveLength(1);
    bar("a").focus();
    fireEvent.keyDown(bar("a"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(bar("b"));
    fireEvent.keyDown(bar("b"), { key: "End" });
    expect(document.activeElement).toBe(bar("d"));
  });

  it("keeps whoever needs a person in sight, and says when there is nobody", () => {
    const crowd = Array.from({ length: 12 }, (_, i) => ({ id: `w${i}`, name: `Worker ${i}` }));
    const { rerender } = render(<AgentLanes run={{ agents: crowd, startedAt: 0, spans: [task("z", "w9", 50, undefined, { status: "waiting" })] }} now={NOW} limit={4} />);
    expect([...document.querySelectorAll(".ds-time__names > li")].map((l) => l.querySelector("[title]")!.textContent)).toEqual(["Worker 0", "Worker 1", "Worker 2", "Worker 9"]);
    fireEvent.click(button("8 more agents"));
    expect(document.querySelectorAll(".ds-time__names > li")).toHaveLength(12);
    rerender(<AgentLanes run={{ agents: [], spans: [], startedAt: 0 }} now={NOW} />);
    expect(screen.getByText(/No agents yet/)).toBeTruthy();
  });

  it("follows the clock when nobody gives it the time", () => {
    vi.useFakeTimers({ now: run.startedAt + NOW });
    render(<AgentLanes run={run} />);
    act(() => void vi.advanceTimersByTime(18_000));
    expect(document.querySelectorAll<HTMLElement>(".ds-time__slide")[1].style.transform).toBe("translateX(-1%)");
    vi.useRealTimers();
  });
});
