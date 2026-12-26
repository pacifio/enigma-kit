// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HandoffSwimlanes, planSwim, swimStep, type SwimPlan, type SwimStep } from "./handoff-swimlanes";

const lanes = [{ id: "you", name: "You", kind: "person" as const }, { id: "coder", name: "Coder" }, { id: "tester", name: "Tester" }];
const step = (id: string, agentId: string, status: SwimStep["status"], dependsOn?: string[], more: Partial<SwimStep> = {}): SwimStep => ({ id, agentId, name: `Do ${id}`, status, dependsOn, ...more });
const run = [
  step("fix", "coder", "done", []), step("test", "tester", "failed", undefined, { error: "41.61" }), step("again", "coder", "running"),
  step("ok", "you", "waiting", ["fix"], { kind: "human", detail: "Six lines" }), step("merge", "coder", "queued", ["again", "ok"]),
];
const box = (id: string) => document.querySelector<HTMLElement>(`[data-step="${id}"]`)!;

/** What a line may not touch: a box, or a diamond with the name under it */
function hits({ places, wires }: SwimPlan) {
  const out: string[] = [];
  for (const w of wires) {
    for (let i = 1; i < w.points.length; i++) {
      const [a, b] = [w.points[i - 1], w.points[i]];
      const [x0, x1, y0, y1] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
      for (const p of places.values()) {
        // A line meets its own two boxes, and only at their sides
        const own = p.step.id === w.from || p.step.id === w.to;
        const mark = p.step.kind === "human";
        const parts = mark ? [{ x: p.box.x, y: p.box.y + 45, width: p.box.width, height: 16 }, { x: p.box.x + 65, y: p.box.y + 8, width: 34, height: 34 }] : [p.box];
        for (const r of parts) if (x1 > r.x + (own ? 0.01 : -2) && x0 < r.x + r.width - (own ? 0.01 : -2) && y1 > r.y + 0.01 && y0 < r.y + r.height - 0.01) out.push(`${w.id} through ${p.step.id}`);
      }
    }
  }
  return out;
}
/** Two lines on top of each other that have neither beginning nor end in common */
function shared({ wires }: SwimPlan) {
  const down = wires.flatMap((w) => w.points.slice(1).flatMap((p, i) => (p.x === w.points[i].x ? [{ w, x: p.x, from: Math.min(p.y, w.points[i].y), to: Math.max(p.y, w.points[i].y) }] : [])));
  return down.flatMap((a, i) => down.slice(i + 1).filter((b) => a.x === b.x && a.from < b.to && b.from < a.to && a.w.from !== b.w.from && a.w.to !== b.w.to).map((b) => `${a.w.id} on ${b.w.id}`));
}
/** The same graphs every time, but many of them */
function graph(seed: number) {
  let n = seed * 7919 + 13;
  const next = (max: number) => (n = (n * 48271) % 2147483647) % max;
  const some = Array.from({ length: 2 + next(5) }, (_, i) => ({ id: `l${i}` }));
  const steps = Array.from({ length: 4 + next(16) }, (_, i): SwimStep => ({ id: `s${i}`, agentId: `l${next(some.length)}`, name: "", status: "done", kind: next(4) === 0 ? "human" : undefined, dependsOn: i ? Array.from({ length: 1 + next(3) }, () => `s${next(i)}`) : [] }));
  return { some, steps };
}

