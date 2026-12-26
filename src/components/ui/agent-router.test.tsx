// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentRouter, byScore, type RouterRequest } from "./agent-router";

const base = { router: { id: "router", name: "Router" }, agents: [{ id: "billing", name: "Billing" }, { id: "tech", name: "Tech" }, { id: "sales", name: "Sales" }], person: { id: "desk", name: "Support lead" } };
const refund: RouterRequest = { id: "r1", title: "Refund", source: "Mira, by mail", status: "routed", to: "billing", confidence: 0.94, scores: { billing: 0.94, tech: 0.12, sales: 0.3 }, reason: "The card was charged twice." };
const cancel: RouterRequest = { id: "r2", title: "Cancel", status: "escalated", to: "desk", confidence: 0.46, scores: { billing: 0.46, sales: 0.41 }, reason: "Two things at once." };
const card = (title: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === title)!;

it("sorts agents by score, unscored ones last", () => {
  expect(byScore(base.agents, { tech: 0.2, sales: 0.9 }).map((a) => a.id)).toEqual(["sales", "tech", "billing"]);
});

it("tells why it chose with one click, next to what the others scored", () => {
  render(<AgentRouter {...base} requests={[refund]} />);
  fireEvent.click(card("Refund"));
  const box = screen.getByRole("dialog", { name: "Refund" });
  expect(box.textContent).toContain("The card was charged twice.");
  expect(within(box).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Billing94%", "Sales30%", "Tech12%"]);
  // Nobody to send it to without a handler
  expect(within(box).queryByRole("button")).toBeNull();
});

it("never shows an unsure request like a routed one", () => {
  render(<AgentRouter {...base} requests={[cancel, refund]} />);
  expect(card("Refund").textContent).toContain("To Billing");
  expect(card("Refund").textContent).not.toContain("Needs you");
  expect(card("Cancel").textContent).toContain("Needs you");
  expect(card("Cancel").textContent).toContain("46% sure");
  expect(card("Cancel").textContent).not.toContain("To ");
  expect(screen.getByText("1 routed, 1 needs you")).toBeTruthy();
  fireEvent.click(card("Cancel"));
  expect(screen.getByRole("dialog").textContent).toContain("46%, it needs 70%");
});

describe("rerouting", () => {
  it("moves it once the promise is through, notes the correction, and can't be sent twice", async () => {
    let done = () => {};
    const onReroute = vi.fn(() => new Promise<void>((r) => (done = r)));
    render(<AgentRouter {...base} requests={[cancel]} onReroute={onReroute} />);
    fireEvent.click(card("Cancel"));
    const send = screen.getByRole("button", { name: "Send to Sales" });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(onReroute.mock.calls).toEqual([["r2", "sales", "desk"]]);
    expect(card("Cancel").textContent).toContain("Needs you");
    await act(async () => done());
    expect(card("Cancel").textContent).toContain("To Sales, corrected");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(card("Cancel"));
    expect(screen.getByText("“Cancel” was corrected from Support lead to Sales")).toBeTruthy();
  });

  it("says why it failed and leaves it where it was", async () => {
    render(<AgentRouter {...base} requests={[refund]} onReroute={() => Promise.reject(new Error("Tech is switched off."))} />);
    fireEvent.click(card("Refund"));
    fireEvent.click(screen.getByRole("button", { name: "Send to Tech" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Tech is switched off."));
    expect(card("Refund").textContent).toContain("To Billing");
  });
});

it("cuts a long list but keeps whoever needs you", () => {
  const many = Array.from({ length: 12 }, (_, i): RouterRequest => ({ id: `${i}`, title: `Invoice ${i}`, status: i === 8 ? "escalated" : "routed", to: i === 8 ? "desk" : "billing" }));
  render(<AgentRouter {...base} requests={many} limit={3} />);
  expect(screen.getAllByRole("button", { name: /Invoice/ }).map((b) => b.dataset.node)).toEqual(["in 0", "in 1", "in 2", "in 8"]);
  fireEvent.click(screen.getByRole("button", { name: "8 more" }));
  expect(screen.getAllByRole("button", { name: /Invoice/ })).toHaveLength(12);
});

it("is one tab stop and walks through requests, router and agents", () => {
  const { container } = render(<AgentRouter {...base} requests={[refund, cancel]} />);
  expect(container.querySelectorAll(".ds-node[tabindex='0']")).toHaveLength(1);
  card("Refund").focus();
  for (let i = 0; i < 4; i++) fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect((document.activeElement as HTMLElement).dataset.node).toBe("out billing");
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  expect(document.activeElement).toBe(card("Refund"));
});

it("shows none and none yet, and announces where the newest went", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<AgentRouter {...base} requests={[]} />);
  expect(screen.getByText(/No requests yet/)).toBeTruthy();
  rerender(<AgentRouter {...base} requests={[refund]} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("“Refund” was sent to Billing");
  vi.useRealTimers();
  rerender(<AgentRouter {...base} requests={[]} loading />);
  expect(screen.queryByText(/No requests yet/)).toBeNull();
  expect(container.querySelectorAll("[aria-label=Requests] .ds-node")).toHaveLength(3);
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const lights = (c: HTMLElement) => c.querySelectorAll(".ds-wire-light");

  it("puts the confidence on the wire, orange when a person has to decide", () => {
    const { container, rerender } = render(<AgentRouter {...base} requests={[refund, cancel]} />);
    const label = () => container.querySelector(".ds-wirelabel")!;
    expect([label().textContent, label().getAttribute("data-tone")]).toEqual(["94%", "active"]);
    rerender(<AgentRouter {...base} requests={[cancel, refund]} />);
    expect([label().textContent, label().getAttribute("data-tone")]).toEqual(["46%", "waiting"]);
    fireEvent.pointerEnter(card("Refund"));
    expect(label().textContent).toBe("94%");
  });

  it("sends a light in, one on, and a new one when a person moves it", async () => {
    const { container, rerender } = render(<AgentRouter {...base} requests={[]} onReroute={() => {}} />);
    rerender(<AgentRouter {...base} requests={[{ ...refund, status: "routing" }]} onReroute={() => {}} />);
    expect(lights(container)).toHaveLength(1);
    rerender(<AgentRouter {...base} requests={[refund]} onReroute={() => {}} />);
    expect(lights(container)).toHaveLength(1);
    const first = lights(container)[0];
    fireEvent.click(card("Refund"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Send to Tech" })));
    expect(lights(container)).toHaveLength(1);
    expect(lights(container)[0]).not.toBe(first);
  });
});
