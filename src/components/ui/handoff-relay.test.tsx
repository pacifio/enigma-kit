// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HandoffRelay, inOrder, relayAt, relayInWords, type RelayEvent } from "./handoff-relay";

const agents = ["Lead", "Coder", "Tester"].map((name) => ({ id: name.toLowerCase(), name, role: "Works" }));
const ids = agents.map((a) => a.id);
const events: RelayEvent[] = [
  { at: 0, agentId: "lead", text: "begins" },
  { at: 1000, agentId: "lead", to: "coder", text: "fix it" },
  { at: 5000, agentId: "coder", to: "tester", text: "test it" },
  { at: 7000, agentId: "tester", to: "coder", text: "one fails" },
  { at: 8000, agentId: "coder", to: "tester", text: "again" },
  { at: 9000, agentId: "tester", text: "all pass", end: "done" },
];
const at = (t: number, pass = 400) => relayAt(ids, events, t, pass);
afterEach(() => vi.useRealTimers());

describe("relayAt", () => {
  it("knows who has the task and for how long", () => {
    expect(at(-1).holder).toBeNull();
    expect(at(500).holder).toBe("lead");
    expect(at(1000)).toMatchObject({ holder: "coder", since: 1000 });
    const seats = at(7500).seats;
    expect(seats.get("coder")).toMatchObject({ status: "running", held: 4500 });
    expect(seats.get("coder")!.holds).toEqual([{ from: 1000, to: 5000, by: "lead" }, { from: 7000, by: "tester" }]);
    expect(seats.get("tester")).toMatchObject({ status: "done", held: 2000 });
    expect(at(2000).seats.get("tester")).toMatchObject({ status: "queued", held: 0, fill: 0 });
  });
  it("fills the line first and then the tile, while the other one empties", () => {
    const m = at(1200);
    expect(m.legs[0]).toEqual({ passed: false, fill: 0.5, back: false });
    expect(m.seats.get("lead")!.fill).toBe(0.5);
    expect(m.seats.get("coder")!.fill).toBe(0);
    expect(at(1600).seats.get("coder")!.fill).toBe(0.5);
    expect(at(5200).legs[0]).toEqual({ passed: true, fill: 0, back: false });
    // Back over a line it took before
    expect(at(7200).legs[1]).toEqual({ passed: true, fill: 0.5, back: true });
  });
  it("goes over the ones in between, one line after the other", () => {
    const over = relayAt(ids, [{ at: 0, agentId: "lead", to: "tester", text: "" }], 300, 400);
    expect(over.legs.map((l) => l.fill)).toEqual([1, 0.5]);
  });
  it("has nothing left that is live at the end, and nothing after it", () => {
    const m = relayAt(ids, [...events, { at: 9500, agentId: "lead", text: "late" }], 20_000, 400);
    expect(m.past).toHaveLength(6);
    expect(m.seats.get("tester")).toMatchObject({ status: "done", held: 3000, fill: 0 });
    expect(m.legs.every((l) => l.fill === 0)).toBe(true);
    expect(relayInWords(m, (id) => id)).toBe("tester finished the task");
  });
  it("sorts what comes in out of order, and copes with agents nobody listed", () => {
    expect(inOrder([events[2], events[0], events[1]])).toEqual(events.slice(0, 3));
    expect(relayAt(ids, [{ at: 0, agentId: "ghost", to: "lead", text: "" }], 10, 0)).toMatchObject({ holder: "lead" });
    expect(relayAt([], [], 10)).toMatchObject({ holder: null, legs: [] });
  });
});

