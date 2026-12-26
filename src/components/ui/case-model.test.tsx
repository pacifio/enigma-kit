// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Box, Point } from "@/kernel";
import { CaseModel, caseReducer, nextEvent, readCase, routeCase, type CaseEvent, type CaseFile, type CaseState } from "./case-model";

const file: CaseFile = {
  id: "c", name: "Claim 1", stages: [{ id: "in", label: "Intake" }, { id: "pay", label: "Settlement" }],
  items: [{ id: "form", label: "Claim form" }, { id: "photos", label: "Photos" }],
  tasks: [
    { id: "read", stage: "in", label: "Read", kind: "agent", by: "Intake", entry: ["form"] },
    { id: "assess", stage: "in", label: "Assess", kind: "agent", by: "Assessor", entry: ["read", "photos"] },
    { id: "visit", stage: "in", label: "Visit", kind: "person", by: "Ada Lind", optional: true, verb: "Mark done", entry: ["read"] },
    { id: "ok", stage: "pay", label: "Payout", kind: "person", by: "Ada Lind", entry: ["clear"] },
  ],
  milestones: [{ id: "end", stage: "pay", label: "Settled", entry: ["ok", "clear"] }, { id: "clear", stage: "in", label: "Damage is clear", entry: ["assess"] }],
};
const after = (events: CaseEvent[], from: CaseState = {}) => events.reduce((s, e) => caseReducer(file, s, e), from);
const statuses = (s: CaseState) => Object.fromEntries([...readCase(file, s).tasks].map(([id, t]) => [id, t.status]));

describe("the case", () => {
  it("starts a task the moment everything it waits for is there, and not before", () => {
    expect(statuses({})).toEqual({ read: "queued", assess: "queued", visit: "queued", ok: "queued" });
    expect(statuses(after([{ type: "item", id: "form" }])).read).toBe("running");
    const read = after([{ type: "item", id: "form" }, { type: "done", id: "read" }]);
    expect(statuses(read).assess).toBe("queued");
    expect(readCase(file, read).tasks.get("assess")!.entry).toEqual([{ id: "read", label: "Read", met: true }, { id: "photos", label: "Photos", met: false }]);
    expect(statuses(after([{ type: "item", id: "photos" }], read)).assess).toBe("running");
  });
  it("comes to the same, whatever came first", () => {
    const a = after([{ type: "item", id: "form" }, { type: "item", id: "photos" }, { type: "done", id: "read" }]);
    const b = after([{ type: "item", id: "photos" }, { type: "item", id: "form" }, { type: "done", id: "read" }]);
    expect(statuses(a)).toEqual(statuses(b));
  });
  it("opens the next stage through a milestone, waits for the person, and closes", () => {
    const s = after([{ type: "item", id: "form" }, { type: "item", id: "photos" }, { type: "done", id: "read" }, { type: "done", id: "assess" }]);
    expect(readCase(file, s).milestones.get("clear")!.reached).toBe(true);
    expect(statuses(s).ok).toBe("waiting");
    const end = readCase(file, caseReducer(file, s, { type: "done", id: "ok" }));
    // The milestone listed first waits for one listed later
    expect([end.closed, end.milestones.get("end")!.reached, end.tasks.get("visit")!.status]).toEqual([true, true, "skipped"]);
  });
  it("leaves optional tasks alone until somebody plans them, and then has to do them", () => {
    const s = after([{ type: "item", id: "form" }, { type: "done", id: "read" }]);
    expect(readCase(file, s).tasks.get("visit")).toMatchObject({ status: "queued", unplanned: true });
    expect(caseReducer(file, s, { type: "done", id: "visit" })).toBe(s);
    const planned = caseReducer(file, s, { type: "plan", id: "visit" });
    expect(statuses(planned).visit).toBe("waiting");
    expect(caseReducer(file, planned, { type: "plan", id: "visit" })).toBe(planned);
    expect(readCase(file, after([{ type: "item", id: "photos" }, { type: "done", id: "assess" }, { type: "done", id: "ok" }], planned)).closed).toBe(false);
  });
  it("ignores what can't be, and events that come twice", () => {
    const start: CaseState = {};
    for (const e of [{ type: "done", id: "assess" }, { type: "plan", id: "read" }, { type: "item", id: "nope" }, { type: "retry", id: "read" }, { type: "fail", id: "ok", why: "x" }] as CaseEvent[]) expect(caseReducer(file, start, e)).toBe(start);
    const once = after([{ type: "item", id: "form" }]);
    expect(caseReducer(file, once, { type: "item", id: "form" })).toBe(once);
  });
  it("keeps why a task failed until it is tried again", () => {
    const s = after([{ type: "item", id: "form" }, { type: "fail", id: "read", why: "No access" }]);
    expect(readCase(file, s).tasks.get("read")).toMatchObject({ status: "failed", error: "No access" });
    expect(nextEvent(file, s)).toEqual({ type: "item", id: "photos" });
    expect(statuses(caseReducer(file, s, { type: "retry", id: "read" })).read).toBe("running");
  });
  it("says when nobody can go on", () => {
    const odd: CaseFile = { id: "o", name: "O", stages: [{ id: "a", label: "A" }], tasks: [{ id: "1", stage: "a", label: "One", kind: "agent", by: "X", entry: ["2"] }, { id: "2", stage: "a", label: "Two", kind: "agent", by: "X", entry: ["1", "typo"] }] };
    const look = readCase(odd, {});
    expect(look.stands).toBe(true);
    expect(look.tasks.get("2")!.entry[1]).toEqual({ id: "typo", label: "typo", met: false });
    expect(readCase(file, {}).stands).toBe(false);
  });
});

