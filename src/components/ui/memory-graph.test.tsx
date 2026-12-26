// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { halfRing, inPlaces, MemoryGraph, withReplaced, type GraphMemory, type GraphTool, type MemoryGraphProps } from "./memory-graph";

const memories: GraphMemory[] = [
  { id: "old", text: "Ships Dec 4", source: "kickoff.md", via: "notes" },
  { id: "short", text: "Short answers", source: "You said so", used: 4 },
  { id: "new", text: "Ships Dec 11", source: "standup.md", href: "#standup", via: "notes", replaces: "old" },
  { id: "lost", text: "Likes tables" },
];
const tools: GraphTool[] = [{ id: "notes", name: "Notes", access: "Reads", scope: "Wiki" }, { id: "mail", name: "Mail", access: "Sends", off: true }];
const base: MemoryGraphProps = { agent: { id: "a", name: "Assistant", role: "Helps" }, memories, tools, now: 0 };
const node = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const wideAt = (px: number) => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => px });
afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

describe("placing", () => {
  it("puts what was replaced right below what replaced it, and survives loops", () => {
    expect(withReplaced(memories).map((m) => m.id)).toEqual(["short", "new", "old", "lost"]);
    const loop = [{ id: "a", text: "", replaces: "b" }, { id: "b", text: "", replaces: "a" }, { id: "c", text: "", replaces: "c" }, { id: "d", text: "", replaces: "gone" }];
    expect(withReplaced(loop).map((m) => m.id).sort()).toEqual(["a", "b", "c", "d"]);
  });
  it("gives the last places to what is in use further back", () => {
    const list = "abcdefgh".split("").map((id) => ({ id }));
    const ids = (using: string[]) => inPlaces(list, using, 4).map((x) => x.id).join("");
    expect([ids([]), ids(["h"]), ids(["d", "h"]), ids(["a", "b", "c", "d", "h"])]).toEqual(["abcd", "abch", "abdh", "abcd"]);
  });
  it("spreads cards evenly by height, on a ring, clear of the agent", () => {
    for (const width of [640, 760, 1100]) {
      const card = Math.min(212, 160 + (width - 640) * 0.3);
      const at = halfRing(6, { width, card });
      expect(new Set(at.slice(1).map((p, i) => Math.round(p.top - at[i].top)))).toEqual(new Set([74]));
      expect(at[0].top).toBe(0);
      expect(at[0].in).toBeCloseTo(at[5].in);
      expect(at[2].in).toBeLessThan(at[1].in);
      // Room for a wire between its inner edge and the agent's card
      expect(width / 2 - (card - 28) / 2 - (at[0].in + card)).toBeGreaterThan(24);
    }
    expect(halfRing(0, { width: 700, card: 200 })).toEqual([]);
    expect(halfRing(1, { width: 700, card: 200, rows: 3 })).toEqual([{ in: 0, top: 74 }]);
  });
});