describe("HandoffRelay", () => {
  // Everything but what is only heard, which comes a moment later. Attributes sorted: the page keeps them in the order they came
  const picture = (box: Element): string => [...box.children].filter((c) => c.getAttribute("role") !== "status").map((c) => `<${c.tagName} ${[...c.attributes].map((a) => `${a.name}=${a.value}`).sort().join(" ")}>${c.children.length ? picture(c) : c.textContent}`).join("");

  it("shows the same picture backwards as forwards", () => {
    const { container } = render(<HandoffRelay agents={agents} events={events} speed={1} defaultAt={0} />);
    const slider = screen.getByRole("slider") as HTMLInputElement;
    const stops = [0, 1000, 1192, 1504, 5000, 5304, 7096, 7800, 8200, 9000, 9400];
    const go = (t: number) => { fireEvent.change(slider, { target: { value: String(t) } }); return picture(container); };
    const forward = stops.map(go);
    expect(new Set(forward).size).toBeGreaterThan(8);
    const backward = [...stops].reverse().map(go).reverse();
    expect(backward).toEqual(forward);
  });

  it("names the holder in text, and at the end how it went", () => {
    const { rerender } = render(<HandoffRelay agents={agents} events={events} time={6000} />);
    expect(screen.getByText("Tester has the task").textContent).toBe("Tester has the taskfor 1s");
    expect(screen.getByRole("button", { name: "Tester, Works, has the task" }).getAttribute("aria-current")).toBe("true");
    expect(screen.queryByRole("slider")).toBeNull();
    rerender(<HandoffRelay agents={agents} events={[...events.slice(0, 2), { at: 4000, agentId: "coder", text: "no disk", end: "failed" }]} time={9000} />);
    expect(screen.getByText("The task failed at Coder")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Coder, Works, failed after 3s" })).toBeTruthy();
  });

  it("keeps the last five steps", () => {
    render(<HandoffRelay agents={agents} events={events} />);
    const log = screen.getByRole("list", { name: "The last 5 of 6 steps" });
    const lines = within(log).getAllByRole("listitem").map((l) => l.textContent);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("0:01Lead →to Coder fix it");
    expect(lines[4]).toBe("0:09Tester all pass");
  });

  // The shared clock of the page may have been read before, so the pretended time lies ahead of the real one
  const start = Date.now() + 1e7;
  const wait = (ms: number) => { for (let i = 0; i < ms; i += 100) act(() => void vi.advanceTimersByTime(100)); };

  it("follows the page's clock while the run goes on, and stops with it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
    const { rerender } = render(<HandoffRelay agents={agents} events={events.slice(0, 2)} startedAt={start - 10_000} />);
    wait(2000);
    expect(screen.getByText("Coder has the task").textContent).toContain("for 11s");
    rerender(<HandoffRelay agents={agents} events={events} startedAt={start - 10_000} />);
    expect(screen.getByText("Tester finished the task")).toBeTruthy();
    expect(screen.getByText("0:09", { selector: ".ds-baton__time" })).toBeTruthy();
  });

  it("plays, stops at the end and starts over", () => {
    vi.useFakeTimers();
    vi.setSystemTime(start + 1e6);
    const onAtChange = vi.fn();
    render(<HandoffRelay agents={agents} events={events} speed={1} onAtChange={onAtChange} />);
    // Rests at its end until somebody asks
    wait(3000);
    expect(onAtChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play again" }));
    expect(screen.getByText(/Lead has the task/, { selector: "p" })).toBeTruthy();
    wait(3000);
    expect(screen.getByText(/Coder has the task/, { selector: "p" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const calls = onAtChange.mock.calls.length;
    wait(3000);
    expect(onAtChange.mock.calls.length).toBe(calls);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    wait(20_000);
    expect(screen.getByRole("button", { name: "Play again" })).toBeTruthy();
  });

  it("walks the agents with the arrow keys and goes to when one had the task", async () => {
    const user = userEvent.setup();
    render(<HandoffRelay agents={agents} events={events} />);
    await user.tab();
    await user.keyboard("{ArrowRight}{Enter}");
    const card = screen.getByRole("dialog", { name: "Coder" });
    expect(within(card).getByText("5s, 2 times")).toBeTruthy();
    expect(within(card).getByText("From Tester")).toBeTruthy();
    await user.click(within(card).getByRole("button", { name: "Go to 0:01" }));
    expect(screen.getByText(/Coder has the task/, { selector: "p" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Coder, Works, has the task");
  });

  it("puts handoffs within one second on one line of the card", async () => {
    const user = userEvent.setup();
    const quick: RelayEvent[] = [{ at: 0, agentId: "lead", to: "coder", text: "" }, { at: 100, agentId: "coder", to: "lead", text: "" }, { at: 200, agentId: "lead", to: "coder", text: "" }, { at: 300, agentId: "coder", to: "tester", text: "" }];
    render(<HandoffRelay agents={agents} events={quick} />);
    await user.click(screen.getByRole("button", { name: /^Coder/ }));
    expect(within(screen.getByRole("dialog")).getAllByText("0:00 – 0:00")).toHaveLength(1);
  });

  it("says when there is nobody", () => {
    render(<HandoffRelay agents={[]} events={[]} />);
    expect(screen.getByText(/No agents yet/)).toBeTruthy();
  });
});