describe("lines", () => {
  // Three columns, the middle one with cards at uneven heights
  const box = (x: number, y: number, height = 60): Box => ({ x, y, width: 180, height });
  const boxes = new Map<string, Box>([["a", box(26, 0)], ["b", box(26, 72)], ["c", box(26, 144)], ["d", box(260, 0)], ["e", box(260, 72, 90)], ["f", box(260, 174)], ["g", box(494, 0)], ["h", box(494, 72)], ["i", box(494, 144)]]);
  const columns = [["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]];
  const link = (l: string) => ({ id: l, from: l[0], to: l[1] });
  const links = ["ab", "ac", "ad", "bd", "be", "ag", "ch", "bi", "df", "fg", "ga", "hb"].map(link);
  const routes = routeCase(boxes, columns, links);
  const parts = (id: string) => { const { points } = routes.get(id)!; return points.slice(1).map((p, i): [Point, Point] => [points[i], p]); };
  it("are all there, only turn at right angles, and cross no card", () => {
    expect(routes.size).toBe(links.length);
    for (const l of links) for (const [p, q] of parts(l.id)) {
      expect(Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeLessThan(0.01);
      for (const b of boxes.values()) {
        const hit = Math.max(p.x, q.x) > b.x + 1 && Math.min(p.x, q.x) < b.x + b.width - 1 && Math.max(p.y, q.y) > b.y + 1 && Math.min(p.y, q.y) < b.y + b.height - 1;
        expect(hit, `${l.id} runs through a card`).toBe(false);
      }
    }
  });
  it("never share a stretch unless they have an end in common", () => {
    links.forEach((l, i) => links.slice(i + 1).forEach((o) => {
      if (l.from === o.from || l.to === o.to) return;
      for (const [p, q] of parts(l.id)) for (const [r, s] of parts(o.id)) {
        const along = (k: "x" | "y", c: "x" | "y") => Math.abs(p[c] - q[c]) < 0.01 && Math.abs(r[c] - s[c]) < 0.01 && Math.abs(p[c] - r[c]) < 0.5 ? Math.min(Math.max(p[k], q[k]), Math.max(r[k], s[k])) - Math.max(Math.min(p[k], q[k]), Math.min(r[k], s[k])) : 0;
        expect(Math.max(along("x", "y"), along("y", "x")), `${l.id} lies on ${o.id}`).toBeLessThan(1);
      }
    }));
  });
  it("go straight down only from the card right above, when it is all there is to wait for", () => {
    expect(routes.get("df")!.side).toBe("left");
    expect(routeCase(boxes, columns, [link("ab")]).get("ab")).toMatchObject({ side: "top", points: [{ x: 116, y: 60 }, { x: 116, y: 72 }] });
    expect(routes.get("ab")!.side).toBe("left");
  });
});

const card = (name: RegExp) => screen.getByRole("button", { name });
const ready = after([{ type: "item", id: "form" }, { type: "item", id: "photos" }, { type: "done", id: "read" }, { type: "done", id: "assess" }]);

describe("the component", () => {
  it("says why a task hasn't started: on the card, on focus, and in its details", () => {
    vi.useFakeTimers();
    render(<CaseModel cases={[file]} defaultStates={{ c: after([{ type: "item", id: "form" }]) }} />);
    const assess = card(/^Assess/);
    expect(assess.getAttribute("aria-label")).toBe("Assess, Assessor, Waits for Read and Photos");
    fireEvent.pointerEnter(assess);
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.getByRole("tooltip").textContent).toBe("Waits for Read, Photos");
    vi.useRealTimers();
    fireEvent.click(assess);
    const list = within(screen.getByRole("dialog", { name: "Assess" })).getAllByRole("listitem");
    expect(list.map((l) => [l.textContent, within(l).getByRole("img").getAttribute("aria-label")])).toEqual([["Read", "Missing"], ["Photos", "Missing"]]);
  });
  it("approves, says why that failed, and closes the case", async () => {
    const onApprove = vi.fn().mockRejectedValueOnce(new Error("Nothing was paid")).mockResolvedValue(undefined);
    render(<CaseModel cases={[file]} defaultStates={{ c: ready }} onApprove={onApprove} />);
    const click = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Approve: Payout" })); });
    await click();
    expect(screen.getByRole("alert").textContent).toBe("Nothing was paid");
    await click();
    expect(onApprove.mock.lastCall).toEqual(["ok", "c"]);
    expect(screen.getByText("Closed")).toBeTruthy();
    expect(card(/^Milestone: Settled/).getAttribute("aria-label")).toBe("Milestone: Settled, reached");
    expect(card(/^Visit/).getAttribute("aria-label")).toBe("Visit, Ada Lind, Wasn't needed, optional");
  });
  it("plans an optional task", async () => {
    const onPlan = vi.fn();
    render(<CaseModel cases={[file]} defaultStates={{ c: ready }} onPlan={onPlan} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan: Visit" })); });
    expect(onPlan).toHaveBeenCalledWith("visit", "c");
    expect(screen.getByRole("button", { name: "Mark done: Visit" })).toBeTruthy();
  });
  it("only calls back when the app holds the state, and shows no button without a handler", async () => {
    const onApprove = vi.fn();
    const { rerender } = render(<CaseModel cases={[file]} states={{ c: ready }} />);
    expect(screen.queryByRole("button", { name: /^(Approve|Plan|Next step)/ })).toBeNull();
    rerender(<CaseModel cases={[file]} states={{ c: ready }} onApprove={onApprove} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Approve: Payout" })); });
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(card(/^Payout/).getAttribute("aria-label")).toContain("Needs you");
  });
  it("names what is missing when nobody can go on", () => {
    const odd: CaseFile = { ...file, tasks: file.tasks.map((t) => (t.id === "ok" ? { ...t, entry: ["clear", "visit"] } : t)) };
    render(<CaseModel cases={[odd]} defaultStates={{ c: ready }} />);
    expect(screen.getByText("Nobody can go on. Payout waits for Visit, which nobody planned.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plan: Visit" })).toBeTruthy();
  });
  it("steps through by hand, up to the person", () => {
    render(<CaseModel cases={[file]} />);
    expect(screen.getByText("Waits for Claim form and Photos")).toBeTruthy();
    const next = () => fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    next();
    expect(screen.getByText("1 running")).toBeTruthy();
    next(); next(); next();
    expect(screen.getByText("1 needs you")).toBeTruthy();
    next();
    expect(document.activeElement).toBe(card(/^Payout/));
  });
  it("shows several cases as tabs, each with a state of its own, and marks one behind that needs somebody", () => {
    const onSelectedChange = vi.fn();
    render(<CaseModel title="Claims" cases={[{ ...file, id: "a", name: "Claim A" }, { ...file, id: "b", name: "Claim B" }]} defaultStates={{ b: ready }} onSelectedChange={onSelectedChange} />);
    const [a, b] = screen.getAllByRole("tab");
    expect(b.textContent).toContain("Needs you");
    expect(screen.getByRole("tabpanel", { name: "Claim A" })).toBeTruthy();
    a.focus();
    fireEvent.keyDown(a, { key: "ArrowRight" });
    expect(onSelectedChange).toHaveBeenCalledWith("b");
    expect(card(/^Payout/).getAttribute("aria-label")).toContain("Needs you");
  });
  it("is one tab stop with arrow keys, folds a long stage without hiding what runs, is empty and loads", () => {
    const long: CaseFile = { id: "l", name: "L", stages: [{ id: "a", label: "A" }], items: [{ id: "x", label: "X" }], tasks: Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, stage: "a", label: `Task ${i}`, kind: "agent" as const, by: "X", entry: i === 7 ? [] : ["x"] })) };
    const { rerender } = render(<CaseModel cases={[long]} limit={2} />);
    const cards = () => screen.getAllByRole("button", { name: /^Task/ });
    expect(cards().map((c) => c.getAttribute("aria-label")!.slice(0, 6))).toEqual(["Task 0", "Task 1", "Task 7"]);
    expect(cards().filter((c) => c.tabIndex === 0)).toHaveLength(1);
    act(() => cards()[0].focus());
    fireEvent.keyDown(cards()[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(cards()[1]);
    fireEvent.click(screen.getByRole("button", { name: "6 more" }));
    expect(cards()).toHaveLength(9);
    rerender(<CaseModel cases={[]} />);
    expect(screen.getByText(/No open cases/)).toBeTruthy();
    rerender(<CaseModel cases={[]} loading />);
    expect(screen.queryByText(/No open cases/)).toBeNull();
  });
});
