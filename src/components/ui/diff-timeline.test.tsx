// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DiffTimeline, tallyEdits, type DiffEdit } from "./diff-timeline";

beforeAll(() => {
  // No layout in jsdom, and the chart waits for a width
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const agent = { id: "coder", name: "Coder" };
const edits: DiffEdit[] = [
  { at: 60_000, file: "src/b.ts", added: 10, removed: 4, patch: "-old\n+new" },
  { at: 20_000, file: "src/a.ts", added: 30, removed: 0 },
  { at: 180_000, file: "src/a.ts", added: 400, removed: 90, patch: Array.from({ length: 12 }, (_, i) => `+line ${i + 1}`).join("\n") },
];
const axis = (el: HTMLElement) => [...el.querySelectorAll("svg text")].map((t) => `${t.textContent} ${t.getAttribute("x")} ${t.getAttribute("y")}`);
const chart = () => screen.getByRole("slider", { name: "Edits by Coder" });

describe("tallyEdits", () => {
  it("counts what is there by now, with the scales of all of it", () => {
    const early = tallyEdits(edits, 60_000);
    expect(early.shown.map((e) => e.file)).toEqual(["src/a.ts", "src/b.ts"]);
    expect(early.files).toEqual([{ file: "src/a.ts", added: 30, removed: 0, edits: 1 }, { file: "src/b.ts", added: 10, removed: 4, edits: 1 }]);
    const { top, last, widest, fileCount } = tallyEdits(edits);
    expect({ top: early.top, last: early.last, widest: early.widest, fileCount: early.fileCount }).toEqual({ top, last, widest, fileCount });
    expect([top, last, widest, fileCount]).toEqual([440, 180_000, 520, 2]);
  });
  it("counts nothing for a number that isn't one", () => expect(tallyEdits([{ at: 0, file: "a", added: NaN, removed: -3 }])).toMatchObject({ added: 0, removed: 0 }));
});

describe("DiffTimeline", () => {
  it("never changes its axes during the run", () => {
    const { container, rerender } = render(<DiffTimeline agent={agent} edits={edits} now={0} length={240_000} status="running" />);
    const before = axis(container);
    expect(before.length).toBeGreaterThan(6);
    for (const now of [25_000, 61_000, 200_000, 240_000]) {
      rerender(<DiffTimeline agent={agent} edits={edits} now={now} length={240_000} status="running" />);
      expect(axis(container)).toEqual(before);
    }
    // And neither without a length, as long as the replay stays inside the edits
    rerender(<DiffTimeline agent={agent} edits={edits} now={1000} status="running" />);
    const own = axis(container);
    rerender(<DiffTimeline agent={agent} edits={edits} now={180_000} status="running" />);
    expect(axis(container)).toEqual(own);
  });

  it("draws both lines upwards from the same zero", () => {
    const { container } = render(<DiffTimeline agent={agent} edits={edits} />);
    const ys = (key: string) => [...container.querySelector(`[data-line="${key}"]`)!.getAttribute("d")!.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(ys("added")[0]).toBe(ys("removed")[0]);
    for (const key of ["added", "removed"]) ys(key).reduce((a, b) => (expect(b).toBeLessThanOrEqual(a), b));
    expect(ys("removed").at(-1)).toBeGreaterThan(ys("added").at(-1)!);
  });

  it("steps through the edits with the arrow keys, and marks the file", () => {
    const { container } = render(<DiffTimeline agent={agent} edits={edits} />);
    fireEvent.keyDown(chart(), { key: "Home" });
    expect(chart().getAttribute("aria-valuetext")).toBe("Edit 1 of 3, 0:20, src/a.ts, 30 added, 0 removed");
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(chart().getAttribute("aria-valuetext")).toContain("Edit 2 of 3, 1:00, src/b.ts");
    expect(container.querySelector("li[data-at]")!.textContent).toContain("b.ts");
    fireEvent.keyDown(chart(), { key: "End" });
    fireEvent.keyDown(chart(), { key: "ArrowRight" });
    expect(chart().getAttribute("aria-valuenow")).toBe("2");
    fireEvent.keyDown(chart(), { key: "ArrowLeft" });
    expect(chart().getAttribute("aria-valuenow")).toBe("1");
    fireEvent.keyDown(chart(), { key: "Escape" });
    expect(container.querySelector("li[data-at]")).toBeNull();
  });

  it("previews a long diff and opens all of it with Enter", () => {
    const { container } = render(<DiffTimeline agent={agent} edits={edits} />);
    fireEvent.keyDown(chart(), { key: "End" });
    const tip = container.querySelector<HTMLElement>(".ds-dtl__tip")!;
    expect(within(tip).getByText("6 more lines. Click to see all.")).toBeTruthy();
    expect(within(tip).queryByText("line 12")).toBeNull();
    fireEvent.keyDown(chart(), { key: "Enter" });
    expect(within(screen.getByRole("dialog", { name: "src/a.ts" })).getByText("line 12")).toBeTruthy();
    expect(container.querySelector(".ds-dtl__tip")).toBeNull();
    fireEvent.keyDown(chart(), { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("finds the edit next to the pointer, and a file's edits from its row", () => {
    const { container } = render(<DiffTimeline agent={agent} edits={edits} length={200_000} />);
    fireEvent.pointerMove(chart(), { clientX: 200 });
    expect(chart().getAttribute("aria-valuenow")).toBe("1");
    fireEvent.pointerLeave(chart());
    fireEvent.pointerEnter(screen.getByText("a.ts").closest("li")!);
    expect(container.querySelector('path[data-file="src/a.ts"]')!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
  });

  it("says that there is nothing yet, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<DiffTimeline agent={agent} edits={[]} />);
    expect(screen.getByText(/No edits yet/)).toBeTruthy();
    rerender(<DiffTimeline agent={agent} edits={[]} error="The changes couldn't be loaded." onRetry={retry} />);
    expect(screen.queryByText(/No edits yet/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
