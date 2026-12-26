// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildBracket, JudgeBracket, placeMatches, type Contender, type JudgeBracketProps } from "./judge-bracket";

const people = (n: number): Contender[] => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Draft ${i}`, output: `Text of ${i}` }));
const judge = { id: "j", name: "Reviewer", criteria: ["Short", "True"] };
const base: JudgeBracketProps = { contenders: people(4), verdicts: {}, judge, task: "Release note" };
const all = { "0:0": { winner: "c0", reason: "It is shorter", scores: [9, 7.5] as [number, number] }, "0:1": { winner: "c3" }, "1:0": { winner: "c3", reason: "It is true" } };
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const answers = () => screen.getByRole("region", { name: /the answers$/ });

describe("the bracket", () => {
  it("counts a verdict only once both sides are known, and for one of them", () => {
    const { rounds, winner } = buildBracket(people(4), { "0:0": { winner: "nobody" }, "0:1": { winner: "c3" }, "1:0": { winner: "c3" } });
    expect(rounds[0].map((m) => m.winner?.id)).toEqual([undefined, "c3"]);
    expect(rounds[1][0].winner).toBeUndefined();
    expect(winner).toBeUndefined();
    expect(buildBracket(people(4), all).winner?.id).toBe("c3");
  });
  it("has one match less than attempts, whatever their number", () => {
    for (let n = 0; n <= 17; n++) expect(buildBracket(people(n), {}).rounds.flat().length).toBe(Math.max(0, n - 1));
    expect(buildBracket(people(1), {}).winner).toBeUndefined();
  });
  it("puts a match in the middle of the two that feed it, and none on another", () => {
    for (const n of [2, 3, 5, 6, 7, 11, 16]) {
      const { rounds } = buildBracket(people(n), {});
      const { at } = placeMatches(rounds);
      for (const m of rounds.flat()) {
        const from = m.sides.flatMap((s) => (s.from ? [at.get(s.from)!.y] : []));
        if (from.length) expect(at.get(m.id)!.y).toBeCloseTo(from.reduce((a, b) => a + b) / from.length);
      }
      for (const round of rounds) {
        const ys = round.map((m) => at.get(m.id)!.y);
        ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(76));
      }
    }
  });
});

it("names the judge and what it judges by", () => {
  const { rerender } = render(<JudgeBracket {...base} />);
  expect(screen.getByText("Reviewer")).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "Criteria" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Short", "True"]);
  rerender(<JudgeBracket {...base} judge={{ ...judge, criteria: [] }} />);
  expect(screen.getByText("gave no criteria")).toBeTruthy();
});

it("says for whom an undecided match waits", () => {
  render(<JudgeBracket {...base} contenders={people(8)} verdicts={{ "0:0": all["0:0"] }} />);
  expect(card("1:0").getAttribute("aria-label")).toBe("Semifinal: Draft 0 against Draft 2 or Draft 3, waits for Draft 2 or Draft 3");
  expect(card("2:0").getAttribute("aria-label")).toContain("waits for two earlier winners");
});

it("shows both answers with the reason, follows the judge, and goes back to it", () => {
  const onOpenChange = vi.fn();
  render(<JudgeBracket {...base} verdicts={{ "0:0": all["0:0"] }} judging="0:1" onOpenChange={onOpenChange} />);
  expect(answers().textContent).toContain("Being judged");
  expect(answers().textContent).toContain("Text of 2");
  fireEvent.click(card("0:0"));
  expect(onOpenChange).toHaveBeenLastCalledWith("0:0");
  expect(answers().textContent).toContain("Draft 0: It is shorter");
  expect(within(answers()).getAllByRole("article").map((a) => a.textContent)).toEqual([expect.stringMatching(/9\.0Preferred.*Text of 0/), expect.stringMatching(/7\.5.*Text of 1/)]);
  fireEvent.keyDown(card("0:0"), { key: "Escape" });
  expect(onOpenChange).toHaveBeenLastCalledWith(null);
  expect(answers().textContent).toContain("Being judged");
});

it("offers the winner once, keeps it after a failure, and says so", async () => {
  const onPick = vi.fn().mockRejectedValueOnce(new Error("Protected")).mockResolvedValue(undefined);
  render(<JudgeBracket {...base} verdicts={all} onPick={onPick} />);
  const use = () => screen.getByRole("button", { name: "Use this one" });
  await act(async () => void fireEvent.click(use()));
  expect(screen.getByRole("alert").textContent).toContain("Protected");
  await act(async () => void fireEvent.click(use()));
  expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c3" }));
  expect(screen.getByText("In use")).toBeTruthy();
  fireEvent.click(card("0:0"));
  expect(screen.queryByText("In use")).toBeNull();
});

it("is empty, has only one, and loads", () => {
  const { rerender } = render(<JudgeBracket {...base} contenders={[]} />);
  expect(screen.getByText(/No attempts yet/)).toBeTruthy();
  rerender(<JudgeBracket {...base} contenders={people(1)} />);
  expect(screen.getByText(/“Draft 0” is the only attempt/)).toBeTruthy();
  rerender(<JudgeBracket {...base} contenders={[]} loading />);
  expect(document.querySelectorAll(".ds-node").length).toBe(3);
  expect(screen.queryByRole("button")).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  it("keeps sixteen at full size and scrolls", () => {
    render(<JudgeBracket {...base} contenders={people(16)} />);
    expect(document.querySelector<HTMLElement>(".ds-bracket__canvas")!.style.width).toBe(`${4 * 204 + 3 * 48}px`);
    expect(document.querySelectorAll(".ds-bracket__field > ul > li").length).toBe(15);
  });
  it("walks along the wires, with one stop for Tab", () => {
    render(<JudgeBracket {...base} verdicts={all} />);
    expect(document.querySelectorAll('.ds-node[tabindex="0"]').length).toBe(1);
    const go = (key: string) => { fireEvent.keyDown(document.activeElement!, { key }); return document.activeElement!.getAttribute("data-node"); };
    act(() => card("0:1").focus());
    expect([go("ArrowUp"), go("ArrowDown"), go("ArrowRight"), go("ArrowLeft"), go("End"), go("Home")]).toEqual(["0:0", "0:1", "1:0", "0:0", "1:0", "0:0"]);
  });
});
