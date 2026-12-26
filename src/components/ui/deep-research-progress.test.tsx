// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeepResearchProgress, missingWords, type ResearchSection, type ResearchSource } from "./deep-research-progress";

const sources: ResearchSource[] = [
  { id: "a", title: "Rounding rules", site: "standards.example", status: "done", sections: ["rules"], quote: "Round the total once." },
  { id: "b", title: "Off by a cent", status: "running", sections: ["causes"] },
  { id: "c", title: "Old manual", status: "failed", sections: ["rules"], error: "No text in it" },
  { id: "d", title: "Survey", status: "queued", sections: ["causes", "advice"] },
];
const sections: ResearchSection[] = [
  { id: "rules", title: "The rules", status: "done", words: 420 },
  { id: "causes", title: "The causes", status: "running", words: 180 },
  { id: "advice", title: "The advice", status: "queued" },
];
const section = (title: string) => screen.getAllByRole("listitem").find((li) => li.querySelector(".ds-node__name")?.textContent === title)!;

describe("missingWords", () => {
  it("names what isn't there and what is half there", () => {
    expect(missingWords(sections)).toBe("1 of 3 sections is missing: “The advice”. One is only half written: “The causes”.");
    expect(missingWords(sections.slice(0, 1))).toBe("");
  });
});

describe("DeepResearchProgress", () => {
  it("offers to dig deeper per section until it is written", async () => {
    let answer = () => {};
    const onDeeper = vi.fn((_: string) => new Promise<void>((ok) => (answer = ok)));
    const { rerender } = render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} onDeeper={onDeeper} />);
    const names = () => screen.queryAllByRole("button", { name: /^Dig deeper/ }).map((b) => b.getAttribute("aria-label"));
    expect(names()).toEqual(["Dig deeper: The causes", "Dig deeper: The advice"]);
    const button = screen.getByRole("button", { name: "Dig deeper: The advice" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onDeeper.mock.calls).toEqual([["advice"]]);
    await act(async () => answer());
    expect(section("The advice").textContent).toContain("Going deeper");
    rerender(<DeepResearchProgress question="Q" sources={sources} sections={sections.map((s) => ({ ...s, status: "done" }))} now={0} onDeeper={onDeeper} />);
    expect(names()).toEqual([]);
    expect(section("The advice").textContent).not.toContain("Going deeper");
  });

  it("says in the section why digging deeper didn't work, and offers it again", async () => {
    render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} onDeeper={() => Promise.reject(new Error("Busy"))} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Dig deeper: The causes" })));
    expect(within(section("The causes")).getByRole("alert").textContent).toBe("Busy");
    expect(screen.getByRole("button", { name: "Dig deeper: The causes" })).toBeTruthy();
  });

  it("keeps what is there when it is stopped, and names what is missing", () => {
    const onOpen = vi.fn();
    render(<DeepResearchProgress question="Q" sources={sources} sections={sections} status="stopped" now={74_000} onStop={() => {}} onDeeper={() => {}} onOpen={onOpen} />);
    expect(screen.getByText(/^1 of 3 sections is missing: “The advice”/)).toBeTruthy();
    expect(section("The rules").textContent).toContain("420 words");
    expect(section("The causes").textContent).toContain("Stopped halfway180 words");
    expect(section("The advice").textContent).toContain("Not written");
    expect(section("Off by a cent").textContent).not.toContain("Reading");
    expect(screen.queryByRole("button", { name: /^Stop$|Dig deeper/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open draft" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("shows the clock and stops once", async () => {
    let answer = () => {};
    const onStop = vi.fn(() => new Promise<void>((ok) => (answer = ok)));
    render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={74_000} onStop={onStop} />);
    expect(screen.getByText("1:14")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(screen.getByRole("button", { name: /Stop/ }));
    expect(onStop).toHaveBeenCalledTimes(1);
    await act(async () => answer());
  });

  it("has one tab stop for the sources, whose names say what they feed, and opens one with its quote", () => {
    render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} />);
    const cards = screen.getAllByRole("button");
    expect(cards.map((c) => c.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(cards[3].textContent).toContain("feeds The causes, The advice");
    cards[0].focus();
    fireEvent.keyDown(cards[0], { key: "End" });
    expect(document.activeElement).toBe(cards[3]);
    fireEvent.click(cards[0]);
    expect(screen.getByRole("dialog", { name: "Rounding rules" }).textContent).toContain("Round the total once.");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says what will be where when nothing was found yet", () => {
    render(<DeepResearchProgress question="Q" sources={[]} sections={[]} now={0} />);
    expect(screen.getByText(/No sources yet/)).toBeTruthy();
    expect(screen.getByText(/No outline yet/)).toBeTruthy();
  });
});

describe("in a wide place", () => {
  const size = { clientWidth: 760, offsetWidth: 200, offsetHeight: 60 };
  beforeEach(() => {
    for (const [p, v] of Object.entries(size)) Object.defineProperty(HTMLElement.prototype, p, { configurable: true, get: () => v });
  });
  afterEach(() => Object.keys(size).forEach((p) => delete (HTMLElement.prototype as unknown as Record<string, unknown>)[p]));
  const wires = (c: HTMLElement) => [...c.querySelectorAll<SVGPathElement>(".ds-wire > path:first-child")].map((p) => p.getAttribute("d")!);
  /** Start and end height of a wire */
  const ends = (d: string) => [Number(d.match(/^M\S+ (-?\d+)/)![1]), Number(d.match(/(-?\d+)$/)![1])];

  it("moves each end of the wires with its own list, at once", () => {
    const { container } = render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} />);
    // The failed source feeds nothing, the queued one nothing yet
    expect(wires(container)).toHaveLength(2);
    expect(wires(container).map(ends)).toEqual(Array(2).fill([30, 30]));
    const [left, right] = container.querySelectorAll<HTMLElement>(".ui-sac__viewport");
    left.scrollTop = 50;
    fireEvent.scroll(left);
    expect(wires(container).map(ends)).toEqual(Array(2).fill([-20, 30]));
    right.scrollTop = 12;
    fireEvent.scroll(right);
    expect(wires(container).map(ends)).toEqual(Array(2).fill([-20, 18]));
    // Cut off at the edge, and without the glide that would let them lag behind
    expect(container.querySelector(".ds-wires")!.matches("[data-clip][data-still]")).toBe(true);
  });

  it("lights up the wires of the card under the pointer and the cards at their ends", () => {
    const { container } = render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} />);
    fireEvent.pointerEnter(section("The causes").querySelector(".ds-node")!);
    expect([...container.querySelectorAll(".ds-node[data-near] .ds-node__name")].map((n) => n.textContent)).toEqual(["Off by a cent", "The causes"]);
    fireEvent.pointerLeave(section("The causes").querySelector(".ds-node")!);
    expect(container.querySelector(".ds-node[data-near]")).toBeNull();
    act(() => screen.getByRole("button", { name: /Off by a cent/ }).focus());
    expect(container.querySelectorAll(".ds-node[data-near]")).toHaveLength(2);
  });

  it("sends a light when a source has been read, not for those read before", () => {
    const { container, rerender } = render(<DeepResearchProgress question="Q" sources={sources} sections={sections} now={0} />);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<DeepResearchProgress question="Q" sources={sources.map((s) => (s.id === "b" ? { ...s, status: "done" } : s))} sections={sections} now={0} />);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });
});
