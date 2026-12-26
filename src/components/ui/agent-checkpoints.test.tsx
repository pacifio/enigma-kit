// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { assignLanes, type Checkpoint } from "@/kernel";
import { AgentCheckpoints, filesTouched, pathTo } from "./agent-checkpoints";

const points: Checkpoint[] = [
  { id: "a", title: "Plan", at: 0 },
  { id: "b", parentId: "a", title: "First try", at: 10_000, files: ["one.ts"] },
  { id: "c", parentId: "b", title: "Broken", at: 20_000, status: "failed", files: ["two.ts"] },
  { id: "d", parentId: "a", title: "Second try", at: 30_000, files: ["one.ts", "three.ts"] },
];
const row = (name: RegExp) => screen.getAllByRole("listitem", { name })[0];

describe("AgentCheckpoints", () => {
  it("gives two rewinds from the same point two lanes", () => {
    const { lane } = assignLanes([...points, { id: "e", parentId: "a", title: "Third", at: 1 }].map((p) => ({ id: p.id, parentId: p.parentId })));
    expect(new Set([lane.get("b"), lane.get("d"), lane.get("e")]).size).toBe(3);
  });

  it("knows the way to a point, and what changes on the way back", () => {
    expect(pathTo(points, "c")).toEqual(["a", "b", "c"]);
    expect(filesTouched(points, "a", "c")).toEqual(["one.ts", "two.ts"]);
    // To another lane: what is undone and what comes back
    expect(filesTouched(points, "c", "d")).toEqual(["one.ts", "three.ts", "two.ts"]);
    expect(filesTouched(points, "d", "d")).toEqual([]);
    expect(pathTo([{ id: "x", parentId: "y", title: "", at: 0 }, { id: "y", parentId: "x", title: "", at: 0 }], "x")).toHaveLength(2);
  });

  it("says in words which points are on the current path", () => {
    render(<AgentCheckpoints checkpoints={points} head="d" />);
    expect(row(/Second try/).getAttribute("aria-label")).toContain("current");
    expect(row(/Second try/).getAttribute("aria-current")).toBe("step");
    expect(row(/Broken/).getAttribute("aria-label")).toContain("left behind, failed");
  });

  it("shows the files before it goes back, and goes back once", async () => {
    let finish = () => {};
    const onRewind = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<AgentCheckpoints checkpoints={points} head="d" onRewind={onRewind} />);
    fireEvent.keyDown(row(/^Plan/), { key: "Enter" });
    expect(onRewind).not.toHaveBeenCalled();
    expect(screen.getByText("three.ts")).toBeTruthy();
    const go = () => screen.getAllByRole("button", { name: /^Go back$/ })[0];
    fireEvent.click(go());
    fireEvent.click(go());
    expect(onRewind).toHaveBeenCalledExactlyOnceWith(points[0]);
    await act(async () => finish());
    // Folded shut: still there for the closing movement, but out of reach
    expect(screen.getByText("three.ts").closest("[inert]")).toBeTruthy();
  });

  it("stays put and says why when it fails", async () => {
    render(<AgentCheckpoints checkpoints={points.slice(0, 1).concat({ id: "z", parentId: "a", title: "No files", at: 5 })} onRewind={() => Promise.reject(new Error("The sandbox is gone."))} />);
    fireEvent.click(screen.getByRole("button", { name: "Go back to “Plan”" }));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("The sandbox is gone.");
  });

  it("moves with the arrows and has one tab stop", () => {
    render(<AgentCheckpoints checkpoints={points} onRewind={() => {}} />);
    row(/^Plan/).focus();
    fireEvent.keyDown(row(/^Plan/), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(/First try/));
    expect(document.querySelectorAll('.ds-ckpt [tabindex="0"]')).toHaveLength(1);
  });
});
