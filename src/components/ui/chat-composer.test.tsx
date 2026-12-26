// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatComposer, named, tokenAt, type ChatComposerProps, type ComposerAttachment, type ComposerMessage } from "./chat-composer";

const field = () => document.querySelector("textarea")!;
const type = (text: string) => fireEvent.change(field(), { target: { value: text, selectionStart: text.length, selectionEnd: text.length } });
const enter = (more = {}) => fireEvent.keyDown(field(), { key: "Enter", ...more });
const button = (name: string) => screen.getByRole("button", { name });
const references: ChatComposerProps["references"] = [{ id: "ann", label: "Ann" }, { id: "anna", label: "Anna", hint: "Design" }, { id: "sum", label: "summarize", trigger: "/" }];

/** Holds the draft and the attachments, as an app would */
function App({ files = [], ...rest }: Partial<ChatComposerProps> & { files?: ComposerAttachment[] }) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState(files);
  return <ChatComposer value={text} onChange={setText} attachments={attachments} onAttachmentsChange={setAttachments} onSend={() => {}} {...rest} />;
}

describe("words", () => {
  it("finds the @word or /word at the caret, and leaves addresses, paths and fractions alone", () => {
    expect(tokenAt("ask @an", 7)).toEqual({ start: 4, trigger: "@", query: "an" });
    expect(tokenAt("/", 1)).toEqual({ start: 0, trigger: "/", query: "" });
    expect(tokenAt("@Jörg", 5)?.query).toBe("Jörg");
    expect(tokenAt("@অনু", 4)?.query).toBe("অনু");
    for (const text of ["me@example", "src/ui", "1/2", "@ann ", "a @b c"]) expect(tokenAt(text, text.length)).toBeNull();
  });
  it("knows which references are still in the text", () => {
    expect(named("@Anna, please /summarize this", references!)).toEqual(["anna", "sum"]);
    expect(named("Mail x@Ann", references!)).toEqual([]);
  });
});

