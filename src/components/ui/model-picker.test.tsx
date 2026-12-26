// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { facts, ModelPicker, type ModelOption } from "./model-picker";

const models: ModelOption[] = [
  { id: "large", name: "Large", speed: 2, quality: 5, cost: 5, firstWordMs: 2100, thinkingMs: { high: 34_000 }, pricePerM: 25, thinking: true },
  { id: "small", name: "Small", speed: 5, quality: 2, cost: 1, firstWordMs: 400, pricePerM: 4 },
  { id: "own", name: "Own", speed: 3, quality: 3, cost: 2, unavailable: "Add an endpoint first." },
];
const trigger = () => screen.getByRole("button", { name: /^Model:/ });
const option = (name: RegExp) => screen.getByRole("option", { name });
const values = () => [...document.querySelectorAll(".ds-model__value")].map((v) => v.textContent);

describe("facts", () => {
  it("has a number or a word for every meter, and never makes a number up", () => {
    expect(facts(models[0]).map((f) => f.text)).toEqual(["2.1s to start", "Strongest", "$25.00 per 1M tokens"]);
    expect(facts({ id: "x", name: "X", speed: 4, quality: 1, cost: 9 }).map((f) => f.text)).toEqual(["Fast", "Simple", "Highest"]);
    expect(facts(models[0], { thinking: true, effort: "high" })[0].text).toBe("34s to start");
    expect(facts(models[0], { thinking: true, effort: "low" })[0].text).toBe("Slower while thinking");
    // It can't think, so nothing changes
    expect(facts(models[1], { thinking: true })[0].text).toBe("400ms to start");
  });
});

describe("ModelPicker", () => {
  it("shows the facts of the model someone points at, and says them to a screen reader", () => {
    render(<ModelPicker models={models} defaultValue="large" defaultOpen />);
    expect(values()[2]).toBe("$25.00 per 1M tokens");
    fireEvent.pointerMove(option(/Small/));
    expect(values()[2]).toBe("$4.00 per 1M tokens");
    expect(option(/Small.*Speed: 400ms to start, Quality: Fair, Cost: \$4\.00 per 1M tokens/)).toBeTruthy();
    fireEvent.pointerLeave(screen.getByRole("listbox"));
    expect(values()[2]).toBe("$25.00 per 1M tokens");
  });

  it("opens with the arrow key on the chosen model, moves, picks, closes and gives the focus back", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    render(<ModelPicker models={models} defaultValue="small" onChange={onChange} />);
    act(() => trigger().focus());
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(option(/Small/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(option(/Large/));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    act(() => void vi.runAllTimers());
    vi.useRealTimers();
    expect(onChange).toHaveBeenCalledExactlyOnceWith("large");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().getAttribute("aria-label")).toBe("Model: Large");
  });

  it("doesn't pick what isn't available, and says why", () => {
    const onChange = vi.fn();
    render(<ModelPicker models={models} defaultValue="large" onChange={onChange} defaultOpen />);
    fireEvent.pointerMove(option(/Own/));
    expect(document.querySelector(".ds-model__why")?.textContent).toBe("Add an endpoint first.");
    fireEvent.click(option(/Own/));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps thinking and its effort as settings of the choice", () => {
    const onSettingsChange = vi.fn();
    const { rerender } = render(<ModelPicker models={models} value="large" onSettingsChange={onSettingsChange} defaultOpen />);
    // The effort is folded away and can't be reached
    expect(screen.getByRole("radiogroup", { hidden: true }).closest("[inert]")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Think longer" }));
    expect(onSettingsChange).toHaveBeenLastCalledWith({ thinking: true });
    fireEvent.click(screen.getByRole("radio", { name: "High" }));
    expect(onSettingsChange).toHaveBeenLastCalledWith({ thinking: true, effort: "high" });
    expect(trigger().getAttribute("aria-label")).toBe("Model: Large, thinking, high effort");
    // Another model that can't: the switch says so, and the setting is still there on the way back
    rerender(<ModelPicker models={models} value="small" onSettingsChange={onSettingsChange} defaultOpen />);
    expect((screen.getByRole("switch", { name: /Think longer/ }) as HTMLInputElement).disabled).toBe(true);
    expect(trigger().getAttribute("aria-label")).toBe("Model: Small");
    rerender(<ModelPicker models={models} value="large" onSettingsChange={onSettingsChange} defaultOpen />);
    expect(trigger().getAttribute("aria-label")).toContain("high effort");
  });

  it("prints the day the facts were checked, the same in every time zone", () => {
    render(<ModelPicker models={models} defaultOpen checkedOn="2026-12-01" />);
    expect(screen.getByText("Checked on Dec 1, 2026")).toBeTruthy();
  });

  it("offers only what it was given, and says when there is nothing", () => {
    const { rerender } = render(<ModelPicker models={[models[1]]} defaultOpen />);
    expect(screen.queryByRole("switch")).toBeNull();
    rerender(<ModelPicker models={[]} defaultOpen />);
    expect(screen.getByText(/No models yet/)).toBeTruthy();
    rerender(<ModelPicker models={[]} value="gone-1" loading />);
    expect(trigger().getAttribute("aria-label")).toBe("Model: gone-1");
  });
});
