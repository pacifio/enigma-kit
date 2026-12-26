// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommitTrail, messageParts, type CommitAuthor, type TrailCommit } from "./commit-trail";

const now = Date.UTC(2026, 10, 14, 15, 30);
const H = 3_600_000;
const kai: CommitAuthor = { id: "kai", name: "Kai", kind: "person" };
const coder: CommitAuthor = { id: "coder", name: "Coder" };
const c = (id: string, more: Partial<TrailCommit> = {}): TrailCommit => ({ id, message: `Change ${id}`, author: kai, at: now - H, ...more });
const merge = c("m", { message: "Merge `pdf` into `main`", commits: [c("m1", { author: coder }), c("m2")] });
const list = [c("a"), merge, c("b", { coAuthor: coder, files: 2, added: 18, removed: 9, body: "Because of a cent." })];
const row = (id: string) => document.querySelector<HTMLElement>(`[data-commit="${id}"] > .ds-rail__row`)!;
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

afterEach(() => vi.unstubAllGlobals());

describe("messageParts", () => {
  it("tells files and branches from words", () => {
    expect(messageParts("Merge `feat/pdf` into `main`")).toEqual([{ text: "Merge " }, { text: "feat/pdf", ref: "branch" }, { text: " into " }, { text: "main", ref: "branch" }]);
    expect(messageParts("`cart.test.ts`")).toEqual([{ text: "cart.test.ts", ref: "file" }]);
  });
  it("leaves half a pair as it is", () => {
    expect(messageParts("Quote ` in names")).toEqual([{ text: "Quote ` in names" }]);
    expect(messageParts("")).toEqual([]);
  });
});

