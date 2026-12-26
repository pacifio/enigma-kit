// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentConsensus, tally, type ConsensusVote } from "./agent-consensus";

const agents = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id.toUpperCase(), role: `Role ${id}` }));
const options = [{ id: "x", label: "Click" }, { id: "y", label: "Post" }];
const votes = (...picks: (string | undefined)[]): ConsensusVote[] => picks.map((optionId, i) => ({ agentId: agents[i].id, optionId, reason: `Because ${agents[i].id}` }));
const names = (list: string) => within(screen.getByRole("list", { name: list })).getAllByRole("listitem").map((l) => l.querySelector(".ds-node__name")!.textContent);
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;

describe("tally", () => {
  it("needs more than the share, of all agents and not only of those who answered", () => {
    expect(tally(agents, options, votes("x", "x"))).toMatchObject({ needed: 3, answered: 2, agreed: undefined });
    expect(tally(agents, options, votes("x", "x", "x"))).toMatchObject({ agreed: "x" });
    expect(tally(agents.slice(0, 4), options, votes("x", "x", "y", "y"))).toMatchObject({ needed: 3, agreed: undefined });
    expect(tally(agents.slice(0, 3), options, votes("x", "x", "y"), 2 / 3)).toMatchObject({ needed: 3, agreed: undefined });
    expect(tally(agents, options, votes("x", "x", "x", "x", "x"), 1)).toMatchObject({ needed: 5, agreed: "x" });
  });
  it("takes an agent's last vote and ignores what it doesn't know", () => {
    const t = tally(agents, options, [...votes("x", "zzz"), { agentId: "a", optionId: "y" }, { agentId: "nobody", optionId: "y" }]);
    expect([...t.counts]).toEqual([["x", 0], ["y", 1]]);
    expect(t.answered).toBe(1);
  });
  it("calls a tie at a low quorum a tie", () => expect(tally(agents, options, votes("x", "x", "y", "y"), 0.2).agreed).toBeUndefined());
});

it("states in words that the quorum is reached, with the count", () => {
  const { rerender } = render(<AgentConsensus agents={agents} options={options} votes={votes("x", "x")} round={1} />);
  expect(screen.getByText("Round 1, 2 of 5 answered, 3 have to agree")).toBeTruthy();
  expect(screen.queryByText("Consensus", { selector: ".ds-node *" })).toBeNull();
  rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", "x", "y")} />);
  expect(screen.getByText("3 of 5 agree, 3 needed")).toBeTruthy();
  expect(card("to x").textContent).toContain("Consensus");
  expect(card("to x").textContent).toContain("3 votes");
  rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", "y", "y", "y")} quorum={0.7} />);
  expect(screen.getByText("No agreement, 4 have to agree")).toBeTruthy();
});

it("shows a reason only for who disagrees, and only once the others agree", () => {
  const { rerender } = render(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", undefined, "y")} />);
  expect(screen.queryByText(/Because/)).toBeNull();
  rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", "x", "y")} />);
  expect(card("from d").textContent).toContain("Disagrees");
  expect(card("from d").textContent).toContain("Because d");
  expect(card("from a").textContent).not.toContain("Because");
});

it("keeps every row in its place while votes change", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, name: `M${i}` }));
  const vote = (f: (i: number) => string | undefined) => many.map((m, i) => ({ agentId: m.id, optionId: f(i) }));
  const { rerender } = render(<AgentConsensus agents={many} options={options} votes={[]} limit={5} />);
  const before = [names("Agents"), names("Answers")];
  expect(before).toEqual([["M0", "M1", "M2", "M3", "M4"], ["Click", "Post"]]);
  for (const f of [(i: number) => (i > 8 ? "x" : "y"), (i: number) => (i % 2 ? "x" : undefined), () => "y"]) {
    rerender(<AgentConsensus agents={many} options={options} votes={vote(f)} limit={5} />);
    expect([names("Agents"), names("Answers")]).toEqual(before);
  }
  rerender(<AgentConsensus agents={many} options={options} votes={vote((i) => (i === 9 ? "x" : "y"))} limit={5} />);
  fireEvent.click(screen.getByRole("button", { name: "7 more, 1 disagrees" }));
  expect(names("Agents")).toHaveLength(12);
});

it("says so when nobody was asked, and announces where it stands", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AgentConsensus agents={[]} options={[]} votes={[]} />);
  expect(screen.getByText(/Nobody was asked yet/)).toBeTruthy();
  rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", "x")} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("3 of 5 agree, 3 needed: Click");
  vi.useRealTimers();
  rerender(<AgentConsensus agents={[]} options={[]} votes={[]} loading />);
  expect(screen.queryByText(/Nobody was asked/)).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("swings the same line over when an agent changes its mind", () => {
    const { container, rerender } = render(<AgentConsensus agents={agents} options={options} votes={votes("x", "y", "x")} />);
    const lines = () => [...container.querySelectorAll(".ds-wire")];
    const before = lines();
    expect(before).toHaveLength(3);
    // The second agent joins, that makes it a consensus and recolors them all. Still the same elements in the same order
    const moved = vi.spyOn(Node.prototype, "insertBefore");
    rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", "x", "x")} />);
    expect(lines()).toEqual(before);
    expect(moved.mock.calls.filter(([n]) => before.includes(n as Element))).toHaveLength(0);
    moved.mockRestore();
    // Undecided again, the line is gone
    rerender(<AgentConsensus agents={agents} options={options} votes={votes("x", undefined, "x")} />);
    expect(lines()).toEqual([before[0], before[2]]);
  });

  it("tells each agent's pick to whoever can't see the lines", () => {
    render(<AgentConsensus agents={agents} options={options} votes={votes("x")} />);
    expect(card("from a").textContent).toContain("Picks “Click”");
    expect(card("from b").textContent).toContain("Thinking");
  });
});