describe("planSwim", () => {
  it("puts a step behind everything it waits for, in its own lane", () => {
    const { places } = planSwim(lanes, run);
    expect(["fix", "test", "again", "ok", "merge"].map((id) => [places.get(id)!.column, places.get(id)!.lane])).toEqual([[0, 1], [1, 2], [2, 1], [1, 0], [3, 1]]);
  });

  it("never runs a line through a box, whatever the graph", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { some, steps } = graph(seed);
      const plan = planSwim(some, steps, seed % 2 ? 1200 : 0);
      expect(plan.wires.length).toBeGreaterThan(0);
      expect([seed, hits(plan)]).toEqual([seed, []]);
      expect([seed, shared(plan)]).toEqual([seed, []]);
    }
  });

  it("goes around a box that stands in the way", () => {
    const plan = planSwim([{ id: "a" }], [step("1", "a", "done", []), step("2", "a", "done"), step("3", "a", "done", ["1", "2"])]);
    const long = plan.wires.find((w) => w.id === "1>3")!;
    expect(long.points).toHaveLength(6);
    expect(hits(plan)).toEqual([]);
  });

  it("stacks two steps of a lane that come at the same point", () => {
    const { rows, places } = planSwim([{ id: "a" }], [step("1", "a", "done", []), step("2", "a", "done", ["1"]), step("3", "a", "done", ["1"])]);
    expect(rows).toEqual([2]);
    expect(places.get("3")!.box.y - places.get("2")!.box.y).toBe(84);
  });

  it("cuts loops, and leaves out what it doesn't know", () => {
    const { wires, back, places } = planSwim(lanes, [step("1", "coder", "done", ["2", "gone"]), step("2", "tester", "done", ["1"]), step("1", "coder", "done"), step("9", "nobody", "done")]);
    expect([wires.length, back.length, places.size]).toEqual([1, 1, 2]);
  });
});

describe("swimStep", () => {
  it("walks to the nearest step in each direction", () => {
    const { places } = planSwim(lanes, run);
    const go = (key: string, from: string) => swimStep(key, from, places);
    expect([go("ArrowRight", "fix"), go("ArrowDown", "ok"), go("ArrowLeft", "merge"), go("End", "fix"), go("Home", "merge"), go("ArrowLeft", "fix"), go("a", "fix")]).toEqual(["ok", "test", "again", "merge", "fix", undefined, undefined]);
  });
});

describe("HandoffSwimlanes", () => {
  it("shows both facts about a failed step whose work was handed on, and doesn't call the run failed", () => {
    const { rerender } = render(<HandoffSwimlanes lanes={lanes} steps={run} />);
    expect(box("test").textContent).toContain("Failed, handed on");
    fireEvent.click(box("test"));
    const card = screen.getByRole("dialog").textContent;
    expect(card).toContain("It failed, and Coder went on with “Do again”.");
    expect(card).toContain("41.61");
    expect(document.querySelector(".ds-hand header")!.textContent).toBe("HandoffsNeeds you");
    rerender(<HandoffSwimlanes lanes={lanes} steps={[step("fix", "coder", "done", []), step("test", "tester", "failed"), step("again", "coder", "queued")]} />);
    expect(box("test").textContent).not.toContain("handed on");
    expect(document.querySelector(".ds-hand header")!.textContent).toBe("HandoffsFailed");
  });

  it("decides an approval in place, once, and says why when it didn't arrive", async () => {
    let fail = (_: Error) => {};
    const onApprove = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<HandoffSwimlanes lanes={lanes} steps={run} onApprove={onApprove} onReject={() => {}} />);
    expect(box("ok").dataset.shape).toBe("diamond");
    fireEvent.click(box("ok"));
    const approve = screen.getByRole("button", { name: "Approve" });
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(run[3]);
    await act(async () => fail(new Error("The run was stopped.")));
    expect(screen.getByRole("alert").textContent).toBe("The run was stopped.");
    fireEvent.click(box("fix"));
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("closes the card once the answer is in", async () => {
    render(<HandoffSwimlanes lanes={lanes} steps={run} onApprove={() => Promise.resolve()} />);
    fireEvent.click(box("ok"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Approve" })));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is one tab stop that walks across the diagram", () => {
    render(<HandoffSwimlanes lanes={lanes} steps={run} />);
    expect(document.querySelectorAll('[data-step][tabindex="0"]')).toHaveLength(1);
    act(() => box("fix").focus());
    fireEvent.keyDown(box("fix"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(box("ok"));
    expect(box("ok").getAttribute("aria-label")).toBe("Do ok, You, Needs you");
  });

  it("draws an arrow only where work changes hands", () => {
    render(<HandoffSwimlanes lanes={lanes} steps={[step("1", "coder", "done", []), step("2", "coder", "done"), step("3", "tester", "done")]} />);
    expect(document.querySelectorAll(".ds-hand__wires .ds-wire")).toHaveLength(3);
  });

  it("says what will be here when there is nothing", () => {
    render(<HandoffSwimlanes lanes={lanes} steps={[]} />);
    expect(screen.getByText(/^Nothing to hand over yet/)).toBeTruthy();
  });
});
