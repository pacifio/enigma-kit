// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AgentIncidentCard, placeLabels, suspectOf, type AgentIncidentCardProps } from "./agent-incident-card";

const MIN = 60_000;
beforeAll(() => {
  // The line is measured; the header's small place and the open one differ, as they do in a browser
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return this.dataset?.node === "small" ? 72 : 400; } });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get() { return this.dataset?.node === "small" ? 24 : 168; } });
});

const base: AgentIncidentCardProps = {
  title: "Refunds are failing", agent: { id: "a", name: "Support agent" }, usual: 0.02, startedAt: 60 * MIN, now: 84 * MIN,
  points: Array.from({ length: 18 }, (_, i) => ({ time: i * 5 * MIN, value: i < 12 ? 0.02 : 0.05 * (i - 11) })),
};
const line = (c: HTMLElement) => c.querySelector(".ds-inc__line g") as SVGGElement;

describe("suspectOf", () => {
  const at = (id: string, time: number, kind?: "fix") => ({ id, time, label: id, kind });
  it("names the last change before it began, whatever the order they come in", () => {
    expect(suspectOf([at("near", 50), at("far", 10), at("after", 70), at("fix", 55, "fix")], 60)?.id).toBe("near");
  });
  it("blames nothing if everything was changed later, or nobody knows when it began", () => {
    expect(suspectOf([at("after", 70)], 60)).toBeNull();
    expect(suspectOf([at("before", 10)])).toBeNull();
  });
});

describe("placeLabels", () => {
  it("keeps the first one and leaves out what would cover it, inside the edges", () => {
    const out = placeLabels([{ id: "cause", x: 95, width: 40 }, { id: "close", x: 70, width: 40 }, { id: "far", x: 5, width: 30 }], 0, 100);
    expect([...out]).toEqual([["cause", 60], ["far", 0]]);
  });
});

describe("AgentIncidentCard", () => {
  it("shows the usual level as a dashed line with a label", () => {
    const { container } = render(<AgentIncidentCard {...base} defaultOpen />);
    const label = [...container.querySelectorAll("text")].find((t) => t.textContent === "Usual")!;
    const g = label.closest("g")!;
    expect(g.textContent).toBe("Usual2%");
    expect(g.querySelector("line")!.getAttribute("stroke-dasharray")).toBeTruthy();
  });

  it("zooms one and the same line instead of swapping it", () => {
    const { container } = render(<AgentIncidentCard {...base} />);
    const path = line(container).querySelector("path")!;
    const d = path.getAttribute("d");
    expect(line(container).style.transform).toMatch(/^matrix\(0\./);
    fireEvent.click(screen.getByRole("button", { name: "Refunds are failing" }));
    expect(line(container).querySelector("path")).toBe(path);
    expect(path.getAttribute("d")).toBe(d);
    expect(line(container).style.transform).toMatch(/^matrix\(1, 0, 0, 1/);
  });

  it("says how many runs were hit and for how long", () => {
    const { container, rerender } = render(<AgentIncidentCard {...base} affected={41} total={380} />);
    const second = () => container.querySelector("header p")!.textContent;
    expect(second()).toBe("Support agent, 41 of 380 runs failed, for\u00a024\u00a0min");
    rerender(<AgentIncidentCard {...base} status="resolved" endedAt={98 * MIN} affected={1} />);
    expect(second()).toBe("Support agent, 1 run failed, lasted 38 min");
    expect(screen.getByText("Resolved")).toBeTruthy();
  });

  it("names the change right before the rise, or says there was none", () => {
    const { rerender } = render(<AgentIncidentCard {...base} defaultOpen changes={[{ id: "1", time: 58 * MIN, label: "Prompt v14" }, { id: "2", time: 20 * MIN, label: "New tool" }]} />);
    expect(screen.getByText("Changed 2 minutes before it started").previousElementSibling!.textContent).toBe("Prompt v14");
    rerender(<AgentIncidentCard {...base} defaultOpen changes={[]} />);
    expect(screen.getByText("No change is known from before it started.")).toBeTruthy();
  });

  it("drives the button by the promise: rolling back, why it failed, try again, rolled back", async () => {
    let settle!: { yes: () => void; no: (e: Error) => void };
    const onAction = vi.fn(() => new Promise<void>((yes, no) => { settle = { yes, no }; }));
    render(<AgentIncidentCard {...base} defaultOpen onAction={onAction} />);
    const button = screen.getByRole("button", { name: "Roll back" });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Rolling back" }));
    expect(onAction).toHaveBeenCalledOnce();
    await act(async () => settle.no(new Error("Prompt v13 was deleted.")));
    expect(screen.getByRole("alert").textContent).toBe("Prompt v13 was deleted.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => settle.yes());
    expect(screen.getByText("Rolled back")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Roll|Try/ })).toBeNull();
    // The button is gone, so the focus is at the title and not lost
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Refunds are failing" }));
  });

  it("offers no way back once it is resolved, and no button without a handler", () => {
    const { rerender } = render(<AgentIncidentCard {...base} defaultOpen status="resolved" onAction={() => {}} />);
    expect(screen.queryByRole("button", { name: "Roll back" })).toBeNull();
    rerender(<AgentIncidentCard {...base} defaultOpen />);
    expect(screen.queryByRole("button", { name: "Roll back" })).toBeNull();
  });

  it("walks through the points, and can't be reached while folded", () => {
    const { container, rerender } = render(<AgentIncidentCard {...base} open />);
    const s = screen.getByRole("slider");
    expect(s.getAttribute("aria-label")).toBe("failed runs, usually 2%");
    fireEvent.keyDown(s, { key: "End" });
    expect(s.getAttribute("aria-valuetext")).toMatch(/: 30% failed runs$/);
    rerender(<AgentIncidentCard {...base} open={false} />);
    expect(container.querySelector(".ds-fold")!.hasAttribute("inert")).toBe(true);
  });

  it("draws no line without data", () => {
    const { container } = render(<AgentIncidentCard {...base} points={[]} defaultOpen />);
    expect(line(container)).toBeNull();
    expect(screen.getByText("Nothing was measured yet.")).toBeTruthy();
  });
});