it("names a source for every memory, and says so when there is none", () => {
  render(<MemoryGraph {...base} />);
  const list = within(screen.getByRole("list", { name: "Remembers" })).getAllByRole("button");
  expect(list.map((b) => b.querySelector(".ds-node__line")!.textContent)).toEqual(["You said so", "standup.md", "Replaced by “Ships Dec 11”, kickoff.md", "Nobody knows where from"]);
  fireEvent.click(node("memory new"));
  const details = screen.getByRole("dialog", { name: "Ships Dec 11" });
  expect(within(details).getByRole("link", { name: "standup.md" }).getAttribute("href")).toBe("#standup");
  // On to the tool it came through, and from there back to everything it taught
  fireEvent.click(within(details).getByRole("button", { name: "Notes" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Notes" })).getByRole("button", { name: "Ships Dec 4" }));
  expect(within(screen.getByRole("dialog", { name: "Ships Dec 4" })).getByRole("button", { name: "Ships Dec 11" })).toBeTruthy();
});

it("carries the same in the lists as on the ring", () => {
  // The names of all cards, in order. Only the replaced one says it once in the line and once for listeners
  const said = () => screen.getAllByRole("button").map((b) => [b.dataset.node, b.querySelector(".ds-node__name")!.textContent, b.textContent!.includes("standup.md") || b.textContent!.includes("kickoff.md"), /replaced by .*Ships Dec 11/i.test(b.textContent!), b.textContent!.includes("Off"), !!b.querySelector("[aria-label='In use'], [aria-label='Recalled now']")]);
  const { unmount } = render(<MemoryGraph {...base} using={["notes", "short"]} />);
  expect(document.querySelector(".ds-wires")).toBeNull();
  const list = said();
  unmount();
  wideAt(760);
  render(<MemoryGraph {...base} using={["notes", "short"]} />);
  expect(document.querySelector(".ds-wires")).not.toBeNull();
  expect(said()).toEqual(list);
});

describe("on the ring", () => {
  beforeEach(() => wideAt(760));

  it("shows six on each side, counts the rest and opens any of them", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, text: `Memory ${i}`, source: `File ${i}` }));
    render(<MemoryGraph {...base} memories={many} using={["m12"]} />);
    expect(within(screen.getByRole("list", { name: "Remembers" })).getAllByRole("listitem").length).toBe(6);
    expect(node("memory m12")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "9 more" }));
    const rest = screen.getByRole("dialog", { name: "More memories" });
    expect(within(rest).getAllByRole("button").length).toBe(9);
    fireEvent.click(within(rest).getByRole("button", { name: /Memory 14/ }));
    expect(screen.getByRole("dialog", { name: "Memory 14" }).textContent).toContain("File 14");
  });

  it("brings up the tool and the newer one with a memory that is pointed at", () => {
    render(<MemoryGraph {...base} />);
    fireEvent.pointerEnter(node("memory old"));
    expect([...document.querySelectorAll<HTMLElement>("[data-node][data-near]")].map((n) => n.dataset.node).sort()).toEqual(["agent", "memory new", "memory old", "tool notes"]);
  });

  it("is one stop for Tab", () => {
    render(<MemoryGraph {...base} />);
    expect(document.querySelectorAll('[data-node][tabindex="0"]').length).toBe(1);
  });
});

it("switches a tool off, waits for it, and says why it couldn't", async () => {
  let fail = (_: Error) => {};
  const onToggle = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
  render(<MemoryGraph {...base} onToggle={onToggle} />);
  expect(node("tool mail").textContent).toContain("Off");
  fireEvent.click(node("tool notes"));
  const flip = screen.getByRole<HTMLInputElement>("switch", { name: "May use this tool" });
  expect(flip.checked).toBe(true);
  fireEvent.click(flip);
  expect(onToggle).toHaveBeenCalledExactlyOnceWith("tool", "notes", false);
  expect(flip.checked).toBe(false);
  await act(async () => fail(new Error("Only an admin can do that.")));
  expect(flip.checked).toBe(true);
  expect(screen.getByRole("alert").textContent).toBe("Only an admin can do that.");
});

it("asks before it forgets, and has nothing to forget with without a handler", async () => {
  const onForget = vi.fn(() => Promise.resolve());
  const { unmount } = render(<MemoryGraph {...base} onForget={onForget} />);
  fireEvent.click(node("memory short"));
  fireEvent.click(screen.getByRole("button", { name: "Forget" }));
  expect(onForget).not.toHaveBeenCalled();
  expect(screen.getByText("Assistant forgets it for good. It was used 4×.")).toBeTruthy();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Forget it" })));
  expect(onForget).toHaveBeenCalledExactlyOnceWith("short");
  expect(screen.queryByRole("dialog")).toBeNull();
  unmount();
  render(<MemoryGraph {...base} defaultOpen="short" />);
  expect(within(screen.getByRole("dialog")).queryByRole("button")).toBeNull();
});

it("never says it uses what is off", () => {
  render(<MemoryGraph {...base} using={["mail"]} />);
  expect(node("agent").textContent).toBe("AssistantHelps");
});

it("is empty, and loads", () => {
  const { rerender } = render(<MemoryGraph {...base} memories={[]} tools={[]} />);
  expect(screen.getByText(/^Assistant knows nothing yet/)).toBeTruthy();
  rerender(<MemoryGraph {...base} memories={[]} tools={[]} loading />);
  expect(screen.queryByText(/nothing yet/)).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});
