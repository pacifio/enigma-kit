// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bestSaving, priceOf, PricingPlans, type Plan } from "./pricing-plans";

const LINES = [{ id: "agents", label: "Agents" }, { id: "sso", label: "Company sign-in", detail: true }];
const PLANS: Plan[] = [
  { id: "a", name: "Solo", monthly: 1200, yearly: 12_000, values: { agents: "3", sso: false } },
  { id: "b", name: "Team", monthly: 4900, yearly: 49_000, recommended: "It has room for your 11 agents.", values: { agents: "20", sso: true } },
  { id: "c", name: "Archive", monthly: null, yearly: 240_000, values: { agents: "1" } },
];
const card = (name: string) => screen.getByRole("article", { name });
const calm = () => window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

describe("the price", () => {
  it("knows what is charged, what it is per month, and what a year saves", () => {
    expect(priceOf(PLANS[0], "yearly")).toEqual({ period: "yearly", charged: 12_000, perMonth: 1000, rounded: false, saves: 2400 });
    expect(priceOf(PLANS[0], "monthly")).toEqual({ period: "monthly", charged: 1200, perMonth: 1200, rounded: false, saves: 0 });
    expect(priceOf(PLANS[1], "yearly")).toMatchObject({ perMonth: 4083, rounded: true });
    expect(priceOf(PLANS[2], "monthly")).toMatchObject({ period: "yearly", charged: 240_000, saves: 0 });
    expect(priceOf({ monthly: null, yearly: null }, "monthly")).toBeNull();
    // Dearer by the year is no saving
    expect(priceOf({ monthly: 100, yearly: 1300 }, "yearly")!.saves).toBe(0);
  });
  it("never promises more than the best plan saves", () => {
    expect(bestSaving(PLANS)).toBe(16);
    expect(bestSaving([PLANS[2], { monthly: 0, yearly: 0 }, { monthly: 100, yearly: 1300 }])).toBe(0);
  });
});

describe("PricingPlans", () => {
  it("shows the total that will be charged, by the year and by the month", () => {
    calm();
    const onPeriodChange = vi.fn();
    render(<PricingPlans plans={PLANS} lines={LINES} onPeriodChange={onPeriodChange} />);
    expect(card("Solo").textContent).toContain("$120 charged todayThen every year. $24 less than monthly");
    expect(card("Team").textContent).toMatch(/about\$40\.83.*per month\$490 charged today/);
    fireEvent.click(screen.getByRole("radio", { name: /Monthly/ }));
    expect(onPeriodChange).toHaveBeenCalledExactlyOnceWith("monthly");
    expect(card("Solo").textContent).toContain("$12 charged todayThen every month");
    expect(card("Archive").textContent).toContain("$2,400 charged todayThen every year, only sold by the year");
  });

  it("buys the period it shows, once, and says why it didn't work", async () => {
    let fail!: (e: Error) => void;
    const onChoose = vi.fn(() => new Promise((_, no) => { fail = no; }));
    render(<PricingPlans plans={PLANS} lines={LINES} period="monthly" onChoose={onChoose} />);
    const button = screen.getByRole("button", { name: "Choose Archive" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("c", "yearly");
    await act(async () => fail(new Error("Nothing was charged.")));
    expect(within(card("Archive")).getByRole("alert").textContent).toBe("Nothing was charged.");
  });

  it("gives all cards the same number of rows, so whatever they hold lines up", () => {
    // jsdom has no layout. Subgrid lines up what stands in the same row; the pictures show it at every width
    render(<PricingPlans plans={PLANS} lines={LINES} onChoose={() => {}} />);
    const shape = (name: string) => [...card(name).children].map((c) => (c as HTMLElement).className);
    expect(shape("Solo")).toEqual(shape("Team"));
    expect(shape("Solo")).toEqual(shape("Archive"));
    expect(card("Solo").parentElement!.style.getPropertyValue("--rows")).toBe("8");
  });

  it("opens the details, and says what isn't in", () => {
    render(<PricingPlans plans={PLANS} lines={LINES} />);
    const more = screen.getByRole("button", { name: "All details of Solo" });
    expect(within(card("Solo")).getByText("Company sign-in").closest("[inert]")).toBeTruthy();
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(within(card("Solo")).getByText("Company sign-in").closest("[inert]")).toBeNull();
    expect(within(card("Solo")).getByText(/Not included/)).toBeTruthy();
  });

  it("marks what the customer has, and offers only the other period for it", () => {
    render(<PricingPlans plans={PLANS} lines={LINES} period="yearly" current={{ plan: "a", period: "yearly" }} onChoose={() => {}} />);
    expect(within(card("Solo")).getByText("Your plan")).toBeTruthy();
    expect(within(card("Solo")).queryByRole("button", { name: /Choose|Switch/ })).toBeNull();
    expect(within(card("Team")).getByText("It has room for your 11 agents.")).toBeTruthy();
  });

  it("says that there is nothing", () => {
    render(<PricingPlans plans={[]} lines={LINES} />);
    expect(screen.getByText("No plans to choose from")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
