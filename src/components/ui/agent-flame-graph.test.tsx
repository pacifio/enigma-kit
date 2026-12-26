// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { nestSpans, zoomTicks, type Agent, type Span } from "@/kernel";
import { AgentFlameGraph, flameView, layoutFlame } from "./agent-flame-graph";

const agents: Agent[] = [{ id: "lead", name: "Lead" }, { id: "a", name: "Ada", parentId: "lead" }, { id: "b", name: "Bo", parentId: "lead" }];
const s = (id: string, parentId: string | undefined, start: number, end?: number, more: Partial<Span> = {}): Span => ({ id, parentId, agentId: "lead", kind: "tool", name: id, status: end === undefined ? "running" : "done", start: start * 1000, end: end === undefined ? undefined : end * 1000, ...more });
const spans: Span[] = [
  s("root", undefined, 0, 100, { kind: "agent", name: "Fix it" }),
  s("fa", "root", 10, 50, { kind: "agent", agentId: "a", name: "Look" }), s("think", "fa", 10, 40, { kind: "llm", agentId: "a", cost: 0.3, tokensIn: 900 }), s("read", "think", 12, 20, { agentId: "a" }),
  s("fb", "root", 30, 80, { kind: "agent", agentId: "b", name: "Write" }), s("test", "fb", 40, 80, { agentId: "b", status: "failed", error: "1 of 12 failed", cost: 0.1 }),
];
const run = { agents, spans, startedAt: 0 };
const roots = (list = spans) => nestSpans(list).roots;
const rowsOf = (l: ReturnType<typeof layoutFlame>) => Object.fromEntries([...l.byId].map(([id, b]) => [id, b.row]));
const block = (id: string) => document.querySelector<HTMLElement>(`[data-block="${id}"]`)!;
const drawn = () => [...document.querySelectorAll<HTMLElement>("[data-block]")].map((b) => b.dataset.block);
const picture = () => document.querySelector(".ds-flame__axis")!.outerHTML + [...document.querySelectorAll<HTMLElement>("[data-block]")].map((b) => `${b.dataset.block} ${b.getAttribute("style")!.split(/; ?/).sort().join()} ${b.textContent}`).join("\n");

describe("layoutFlame", () => {
  it("moves a step that overlaps its neighbor down, below all that the neighbor holds", () => {
    expect(rowsOf(layoutFlame(roots(), "time", 0))).toEqual({ root: 0, fa: 1, think: 2, read: 3, fb: 4, test: 5 });
  });
  it("never lets two blocks cover each other", () => {
    let seed = 3;
    const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const list = [s("r", undefined, 0, 1000)];
    for (let i = 0; i < 400; i++) {
      const p = list[Math.floor(dice() * list.length)];
      const from = p.start / 1000 + dice() * 50;
      // Some outlive the one that started them
      list.push(s(`n${i}`, p.id, from, from + dice() * 80));
    }
    const all = [...layoutFlame(roots(list), "time", 0).byId.values()];
    const bad = all.filter((a) => all.some((b) => a !== b && a.row === b.row && a.from < b.to && b.from < a.to));
    expect(bad).toEqual([]);
  });
  it("adds up what is inside by cost, and ignores numbers that are none", () => {
    const l = layoutFlame(roots([...spans, s("odd", "fb", 1, 2, { cost: NaN }), s("minus", "fb", 1, 2, { cost: -4 })]), "cost", 0);
    expect([l.end, l.byId.get("fa")!.to, l.byId.get("fb")!.from].map((v) => Number(v.toFixed(3)))).toEqual([0.4, 0.3, 0.3]);
    expect(rowsOf(l)).toMatchObject({ fa: 1, fb: 1, test: 2 });
    // What cost nothing has no width and isn't drawn
    expect(flameView(l, null, [0, l.end], 800).spots.map((x) => x.block.id)).toEqual(["root", "fa", "think", "fb", "test"]);
  });
});

describe("flameView", () => {
  it("draws a few hundred blocks of 5,000, and all that failed", () => {
    const list = [s("r", undefined, 0, 1000), ...Array.from({ length: 5000 }, (_, i) => s(`n${i}`, "r", i * 0.2, i * 0.2 + 0.15, i === 4321 ? { status: "failed" } : {}))];
    const l = layoutFlame(roots(list), "time", 0);
    const { spots } = flameView(l, null, [0, l.end], 700);
    expect(spots.length).toBeLessThan(400);
    expect(spots.length).toBeGreaterThan(200);
    expect(spots.some((x) => x.block.id === "n4321")).toBe(true);
  });
  it("puts the zoomed step right below its parents, over the full width, without its neighbors", () => {
    const l = layoutFlame(roots(), "time", 0);
    const v = flameView(l, "fb", [30_000, 80_000], 700);
    expect(v.spots.map((x) => [x.block.id, x.start, x.width, x.row, !!x.over])).toEqual([["root", 0, 100, 0, true], ["fb", 0, 100, 1, false], ["test", 20, 80, 2, false]]);
    // Where a neighbor would be, to glide out from there
    expect(v.place("think")!.start).toBe(-40);
  });
});

