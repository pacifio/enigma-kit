// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { nestSpans, type Span } from "@/kernel";
import { costSteps, CostWaterfall } from "./cost-waterfall";

const agents = [{ id: "lead", name: "Lead" }, { id: "coder", name: "Coder", parentId: "lead" }];
const span = (id: string, cost: number | undefined, start: number, extra: Partial<Span> = {}): Span => ({ id, parentId: "run", agentId: "lead", kind: "llm", name: id, status: "done", start, end: start + 10, cost, tokensIn: 80, tokensOut: 20, ...extra });
const agent = (id: string, extra: Partial<Span> = {}): Span => ({ id, agentId: "lead", kind: "agent", name: id, status: "done", start: 0, end: 100, ...extra });
const spans: Span[] = [
  agent("run"),
  span("plan", 0.1, 1),
  agent("branch", { parentId: "run", agentId: "coder", start: 2 }),
  span("write", 0.2, 3, { parentId: "branch", tokensIn: 10, tokensOut: 5 }),
  span("check", 0.3, 4, { parentId: "branch" }),
  span("credit", -0.05, 5, { tokensIn: undefined, tokensOut: undefined }),
  span("read_file", undefined, 6, { kind: "tool", tokensIn: undefined, tokensOut: undefined }),
];
const steps = (list: Span[], options?: Parameters<typeof costSteps>[1]) => costSteps(nestSpans(list).roots, options);
const names = () => screen.getAllByRole("rowheader").map((r) => r.querySelector("span")!.textContent);
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`)!;

describe("costSteps", () => {
  it("starts every step where the one before ended, and ends at the total", () => {
    for (const order of ["largest", "run"] as const) {
      const { rows, total } = steps(spans, { order });
      const top = rows.filter((r) => r.depth === 0);
      expect(top[0].from).toBe(0);
      top.slice(1).forEach((r, i) => expect(r.from).toBe(top[i].to));
      expect(top[top.length - 1].to).toBe(total);
      expect(total).toBeCloseTo(0.55);
      const [branch, ...inside] = rows.slice(rows.findIndex((r) => r.node.id === "branch"), rows.findIndex((r) => r.node.id === "branch") + 3);
      expect(inside[0].from).toBe(branch.from);
      expect(inside[1].to).toBe(branch.to);
    }
  });
  it("sorts by size on every level, or keeps the order of the run", () => {
    expect(steps(spans).rows.map((r) => r.node.id)).toEqual(["branch", "check", "write", "plan", "credit"]);
    expect(steps(spans, { order: "run" }).rows.map((r) => r.node.id)).toEqual(["plan", "branch", "write", "check", "credit"]);
  });
  it("folds a branch into one bar of the same length", () => {
    const all = steps(spans);
    const { rows, total } = steps(spans, { folded: ["branch"] });
    expect(rows.map((r) => r.node.id)).toEqual(["branch", "plan", "credit"]);
    expect([rows[0].from, rows[0].to, total]).toEqual([all.rows[0].from, all.rows[0].to, all.total]);
  });
  it("steps back for a credit, and still knows how far the axis has to reach", () => {
    const { rows, high, total } = steps(spans);
    const credit = rows[rows.length - 1];
    expect(credit.to).toBeLessThan(credit.from);
    expect(high).toBeCloseTo(0.6);
    expect(total).toBeLessThan(high);
  });
  it("gives an agent's own calls a step of their own, so that the parts add up", () => {
    const { rows, total } = steps([agent("run", { cost: 0.4 }), span("a", 0.1, 1)]);
    expect(rows.map((r) => [r.node.name, r.own])).toEqual([["run", true], ["a", undefined]]);
    expect(total).toBeCloseTo(0.5);
  });
  it("tells unknown from free from not finished", () => {
    const { unknown, free, rows } = steps([agent("run"), span("a", undefined, 1), span("b", NaN, 2), span("c", undefined, 3, { status: "running" }), span("d", undefined, 4, { kind: "tool", tokensIn: undefined, tokensOut: undefined })]);
    expect([unknown, free, rows.length]).toEqual([2, 1, 3]);
  });
});

describe("CostWaterfall", () => {
  const run = { agents, spans };

  it("ends the last bar exactly at the total shown on top", () => {
    const { container } = render(<CostWaterfall run={run} />);
    expect(container.querySelector(".ds-cost__sum strong")!.textContent).toBe("$0.55");
    const line = parseFloat(container.querySelector<HTMLElement>(".ds-cost__grid b")!.style.insetInlineStart);
    // The last step is the credit, so its bar begins at the total and reaches back up to where it came from
    expect(parseFloat(row("credit").querySelector<HTMLElement>(".ds-cost__fill")!.style.insetInlineStart)).toBeCloseTo(line, 6);
    expect(line).toBeCloseTo((0.55 / 0.6) * 100, 4);
  });

  it("names unknown prices instead of counting them as zero", () => {
    const { rerender } = render(<CostWaterfall run={{ agents, spans: [...spans, span("x", undefined, 7), span("y", undefined, 8)] }} />);
    expect(screen.getByText("Price unknown for 2 calls")).toBeTruthy();
    expect(within(row("x")).getByText("Unknown")).toBeTruthy();
    expect(row("x").querySelector(".ds-cost__fill")).toBeNull();
    rerender(<CostWaterfall run={run} />);
    expect(screen.queryByText(/Price unknown/)).toBeNull();
  });

  it("doesn't call a branch free when none of its calls has a price", () => {
    render(<CostWaterfall run={{ agents, spans: [agent("run"), span("a", 0.1, 1), agent("b", { parentId: "run" }), span("c", undefined, 2, { parentId: "b" })] }} />);
    expect(within(row("b")).getByText("Unknown")).toBeTruthy();
    expect(row("b").textContent).not.toContain("$0");
  });

  it("counts one failure once, and says when its step isn't listed", () => {
    render(<CostWaterfall run={{ agents, spans: [agent("run", { status: "failed" }), span("a", 0.1, 1), span("t", undefined, 2, { kind: "tool", status: "failed", tokensIn: undefined, tokensOut: undefined })] }} />);
    expect(screen.getByText("1 failed")).toBeTruthy();
    expect(screen.getByText("1 step without cost or tokens is not listed. It failed.")).toBeTruthy();
  });

  it("keeps the rows when it switches between dollars and tokens", () => {
    const seen = vi.fn();
    render(<CostWaterfall run={run} defaultOrder="run" onModeChange={seen} />);
    const before = names();
    const bar = row("write").querySelector<HTMLElement>(".ds-cost__fill")!;
    const width = bar.style.width;
    fireEvent.click(screen.getByText("Tokens", { selector: "button *, label *, button, label" }));
    expect(seen).toHaveBeenCalledWith("tokens");
    expect(names()).toEqual(before);
    expect(row("write").querySelector(".ds-cost__fill")).toBe(bar);
    expect(bar.style.width).not.toBe(width);
    expect(within(row("write")).getByText("15")).toBeTruthy();
  });

  it("works with the keyboard like a tree", () => {
    render(<CostWaterfall run={run} />);
    row("branch").focus();
    expect(screen.getAllByRole("row").filter((r) => r.tabIndex === 0)).toHaveLength(1);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press("ArrowRight");
    expect(document.activeElement).toBe(row("check"));
    press("ArrowLeft");
    press("ArrowLeft");
    expect(row("branch").getAttribute("aria-expanded")).toBe("false");
    expect(row("check")).toBeNull();
    press("ArrowDown");
    expect(document.activeElement).toBe(row("plan"));
    press("Enter");
    expect(row("plan").nextElementSibling!.textContent).toContain("Tokens in80");
    press("Escape");
    expect(row("plan").nextElementSibling).toBeNull();
    press("End");
    expect(document.activeElement).toBe(row("credit"));
  });

  it("jumps to the most expensive call, also inside a folded branch", () => {
    render(<CostWaterfall run={run} defaultFolded={["branch"]} />);
    const most = screen.getByRole("button", { name: /^Most expensive/ });
    expect(most.textContent).toBe("Most expensive: check, 55%");
    fireEvent.click(most);
    expect(document.activeElement).toBe(row("check"));
    expect(row("check").hasAttribute("data-open")).toBe(true);
  });

  it("doesn't move live rows away under the pointer", () => {
    const live = (a: number, b: number) => ({ agents, spans: [agent("run", { status: "running", end: undefined }), span("a", a, 1), span("b", b, 2, { status: "running", end: undefined })] });
    const { container, rerender } = render(<CostWaterfall run={live(0.2, 0.1)} />);
    fireEvent.pointerEnter(container.querySelector(".ds-cost__body")!);
    rerender(<CostWaterfall run={live(0.2, 0.3)} />);
    expect(names()).toEqual(["a", "b"]);
    fireEvent.pointerLeave(container.querySelector(".ds-cost__body")!);
    expect(names()).toEqual(["b", "a"]);
  });

  it("says what isn't listed, what is empty, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<CostWaterfall run={run} />);
    expect(screen.getByText("1 step without cost or tokens is not listed.")).toBeTruthy();
    rerender(<CostWaterfall run={{ agents, spans: [] }} />);
    expect(screen.getByText(/No steps yet/)).toBeTruthy();
    rerender(<CostWaterfall run={{ agents, spans: [] }} error="Couldn't load." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
