// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addSpoken, browserDictation, WritingAssistant, type AssistantMessage, type Dictation } from "./writing-assistant";

type On = Parameters<Dictation["start"]>[0];
function ear() {
  let on: On | null = null;
  const stop = vi.fn();
  const source: Dictation = { start: (o) => { on = o; return stop; } };
  return { source, stop, say: (text: string, final: boolean) => act(() => on!.words(text, final)), end: (p?: string) => act(() => on!.end(p)) };
}
const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("addSpoken", () => {
  it("puts spaces where they belong and says where to go on", () => {
    expect(addSpoken("", " hello ")).toEqual({ text: "hello", at: 5 });
    expect(addSpoken("Dear", "Mara")).toEqual({ text: "Dear Mara", at: 9 });
    expect(addSpoken("Dear , thanks", "Mara", 5)).toEqual({ text: "Dear Mara, thanks", at: 9 });
    expect(addSpoken("one three", "two", 4)).toEqual({ text: "one two three", at: 7 });
    expect(addSpoken("as it was", "  ", 3)).toEqual({ text: "as it was", at: 3 });
  });
});

describe("WritingAssistant", () => {
  it("has no microphone where the browser can't listen, and still sends", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    expect(browserDictation()).toBeNull();
    render(<WritingAssistant onSend={onSend} />);
    expect(screen.queryByRole("button", { name: /dictat/i })).toBeNull();
    await user.type(field(), "A note{Enter}");
    expect(onSend).toHaveBeenCalledWith("A note");
    expect(field().value).toBe("");
  });

  it("keeps guesses out of the field and lets certain words be edited before sending", async () => {
    const user = userEvent.setup();
    const e = ear();
    const onSend = vi.fn();
    render(<WritingAssistant dictation={e.source} onSend={onSend} />);
    await user.click(button("Dictate"));
    e.say("tell the custom", false);
    expect(field().value).toBe("");
    expect(screen.getByText("tell the custom")).toBeTruthy();
    e.say("tell the customer", true);
    expect(field().value).toBe("tell the customer");
    await user.click(button("Stop dictating"));
    expect(e.stop).toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
    e.end();
    expect(onSend).not.toHaveBeenCalled();
    await user.keyboard("s now{Enter}");
    expect(onSend).toHaveBeenCalledWith("tell the customers now");
  });

  it("goes on where the caret is, sentence after sentence", async () => {
    const user = userEvent.setup();
    const e = ear();
    render(<WritingAssistant dictation={e.source} defaultDraft="one four" onSend={() => {}} />);
    await user.click(field());
    act(() => { field().setSelectionRange(3, 3); fireEvent.select(field()); });
    await user.click(button("Dictate"));
    e.say("two", true);
    e.say("three", true);
    expect(field().value).toBe("one two three four");
  });

  it("doesn't lose a sentence that was never finished, and says what to do", async () => {
    const user = userEvent.setup();
    const e = ear();
    render(<WritingAssistant dictation={e.source} onSend={() => {}} />);
    await user.click(button("Dictate"));
    e.say("half a sentence", false);
    e.end("The microphone is blocked.");
    expect(field().value).toBe("half a sentence");
    expect(screen.getByRole("alert").textContent).toBe("The microphone is blocked.");
    expect(button("Dictate")).toBeTruthy();
  });

  it("sends what is on the screen, and takes nothing that comes after", async () => {
    const user = userEvent.setup();
    const e = ear();
    const onSend = vi.fn();
    render(<WritingAssistant dictation={e.source} onSend={onSend} />);
    await user.click(button("Dictate"));
    e.say("Dear Mara", true);
    e.say("thank you", false);
    await user.click(button(/^Send/));
    expect(onSend).toHaveBeenCalledWith("Dear Mara thank you");
    expect(e.stop).toHaveBeenLastCalledWith(true);
    e.say("too late", true);
    expect(field().value).toBe("");
  });

  it("sends a suggestion as it is, once, and says when that failed", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn(() => Promise.reject(new Error("You are offline.")));
    render(<WritingAssistant suggestions={["Make it shorter"]} onSend={onSend} />);
    await user.dblClick(button("Make it shorter"));
    expect((await screen.findByRole("alert")).textContent).toBe("You are offline.");
    expect(onSend).toHaveBeenCalledWith("Make it shorter");
  });

  const talk = (status: AssistantMessage["status"]): AssistantMessage[] => [{ id: "1", from: "person", text: "Shorter" }, { id: "2", from: "assistant", text: "One two three", status, error: "It broke off." }];

  it("stops on Escape, first the listening, then the answer", async () => {
    const user = userEvent.setup();
    const e = ear();
    const onStop = vi.fn();
    render(<WritingAssistant dictation={e.source} messages={talk("streaming")} onSend={() => {}} onStop={onStop} />);
    await user.click(button("Dictate"));
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(e.stop).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
    e.end();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("offers in every state only what is wired", async () => {
    const user = userEvent.setup();
    const [onContinue, onRetry, onInsert, onNew] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const all = { onSend: () => {}, onContinue, onRetry, onInsert, onNew };
    const { rerender } = render(<WritingAssistant {...all} messages={talk("stopped")} />);
    await user.click(button("Continue"));
    expect(onContinue).toHaveBeenCalledWith("2");
    rerender(<WritingAssistant {...all} messages={talk("failed")} />);
    expect(screen.getByText("It broke off.")).toBeTruthy();
    await user.click(button("Try again"));
    expect(onRetry).toHaveBeenCalledWith("2");
    rerender(<WritingAssistant {...all} messages={talk(undefined)} />);
    await user.click(button("Insert"));
    expect(onInsert).toHaveBeenCalledWith("One two three", "2");
    await user.click(button("New chat"));
    expect(onNew).toHaveBeenCalled();
    rerender(<WritingAssistant onSend={() => {}} messages={talk(undefined)} />);
    expect(screen.queryByRole("button", { name: "Insert" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New chat" })).toBeNull();
  });
});

describe("browserDictation", () => {
  afterEach(() => void delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition);
  it("tells guesses from certain words, and explains a blocked microphone", () => {
    const made: Record<string, unknown>[] = [];
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = class { start = vi.fn(); stop = vi.fn(); abort = vi.fn(); constructor() { made.push(this as never); } };
    const on = { words: vi.fn(), end: vi.fn() };
    const stop = browserDictation("en-US")!.start(on);
    const r = made[0] as { lang: string; interimResults: boolean; stop: () => void; abort: () => void; onresult: (e: unknown) => void; onerror: (e: unknown) => void; onend: () => void };
    expect(r).toMatchObject({ lang: "en-US", interimResults: true });
    r.onresult({ resultIndex: 1, results: [{ isFinal: true, 0: { transcript: "old" } }, { isFinal: true, 0: { transcript: "sure" } }, { isFinal: false, 0: { transcript: "maybe" } }] });
    expect(on.words.mock.calls).toEqual([["sure", true], ["maybe", false]]);
    stop();
    expect(r.stop).toHaveBeenCalled();
    r.onerror({ error: "not-allowed" });
    r.onend();
    expect(on.end).toHaveBeenCalledWith(expect.stringContaining("The microphone is blocked"));
  });
});
