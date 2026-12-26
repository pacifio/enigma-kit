// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fileParts, PromptHistory, versionsOf, type PromptTurn } from "./prompt-history";

const turns: PromptTurn[] = [
  { id: "a", title: "Draft it", at: 0, cost: 0.04 },
  { id: "b", parentId: "a", title: "Shorter", at: 1, files: ["out/launch-email.docx", "b.md"], cost: 0.02 },
  { id: "c", parentId: "b", title: "In German", at: 2 },
  { id: "d", parentId: "a", title: "Friendlier", at: 3 },
];
const row = (name: RegExp) => screen.getByRole("button", { name });
const box = () => screen.getByRole("textbox", { name: "Edit the prompt" }) as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const off = (id: string) => document.querySelector(`[data-turn="${id}"]`)!.hasAttribute("data-off");

/** A chat as the docs describe it: an edit adds a turn with the same parent */
function Chat() {
  const [all, setAll] = useState(turns.slice(0, 3));
  return <PromptHistory turns={all} onOpen={() => {}} onEdit={(t, prompt) => setAll([...all, { id: `n${all.length}`, parentId: t.parentId, title: prompt, at: 9 }])} />;
}

describe("versionsOf", () => {
  it("numbers versions by the line a turn is on", () => {
    const more: PromptTurn[] = [...turns, { id: "e", parentId: "b", title: "", at: 4 }, { id: "f", parentId: "d", title: "", at: 5 }, { id: "g", title: "", at: 6 }];
    const { of, count } = versionsOf(more);
    expect([...of]).toEqual([["a", 1], ["b", 1], ["c", 1], ["d", 2], ["e", 3], ["f", 2], ["g", 4]]);
    expect(count).toBe(4);
  });
});

describe("fileParts", () => {
  it("keeps the ending apart", () => {
    expect(fileParts("out/launch-email.docx")).toEqual(["launch-email", ".docx"]);
    expect(fileParts("out/launch/")).toEqual(["launch", "/"]);
    expect(fileParts("Makefile")).toEqual(["Makefile", ""]);
    expect(fileParts(".env")).toEqual([".env", ""]);
  });
});

describe("PromptHistory", () => {
  it("never overwrites: the edited prompt and what followed stay, the new one gets its own lane", () => {
    render(<Chat />);
    fireEvent.click(row(/^Shorter/));
    type("Much shorter");
    fireEvent.keyDown(box(), { key: "Enter" });
    for (const name of [/^Draft it/, /^Shorter/, /^In German/, /^Much shorter/]) expect(row(name)).toBeTruthy();
    expect(["a", "b", "c", "n3"].map(off)).toEqual([false, true, true, false]);
    const lane = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!.style.insetInlineStart;
    expect(lane("n3")).not.toBe(lane("b"));
    expect(document.activeElement).toBe(row(/^Much shorter/));
  });

  it("gives an edited first prompt a lane of its own too", () => {
    render(<PromptHistory turns={[...turns.slice(0, 3), { id: "z", title: "Start over", at: 5 }]} />);
    const lane = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!.style.insetInlineStart;
    expect(lane("z")).not.toBe(lane("a"));
  });

  it("says in words which version you are in, and which ones you left", () => {
    render(<PromptHistory turns={turns} onOpen={() => {}} onEdit={() => {}} />);
    expect(screen.getByText(/Version 2 of 2/)).toBeTruthy();
    expect(row(/^Friendlier v2.*You are here/)).toBeTruthy();
    expect(row(/^Shorter v1.*Left behind.*Open version 1/)).toBeTruthy();
  });

  it("opens a version you left at its last turn", () => {
    const onOpen = vi.fn();
    render(<PromptHistory turns={turns} onOpen={onOpen} />);
    fireEvent.click(row(/^Shorter/));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(turns[2]);
    // Without a `head` from outside it moves there by itself
    expect(screen.getByText(/Version 1 of 2/)).toBeTruthy();
    expect(["b", "c", "d"].map(off)).toEqual([false, false, true]);
  });

  it("brings the text back on Escape, and the focus with it", () => {
    const onEdit = vi.fn();
    render(<PromptHistory turns={turns} onEdit={onEdit} />);
    fireEvent.click(row(/^Friendlier/));
    expect(document.activeElement).toBe(box());
    type("Something else");
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(document.activeElement).toBe(row(/^Friendlier/));
    fireEvent.click(row(/^Friendlier/));
    expect(box().value).toBe("Friendlier");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("sends only a changed text, on Enter but not on Shift and Enter, and only once", async () => {
    let finish = () => {};
    const onEdit = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<PromptHistory turns={turns} onEdit={onEdit} />);
    fireEvent.click(row(/^Friendlier/));
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    type(" Warmer ");
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(turns[3], "Warmer");
    await act(async () => finish());
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps the text and says why when it wasn't sent", async () => {
    render(<PromptHistory turns={turns} onEdit={() => Promise.reject(new Error("The chat is closed."))} />);
    fireEvent.click(row(/^Friendlier/));
    type("Warmer");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("The chat is closed.");
    expect(box().value).toBe("Warmer");
  });

  it("is one tab stop with arrow keys, and has no buttons without handlers", () => {
    const { rerender } = render(<PromptHistory turns={turns} onEdit={() => {}} onOpen={() => {}} />);
    row(/^Draft it/).focus();
    fireEvent.keyDown(row(/^Draft it/), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(/^Shorter/));
    fireEvent.keyDown(row(/^Shorter/), { key: "End" });
    expect(document.activeElement).toBe(row(/^Friendlier/));
    expect(document.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    rerender(<PromptHistory turns={turns} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("names what an answer is doing, folds long chats and says when there is nothing", () => {
    const many: PromptTurn[] = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, parentId: i ? `${i - 1}` : undefined, title: `Prompt ${i}`, at: i, status: i === 29 ? "running" : i === 28 ? "failed" : i === 27 ? "stopped" : "done" }));
    const { rerender } = render(<PromptHistory turns={many} limit={5} agent={{ id: "w", name: "Writer" }} />);
    for (const word of ["Writer is writing", "Failed", "Stopped"]) expect(screen.getByText(word)).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "25 earlier" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
    rerender(<PromptHistory turns={[]} />);
    expect(screen.getByText(/No prompts yet/)).toBeTruthy();
  });
});
