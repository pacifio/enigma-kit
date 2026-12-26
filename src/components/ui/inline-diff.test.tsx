// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { decidedText, diffWords, InlineDiff, type DiffDecisions } from "./inline-diff";

const pairs: [string, string][] = [
  ["The fix is available now.", "The fix is live now."],
  ["", "Something new\n\nin two parts"],
  ["Everything goes", ""],
  ["  odd   spaces \n and\ttabs ", "odd spaces\nand tabs"],
  ["One. Two. Three.", "Zero. One. Three, four."],
  ["端数は二回丸められました。", "端数は一回だけ丸められます。"],
  ["Same", "Same"],
  ["a b c d e f", "f e d c b a"],
];
const all = (n: number, as: "accepted" | "rejected"): DiffDecisions => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, as]));
const count = (s: ReturnType<typeof diffWords>) => s.filter((x) => x.type === "change").length;

describe("diffWords", () => {
  it("gives back exactly both texts", () => {
    for (const [a, b] of pairs) {
      const s = diffWords(a, b);
      expect(decidedText(s, all(count(s), "accepted"))).toBe(b);
      expect(decidedText(s, all(count(s), "rejected"))).toBe(a);
      expect(decidedText(s, {})).toBe(a);
    }
  });
  it("makes one change of neighbors with only a space between them", () => {
    expect(diffWords("We are currently looking into it", "We found out about it")).toEqual([
      { type: "equal", text: "We " }, { type: "change", remove: "are currently looking into", insert: "found out about" }, { type: "equal", text: " it" },
    ]);
  });
  it("stays exact and local in a document of 9,000 words", () => {
    const long = Array.from({ length: 900 }, (_, i) => `Sentence ${i} has a few words in it, all plain.`).join(" ");
    const other = long.replace("Sentence 3 has a few", "Sentence 3 has some").replace("Sentence 880 has", "Sentence 880 holds");
    const s = diffWords(long, other);
    expect(s.filter((x) => x.type === "change")).toEqual([{ type: "change", remove: "a few", insert: "some" }, { type: "change", remove: "has", insert: "holds" }]);
    expect(decidedText(s, all(2, "accepted"))).toBe(other);
  });
});

describe("InlineDiff", () => {
  const original = "The fix is available now and it works very well.";
  const suggested = "The fix is live now and it works.";
  const changes = () => screen.queryAllByRole("button", { name: /^Change/ });
  const text = () => document.querySelector(".ds-idiff__text")!.textContent;

  it("accepts all and rejects all to the letter", () => {
    for (const [name, result] of [["Accept all", suggested], ["Reject all", original]]) {
      const onDone = vi.fn();
      const { unmount } = render(<InlineDiff original={original} suggested={suggested} onDone={onDone} />);
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onDone).toHaveBeenCalledExactlyOnceWith(result);
      expect(text()).toBe(result);
      // The button is gone, so the focus is on what can still be done
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Undo" }));
      unmount();
    }
  });

  it("marks removed and added words as such, not only by color", () => {
    render(<InlineDiff original={original} suggested={suggested} readOnly />);
    expect(document.querySelector("del")!.textContent).toBe("available");
    expect(document.querySelector("ins")!.textContent).toBe("live");
    const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("");
    expect(css).toMatch(/\.ds-idiff del \{[^}]*line-through/);
    expect(css).toMatch(/\.ds-idiff ins \{[^}]*underline/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("goes from change to change with keys, and one step back", () => {
    const onChange = vi.fn();
    render(<InlineDiff original={original} suggested={suggested} onChange={onChange} />);
    expect(changes().map((c) => c.getAttribute("aria-label"))).toEqual(["Change 1 of 2: replace “available” with “live”", "Change 2 of 2: remove “very well”"]);
    act(() => changes()[0].focus());
    fireEvent.keyDown(changes()[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(changes()[1]);
    fireEvent.keyDown(changes()[1], { key: "n" });
    expect(document.activeElement).toBe(changes()[0]);
    fireEvent.keyDown(changes()[0], { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("The fix is live now and it works very well.");
    expect(changes()).toHaveLength(0);
    fireEvent.keyDown(document.activeElement!, { key: "z", metaKey: true });
    expect(onChange).toHaveBeenLastCalledWith(original);
    expect(document.activeElement).toBe(changes()[0]);
    expect(changes()).toHaveLength(1);
  });

  it("asks at the change itself, and Escape leaves it open", () => {
    render(<InlineDiff original={original} suggested={suggested} />);
    fireEvent.click(changes()[1]);
    const box = screen.getByRole("group", { name: "Change 2 of 2" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(box.isConnected).toBe(false);
    expect(changes()).toHaveLength(2);
    fireEvent.click(changes()[1]);
    fireEvent.click(within(screen.getByRole("group", { name: "Change 2 of 2" })).getByText("Accept"));
    expect(changes()).toHaveLength(1);
    expect(text()).toContain("it works.");
  });

  it("steps through the changes with the arrows below, all the way round", () => {
    render(<InlineDiff original={original} suggested={suggested} />);
    const next = screen.getByRole("button", { name: "Next change" });
    for (const i of [0, 1, 0]) {
      // Like a real press: the pointer comes down outside of the open question first
      fireEvent.pointerDown(next);
      fireEvent.click(next);
      expect(document.activeElement).toBe(changes()[i]);
    }
  });

  it("can be controlled, and starts over with another text", () => {
    const onDecisionsChange = vi.fn();
    const { rerender } = render(<InlineDiff original={original} suggested={suggested} decisions={{ 0: "accepted" }} onDecisionsChange={onDecisionsChange} />);
    expect(changes()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onDecisionsChange).toHaveBeenCalledWith({ 0: "accepted", 1: "rejected" });
    expect(changes()).toHaveLength(1);
    rerender(<InlineDiff original="One" suggested="Two" />);
    expect(changes()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("shows a changed line break", () => {
    render(<InlineDiff original="One. Two." suggested={"One.\n\nTwo."} />);
    expect(document.querySelector("ins")!.textContent).toContain("↵");
    expect(changes()[0].getAttribute("aria-label")).toBe("Change 1 of 1: replace a space with a line break");
  });
});