describe("zoomTicks", () => {
  it("stays on round times inside a stretch, with digits when seconds are not enough", () => {
    const wide = zoomTicks([31_000, 84_000], 600);
    expect(wide.ticks.map(wide.label)).toEqual(["0:40", "0:50", "1:00", "1:10", "1:20"]);
    const near = zoomTicks([12_300, 13_100], 600);
    expect(near.ticks.map(near.label).slice(0, 3)).toEqual(["12.3s", "12.4s", "12.5s"]);
  });
});

describe("AgentFlameGraph", () => {
  it("returns to the exact start after zooming in and out twice", () => {
    render(<AgentFlameGraph run={run} />);
    const before = picture();
    for (let i = 0; i < 2; i++) {
      fireEvent.click(block("fb"));
      fireEvent.click(block("test"));
      expect(drawn()).toEqual(["root", "fb", "test"]);
      fireEvent.click(block("test"));
      expect(block("test").getAttribute("aria-current")).toBeNull();
      fireEvent.click(block("root"));
      expect(picture() === before).toBe(true);
    }
  });

  it("walks along rows, up and down, and zooms by keyboard without losing the focus", () => {
    const onZoomChange = vi.fn();
    render(<AgentFlameGraph run={run} onZoomChange={onZoomChange} />);
    expect(document.querySelectorAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
    act(() => block("root").focus());
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press("ArrowDown");
    expect(document.activeElement).toBe(block("fa"));
    press("ArrowDown");
    press("Enter");
    expect(onZoomChange).toHaveBeenLastCalledWith("think");
    expect(document.activeElement).toBe(block("think"));
    press("Escape");
    expect(onZoomChange).toHaveBeenLastCalledWith("fa");
    press("Escape");
    expect(onZoomChange).toHaveBeenLastCalledWith(null);
    expect(document.activeElement).toBe(block("fa"));
    press("ArrowUp");
    expect(document.activeElement).toBe(block("root"));
  });

  it("tells about the block that is pointed at, and how much the search found", () => {
    render(<AgentFlameGraph run={run} />);
    const line = () => document.querySelector(".ds-flame__line")!.textContent;
    expect(line()).toMatch(/^Whole run1m 40s, 6 steps/);
    fireEvent.pointerOver(block("test"));
    expect(line()).toMatch(/^testTool, BoFailedStarts at 0:40, 40s, 40% of the run, \$0.101 of 12 failed$/);
    fireEvent.pointerLeave(screen.getByRole("tree"));
    const field = screen.getByRole("searchbox", { name: "Find a step" });
    const places = [...document.querySelectorAll<HTMLElement>("[data-block]")].map((b) => b.getAttribute("style"));
    fireEvent.change(field, { target: { value: "ada" } });
    expect(line()).toMatch(/^3 steps match40s, 40% of the run/);
    expect(block("fb").dataset.hit).toBe("false");
    // Nothing moved
    expect([...document.querySelectorAll<HTMLElement>("[data-block]")].map((b) => b.getAttribute("style"))).toEqual(places);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(document.activeElement).toBe(block("fa"));
    fireEvent.change(field, { target: { value: "zzz" } });
    fireEvent.pointerLeave(screen.getByRole("tree"));
    act(() => field.focus());
    expect(line()).toMatch(/^Nothing matches “zzz”/);
    fireEvent.keyDown(field, { key: "Escape" });
    expect((field as HTMLInputElement).value).toBe("");
  });

  it("retries a failed step by button and by R, once, and says why it didn't work", async () => {
    let no = (_: Error) => {};
    const onRetry = vi.fn(() => new Promise((_, reject) => (no = reject)));
    render(<AgentFlameGraph run={run} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "1 failed" }));
    expect(document.activeElement).toBe(block("test"));
    fireEvent.keyDown(block("test"), { key: "r" });
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => no(new Error("The run is over")));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The run is over"));
  });

  it("says that the width isn't time any more, and when nothing was recorded", () => {
    const { rerender } = render(<AgentFlameGraph run={run} measure="cost" />);
    expect(screen.getByText("Width is cost, not time")).toBeTruthy();
    rerender(<AgentFlameGraph run={{ ...run, spans: spans.map((x) => ({ ...x, cost: undefined })) }} measure="cost" />);
    expect(screen.getByText("No cost was recorded for this run.")).toBeTruthy();
    rerender(<AgentFlameGraph run={{ ...run, spans: [] }} />);
    expect(screen.getByText(/No steps yet/)).toBeTruthy();
  });

  it("grows in steps while it runs, so the blocks that are done stand still", () => {
    const live = { ...run, spans: [s("root", undefined, 0, undefined, { kind: "agent" }), s("one", "root", 2, 5), s("two", "root", 6)] };
    const { rerender } = render(<AgentFlameGraph run={live} now={8000} />);
    const one = block("one").getAttribute("style");
    const two = block("two").getAttribute("style");
    rerender(<AgentFlameGraph run={live} now={9000} />);
    expect(block("one").getAttribute("style")).toBe(one);
    expect(block("two").getAttribute("style")).not.toBe(two);
  });
});
