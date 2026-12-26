// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { decide, DecisionTable, sayCondition, testCondition, type DecisionInput, type DecisionOutput, type DecisionRule, type DecisionValue } from "./decision-table";

describe("testCondition", () => {
  const rows: [condition: string | undefined, value: DecisionValue, verdict: string][] = [
    // Anything goes, also nothing
    ["-", 5, "any"], ["", "x", "any"], [undefined, undefined, "any"], [" - ", null, "any"],
    ["5", 5, "yes"], ["5", 6, "no"], ["= 5", 5, "yes"], ["5", "5", "yes"], ["-3", -3, "yes"], ["0", 0, "yes"], ["0", "", "no"],
    ['"Gold"', "Gold", "yes"], ["Gold", "Gold", "yes"], ['"Gold"', "Silver", "no"], ["true", true, "yes"], ["false", true, "no"], ["true", "true", "no"],
    ["< 50", 49.99, "yes"], ["< 50", 50, "no"], ["<= 50", 50, "yes"], ["> 50", 50, "no"], [">= 50", 50, "yes"], ["!= 0", 3, "yes"], ["!= 0", 0, "no"],
    // A word is neither above nor below a number
    ["< 50", "Gold", "no"], ["> 50", "Gold", "no"], [">= 2026-01-01", "2026-03-04", "yes"], [">= 2026-01-01", "2025-12-31", "no"],
    // Ranges: both ends, open ends in either way of writing
    ["[50..500]", 50, "yes"], ["[50..500]", 500, "yes"], ["[50..500]", 500.01, "no"], ["(50..500)", 50, "no"], ["(50..500]", 500, "yes"], ["[50..500)", 500, "no"], ["]0..10[", 0, "no"], ["]0..10[", 5, "yes"], ["[-5 .. 1.5]", -5, "yes"],
    // Lists, also mixed, with commas inside quotes
    ['"Gold", "Platinum"', "Platinum", "yes"], ['"Gold", "Platinum"', "Basic", "no"], ["1, 3, [7..9]", 8, "yes"], ["1, 3, [7..9]", 2, "no"], ["< 5, > 50", 60, "yes"], ['"a, b", "c"', "a, b", "yes"], ['"a, b", "c"', "a", "no"],
    ['not("Basic")', "Gold", "yes"], ['not("Basic", "New")', "New", "no"], ["not([1..3])", 4, "yes"],
    // Missing is not "no", and neither is something nobody can read
    ["< 50", undefined, "unknown"], ['not("Basic")', undefined, "unknown"], ["< 50", null, "unknown"], ["null", null, "yes"], ["[5..", 5, "unknown"], ["< ", 5, "unknown"], ['"Gold', "Gold", "unknown"],
  ];
  it.each(rows)("%s with %s is %s", (condition, value, verdict) => expect(testCondition(condition, value)).toBe(verdict));
});

describe("sayCondition", () => {
  it("writes conditions for reading", () => {
    const usd = (v: number) => `$${v}`;
    expect(["<= 500", "[50..500]", "(50..500)", "!= 0", "-"].map((c) => sayCondition(c, usd))).toEqual(["≤ $500", "$50 to $500", "over $50 to under $500", "not $0", "Any"]);
    expect(['"Gold", "Platinum"', 'not("Basic")', "true", "[5.."].map((c) => sayCondition(c))).toEqual(["Gold, Platinum", "not Basic", "Yes", "[5.."]);
  });
});

const inputs: DecisionInput[] = [{ id: "amount", label: "Amount" }, { id: "tier", label: "Tier" }];
const outputs: DecisionOutput[] = [{ id: "do", label: "Decision", order: ["Ask", "Reject", "Pay"] }];
const rules: DecisionRule[] = [
  { id: "big", when: { amount: "> 500" }, then: { do: "Ask" }, note: "Too much for an agent." },
  { id: "gold", when: { tier: '"Gold"' }, then: { do: "Pay" } },
  { id: "small", when: { amount: "< 100" }, then: { do: "Pay" } },
  { id: "else", when: {}, then: { do: "Reject" } },
];
const states = (values: Record<string, DecisionValue>, policy?: Parameters<typeof decide>[4], from = rules) => {
  const d = decide(from, inputs, outputs, values, policy);
  return { ...d, checks: d.checks.map((c) => c.state) };
};

describe("decide", () => {
  it("stops at the first match, and knows what decided a miss", () => {
    expect(states({ amount: 50, tier: "Gold" })).toEqual({ checks: ["miss", "hit", "unchecked", "unchecked"], hits: ["gold"], applies: ["gold"] });
    expect(decide(rules, inputs, outputs, { amount: 50, tier: "Gold" }).checks[0].cells).toEqual({ amount: "no", tier: "any" });
  });
  it("collects, or wants only one, or wants them to agree, or takes the strongest", () => {
    const values = { amount: 50, tier: "Gold" };
    expect(states(values, "collect").applies).toEqual(["gold", "small", "else"]);
    expect(states(values, "unique")).toMatchObject({ applies: [], problem: "Nothing decided. Rules 2, 3 and 4 match, but only one may." });
    expect(states(values, "any").problem).toBe("Nothing decided. Rules 2, 3 and 4 match and don't agree.");
    expect(states(values, "any", rules.slice(0, 3)).applies).toEqual(["gold"]);
    expect(states(values, "priority").applies).toEqual(["else"]);
  });
  it("doesn't take the next rule when one before it couldn't be judged", () => {
    expect(states({ amount: 50 })).toEqual({ checks: ["miss", "unsure", "hit", "unchecked"], hits: ["small"], applies: [], problem: "Nothing decided. Tier is missing, and rule 2 needs it." });
    // It failed on something else already, so the missing value doesn't matter
    expect(states({ amount: 50 }, "first", [{ id: "x", when: { amount: "> 500", tier: '"Gold"' }, then: {} }, rules[3]]).applies).toEqual(["else"]);
    expect(states({ amount: 5 }, "first", [{ id: "x", when: { amount: "[5.." }, then: {} }]).problem).toBe("Nothing decided. The condition for Amount in rule 1 can't be read.");
  });
  it("says when nothing matches", () => {
    expect(states({ amount: 300, tier: "New" }, "first", rules.slice(0, 3)).problem).toBe("Nothing decided. No rule matches.");
    expect(states({ amount: 1 }, "first", []).applies).toEqual([]);
  });
});

