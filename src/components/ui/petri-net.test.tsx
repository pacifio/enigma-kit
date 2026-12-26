// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/kernel";
import { arcsOf, canStart, deadlock, failStep, finishStep, isThrough, layoutNet, nextBeat, PetriNet, readNet, startNet, startStep, type Net, type NetState } from "./petri-net";

const ada = { name: "Ada Lind" };
/** Two agents, one database */
const shared: Net = {
  places: [{ id: "a", label: "Cart due", tokens: 1 }, { id: "b", label: "Load due", tokens: 1 }, { id: "db", label: "Database", tokens: 1 }, { id: "a2", label: "Cart fine" }, { id: "b2", label: "Load fine" }, { id: "out", label: "Released", end: true }],
  steps: [
    { id: "cart", label: "Cart tests", inputs: ["a", "db"], outputs: ["db", "a2"] },
    { id: "load", label: "Load test", inputs: ["b", "db"], outputs: ["db", "b2"] },
    { id: "go", label: "Release", inputs: ["a2", "b2"], outputs: ["out"], person: ada },
  ],
};
/** Each takes one lock and then needs the other's */
const locks: Net = {
  places: [{ id: "repo", label: "Repo lock", tokens: 1 }, { id: "db", label: "Database lock", tokens: 1 }, { id: "x", label: "Coder has the repo" }, { id: "y", label: "Tester has the database" }, { id: "done", label: "Done", end: true }],
  steps: [
    { id: "t1", label: "Open the repo", inputs: ["repo"], outputs: ["x"] }, { id: "t2", label: "Reserve", inputs: ["db"], outputs: ["y"] },
    { id: "m", label: "Migrate", inputs: ["x", "db"], outputs: ["done", "repo", "db"] }, { id: "t", label: "Test", inputs: ["y", "repo"], outputs: ["done", "repo", "db"] },
  ],
};
const step = (net: Net, id: string) => net.steps.find((s) => s.id === id)!;
const sum = (s: NetState) => Object.values(s.tokens).reduce((a, b) => a + b, 0);

describe("the rule", () => {
  it("starts a step only when every input holds a token, and takes one from each", () => {
    const s0 = startNet({ ...shared, places: shared.places.map((p) => (p.id === "a" ? { ...p, tokens: 0 } : p)) });
    expect(canStart(s0, step(shared, "cart"))).toBe(false);
    expect(startStep(shared, s0, "cart")).toBe(s0);
    const s1 = startStep(shared, startNet(shared), "cart");
    expect([s1.tokens.a, s1.tokens.db, s1.tokens.b, s1.working]).toEqual([0, 0, 1, ["cart"]]);
    const s2 = finishStep(shared, s1, "cart");
    expect([s2.tokens.db, s2.tokens.a2, s2.working, s2.done.cart]).toEqual([1, 1, [], 1]);
    expect(finishStep(shared, s2, "cart")).toBe(s2);
  });
  it("never gives one token to two agents, whoever asks first", () => {
    for (const [first, second] of [["cart", "load"], ["load", "cart"]]) {
      const s = startStep(shared, startStep(shared, startNet(shared), first), second);
      expect(s.working).toEqual([first]);
      expect(Math.min(...Object.values(s.tokens))).toBeGreaterThanOrEqual(0);
    }
  });
  it("keeps to that through every order of starts and ends", () => {
    // Everything that can happen from the start, not one lucky order
    const seen = new Set<string>();
    const visit = (s: NetState) => {
      const key = JSON.stringify([s.tokens, [...s.working].sort()]);
      if (seen.has(key)) return;
      seen.add(key);
      expect(s.working.includes("cart") && s.working.includes("load")).toBe(false);
      expect(Object.values(s.tokens).every((n) => n >= 0)).toBe(true);
      for (const t of shared.steps) for (const next of [startStep(shared, s, t.id), finishStep(shared, s, t.id)]) if (next !== s) visit(next);
    };
    visit(startNet(shared));
    expect(seen.size).toBeGreaterThan(8);
  });
  it("needs two tokens where a place is listed twice, and gives them back when it breaks off", () => {
    const two: Net = { places: [{ id: "a", label: "A", tokens: 1 }], steps: [{ id: "s", label: "S", inputs: ["a", "a"], outputs: [] }] };
    expect(canStart(startNet(two), two.steps[0])).toBe(false);
    const full = startNet({ ...two, places: [{ id: "a", label: "A", tokens: 2 }] });
    const works = startStep(two, full, "s");
    expect(sum(works)).toBe(0);
    const broke = failStep(two, works, "s", "No network");
    expect([broke.tokens.a, broke.failed?.s, broke.working]).toEqual([2, "No network", []]);
    expect(startStep(two, broke, "s").failed).toEqual({});
  });
  it("plays beat by beat, leaves people alone, and lets the one who had fewer turns go first", () => {
    let s = startNet(shared);
    for (const working of [["cart"], [], ["load"], []]) { s = nextBeat(shared, s); expect(s.working).toEqual(working); }
    expect(canStart(s, step(shared, "go"))).toBe(true);
    expect(nextBeat(shared, s)).toBe(s);
    const again = { ...startNet(shared), done: { cart: 2 } };
    expect(nextBeat(shared, again).working).toEqual(["load"]);
  });
});

