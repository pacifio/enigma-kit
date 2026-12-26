// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { cutAtWords } from "@/kernel";
import { rankChunks, RerankList, wordsOf, type RerankChunk } from "./rerank-list";

const chunk = (id: string, similarity: number, relevance?: number | null): RerankChunk => ({ id, title: `Chunk ${id}`, similarity, relevance, text: `Text of ${id} about refunds` });
const four = [chunk("a", 0.9, 0.2), chunk("b", 0.8, 0.95), chunk("c", 0.7, 0.4), chunk("d", 0.6, 0.8)];

describe("rankChunks", () => {
  const ids = (list: ReturnType<typeof rankChunks>) => list.map((c) => `${c.id}${c.found}${c.rank}${c.kept ? "+" : ""}`);
  it("keeps both ranks and the best few", () => {
    expect(ids(rankChunks(four, 2))).toEqual(["b21+", "d42+", "c33", "a14"]);
    expect(ids(rankChunks([...four].reverse(), 2))).toEqual(["b21+", "d42+", "c33", "a14"]);
  });
  it("keeps only what is relevant enough", () => expect(ids(rankChunks(four, 3, 0.9))).toEqual(["b21+", "d42", "c33", "a14"]));
  it("puts nothing into the prompt until all are scored", () => expect(rankChunks([four[0], chunk("x", 0.5)], 2).map((c) => [c.rank, c.kept])).toEqual([[null, false], [null, false]]));
  it("puts what couldn't be scored last, and never into the prompt", () => expect(ids(rankChunks([chunk("x", 0.99, null), four[0]], 5))).toEqual(["a21+", "x12"]));
  it("keeps the order of ties", () => expect(rankChunks([chunk("a", 0.5, 0.5), chunk("b", 0.5, 0.5)]).map((c) => c.id)).toEqual(["a", "b"]));
});

describe("marks", () => {
  const hits = (text: string, words: string[]) => cutAtWords(text, words).filter((p) => p.hit).map((p) => p.text);
  it("finds the words of a question from their start, whatever the accents", () => {
    expect(wordsOf("Can I get a refund for the coupon?")).toEqual(["get", "refund", "coupon"]);
    expect(hits("Refunds for a nonrefundable Coupon", ["refund", "coupon"])).toEqual(["Refunds", "Coupon"]);
    expect(hits("Café or cafe", ["cafe"])).toEqual(["Café", "cafe"]);
    expect(hits("a+b (c)", ["(c", "a+b"])).toEqual(["a+b", "(c"]);
    expect(cutAtWords("All of it is still there: refund.", ["refund"]).map((p) => p.text).join("")).toBe("All of it is still there: refund.");
    expect(cutAtWords("x", [])).toEqual([{ text: "x", hit: false }]);
  });
});

