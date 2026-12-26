// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { editMail, MailCompose, mailParts, stepMail, type Mail, type MailComposeProps } from "./mail-compose";

const base: Mail = { to: ["mara@example.com"], subject: "Hello", body: "Dear {name}, hi" };
const text = () => screen.getByRole("textbox", { name: "Text" });
const onScreen = () => text().textContent!.replaceAll("\u200b", "");
const pills = () => [...text().querySelectorAll("[data-variable]")].map((p) => p.textContent);
const send = () => fireEvent.click(screen.getByRole("button", { name: "Send" }));

/** Puts the caret behind the first `before` characters, counted the way a person sees them */
function caret(before: number, end = before) {
  const place = (at: number): [Node, number] => {
    let left = at;
    for (const n of text().childNodes) {
      const raw = n.textContent!;
      const len = raw.replaceAll("\u200b", "").length;
      if (n instanceof Text && left <= len) return [n, left + (raw.startsWith("\u200b") ? 1 : 0)];
      left -= len;
    }
    return [text(), text().childNodes.length];
  };
  act(() => {
    text().focus();
    const [a, b] = [place(before), place(end)];
    document.getSelection()!.setBaseAndExtent(a[0], a[1], b[0], b[1]);
  });
}
/** What a browser says before it changes the page. jsdom can't type into such a field, so that part is said for it */
function press(inputType: string, data: string | null = null) {
  const e = new InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true });
  act(() => void text().dispatchEvent(e));
  return e.defaultPrevented;
}
const type = (s: string) => [...s].forEach((c) => press("insertText", c));
const back = () => press("deleteContentBackward");

function Page({ start = base, ...rest }: { start?: Mail } & Partial<MailComposeProps>) {
  const [mail, setMail] = useState(start);
  return <MailCompose mail={mail} onChange={setMail} onSend={() => {}} {...rest} />;
}

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
});

describe("the text as a string", () => {
  it("finds pills, and joined it is the text again", () => {
    const body = "{a}{b} x {c d}\n{unknown} { } {";
    expect(mailParts(body, ["a", "b", "c d"]).map((p) => p.variable ?? p.text)).toEqual(["a", "b", " x ", "c d", "\n{unknown} { } {"]);
    expect(mailParts(body).map((p) => p.text).join("")).toBe(body);
  });
  it("takes a pill that is only touched as a whole", () => {
    expect(editMail("ab {name} cd", 5, 11, "X")).toEqual({ body: "ab Xd", caret: 4 });
    expect(editMail("ab {name} cd", 5, 5, "X")).toEqual({ body: "ab {name}X cd", caret: 10 });
  });
  it("steps over a pill, and over a letter of many characters", () => {
    expect(stepMail("a{name}b", 7, -1)).toBe(1);
    expect(stepMail("a{name}b", 1, 1)).toBe(7);
    expect(stepMail("a👩‍👩‍👧b", 9, -1)).toBe(1);
    expect(stepMail("a", 0, -1)).toBe(0);
  });
});

describe("writing next to, over and between pills", () => {
  it("removes a pill with one Backspace, and with one Delete", () => {
    render(<Page />);
    caret(11);
    back();
    expect(onScreen()).toBe("Dear , hi");
    expect(pills()).toEqual([]);
    type("{name}");
    expect(pills()).toEqual(["{name}"]);
    caret(5);
    press("deleteContentForward");
    expect(onScreen()).toBe("Dear , hi");
  });
  it("writes right before and right behind a pill", () => {
    render(<Page />);
    caret(5);
    type("X");
    expect(onScreen()).toBe("Dear X{name}, hi");
    caret(12);
    type("YZ");
    expect(onScreen()).toBe("Dear X{name}YZ, hi");
    expect(pills()).toEqual(["{name}"]);
  });
  it("writes between two pills, and between a pill and the edges", () => {
    render(<Page start={{ ...base, body: "{a}{b}" }} />);
    caret(3);
    type("-");
    expect(onScreen()).toBe("{a}-{b}");
    back();
    expect(onScreen()).toBe("{a}{b}");
    caret(0);
    type("1");
    caret(7);
    type("2");
    expect(onScreen()).toBe("1{a}{b}2");
  });
  it("writes over a selection with a pill in it", () => {
    render(<Page />);
    caret(2, 12);
    type("s");
    expect(onScreen()).toBe("Des hi");
    expect(pills()).toEqual([]);
  });
  it("makes lines, also at the very end", () => {
    render(<Page start={{ ...base, body: "a" }} />);
    caret(1);
    press("insertParagraph");
    press("insertParagraph");
    type("b");
    expect(onScreen()).toBe("a\n\nb");
  });
  it("undoes and redoes a word at a time", async () => {
    render(<Page start={{ ...base, body: "" }} />);
    caret(0);
    type("one two");
    fireEvent.keyDown(text(), { key: "z", metaKey: true });
    expect(onScreen()).toBe("one ");
    fireEvent.keyDown(text(), { key: "z", metaKey: true, shiftKey: true });
    expect(onScreen()).toBe("one two");
  });
  it("pastes plain text, and copies a pill as {name}", () => {
    render(<Page />);
    caret(5, 11);
    const data = { store: "", setData(_: string, v: string) { this.store = v; }, getData: () => "A\r\n{name}" };
    fireEvent.copy(text(), { clipboardData: data });
    expect(data.store).toBe("{name}");
    fireEvent.paste(text(), { clipboardData: data });
    expect(onScreen()).toBe("Dear A\n{name}, hi");
  });
  it("lets a keyboard that composes write, and reads it afterwards", () => {
    render(<Page />);
    caret(15);
    fireEvent.compositionStart(text());
    expect(press("insertCompositionText", "é")).toBe(false);
    (text().lastChild as Text).data += "é{name}";
    fireEvent.input(text());
    expect(pills()).toEqual(["{name}"]);
    fireEvent.compositionEnd(text());
    expect(onScreen()).toBe("Dear {name}, hié{name}");
    expect(pills()).toEqual(["{name}", "{name}"]);
  });
});

