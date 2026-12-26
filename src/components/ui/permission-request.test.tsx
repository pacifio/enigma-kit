// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { offeredScopes, PermissionRequest, type PermissionRequestProps } from "./permission-request";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const settle = () => act(async () => {});
const later = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const choose = (steps: number) => {
  for (let i = 0; i < steps; i++) fireEvent.keyDown(screen.getByRole("radio", { checked: true }), { key: "ArrowRight" });
};
const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;
const base: PermissionRequestProps = { agent: "Coder", action: "push to main", target: "acme/web" };

describe("PermissionRequest", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => void vi.useRealTimers());

  it("names the exact resource: before, in every scope, and in the line that stays", () => {
    render(<PermissionRequest {...base} />);
    const says = (allow: string) => button(allow).getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!.textContent).join(": ");
    expect(screen.getByText("acme/web")).toBeTruthy();
    expect(says("Allow once")).toBe("acme/web: Only this time, and nowhere else.");
    choose(1);
    expect(says("Allow 1 hour")).toBe("acme/web: Every time in the next hour, and nowhere else.");
    choose(1);
    expect(says("Always allow")).toBe("acme/web: Every time until you revoke it, and nowhere else.");
    fireEvent.click(button("Always allow"));
    expect(screen.getByText("Always allowed for acme/web")).toBeTruthy();
  });

  it("counts an hour down, ends it by itself and says so once", async () => {
    const onDecide = vi.fn();
    const { container } = render(<PermissionRequest {...base} onDecide={onDecide} onRevoke={() => {}} />);
    await later(5000);
    choose(1);
    fireEvent.click(button("Allow 1 hour"));
    // From the moment of the click, not from when the card appeared
    expect(onDecide).toHaveBeenCalledExactlyOnceWith("allowed", { scope: "timed", until: NOW + 5000 + HOUR });
    expect(screen.getByText("Allowed for acme/web, 1:00:00 left")).toBeTruthy();
    await later(1000);
    expect(screen.getByRole("status").textContent).toBe("Coder wants to: push to main. Allowed for acme/web, for 1 hour");
    await later(59_000);
    expect(screen.getByText("Allowed for acme/web, 59:00 left")).toBeTruthy();
    expect(screen.getByRole("status").textContent).not.toContain("59");
    button(/^Revoke/).focus();
    await later(HOUR - 61_000);
    expect(screen.getByText(/0:01 left/)).toBeTruthy();
    await later(1000);
    expect(screen.getByText("The time for acme/web is up. It has to ask again")).toBeTruthy();
    expect(container.querySelector("section")!.dataset.status).toBe("over");
    expect(screen.queryByRole("button", { name: /^Revoke/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    await later(1000);
    expect(screen.getByRole("status").textContent).toContain("It has to ask again");
    // Nobody ticks for a permission that is over
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never offers always for what can't be undone", () => {
    expect(offeredScopes(["always"], "high")).toEqual(["once"]);
    expect(offeredScopes(["once", "always"], "medium")).toEqual(["once", "always"]);
    const onDecide = vi.fn();
    render(<PermissionRequest {...base} risk="high" scope="always" onDecide={onDecide} />);
    expect(screen.queryByRole("radio", { name: "Always" })).toBeNull();
    expect(screen.getByText(/It can't be undone/)).toBeTruthy();
    fireEvent.click(button("Allow once"));
    expect(onDecide).toHaveBeenCalledWith("allowed", { scope: "once" });
  });

  it("sends one decision for two fast clicks, and is never allowed before it is true", async () => {
    let finish = () => {};
    const onDecide = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const onStateChange = vi.fn();
    render(<PermissionRequest {...base} onDecide={onDecide} onStateChange={onStateChange} />);
    const allow = button("Allow once");
    allow.focus();
    fireEvent.click(allow);
    fireEvent.click(allow);
    fireEvent.click(button("Deny"));
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(onStateChange).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(onStateChange).toHaveBeenCalledExactlyOnceWith({ status: "allowed", scope: "once", at: NOW });
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("keeps the focus when a key answers from a button that is switched off meanwhile", async () => {
    const onDecide = vi.fn(async () => Promise.reject(new Error("No.")));
    render(<PermissionRequest {...base} onDecide={onDecide} />);
    button("Deny").focus();
    fireEvent.keyDown(button("Deny"), { key: "Enter", metaKey: true });
    // What a browser does with the focus of a button that gets disabled
    button("Deny").blur();
    await settle();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(button("Deny"));
    onDecide.mockResolvedValueOnce(undefined as never);
    fireEvent.keyDown(button("Deny"), { key: "Enter", metaKey: true });
    button("Deny").blur();
    await settle();
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("stays as it was and says why when the answer or the revoke fails", async () => {
    const onDecide = vi.fn().mockRejectedValueOnce(new Error("The branch is protected."));
    const onRevoke = vi.fn().mockRejectedValueOnce(new Error("You are offline.")).mockResolvedValueOnce(undefined);
    render(<PermissionRequest {...base} defaultScope="always" onDecide={onDecide} onRevoke={onRevoke} />);
    fireEvent.click(button("Always allow"));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("The branch is protected.");
    fireEvent.click(button("Always allow"));
    await settle();
    fireEvent.click(button("Revoke: push to main, acme/web"));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("You are offline.");
    expect(screen.getByText("Always allowed for acme/web")).toBeTruthy();
    fireEvent.click(button(/^Revoke/));
    await settle();
    expect(screen.getByText("Revoked for acme/web. It has to ask again")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("denies with one key and allows with two, only from inside, and focuses nothing by itself", () => {
    const onDecide = vi.fn();
    const { unmount } = render(<PermissionRequest {...base} onDecide={onDecide} />);
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.keyDown(button("Deny"), { key: "Enter" });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("radio", { checked: true }), { key: "Enter", ctrlKey: true });
    expect(onDecide).toHaveBeenLastCalledWith("allowed", { scope: "once" });
    unmount();
    render(<PermissionRequest {...base} onDecide={onDecide} />);
    fireEvent.keyDown(button("Allow once"), { key: "Escape" });
    expect(onDecide).toHaveBeenLastCalledWith("denied", { scope: "once" });
    expect(screen.getByText("Denied. Nothing was changed")).toBeTruthy();
  });

  it("shows no Revoke without a handler, and counts the details it leaves out", () => {
    const details = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, label: `File ${i}` }));
    const { unmount } = render(<PermissionRequest {...base} details={details} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(button("5 more"));
    expect(screen.getAllByRole("listitem")).toHaveLength(9);
    unmount();
    render(<PermissionRequest {...base} state={{ status: "allowed", scope: "always", at: NOW }} />);
    expect(screen.queryByRole("button", { name: /Revoke/ })).toBeNull();
  });
});
