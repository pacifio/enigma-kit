// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ContextPart } from "@/kernel";
import { ContextWindow, groupContext } from "./context-window";

const parts: ContextPart[] = [
  { id: "c", kind: "chat", label: "Conversation", tokens: 60_000 },
  { id: "a", kind: "files", label: "a.ts", tokens: 100 },
  { id: "b", kind: "files", label: "b.ts", tokens: 900 },
  { id: "s", kind: "system", label: "System prompt", tokens: 9 },
];
const cells = () => [...document.querySelectorAll<HTMLElement>(".ds-ctx__field i")];

describe("ContextWindow", () => {
  it("groups by kind in a fixed order, largest part first", () => {
    const g = groupContext(parts);
    expect(g.map((x) => x.kind)).toEqual(["system", "files", "chat"]);
    expect(g[1].parts.map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("draws exactly as many cells as asked, with one for even the smallest part", () => {
    render(<ContextWindow context={{ limit: 100_000, parts }} cells={50} />);
    expect(cells()).toHaveLength(50);
    expect(cells().filter((c) => c.style.background.includes("slate"))).toHaveLength(1);
  });

  it("is one image to a screen reader, with the numbers in the list", () => {
    render(<ContextWindow context={{ limit: 100_000, parts }} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("61% of the window is used");
    expect(screen.getByRole("button", { name: /Files 1K/ })).toBeTruthy();
  });

  it("says what is left once it is nearly full, and by how much it is over", () => {
    const at = (tokens: number) => <ContextWindow context={{ limit: 100_000, parts: [{ id: "c", kind: "chat", label: "Chat", tokens }] }} />;
    const { rerender } = render(at(82_000));
    expect(screen.getByText("82% full")).toBeTruthy();
    rerender(at(97_000));
    expect(screen.getByText("3K left")).toBeTruthy();
    rerender(at(104_000));
    expect(screen.getByText("4K over")).toBeTruthy();
  });

  it("removes one part, and shows why summarizing failed", async () => {
    const onRemove = vi.fn();
    render(<ContextWindow context={{ limit: 100_000, parts }} onRemove={onRemove} onCompact={() => Promise.reject(new Error("The model is busy."))} defaultOpen={["files"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Take a.ts out" }));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(parts[1]);
    fireEvent.click(screen.getByRole("button", { name: "Summarize the conversation" }));
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("The model is busy.");
  });

  it("survives an empty window and a limit of zero", () => {
    render(<ContextWindow context={{ limit: 0, parts: [] }} />);
    expect(screen.getByText(/Nothing in here yet/)).toBeTruthy();
  });
});