describe("CommitTrail", () => {
  it("shows short how long ago, with the full date in its title", () => {
    render(<CommitTrail commits={[c("a", { at: Date.UTC(2026, 10, 11, 12) }), c("b", { at: NaN })]} now={now} />);
    const time = row("a").querySelector("time")!;
    expect(time.textContent).toBe("3d");
    expect(time.title).toMatch(/^Nov 1[12], 2026, \d+:\d\d [AP]M$/);
    expect(row("b").querySelector("time")!.textContent).toBe("");
  });

  it("opens one commit at a time and keeps person and agent apart", () => {
    render(<CommitTrail commits={list} now={now} />);
    act(() => row("b").click());
    const open = document.querySelector<HTMLElement>('[data-commit="b"]')!;
    expect(open.querySelector(".ds-commits__by")!.textContent).toMatch(/Kai.*with.*Coder/);
    expect(open.textContent).toContain("Because of a cent.");
    expect(open.textContent).toContain("+18");
    act(() => row("a").click());
    expect([row("a"), row("b")].map((r) => r.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
  });

  it("walks into an open branch and folds it from inside", () => {
    const onExpandedChange = vi.fn();
    render(<CommitTrail commits={list} now={now} onExpandedChange={onExpandedChange} />);
    expect(document.querySelectorAll('.ds-rail__row[tabindex="0"]')).toHaveLength(1);
    act(() => row("a").focus());
    press("ArrowDown");
    expect(document.activeElement).toBe(row("m"));
    press("ArrowDown");
    expect(document.activeElement).toBe(row("b"));
    press("ArrowUp");
    act(() => row("m").click());
    expect(onExpandedChange).toHaveBeenLastCalledWith(["m"]);
    press("ArrowDown");
    expect(document.activeElement).toBe(row("m1"));
    act(() => row("m1").click());
    press("Escape");
    expect(row("m1").getAttribute("aria-expanded")).toBe("false");
    expect(row("m").getAttribute("aria-expanded")).toBe("true");
    press("Escape");
    expect(row("m").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(row("m"));
    press("End");
    expect(document.activeElement).toBe(row("b"));
  });

  it("opens a merge of 40 in place: every other row and its text stay the same", () => {
    const forty = c("m", { commits: Array.from({ length: 40 }, (_, i) => c(`x${i}`)) });
    render(<CommitTrail commits={[c("a"), forty, c("b")]} now={now} />);
    const before = [row("a"), row("b")].map((r) => r.outerHTML);
    const room = document.querySelector<HTMLElement>(".ds-rail")!.style.cssText;
    // They are there all along, folded in a clip that glides open
    const fold = document.querySelector<HTMLElement>('[data-commit="m"] > .ds-fold')!;
    expect(within(fold).getAllByRole("listitem", { hidden: true })).toHaveLength(40);
    expect(fold.inert || fold.hasAttribute("inert")).toBe(true);
    act(() => row("m").click());
    expect(fold.dataset.open).toBe("true");
    expect([row("a"), row("b")].map((r) => r.outerHTML)).toEqual(before);
    expect(document.querySelector<HTMLElement>(".ds-rail")!.style.cssText).toBe(room);
  });

  it("keeps the place of a commit that is being written, and tells when it lands", async () => {
    vi.useFakeTimers();
    const writing = c("n", { author: coder, message: "Prove `it`", pending: true, at: undefined });
    const { rerender } = render(<CommitTrail commits={[writing, ...list]} now={now} />);
    expect(row("n").tagName).toBe("DIV");
    expect(row("n").textContent).toMatch(/^Coder is committing: Prove.*Committing$/);
    rerender(<CommitTrail commits={[{ ...writing, pending: false, at: now }, ...list]} now={now} />);
    expect(row("n").tagName).toBe("BUTTON");
    expect(document.querySelector("[data-new]")).toBeNull();
    act(() => void vi.advanceTimersByTime(800));
    expect(screen.getByRole("status").textContent).toBe("Coder committed: Prove it");
    rerender(<CommitTrail commits={[c("z"), { ...writing, pending: false, at: now }, ...list]} now={now} />);
    expect(document.querySelector("[data-new]")!.getAttribute("data-commit")).toBe("z");
    vi.useRealTimers();
  });

  it("copies the whole hash, and says so when it can't", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { unmount } = render(<CommitTrail commits={[c("0123456789abcdef")]} defaultOpen="0123456789abcdef" now={now} />);
    await act(async () => screen.getByRole("button", { name: "Copy hash" }).click());
    expect(writeText).toHaveBeenCalledWith("0123456789abcdef");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    unmount();
    vi.stubGlobal("navigator", {});
    render(<CommitTrail commits={[c("0123456789abcdef")]} defaultOpen="0123456789abcdef" now={now} />);
    await act(async () => screen.getByRole("button", { name: "Copy hash" }).click());
    expect(screen.getByRole("alert").textContent).toBe("Copying isn't allowed here.");
  });

  it("switches the branch, and stays where it is when that fails", async () => {
    const onBranchChange = vi.fn(() => Promise.reject(new Error("It was deleted")));
    render(<CommitTrail commits={list} branch="main" branches={["main", "old"]} onBranchChange={onBranchChange} now={now} />);
    act(() => screen.getByRole("button", { name: "Branch main" }).click());
    await act(async () => screen.getByRole("menuitemradio", { name: "old" }).click());
    expect(onBranchChange).toHaveBeenCalledWith("old");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("It was deleted"));
  });

  it("shows the rest in steps, then asks for older ones", async () => {
    const onMore = vi.fn(() => Promise.resolve());
    render(<CommitTrail commits={Array.from({ length: 25 }, (_, i) => c(`${i}`))} limit={10} hasMore onMore={onMore} now={now} />);
    const rows = () => document.querySelectorAll("[data-commit]").length;
    expect(rows()).toBe(10);
    fireEvent.click(screen.getByRole("button", { name: "10 of 15 older commits" }));
    fireEvent.click(screen.getByRole("button", { name: "5 older commits" }));
    expect(rows()).toBe(25);
    await act(async () => screen.getByRole("button", { name: "Older commits" }).click());
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("shows waiting, empty, and a commit without a message", () => {
    const { rerender } = render(<CommitTrail commits={[]} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<CommitTrail commits={[]} />);
    expect(screen.getByText(/^No commits yet/)).toBeTruthy();
    rerender(<CommitTrail commits={[c("a", { message: " " })]} now={now} />);
    expect(row("a").getAttribute("aria-label")).toMatch(/^No message, Kai/);
  });
});