describe("RerankList", () => {
  const row = (id: string) => screen.getByRole("button", { name: new RegExp(`^Chunk ${id}`) }).closest("tr")!;
  const order = () => [...document.querySelectorAll("tbody tr")].map((r) => (r as HTMLElement).dataset.glide);
  const show = (more: Partial<Parameters<typeof RerankList>[0]> = {}) => <RerankList query="Refund with a coupon" chunks={four} topK={2} {...more} />;

  it("shows the old and the new rank in either order", () => {
    render(show());
    expect(order()).toEqual(["b", "d", "line", "c", "a"]);
    expect(within(row("d")).getAllByRole("cell").slice(0, 2).map((c) => c.textContent)).toEqual(["2", "4, up 2"]);
    expect(within(row("a")).getAllByRole("cell").slice(0, 2).map((c) => c.textContent)).toEqual(["4", "1, down 3"]);
    expect(within(row("c")).getAllByRole("cell")[1].textContent).toBe("3");
    fireEvent.click(screen.getByRole("radio", { name: "Found" }));
    expect(order()).toEqual(["a", "b", "c", "d"]);
    expect(within(row("d")).getAllByRole("cell").slice(0, 2).map((c) => c.textContent)).toEqual(["4", "2, up 2"]);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Rank", "Chunk", "Reranked", "Similarity", "Relevance"]);
  });

  it("says that the answer has no sources when nothing is above the line", () => {
    const { rerender } = render(show({ minRelevance: 0.99 }));
    expect(order()[0]).toBe("line");
    expect(screen.getByText("The answer has no sources. Nothing is 99% relevant or more.")).toBeTruthy();
    expect(document.querySelector("footer")!.textContent).toBe("0 of 4 go into the prompt");
    rerender(show({ topK: 0 }));
    expect(screen.getByText("The answer has no sources. Nothing goes into the prompt.")).toBeTruthy();
    rerender(show({ chunks: [] }));
    expect(screen.getAllByText("Nothing found. The answer has no sources.").length).toBeGreaterThan(0);
    rerender(show({ chunks: [], loading: true }));
    expect(screen.queryByText(/no sources/)).toBeNull();
  });

  it("says why the line is where it is, and has none when all go in", () => {
    const { rerender } = render(show());
    expect(screen.getByText("Not in the prompt: only the best 2 go in")).toBeTruthy();
    rerender(show({ topK: 3, minRelevance: 0.5 }));
    expect(screen.getByText("Not in the prompt: less than 50% relevant")).toBeTruthy();
    rerender(show({ topK: 5, chunks: [...four, chunk("x", 0.1, null)] }));
    expect(screen.getByText("Not in the prompt: could not be scored")).toBeTruthy();
    rerender(show({ topK: 4 }));
    expect(order()).toEqual(["b", "d", "c", "a"]);
  });

  it("moves them once all are scored, unless somebody wants the other order", () => {
    const some = four.map((c, i) => (i < 3 ? c : { ...c, relevance: undefined }));
    const { rerender } = render(show({ chunks: some }));
    expect(order()).toEqual(["a", "b", "c", "d"]);
    expect(screen.getByText("Reranked 3 of 4")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    rerender(show());
    expect(order()).toEqual(["b", "d", "line", "c", "a"]);
    fireEvent.click(screen.getByRole("radio", { name: "Found" }));
    rerender(show({ chunks: some }));
    rerender(show());
    expect(order()).toEqual(["a", "b", "c", "d"]);
  });

  it("asks the app when the order is controlled", () => {
    const onViewChange = vi.fn();
    render(show({ view: "found", onViewChange }));
    fireEvent.click(screen.getByRole("radio", { name: "Reranked" }));
    expect(onViewChange).toHaveBeenCalledWith("reranked");
    expect(order()).toEqual(["a", "b", "c", "d"]);
  });

  it("is one stop for Tab, in the order they stand, and the focus stays on its chunk when they move", () => {
    render(show());
    const button = (id: string) => within(row(id)).getByRole("button");
    expect(document.querySelectorAll('tbody [tabindex="0"]').length).toBe(1);
    act(() => button("b").focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(button("c"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(button("b"));
    fireEvent.click(screen.getByRole("radio", { name: "Found" }));
    expect(button("b").tabIndex).toBe(0);
  });

  it("opens the whole text, and Escape shuts it", () => {
    render(show());
    const b = within(row("b")).getByRole("button");
    fireEvent.click(b);
    const open = within(screen.getByRole("group", { name: "Chunk b" }));
    expect(open.getByText("Found as number 2, 80% similar. Reranked to number 1, 95% relevant.")).toBeTruthy();
    expect(open.getByText("refunds").tagName).toBe("MARK");
    fireEvent.keyDown(b, { key: "Escape" });
    expect(b.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(b);
  });

  it("always draws the line, also in a list too long to draw", () => {
    render(show({ chunks: Array.from({ length: 1000 }, (_, i) => chunk(`${i}`, 1 - i / 1000, 1 - i / 1000)), topK: 500 }));
    expect(document.querySelectorAll("tbody tr[data-index]").length).toBeLessThan(60);
    expect(screen.getByText("Not in the prompt: only the best 500 go in")).toBeTruthy();
  });

  it("keeps the order of the search when the reranker fails", () => {
    const onRetry = vi.fn();
    render(show({ chunks: four.map((c) => ({ ...c, relevance: undefined })), error: "The reranker didn't answer.", onRetry }));
    expect(order()).toEqual(["a", "b", "c", "d"]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});
