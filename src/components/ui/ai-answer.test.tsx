// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiAnswer, copyAnswer, tidyAnswer, type AnswerSource } from "./ai-answer";

const sources: AnswerSource[] = [
  { name: "Repository", title: "total.ts", href: "https://example.com/total", snippet: "Rounds per item" },
  { name: "Handbook", title: "How we round money", href: "javascript:alert(1)" },
  { name: "Tests", title: "cart.test.ts" },
  { name: "Support", title: "A cent too much", href: "https://example.com/support" },
];
const tick = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const body = () => document.querySelector(".ds-answer__body")!.textContent!.replaceAll("\u2060", "");

describe("tidyAnswer", () => {
  it("puts citations behind their word and leaves out the ones without a source", () => {
    expect(tidyAnswer("Rounds twice [1]. Known [1, 3], unknown [9].", 3)).toBe("Rounds twice[1]. Known[1][3], unknown.");
    expect(tidyAnswer("- [1] says so\n- so does [2]", 1)).toBe("- [1] says so\n- so does");
  });
  it("leaves code and links alone", () => {
    const code = "Take `items [1]`:\n\n```ts\nconst a = b [1];\n```\nand [1](https://example.com)";
    expect(tidyAnswer(code, 3)).toBe(code);
  });
  it("keeps citations and code out of bold", () => {
    expect(tidyAnswer("**rounds twice [1]** and **use `x` now**", 1)).toBe("**rounds twice**[1] and **use** `x` **now**");
  });
});

describe("AiAnswer", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("never shows a marker, whatever has arrived so far", () => {
    const text = "The **extra cent** is from **rounding `total.ts` twice [1]** in *every one* of them [1, 3].\n\n- **Keep exact** amounts\n- **Round once** [2]\n\n1. Use `round(sum)` **here**";
    const { rerender } = render(<AiAnswer text="" status="failed" sources={sources} />);
    for (let i = 1; i <= text.length; i++) {
      rerender(<AiAnswer key={i} text={text.slice(0, i)} status="failed" sources={sources} />);
      expect(body(), `after ${JSON.stringify(text.slice(0, i))}`).not.toMatch(/[*`[\]]/);
    }
    rerender(<AiAnswer text={text} status="done" sources={sources} />);
    expect(body()).not.toMatch(/[*`[\]]/);
    expect([...document.querySelectorAll("strong")].map((e) => e.textContent)).toContain("extra cent");
  });

  it("shows a chip only for sources there are, named after them", () => {
    render(<AiAnswer text="Yes [1], no [7]." status="done" sources={sources} />);
    expect(screen.getAllByRole("button", { name: /^Source/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Source 1: Repository, total.ts"]);
    expect(body()).toBe("Yes1, no.");
  });

  it("previews a source on focus or press, and Escape closes it without stopping the answer", async () => {
    const onStop = vi.fn();
    render(<AiAnswer text={"Round once [1] on the sum. "} status="streaming" sources={sources} onStop={onStop} />);
    await tick(2000);
    const chip = screen.getByRole("button", { name: /^Source 1/ });
    chip.focus();
    fireEvent.click(chip);
    expect(screen.getByRole("group", { name: "Source 1" }).textContent).toContain("Rounds per item");
    expect(document.activeElement?.textContent).toBe("Open source");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await tick(50);
    expect(screen.queryByRole("group", { name: "Source 1" })).toBeNull();
    expect(document.activeElement).toBe(chip);
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(chip, { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("lights up the card of the source under the pointer", () => {
    render(<AiAnswer text="Yes [2]" status="done" sources={sources} />);
    fireEvent.pointerEnter(screen.getByRole("button", { name: /^Source 2/ }), { pointerType: "mouse" });
    expect(document.querySelector("[data-lit]")!.textContent).toContain("How we round money");
    fireEvent.pointerLeave(screen.getByRole("button", { name: /^Source 2/ }), { pointerType: "mouse" });
    expect(document.querySelector("[data-lit]")).toBeNull();
  });

  it("copies clean text with the cited sources under it", () => {
    expect(copyAnswer("**Round** once [1][3], see `x`.\n\n- a [9]", sources)).toBe("Round once [1][3], see x.\n\n- a\n\nSources\n[1] total.ts, Repository, https://example.com/total\n[3] cart.test.ts, Tests");
    const onCopy = vi.fn();
    render(<AiAnswer text="**Yes** [1]" status="done" sources={sources} onCopy={onCopy} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    expect(onCopy).toHaveBeenCalledWith("Yes [1]\n\nSources\n[1] total.ts, Repository, https://example.com/total");
  });

  it("shows three sources and a count, and never links to a script", () => {
    const onChange = vi.fn();
    render(<AiAnswer text="Yes" status="done" sources={sources} onSourcesOpenChange={onChange} />);
    expect(document.querySelectorAll(".ds-answer__card")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "All 4 sources" }));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(document.querySelectorAll(".ds-answer__row")).toHaveLength(4);
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it("offers follow-ups once it is done, and only what is wired", () => {
    const onFollowUp = vi.fn();
    const { rerender } = render(<AiAnswer text="Yes" status="streaming" followUps={["Why?"]} onFollowUp={onFollowUp} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<AiAnswer text="Yes" status="done" followUps={["Why?"]} onFollowUp={onFollowUp} />);
    fireEvent.click(screen.getByRole("button", { name: "Why?" }));
    expect(onFollowUp).toHaveBeenCalledWith("Why?");
    rerender(<AiAnswer text="Yes" status="done" followUps={["Why?"]} />);
    expect(screen.queryByRole("button", { name: "Why?" })).toBeNull();
  });

  it("says once that it is ready", async () => {
    const { rerender } = render(<AiAnswer text="Yes [1]" status="streaming" sources={sources} />);
    await tick(2000);
    const live = document.querySelector('.ds-answer > [aria-live="polite"]')!;
    expect(live.textContent).toBe("");
    rerender(<AiAnswer text="Yes [1]" status="done" sources={sources} />);
    await tick(1000);
    expect(live.textContent).toBe("Answer ready, 4 sources");
  });
});
