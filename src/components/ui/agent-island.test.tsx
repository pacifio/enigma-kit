// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentIsland, type AgentIslandProps, type IslandStep } from "./agent-island";

const agent = { id: "scout", name: "Scout" };
const steps = (n: number): IslandStep[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, label: `Step ${i}` }));
const now = () => document.querySelector(".ds-island__now")!.textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const toggle = () => screen.getByRole("button", { name: /^Scout/ });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A run whose status follows the buttons, as in an app */
function Run(props: Partial<AgentIslandProps>) {
  const [status, setStatus] = useState<AgentIslandProps["status"]>("running");
  return <AgentIsland agent={agent} steps={steps(4)} status={status} defaultOpen onPause={() => setStatus("paused")} onResume={() => setStatus("running")} onStop={() => setStatus("stopped")} {...props} />;
}

describe("AgentIsland", () => {
  it("stays readable at ten steps a second: each one 400ms or longer, and the last one always", async () => {
    const { rerender } = render(<AgentIsland agent={agent} steps={steps(1)} />);
    const seen: { text: string | null; at: number }[] = [{ text: now(), at: 0 }];
    for (let i = 2; i <= 40; i++) {
      await wait(100);
      rerender(<AgentIsland agent={agent} steps={steps(i)} />);
      if (now() !== seen.at(-1)!.text) seen.push({ text: now(), at: i * 100 });
    }
    // The first change is at once, and it doesn't stand still
    expect(seen[1].text).toBe("Step 1");
    expect(seen.length).toBeGreaterThan(5);
    seen.slice(2).forEach((s, i) => expect(s.at - seen[i + 1].at).toBeGreaterThanOrEqual(400));
    await wait(800);
    expect(now()).toBe("Step 39");
  });

  it("doesn't read out steps that come that fast", async () => {
    const { rerender } = render(<AgentIsland agent={agent} steps={steps(1)} />);
    for (let i = 2; i <= 30; i++) {
      await wait(100);
      rerender(<AgentIsland agent={agent} steps={steps(i)} />);
      expect(screen.getByRole("status").textContent).toBe("");
    }
    await wait(1600);
    expect(screen.getByRole("status").textContent).toBe("Scout: Step 29");
  });

  it("doesn't make the end of the run wait", async () => {
    const { rerender } = render(<AgentIsland agent={agent} steps={steps(1)} />);
    rerender(<AgentIsland agent={agent} steps={steps(2)} />);
    rerender(<AgentIsland agent={agent} steps={steps(3)} status="done" summary="Logout fixed" />);
    expect(now()).toBe("Logout fixed");
  });

  it("stops without asking and offers Resume for a few seconds", async () => {
    render(<Run />);
    screen.getByRole("button", { name: "Stop" }).focus();
    click("Stop");
    await wait(0);
    expect(toggle().getAttribute("aria-label")).toBe("Scout: Stopped");
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    // The focus goes where the way back is
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Resume" }));
    await wait(5000);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    await wait(7000);
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it("goes on when Resume is taken, and offers it again after the next Stop", async () => {
    render(<Run />);
    for (let i = 0; i < 2; i++) {
      click("Stop");
      await wait(3000);
      click("Resume");
      await wait(0);
      expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
      await wait(20_000);
    }
  });

  it("stops even while a Pause is on its way", () => {
    const onStop = vi.fn();
    render(<Run onPause={() => new Promise(() => {})} onStop={onStop} />);
    click("Pause");
    click("Stop");
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("offers nothing after a stop it didn't cause", () => {
    render(<AgentIsland agent={agent} steps={steps(2)} status="stopped" defaultOpen onResume={() => {}} />);
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("changes Pause into Resume in place, sends once, and says why it didn't work", async () => {
    const { unmount } = render(<Run />);
    const button = screen.getByRole("button", { name: "Pause" });
    fireEvent.click(button);
    await wait(0);
    expect(button.textContent).toContain("Resume");
    expect(button.isConnected).toBe(true);
    unmount();
    const onStop = vi.fn(() => Promise.reject(new Error("The agent is offline. It stops as soon as it is back.")));
    render(<Run onStop={onStop} />);
    click("Stop");
    click("Stop");
    await wait(0);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe("The agent is offline. It stops as soon as it is back.");
  });

  it("opens into the last three steps and shuts again with Escape or a click elsewhere", () => {
    render(<AgentIsland agent={agent} steps={steps(9)} onStop={() => {}} elapsed={42_000} />);
    expect(screen.getByText("0:42")).toBeTruthy();
    fireEvent.click(toggle());
    const rows = within(screen.getByRole("list", { name: "Last steps" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(["Step 6", "Step 7", "Step 8"]);
    expect(rows[2].getAttribute("aria-current")).toBe("step");
    expect(within(rows[0]).getByRole("img", { name: "Done" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: "Stop" }), { key: "Escape" });
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle());
    fireEvent.click(toggle());
    fireEvent.pointerDown(document.body);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("has no button without a handler, and asks when it is controlled", () => {
    const onOpenChange = vi.fn();
    render(<AgentIsland agent={agent} steps={[]} status="queued" open onOpenChange={onOpenChange} />);
    expect(screen.getAllByRole("button")).toEqual([toggle()]);
    fireEvent.click(toggle());
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });
});