describe("a deadlock", () => {
  const jam = nextBeat(locks, nextBeat(locks, startNet(locks)));
  it("is found, with who waits for what", () => {
    expect(jam.tokens).toMatchObject({ x: 1, y: 1, repo: 0, db: 0 });
    expect(deadlock(locks, jam)).toEqual({ waits: [{ step: "m", missing: ["db"] }, { step: "t", missing: ["repo"] }], left: ["x", "y"] });
  });
  it("is not a net that is through, works, waits for a person, or has a failed step", () => {
    const ready = [1, 2, 3, 4].reduce((s) => nextBeat(shared, s), startNet(shared));
    expect(deadlock(shared, ready)).toBeNull();
    const end = finishStep(shared, startStep(shared, ready, "go"), "go");
    // The database is still there, and that is fine
    expect([end.tokens.db, deadlock(shared, end), isThrough(shared, end)]).toEqual([1, null, true]);
    expect(deadlock(locks, nextBeat(locks, startNet(locks)))).toBeNull();
    expect(deadlock(shared, failStep(shared, startStep(shared, startNet(shared), "cart"), "cart", "x"))).toBeNull();
  });
  it("shows when one branch is through and the other is stuck, and when a token leads nowhere", () => {
    const half: Net = { places: [{ id: "a", label: "A", tokens: 1 }, { id: "gone", label: "Gone" }, { id: "end", label: "End", tokens: 1, end: true }], steps: [{ id: "s", label: "S", inputs: ["a", "gone"], outputs: ["end"] }] };
    expect(deadlock(half, startNet(half))).toEqual({ waits: [{ step: "s", missing: ["gone"] }], left: ["a"] });
    const dead: Net = { places: [{ id: "a", label: "A", tokens: 1 }, { id: "b", label: "B" }], steps: [{ id: "s", label: "S", inputs: ["b"], outputs: ["b"] }] };
    expect(deadlock(dead, startNet(dead))).toEqual({ waits: [], left: ["a"] });
  });
});

