// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ModelUsage, tallyUsage, type UsageProvider } from "./model-usage";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

// By tokens A leads, by cost B does
const providers: UsageProvider[] = [
  { id: "b", name: "Beta", models: [{ id: "b1", name: "B-one", usage: { tokens: 100, cost: 90 }, tasks: { Search: { tokens: 100, cost: 90 } } }] },
  { id: "a", name: "Alpha", models: [{ id: "a1", name: "A-one", usage: { tokens: 100, cost: 9 }, tasks: { Search: { tokens: 100, cost: 9 } } }, { id: "a2", name: "A-two", usage: { tokens: 300, cost: 1 }, tasks: { Plan: { tokens: 240, cost: 1 } } }] },
];
const names = () => within(screen.getByRole("group", { name: /by provider/ })).getAllByRole("img").map((b) => b.getAttribute("aria-label")!.split(":")[0]);
const lefts = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-glide]")].map((e) => [e.dataset.glide, e.style.left]);
const parts = (c: HTMLElement) => [...c.querySelectorAll("[data-part]")].map((e) => e.getAttribute("data-part"));

describe("tallyUsage", () => {
  it("folds the same ones in every unit, and loses nothing", () => {
    const many = Array.from({ length: 9 }, (_, i): UsageProvider => ({ id: `p${i}`, name: `P${i}`, models: Array.from({ length: 8 }, (_, k) => ({ id: `${i}${k}`, name: `M${k}`, usage: { tokens: 100 - i * 10 + k, cost: i + 1 } })) }));
    const [tokens, cost] = [tallyUsage(many, "tokens", "tokens"), tallyUsage(many, "cost", "tokens")];
    expect(tokens.bars).toHaveLength(6);
    expect(cost.bars.map((b) => b.id)).toEqual(tokens.bars.map((b) => b.id));
    expect(cost.bars.map((b) => b.parts.map((p) => p.id))).toEqual(tokens.bars.map((b) => b.parts.map((p) => p.id)));
    expect(cost.total).toBe(8 * (1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9));
    expect(cost.bars.every((b) => b.parts.reduce((s, p) => s + p.percent, 0) === 100)).toBe(true);
  });
  it("takes broken values for nothing, and says which are missing", () => {
    const t = tallyUsage([{ id: "x", name: "X", models: [{ id: "1", name: "1", usage: { tokens: NaN } }, { id: "2", name: "2", usage: { tokens: -4 } }, { id: "3", name: "3", usage: {} }, { id: "4", name: "4", usage: { tokens: 7 } }] }], "tokens");
    expect([t.total, t.unknown]).toEqual([7, 1]);
  });
});

describe("ModelUsage", () => {
  it("keeps every bar and part in its place when the unit changes", () => {
    const onUnitChange = vi.fn();
    const { container } = render(<ModelUsage providers={providers} units={["tokens", "cost"]} onUnitChange={onUnitChange} />);
    expect(names()).toEqual(["Alpha", "Beta"]);
    const [where, order] = [lefts(container).map(([id]) => id), parts(container)];
    fireEvent.click(screen.getByRole("radio", { name: "Cost" }));
    expect(onUnitChange).toHaveBeenCalledWith("cost");
    // Beta costs nine times as much now, and still stands second
    expect(names()).toEqual(["Alpha", "Beta"]);
    expect(lefts(container).map(([id]) => id)).toEqual(where);
    expect(parts(container)).toEqual(order);
    expect(screen.getByRole("img", { name: "Beta: $90.00. B-one $90.00" })).toBeTruthy();
  });

  it("shows a logo only if the caller gives one", () => {
    const { container } = render(<ModelUsage providers={[{ ...providers[0], logo: <b data-testid="logo" /> }, providers[1]]} />);
    expect(screen.getAllByTestId("logo")).toHaveLength(1);
    expect(container.querySelectorAll(".ds-mus__logo")).toHaveLength(1);
  });

  it("shares the highlight between bars and tasks, with the arrow keys as well", () => {
    const { container } = render(<ModelUsage providers={providers} />);
    const list = () => screen.getByRole("list").textContent;
    expect(list()).toContain("Plan240");
    expect(list()).toContain("Not recorded60");
    const [alpha, beta] = within(screen.getByRole("group", { name: "Tokens by provider" })).getAllByRole("img");
    fireEvent.focus(alpha);
    fireEvent.keyDown(alpha, { key: "ArrowRight" });
    expect(document.activeElement).toBe(beta);
    expect(screen.getByRole("list", { name: "What Beta went into" }).textContent).toContain("Search100100%");
    fireEvent.keyDown(beta, { key: "Escape" });
    expect(screen.getByRole("list", { name: "What it went into" })).toBeTruthy();
    // A task fills only its share of each part: 240 of 300
    fireEvent.pointerEnter(screen.getByText("Plan").closest("li")!);
    expect(container.querySelector<HTMLElement>('[data-part="a2"] > i')!.style.height).toBe("80%");
    expect(container.querySelector<HTMLElement>('[data-part="b1"] > i')!.style.height).toBe("0%");
  });

  it("compares with the period before, and names what isn't known", () => {
    render(<ModelUsage providers={[...providers, { id: "c", name: "Own", models: [{ id: "c1", name: "Own 8B", usage: { tokens: 0 } }] }]} defaultUnit="cost" previous={{ cost: 80 }} />);
    expect(screen.getByText("25% more than last week")).toBeTruthy();
    expect(screen.getByText("Cost unknown for 1 model: Own 8B.")).toBeTruthy();
    // Not $0.00
    expect(screen.getByRole("img", { name: "Own: cost unknown" }).textContent).toBe("Own–");
  });

  it("says that there is nothing yet, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<ModelUsage providers={[]} />);
    expect(screen.getByText(/No usage yet/)).toBeTruthy();
    rerender(<ModelUsage providers={[]} error="The usage couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
