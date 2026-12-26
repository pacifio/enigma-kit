// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BeliefTrail, smoothDown, trailOf, verdictOf, type BeliefSource } from "./belief-trail";

beforeAll(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 212 }));

const sources: BeliefSource[] = [
  { id: "a", title: "Terms", belief: 60 },
  { id: "b", title: "Memo", belief: 22, note: "41 contracts" },
  { id: "c", title: "Notes", belief: 12, href: "#notes" },
];
const row = (title: string) => screen.getByText(title).closest("li")!;

describe("trailOf", () => {
  it("works out how far each source moved it, and finds the biggest swing", () => {
    const t = trailOf(sources, 50);
    expect(t.steps.map((s) => s.shift)).toEqual([10, -38, -10]);
    expect([t.biggest, t.end]).toEqual(["b", 12]);
  });
  it("copes with what is missing, broken or there twice", () => {
    const t = trailOf([{ id: "a", title: "A", belief: 140 }, { id: "a", title: "again", belief: 3 }, { id: "b", title: "B", belief: NaN }, { id: "c", title: "C" }]);
    expect(t.steps.map((s) => [s.source.title, s.belief, s.shift, s.reading])).toEqual([["A", 100, 50, false], ["B", 100, null, false], ["C", 100, null, true]]);
  });
  it("calls nothing a swing that isn't one", () => expect(trailOf([{ id: "a", title: "A", belief: 53 }, { id: "b", title: "B", belief: 49 }]).biggest).toBeNull());
});

describe("verdictOf", () => {
  it("is a side, a number and a word", () => {
    expect(verdictOf(12)).toMatchObject({ label: "No", sure: 88, word: "fairly sure" });
    expect(verdictOf(93)).toMatchObject({ label: "Yes", sure: 93, word: "very sure" });
    expect(verdictOf(62).word).toBe("only leaning");
    expect(verdictOf(48)).toMatchObject({ side: null, label: "Undecided" });
  });
});

it("draws a line down that never swings further out than its points", () => {
  const d = smoothDown([{ x: 50, y: 0 }, { x: 90, y: 40 }, { x: 20, y: 80 }, { x: 20, y: 120 }]);
  const xs = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[1]));
  expect(d.startsWith("M50 0C")).toBe(true);
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([20, 90]);
});

describe("BeliefTrail", () => {
  it("ends in a verdict with a number and a word", () => {
    render(<BeliefTrail question="Can we?" sources={sources} />);
    expect(screen.getByText("No", { selector: "strong" }).textContent).toBe("No88%, fairly sure");
    expect(screen.getByText("3 sources read")).toBeTruthy();
  });

  it("names the biggest swing in its row, without hovering", () => {
    const { container } = render(<BeliefTrail question="Can we?" sources={sources} />);
    expect(screen.getAllByText("Moved it most")).toHaveLength(1);
    expect(within(row("Memo")).getByText("Moved it most")).toBeTruthy();
    expect(within(row("Memo")).getByText("−38")).toBeTruthy();
    expect(container.querySelectorAll("path[data-big]")).toHaveLength(1);
  });

  it("keeps its height from the first source to the verdict", () => {
    const height = (c: HTMLElement) => c.querySelector<HTMLElement>(".ds-blf__rows")!.style.height;
    const { container, rerender } = render(<BeliefTrail question="Can we?" sources={[{ id: "a", title: "Terms" }]} expected={3} />);
    const before = height(container);
    expect(screen.getByText("Reading it now")).toBeTruthy();
    expect(screen.getByText("No verdict yet")).toBeTruthy();
    expect(screen.getByText("Source 3")).toBeTruthy();
    rerender(<BeliefTrail question="Can we?" sources={[sources[0], { id: "b", title: "Memo" }]} expected={3} />);
    expect(screen.getByText(/So far leaning yes/).textContent).toContain("60%");
    expect(height(container)).toBe(before);
    rerender(<BeliefTrail question="Can we?" sources={sources} expected={3} />);
    expect(height(container)).toBe(before);
    expect(screen.queryByText("Reading")).toBeNull();
  });

  it("folds the earlier ones, and still names the biggest swing among them", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: `Source no. ${i}`, belief: i < 4 ? 50 : 90 }));
    const onOpenChange = vi.fn();
    render(<BeliefTrail question="Can we?" sources={many} max={5} onOpenChange={onOpenChange} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    const more = screen.getByRole("button", { name: /26 earlier sources/ });
    expect(more.textContent).toContain("Moved it most, +40Source no. 4");
    fireEvent.click(more);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
  });

  it("says that it ended early, and gives no verdict it doesn't have", () => {
    render(<BeliefTrail question="Can we?" sources={[{ id: "a", title: "Terms", belief: 52 }]} expected={5} status="stopped" />);
    expect(screen.getByText(/Stopped early, 1 of 5 read/)).toBeTruthy();
    expect(screen.getByText("Undecided").textContent).toBe("Undecided52% yes");
  });

  it("links only sources with an address, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<BeliefTrail question="Can we?" sources={sources} />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Notes"]);
    rerender(<BeliefTrail question="Can we?" sources={[]} error="The sources couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