describe("places on the screen", () => {
  const numbers = (d: string) => {
    // Commands M, H, V, Q and L to the points they pass
    const out: { x: number; y: number }[] = [];
    let at = { x: 0, y: 0 };
    for (const [, c, args] of d.matchAll(/([MHVQL])([^MHVQL]*)/g)) {
      const n = args.trim().split(/[\s,]+/).map(Number);
      at = c === "H" ? { x: n[0], y: at.y } : c === "V" ? { x: at.x, y: n[0] } : { x: n[n.length - 2], y: n[n.length - 1] };
      out.push(at);
    }
    return out;
  };
  const inside = (p: { x: number; y: number }, b: Box) => p.x > b.x + 1 && p.x < b.x + b.width - 1 && p.y > b.y + 1 && p.y < b.y + b.height - 1;
  it.each([["shared", shared], ["locks", locks]])("lets no card overlap and no line cross a card in %s", (_, net) => {
    const { boxes, wires, width } = layoutNet(net);
    const all = [...boxes.values()];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)));
    expect(wires.size).toBe(arcsOf(net).length);
    for (const d of wires.values()) {
      const points = numbers(d);
      points.slice(1).forEach((p, i) => {
        for (let t = 0; t <= 1; t += 0.02) {
          const at = { x: points[i].x + (p.x - points[i].x) * t, y: points[i].y + (p.y - points[i].y) * t };
          expect(all.some((b) => inside(at, b))).toBe(false);
          expect(at.x).toBeGreaterThanOrEqual(-0.5);
          expect(at.x).toBeLessThanOrEqual(width + 0.5);
        }
      });
    }
  });
  it("puts a place that nobody fills right above the step that takes it", () => {
    const net: Net = { places: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "db", label: "Database" }], steps: [{ id: "1", label: "1", inputs: ["a"], outputs: ["b"] }, { id: "2", label: "2", inputs: ["b", "db"], outputs: ["db"] }] };
    const { boxes } = layoutNet(net);
    expect(boxes.get("place db")!.y).toBe(boxes.get("place b")!.y);
  });
  it("begins with the locks, and leaves an end at the end even if it holds tokens already", () => {
    const { boxes } = layoutNet({ ...locks, places: locks.places.map((p) => (p.end ? { ...p, tokens: 2 } : p)) });
    const y = (key: string) => boxes.get(key)!.y;
    expect([y("place repo"), y("place db")]).toEqual([0, 0]);
    expect(y("place done")).toBe(Math.max(...[...boxes.values()].map((b) => b.y)));
  });
  it("shows a place that only a step knows", () => {
    expect(readNet({ places: [], steps: [{ id: "s", label: "S", inputs: ["typo"], outputs: [] }] }).places).toEqual([{ id: "typo", label: "typo" }]);
  });
});

const card = (name: RegExp) => screen.getByRole("button", { name });
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next step" }));