describe("ChatComposer", () => {
  it("sends with Enter and breaks the line with Shift-Enter", () => {
    const onSend = vi.fn();
    render(<App onSend={onSend} modes={[{ id: "ask", label: "Ask first" }]} />);
    enter();
    expect(onSend).not.toHaveBeenCalled();
    type("  one\n\ntwo ");
    // Not prevented, so the browser adds the line
    expect(enter({ shiftKey: true })).toBe(true);
    enter({ repeat: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(enter()).toBe(false);
    expect(onSend).toHaveBeenCalledExactlyOnceWith({ text: "one\n\ntwo", attachments: [], mode: "ask", references: [] } satisfies ComposerMessage);
    expect(field().value).toBe("");
  });

  it("never sends while Japanese or Bangla is being composed, nor with the Enter that ends it", () => {
    const onSend = vi.fn();
    render(<App onSend={onSend} references={references} />);
    type("にほん");
    expect(enter({ isComposing: true })).toBe(true);
    // Safari: compositionend came first, the key still carries 229
    expect(enter({ keyCode: 229 })).toBe(true);
    // An open @ menu doesn't take it either
    type("@");
    enter({ isComposing: true });
    expect(field().value).toBe("@");
    expect(onSend).not.toHaveBeenCalled();
    type("日本");
    enter();
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("attaches a pasted picture, and leaves pasted text to the browser", () => {
    const onAttach = vi.fn();
    render(<App onAttach={onAttach} />);
    const picture = new File(["x"], "image.png", { type: "image/png" });
    const paste = (files: File[], text: string) => {
      const e = createEvent.paste(field(), { clipboardData: { files, getData: () => text } });
      fireEvent(field(), e);
      return e.defaultPrevented;
    };
    expect(paste([picture], "")).toBe(true);
    expect(onAttach).toHaveBeenCalledExactlyOnceWith([picture]);
    expect(paste([], "a\nb")).toBe(false);
    // Spreadsheet cells carry both
    expect(paste([picture], "a\tb\nc\td")).toBe(false);
    expect(onAttach).toHaveBeenCalledOnce();
  });

  it("loses nothing when sending fails, and keeps what was typed meanwhile when it works", async () => {
    let settle = { ok: () => {}, fail: (_: Error) => {} };
    const onSend = vi.fn(() => new Promise<void>((ok, fail) => (settle = { ok, fail })));
    render(<App onSend={onSend} files={[{ id: "f", name: "plan.pdf" }]} />);
    type("First");
    enter();
    enter();
    expect(onSend).toHaveBeenCalledOnce();
    expect(button("Sending")).toBeTruthy();
    await act(async () => settle.fail(new Error("The connection dropped.")));
    expect(screen.getByRole("alert").textContent).toBe("The connection dropped.");
    expect(field().value).toBe("First");
    expect(screen.getByText("plan.pdf")).toBeTruthy();
    enter();
    expect(screen.queryByRole("alert")).toBeNull();
    type("First\nand second");
    await act(async () => settle.ok());
    expect(field().value).toBe("and second");
    expect(screen.queryByText("plan.pdf")).toBeNull();
  });

  it("waits for uploads, and says what stands in the way once someone tries", () => {
    const onSend = vi.fn();
    const onRetry = vi.fn();
    const file = (status: ComposerAttachment["status"]) => [{ id: "f", name: "plan.pdf", status }];
    const props = { defaultValue: "Hi", onSend, onRetry, onAttachmentsChange: vi.fn() };
    const { rerender } = render(<ChatComposer {...props} attachments={file("uploading")} />);
    expect(screen.queryByText(/Waiting for/)).toBeNull();
    fireEvent.click(button("Send"));
    expect(screen.getByText("Waiting for 1 upload.")).toBeTruthy();
    rerender(<ChatComposer {...props} attachments={file("failed")} />);
    expect(screen.getByText("plan.pdf didn't upload. Try again or remove it to send.")).toBeTruthy();
    fireEvent.click(button("Try again to upload plan.pdf"));
    expect(onRetry).toHaveBeenCalledWith("f");
    fireEvent.click(button("Remove plan.pdf"));
    expect(props.onAttachmentsChange).toHaveBeenLastCalledWith([]);
    expect(document.activeElement).toBe(field());
    rerender(<ChatComposer {...props} attachments={file("ready")} />);
    expect(screen.queryByText(/to send/)).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    enter();
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("stops in the same place, never by the second half of a double click, and keeps the next message", () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(<ChatComposer defaultValue="Next" onSend={onSend} onStop={onStop} />);
    const place = button("Send");
    rerender(<ChatComposer defaultValue="Next" onSend={onSend} onStop={onStop} running />);
    expect(button("Stop")).toBe(place);
    fireEvent.click(place, { detail: 2 });
    expect(onStop).not.toHaveBeenCalled();
    enter();
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText(/stays here until/)).toBeTruthy();
    fireEvent.click(place, { detail: 1 });
    expect(onStop).toHaveBeenCalledOnce();
    expect(field().value).toBe("Next");
  });

  it("opens one menu for @ and /, picks with Enter, and gives up with Escape", () => {
    const onSend = vi.fn();
    render(<App onSend={onSend} references={references} />);
    act(() => field().focus());
    type("Ask @an");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Ann", "AnnaDesign"]);
    expect(field().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0].id);
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    enter();
    expect(field().value).toBe("Ask @Anna ");
    expect(field().selectionStart).toBe(10);
    expect(screen.queryByRole("option")).toBeNull();
    type("Ask @Anna /");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["summarize"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("option")).toBeNull();
    enter();
    expect(onSend).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "Ask @Anna /", references: ["anna"] }));
  });

  describe("without room", () => {
    const widths = ["scrollWidth", "clientWidth"].map((k) => [k, Object.getOwnPropertyDescriptor(Element.prototype, k)!] as const);
    afterEach(() => widths.forEach(([k]) => delete (HTMLElement.prototype as never)[k]));
    it("moves the tools from the last to the first into the plus menu, then the mode", () => {
      let room = 5;
      Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get(this: HTMLElement) { return this.childElementCount; } });
      Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => room });
      const tool = (id: string) => ({ id, label: id, icon: null, on: id === "web", onSelect: () => {} });
      const props = { onSend: () => {}, onAttach: () => {}, tools: [tool("web"), tool("code")], modes: [{ id: "ask", label: "Ask first" }] };
      const first = render(<ChatComposer {...props} />);
      // plus, mode, web, gap, send
      expect(button("web").getAttribute("aria-pressed")).toBe("true");
      expect(screen.queryByRole("button", { name: "code" })).toBeNull();
      expect(button("Mode: Ask first")).toBeTruthy();
      first.unmount();
      room = 3;
      render(<ChatComposer {...props} />);
      expect(screen.queryByRole("button", { name: /Mode/ })).toBeNull();
      fireEvent.click(button("Add"));
      expect([...document.querySelectorAll("[role^=menuitem]")].map((i) => i.textContent)).toEqual(["Attach files", "web", "code", "ModeAsk first"]);
      expect(button("Send")).toBeTruthy();
    });
  });
});
