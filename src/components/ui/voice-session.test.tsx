// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pauseBefore, saidUntil, voiceLevels, VoiceSession, type VoiceSessionProps, type VoiceTurn } from "./voice-session";

const pen = { setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(), measureText: () => ({ width: 30 }) };
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
});
afterEach(() => (cleanup(), vi.restoreAllMocks(), vi.clearAllMocks()));

const turns: VoiceTurn[] = [
  { id: "a", speaker: "person", text: "I was charged twice.", at: 500, endedAt: 2000 },
  { id: "b", speaker: "agent", text: "I can see two charges for this order.", at: 2620, spoken: 12, latency: [{ label: "Hears", ms: 200 }, { label: "Thinks", ms: 300 }] },
];
const call = (props: Partial<VoiceSessionProps> = {}) => <VoiceSession agent={{ id: "h", name: "Harbor" }} status="speaking" turns={turns} onBargeIn={() => {}} onPauseChange={() => {}} {...props} />;
const barge = () => screen.getByRole("button", { name: /^Barge in/ });

describe("voiceLevels", () => {
  it("keeps the loudest of each slot, and silence where nothing came", () => {
    const l = voiceLevels();
    l.push(0, { person: 0.2 });
    l.push(40, { person: 0.7, agent: 3 });
    l.push(79, { person: 0.1 });
    l.push(400, { person: 0.5 });
    expect([0, 1, 4, 5, 6].map((s) => Number(l.loud("person", s).toFixed(1)))).toEqual([0.7, 0, 0, 0.5, 0]);
    expect(l.loud("agent", 0)).toBe(1);
    // Long after: the old sound must not show up again in the reused places
    l.push(80 * 1024 + 480, {});
    expect(Math.max(...Array.from({ length: 1030 }, (_, s) => l.loud("person", s + 6)))).toBe(0);
    l.push(Number.NaN, { person: 1 });
    expect(l.at).toBe(80 * 1024 + 480);
  });
});

describe("pauseBefore and saidUntil", () => {
  it("measures from the last word of the person to the first of the agent", () => {
    expect(pauseBefore(turns, 1)).toBe(620);
    expect(pauseBefore(turns, 0)).toBeUndefined();
    expect(pauseBefore([{ ...turns[0], endedAt: undefined }, turns[1]], 1)).toBeUndefined();
    expect(pauseBefore([{ ...turns[0], endedAt: 3000 }, turns[1]], 1)).toBeUndefined(); // it spoke over the person
  });
  it("cuts behind a word", () => {
    expect(saidUntil({ text: "I can see it", spoken: 4 })).toEqual(["I can", " see it"]);
    expect(saidUntil({ text: "I can see it", spoken: 0 })).toEqual(["", "I can see it"]);
    expect(saidUntil({ text: "I can" })).toEqual(["I can", ""]);
  });
});

describe("VoiceSession", () => {
  it("draws levels without a single React render", () => {
    const levels = voiceLevels();
    levels.push(3000, {});
    const onRender = vi.fn();
    render(<Profiler id="call" onRender={onRender}>{call({ levels })}</Profiler>);
    onRender.mockClear();
    pen.clearRect.mockClear();
    act(() => { for (let t = 3010; t < 3990; t += 10) levels.push(t, { agent: 0.6 }); });
    expect(onRender).not.toHaveBeenCalled();
    expect(pen.clearRect).toHaveBeenCalledTimes(98);
    expect(pen.fillText).toHaveBeenLastCalledWith("620ms", expect.any(Number), expect.any(Number));
    act(() => levels.push(4000, {})); // the clock, once a second
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(screen.getByText("0:04")).toBeTruthy();
  });

  it("never asks for the microphone", () => {
    const getUserMedia = vi.fn();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia } }));
    render(call({ levels: voiceLevels(), status: "connecting", turns: [] }));
    expect(getUserMedia).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("barges in with one key from anywhere, and shows it at once", () => {
    const onBargeIn = vi.fn(() => new Promise<void>(() => {}));
    const { rerender } = render(<>{call({ onBargeIn })}<input aria-label="Note" /></>);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" }); // belongs to the field
    expect(onBargeIn).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onBargeIn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Listening")).toBeTruthy(); // the page still says speaking
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onBargeIn).toHaveBeenCalledTimes(1);
    // The next answer can be cut off again
    rerender(<>{call({ onBargeIn, turns: [...turns, { id: "c", speaker: "agent", text: "Yes.", at: 9000 }] })}</>);
    expect(screen.getByText("Speaking")).toBeTruthy();
  });

  it("takes it back when barging in didn't get through", async () => {
    render(call({ onBargeIn: () => Promise.reject(new Error("The line is weak.")) }));
    await act(async () => void fireEvent.click(barge()));
    expect(screen.getByRole("alert").textContent).toBe("The line is weak.");
    expect(screen.getByText("Speaking")).toBeTruthy();
  });

  it("offers barging in only while the agent speaks, in the same place", () => {
    const onBargeIn = vi.fn();
    const { rerender } = render(call({ onBargeIn, status: "listening" }));
    fireEvent.click(barge());
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onBargeIn).not.toHaveBeenCalled();
    rerender(call({ onBargeIn, status: "ended" }));
    expect(screen.queryByRole("button", { name: /^Barge in/ })).toBeNull();
  });

  it("splits the pause up against the budget, with what nobody explains", () => {
    const { rerender } = render(call());
    const group = screen.getByRole("group", { name: "Pause before the answer" });
    expect(group.textContent).toContain("620ms");
    expect([...group.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Hears 200ms", "Thinks 300ms", "Not explained 120ms"]);
    expect(group.textContent).not.toContain("over");
    rerender(call({ budget: 500 }));
    expect(group.textContent).toContain("120ms over");
  });

  it("counts while it thinks", () => {
    const levels = voiceLevels();
    levels.push(2000, {});
    render(call({ levels, status: "thinking", turns: turns.slice(0, 1) }));
    act(() => levels.push(2460, {}));
    expect(screen.getByRole("group", { name: "Pause before the answer" }).textContent).toContain("400ms");
  });

  it("marks the words that were never said, and reads a turn out once it is over", () => {
    vi.useFakeTimers();
    const { rerender } = render(call());
    rerender(call({ status: "listening", turns: [turns[0], { ...turns[1], interrupted: true, endedAt: 3300 }] }));
    expect(document.querySelector("s")!.textContent).toBe(" charges for this order.");
    expect(screen.getByText("Interrupted")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(800));
    vi.useRealTimers();
    expect(screen.getAllByRole("status").some((s) => s.textContent === "Harbor: I can see two")).toBe(true);
  });

  it("holds and goes on", () => {
    const onPauseChange = vi.fn();
    render(call({ paused: true, onPauseChange }));
    expect(screen.getByText("On hold")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(onPauseChange).toHaveBeenCalledExactlyOnceWith(false);
  });
});