describe("the component", () => {
  it("steps by hand to the person, who approves", async () => {
    const onApprove = vi.fn().mockRejectedValueOnce(new Error("The server didn't answer")).mockResolvedValue(undefined);
    render(<PetriNet {...shared} onApprove={onApprove} />);
    expect(card(/^Cart tests/).getAttribute("aria-label")).toBe("Cart tests, Can start");
    next();
    expect(card(/^Cart tests/).getAttribute("aria-label")).toContain("Running");
    expect(card(/^Load test/).getAttribute("aria-label")).toBe("Load test, Waits for Database");
    next(); next(); next();
    const approve = screen.getByRole("button", { name: "Approve: Release" });
    // Nothing goes on by itself any more: it leads to the step that waits
    next();
    expect(document.activeElement).toBe(card(/^Release/));
    await act(async () => { fireEvent.click(approve); });
    expect(screen.getByRole("alert").textContent).toBe("The server didn't answer");
    expect(card(/^Release/).getAttribute("aria-label")).toContain("Needs you");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Approve: Release" })); });
    expect(onApprove).toHaveBeenCalledTimes(2);
    expect(screen.getByText("All done")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(card(/^Cart tests/).getAttribute("aria-label")).toBe("Cart tests, Can start");
  });
  it("doesn't let a step that is through wait for more", () => {
    const s = [1, 2, 3, 4].reduce((s) => nextBeat(shared, s), startNet(shared));
    render(<PetriNet {...shared} defaultState={s} />);
    // The database it borrowed lies there again, but that is no new work
    expect(card(/^Cart tests/).getAttribute("aria-label")).toBe("Cart tests, Done");
  });
  it("names a deadlock and who waits for what", () => {
    render(<PetriNet {...locks} />);
    next(); next();
    expect(screen.getByText("Deadlock: nothing can start any more. Migrate waits for Database lock. Test waits for Repo lock.")).toBeTruthy();
    expect(card(/^Migrate/).hasAttribute("data-stuck")).toBe(true);
    expect(screen.getByRole("button", { name: "Start over" })).toBeTruthy();
  });
  it("opens a step with what it needs, starts it there, and tries a failed one again", () => {
    render(<PetriNet {...shared} defaultState={{ ...startNet(shared), failed: { cart: "The database was gone" } }} />);
    fireEvent.click(card(/^Cart tests/));
    const dialog = screen.getByRole("dialog", { name: "Cart tests" });
    expect(dialog.textContent).toContain("Cart due (there), Database (there)");
    expect(dialog.textContent).toContain("Gives backDatabase");
    expect(dialog.textContent).toContain("The database was gone");
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(card(/^Cart tests/).getAttribute("aria-label")).toBe("Cart tests, Running");
  });
  it("only shows, without buttons, when the app holds the state", () => {
    const { rerender } = render(<PetriNet {...shared} state={startNet(shared)} />);
    expect(screen.queryByRole("button", { name: "Next step" })).toBeNull();
    rerender(<PetriNet {...shared} state={startStep(shared, startNet(shared), "load")} />);
    expect(card(/^Load test/).getAttribute("aria-label")).toContain("Running");
    const onStateChange = vi.fn();
    rerender(<PetriNet {...shared} state={startNet(shared)} onStateChange={onStateChange} />);
    next();
    expect(onStateChange.mock.lastCall![0].working).toEqual(["cart"]);
    expect(card(/^Cart tests/).getAttribute("aria-label")).toBe("Cart tests, Can start");
  });
  it("is one tab stop with arrow keys, folds a long list without hiding what runs, is empty and loads", () => {
    const net: Net = { places: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, label: `P${i}`, tokens: i === 7 ? 1 : 0 })), steps: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, label: `Step ${i}`, inputs: [`p${i}`], outputs: [`p${i + 1}`] })) };
    const { rerender } = render(<PetriNet {...net} limit={2} defaultState={{ tokens: {}, working: ["s7"], done: {} }} />);
    const cards = () => within(screen.getByRole("list", { name: "Steps" })).getAllByRole("button");
    expect(cards().map((c) => c.getAttribute("aria-label")!.slice(0, 6))).toEqual(["Step 0", "Step 1", "Step 7"]);
    expect(cards().filter((c) => c.tabIndex === 0)).toHaveLength(1);
    act(() => cards()[0].focus());
    fireEvent.keyDown(cards()[0], { key: "End" });
    expect(document.activeElement).toBe(cards()[2]);
    fireEvent.click(screen.getByRole("button", { name: "6 more" }));
    expect(cards()).toHaveLength(9);
    rerender(<PetriNet places={[]} steps={[]} />);
    expect(screen.getByText(/No steps yet/)).toBeTruthy();
    rerender(<PetriNet places={[]} steps={[]} loading />);
    expect(screen.queryByText(/No steps yet/)).toBeNull();
  });
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  it("plays by itself, sends tokens along the lines, and stops at the person", () => {
    vi.useFakeTimers();
    render(<PetriNet {...shared} autoPlay />);
    expect(document.querySelectorAll(".ds-petri__token")).toHaveLength(0);
    const pass = (ticks: number) => { for (let i = 0; i < ticks; i++) act(() => void vi.advanceTimersByTime(200)); };
    pass(13);
    expect(card(/^Cart tests/).getAttribute("aria-label")).toContain("Running");
    // From "Cart due" and from the database
    expect(document.querySelectorAll(".ds-petri__token")).toHaveLength(2);
    pass(80);
    expect(card(/^Release/).getAttribute("aria-label")).toContain("Needs you");
    expect(document.querySelector("[role=status]")!.textContent).toBe("1 needs you: Release");
    vi.useRealTimers();
  });
});
