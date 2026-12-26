// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RunStatus } from "@/kernel";
import { AutomationSidebar, runsInWords, workflowState, type AutomationWorkflow } from "./automation-sidebar";

const runs = (s: string): RunStatus[] => [...s].map((c) => ({ o: "done", x: "failed", s: "skipped", r: "running", w: "waiting" })[c] as RunStatus);
const flow = (id: string, s = "oooooooooooo", more: Partial<AutomationWorkflow> = {}): AutomationWorkflow => ({ id, name: id, apps: [{ id: "m", name: "Mail", icon: null }], runs: runs(s), ...more });
const show = (workflows: AutomationWorkflow[], more = {}) => render(<AutomationSidebar workspace={{ name: "Nordwind" }} places={[]} workflows={workflows} {...more} />);

/** The height a bar gets from the component's own styles */
function heightOf(run: string) {
  const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  const rule = css.split("\n").find((l) => l.includes(".ds-asb__strip > i") && l.includes(`[data-run="${run}"]`) && l.includes("height"));
  return Number(rule?.match(/height: (\d+)px/)?.[1] ?? css.match(/\.ds-asb__strip > i \{[^}]*height: (\d+)px/)![1]);
}

describe("runsInWords", () => {
  it("counts runs that are over, and names the rest", () => {
    expect(runsInWords(runs("ooooxooooooo"))).toBe("11 of 12 runs worked");
    expect(runsInWords(runs("oosr"))).toBe("2 of 2 runs worked, 1 skipped, 1 running");
    expect(runsInWords(runs("r"))).toBe("1 running");
    expect(runsInWords([])).toBe("No runs yet");
  });
  it("looks at the last twelve only, as the strip does", () => expect(runsInWords(runs("xxxoooooooooooo"))).toBe("12 of 12 runs worked"));
});

describe("workflowState", () => {
  it("goes by the last run that is over, and by what needs a person first", () => {
    expect(workflowState(flow("a", "oxr"))).toBe("failed");
    expect(workflowState(flow("a", "xo"))).toBeNull();
    expect(workflowState(flow("a", "xw", { paused: true }))).toBe("waiting");
    expect(workflowState(flow("a", "x", { paused: true }))).toBe("paused");
  });
});

describe("AutomationSidebar", () => {
  it("draws failed runs higher than good ones, not only in another color", () => {
    const { container } = show([flow("Invoices", "ooox")]);
    const strip = container.querySelector(".ds-asb__strip")!;
    expect(strip.children).toHaveLength(12);
    expect([...strip.children].slice(-4).map((b) => (b as HTMLElement).dataset.run)).toEqual(["done", "done", "done", "failed"]);
    expect(heightOf("failed")).toBeGreaterThan(heightOf("done"));
    expect(heightOf("skipped")).toBeLessThan(heightOf("done"));
  });

  it("keeps the strip beside a name of any length, and says it in the row's name", () => {
    const name = "Rechnungseingangsprüfung mit automatischer Weiterleitung an die Buchhaltung";
    show([flow("a", "oooooooooooo", { name })]);
    const row = screen.getByRole("button", { name: new RegExp(`${name}.*12 of 12 runs worked`) });
    // The strip isn't inside the name, which is the part that gets cut
    expect(screen.getByTitle(name).contains(within(row).getByRole("img"))).toBe(false);
  });

  it("shows one live dot at Runs", () => {
    const { container } = show([], { places: [{ id: "runs", label: "Runs", live: 2 }, { id: "home", label: "Home" }] });
    expect(screen.getByRole("button", { name: /Runs 2 running now/ })).toBeTruthy();
    expect(container.querySelectorAll(".ds-side__live")).toHaveLength(1);
  });

  it("keeps a failed one in sight among many, and names it when the list is folded", async () => {
    show(Array.from({ length: 60 }, (_, i) => flow(`w${i}`, i === 41 ? "ox" : "oo")));
    expect(screen.getByRole("button", { name: /^w41.*Failed/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^w42/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Workflows" }));
    expect(screen.getByText("1 failed")).toBeTruthy();
  });

  it("creates, opens, and explains an empty list", async () => {
    const user = userEvent.setup();
    const [onClick, onSelect] = [vi.fn(), vi.fn()];
    const { rerender } = show([flow("a")], { create: { label: "New workflow", onClick }, onSelect });
    await user.click(screen.getByRole("button", { name: "New workflow" }));
    await user.click(screen.getByRole("button", { name: /^a/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("a");
    rerender(<AutomationSidebar workspace={{ name: "Nordwind" }} places={[]} workflows={[]} />);
    expect(screen.getByText(/No workflows yet/)).toBeTruthy();
  });
});