describe("DecisionTable", () => {
  const request = { id: "r1", title: "Refund for order 4821", values: { amount: 50, tier: "Gold" } };
  const show = (more: Partial<Parameters<typeof DecisionTable>[0]> = {}) => <DecisionTable title="Refunds" inputs={inputs} outputs={outputs} rules={rules} request={request} {...more} />;
  const rule = (n: number) => screen.getByRole("button", { name: new RegExp(`^Rule ${n}`) });
  const foot = () => document.querySelector("footer")!.textContent;

  it("marks the rule that applies, and in the others what decided against them", () => {
    render(show());
    const rows = screen.getAllByRole("row").slice(1);
    expect(screen.getAllByRole("rowheader").map((h) => h.textContent)).toEqual(["Rule 1, doesn't match", "Rule 2, applies", "Rule 3, not checked", "Rule 4, not checked"]);
    expect(within(rows[0]).getAllByRole("cell")[0].textContent).toBe("> 500, doesn't match");
    expect(within(rows[0]).getAllByRole("cell")[0].dataset.verdict).toBe("no");
    expect(within(rows[0]).getAllByRole("cell")[1].dataset.verdict).toBe("any");
    expect(foot()).toBe("Rule 2 applies: Pay");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Rule", "Amount", "Tier", "Decision"]);
  });

  it("has the result at once and only plays it for a request that comes in", () => {
    const { rerender } = render(show());
    act(() => rule(2).focus());
    const focused = document.activeElement;
    const playing = () => document.querySelectorAll("[data-pop], .ds-dtab__scan").length;
    expect(playing()).toBe(0);
    rerender(show({ request: { ...request, id: "r2", values: { amount: 900, tier: "New" } } }));
    expect(playing()).toBeGreaterThan(0);
    expect(document.activeElement).toBe(focused);
    // Nothing waits for the show: what it ends with is there already, and that is all there is with reduced motion
    expect(foot()).toBe("Rule 1 applies: Ask");
    const css = document.querySelector('style[data-href*="ds-decision-table"], style[href="ds-decision-table"]')?.textContent ?? [...document.querySelectorAll("style")].map((s) => s.textContent).join();
    const calm = css.slice(css.indexOf("prefers-reduced-motion: reduce) { .ds-dtab__scan"));
    expect(calm).toMatch(/\.ds-dtab__scan \{ display: none; \}.*\[data-pop\], \.ds-dtab \[data-late\] \{ animation: none; \}/);
  });

  it("opens a rule with every condition against the request, and Escape shuts it", () => {
    const onOpenChange = vi.fn();
    render(show({ onOpenChange }));
    act(() => rule(1).focus());
    fireEvent.click(rule(1));
    expect(onOpenChange).toHaveBeenCalledWith("big");
    const details = within(screen.getByRole("group", { name: "Rule 1" }));
    expect(details.getByText("Too much for an agent.")).toBeTruthy();
    expect(details.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Amount> 50050, doesn't match", "TierAnyGold, any value will do"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(rule(1).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(rule(1));
  });

  it("is one stop for Tab, on the rule that applies, with arrow keys inside", () => {
    render(show());
    const stops = () => screen.getAllByRole("button").filter((b) => b.tabIndex === 0);
    expect(stops()).toEqual([rule(2)]);
    act(() => rule(2).focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rule(3));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(rule(4));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rule(4));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(rule(1));
    expect(stops()).toEqual([rule(1)]);
  });

  it("asks for a person's eyes when a value is missing", () => {
    render(show({ request: { ...request, values: { amount: 50 } } }));
    expect(foot()).toBe("Nothing decided. Tier is missing, and rule 2 needs it.");
    expect(rule(2).textContent).toBe("Rule 2, can't be checked");
    fireEvent.click(rule(2));
    expect(screen.getByText("Missing in this request")).toBeTruthy();
  });

  it("draws only a part of a thousand rules, and shows the rules without a request", () => {
    const long = Array.from({ length: 1000 }, (_, i): DecisionRule => ({ id: `${i}`, when: { amount: `${i}` }, then: { do: "Pay" } }));
    const { rerender } = render(show({ rules: long, request: undefined }));
    expect(screen.getAllByRole("rowheader").length).toBeLessThan(100);
    expect(screen.getByText("1,000 rules")).toBeTruthy();
    expect(document.querySelector(".ds-dtab__mark")).toBeNull();
    rerender(show({ rules: [], request: undefined }));
    expect(screen.getByText(/No rules yet/)).toBeTruthy();
  });
});