describe("MailCompose", () => {
  it("sends exactly what is on screen", async () => {
    const onSend = vi.fn();
    render(<Page onSend={onSend} start={{ ...base, body: "Hi {name}{gone},\n\nbye\n" }} variables={["name"]} />);
    caret(9);
    back();
    type("Mara");
    send();
    expect(onSend).toHaveBeenCalledWith({ to: ["mara@example.com"], subject: "Hello", body: onScreen() });
    expect(onScreen()).toBe("Hi Mara{gone},\n\nbye\n");
  });

  it("stops the agent with the first key, and keeps late words out", () => {
    const onStop = vi.fn();
    const onChange = vi.fn();
    const props = { onSend: () => {}, onStop, onChange };
    vi.useFakeTimers();
    const { rerender } = render(<MailCompose {...props} status="streaming" mail={{ ...base, body: "One two three {na" }} />);
    act(() => void vi.advanceTimersByTime(2000));
    expect(onScreen()).toBe("One two three ");
    caret(4);
    type("X");
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ ...base, body: "One Xtwo three " });
    rerender(<MailCompose {...props} status="streaming" mail={{ ...base, body: "One two three {name} and more" }} />);
    type("Y");
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onScreen()).toBe("One XYtwo three ");
    rerender(<MailCompose {...props} status="stopped" mail={{ ...base, body: "One XYtwo three " }} />);
    expect(onScreen()).toBe("One XYtwo three ");
    vi.useRealTimers();
  });

  it("brings back your own text with ⌘Z after the agent wrote over it", () => {
    const { rerender } = render(<MailCompose onSend={() => {}} mail={{ ...base, body: "Mine" }} />);
    rerender(<MailCompose onSend={() => {}} mail={{ ...base, body: "" }} />);
    rerender(<MailCompose onSend={() => {}} mail={{ ...base, body: "Theirs" }} />);
    caret(0);
    fireEvent.keyDown(text(), { key: "z", ctrlKey: true });
    expect(onScreen()).toBe("Mine");
  });

  it("finds a contact by keyboard, and checks what isn't one", async () => {
    render(<Page start={{ ...base, to: [] }} contacts={[{ name: "Mara Lind", email: "mara@Example.com" }, { name: "Jonas", email: "jonas@example.com" }]} />);
    const to = screen.getByRole("combobox", { name: "To" });
    await userEvent.type(to, "ma");
    expect(screen.getAllByRole("option", { hidden: true })).toHaveLength(1);
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Remove mara@example.com" })).toBeTruthy();
    expect((to as HTMLInputElement).value).toBe("");
    // user-event remembers what it typed itself, so the field is filled for it here
    const fill = (value: string) => (fireEvent.input(to, { target: { value } }), fireEvent.keyDown(to, { key: "Enter" }));
    fill("jo@");
    expect(screen.getByText(/"jo@" isn't complete/)).toBeTruthy();
    send();
    expect(screen.getByText('Finish or remove "jo@" first.')).toBeTruthy();
    fill("jo@x.org");
    expect(screen.getByRole("button", { name: "Remove jo@x.org" })).toBeTruthy();
  });

  it("says what is missing, and asks once about a missing subject", () => {
    const onSend = vi.fn();
    render(<Page onSend={onSend} start={{ to: ["a@b.co"], subject: "", body: "Hi" }} />);
    send();
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText("There is no subject. Send again to leave it out.")).toBeTruthy();
    send();
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("offers Undo until the time is up, and gives the mail back", async () => {
    const onUndo = vi.fn();
    render(<Page onUndo={onUndo} />);
    fireEvent.keyDown(text(), { key: "Enter", metaKey: true });
    expect(await screen.findByText("Sent to mara@example.com")).toBeTruthy();
    expect(text().getAttribute("contenteditable")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(text().getAttribute("contenteditable")).toBe("true"));
    expect(onScreen()).toBe(base.body);
    send();
    const undo = await screen.findByRole("button", { name: "Undo" });
    // jsdom has no animations, and React listens for the prefixed name there
    for (const name of ["animationend", "webkitAnimationEnd"]) act(() => void undo.nextElementSibling!.dispatchEvent(new Event(name, { bubbles: true })));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps everything when sending fails", async () => {
    render(<Page onSend={() => Promise.reject(new Error("The server didn't answer."))} />);
    send();
    expect((await screen.findByRole("alert")).textContent).toBe("The server didn't answer.");
    expect(onScreen()).toBe(base.body);
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  });
});
