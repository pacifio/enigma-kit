// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reviewInWords, reviewState, SelfReviewLoop, spiral, type ReviewRound } from "./self-review-loop";

const round = (id: string, score?: number, more: Partial<ReviewRound> = {}): ReviewRound => ({ id, draft: `draft ${id}`, critique: `critique ${id}`, score, ...more });
const say = (rounds: ReviewRound[], threshold = 85, maxRounds = 5) => reviewInWords(rounds, reviewState(rounds, threshold, maxRounds), { threshold, maxRounds, writer: "Writer", critic: "Critic" });
afterEach(() => vi.useRealTimers());

describe("reviewState", () => {
  it("passes at the mark, not only above it, and with the first round that reaches it", () => {
    expect(reviewState([round("a", 84), round("b", 85), round("c", 99)], 85, 5)).toMatchObject({ status: "done", passed: 1 });
  });
  it("runs out of rounds, but not while the last one is still being read", () => {
    const two = [round("a", 60), round("b", 70)];
    expect(reviewState(two, 85, 2)).toEqual({ status: "failed", best: 1 });
    expect(reviewState([two[0], round("b", undefined, { phase: "reviewing" })], 85, 2)).toEqual({ status: "running", best: 0, phase: "reviewing" });
    expect(reviewState(two, 85, 3).status).toBe("running");
  });
  it("doesn't take a score for done before the round is, nor a missing one for a pass", () => {
    expect(reviewState([round("a", 99, { phase: "reviewing" })], 85, 5)).toEqual({ status: "running", best: undefined, phase: "reviewing" });
    expect(reviewState([round("a")], 0, 1)).toEqual({ status: "failed", best: undefined });
  });
  it("says every moment differently", () => {
    expect(say([round("a", undefined, { phase: "writing" })])).toBe("Writer is writing round 1 of 5");
    expect(say([round("a", undefined, { phase: "reviewing" })])).toBe("Critic is reading round 1 of 5");
    expect(say([round("a", 60)])).toBe("Round 1 didn't pass. Round 2 of 5 is next");
    expect(say([round("a", 60), round("b", 91)])).toBe("Passed in round 2 with 91");
    expect(say([round("a", 82), round("b", 70)], 85, 2)).toBe("Stopped after 2 rounds without passing. The best was round 1 with 82 of the 85 it needs");
    expect(say([round("a")], 85, 1)).toBe("Stopped after 1 round without passing. No round got a score");
  });
});

describe("spiral", () => {
  it("goes inwards without a gap", () => {
    const all = spiral(3);
    const ends = all.flatMap((t) => [t.write, t.review]).map((d) => d.match(/^M92 ([\d.]+)A[\d. ]+ 0 0 1 92 ([\d.]+)$/)!.slice(1).map(Number));
    for (let i = 1; i < ends.length; i++) expect(ends[i][0]).toBe(ends[i - 1][1]);
    expect(all.map((t) => t.end)).toEqual([...all.map((t) => t.end)].sort((a, b) => a - b));
  });
});

describe("SelfReviewLoop", () => {
  it("reads differently when it ran out of rounds than when it passed", () => {
    const { rerender } = render(<SelfReviewLoop rounds={[round("a", 60), round("b", 91)]} maxRounds={2} />);
    expect(screen.getByText("Passed in round 2 with 91")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
    rerender(<SelfReviewLoop rounds={[round("a", 60), round("b", 70)]} maxRounds={2} />);
    expect(screen.getByText(/^Stopped after 2 rounds without passing/)).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.queryByText("Done")).toBeNull();
  });

  it("tells the whole story in the list alone", () => {
    const { container } = render(<SelfReviewLoop rounds={[round("a", 60), round("b", 91)]} />);
    const rows = within(screen.getByRole("list")).getAllByRole("listitem").map((r) => r.textContent);
    expect(rows).toEqual(["Round 1draft acritique a60 of 100, not passed", "Round 2draft bcritique b91 of 100, passed"]);
    expect(screen.getAllByRole("img", { name: "Writer" })).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Critic" })).toHaveLength(2);
    // The picture says nothing by itself
    expect(container.querySelector(".ds-srev__spiral")!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("85 to pass")).toBeTruthy();
  });

  it("shows who is at it, and how many rounds are left", () => {
    const { rerender } = render(<SelfReviewLoop rounds={[round("a", 60), { id: "b", phase: "writing" }]} />);
    expect(screen.getByText("Writing")).toBeTruthy();
    expect(screen.getByText("Up to 3 more rounds, then it stops.")).toBeTruthy();
    rerender(<SelfReviewLoop rounds={[round("a", 60), { id: "b", draft: "shorter", phase: "reviewing" }]} />);
    expect(screen.getByText("shorter")).toBeTruthy();
    expect(screen.getByText("Reading it")).toBeTruthy();
    rerender(<SelfReviewLoop rounds={[round("a", 60), round("b", 90)]} />);
    expect(screen.queryByText(/more round/)).toBeNull();
  });

  it("folds the earlier ones away, with their numbers kept", async () => {
    const user = userEvent.setup();
    render(<SelfReviewLoop rounds={Array.from({ length: 9 }, (_, i) => round(`r${i}`, 40 + i))} maxRounds={12} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getAllByRole("listitem")[0].textContent).toMatch(/^Round 5/);
    await user.click(screen.getByRole("button", { name: "4 earlier rounds" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(9);
  });

  it("opens a long critique, and has no button for a short one", async () => {
    const user = userEvent.setup();
    const long = "word ".repeat(60).trim();
    const { container } = render(<SelfReviewLoop rounds={[round("a", 60), round("b", 70, { critique: long })]} />);
    expect(container.querySelectorAll("[data-cut]")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(container.querySelectorAll("[data-cut]")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("reads a new state out once", () => {
    vi.useFakeTimers();
    const { rerender } = render(<SelfReviewLoop rounds={[round("a", undefined, { phase: "reviewing" })]} />);
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<SelfReviewLoop rounds={[round("a", 90)]} />);
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByRole("status").textContent).toBe("Passed in round 1 with 90");
  });

  it("copes with none", () => {
    render(<SelfReviewLoop rounds={[]} />);
    expect(screen.getByText(/Nothing written yet/)).toBeTruthy();
  });
});
