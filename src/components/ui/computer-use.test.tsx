// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComputerUse, type ComputerUseProps, type ScreenStep } from "./computer-use";

const agent = { id: "scout", name: "Scout" };
const steps: ScreenStep[] = [{ id: "a", label: "Open the setup" }, { id: "b", label: "Type the name", detail: "Harbor" }, { id: "c", label: "Continue" }];
const ui = (props: Partial<ComputerUseProps> = {}) => <ComputerUse agent={agent} steps={steps} current={1} cursor={{ x: 40, y: 30 }} onTakeOver={() => {}} onHandBack={() => {}} {...props}>{"children" in props ? props.children : <input aria-label="Page" />}</ComputerUse>;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const slot = () => document.querySelector(".ds-screen__slot")!;
const line = () => document.querySelector(".ds-screen__line")!.textContent;
const layer = () => document.querySelector<HTMLElement>(".ds-screen__layer")!;

describe("ComputerUse", () => {
  it("hands the screen over on the click, before the backend has answered", async () => {
    let ok!: () => void;
    const onTakeOver = vi.fn(() => new Promise<void>((yes) => (ok = yes)));
    render(ui({ control: "agent", onTakeOver }));
    expect(slot().hasAttribute("inert")).toBe(true);
    click("Take over");
    // Nothing was awaited: this is what the next frame shows
    expect(screen.getByText("You're in control")).toBeTruthy();
    expect(slot().hasAttribute("inert")).toBe(false);
    expect(line()).toBe("Scout waits at “Type the name”");
    expect(screen.getByRole("button", { name: "Hand back" })).toBeTruthy();
    expect(onTakeOver).toHaveBeenCalledTimes(1);
    await act(async () => ok());
    expect(screen.getByText("You're in control")).toBeTruthy();
  });

  it("gives it back when that didn't get through, and says so", async () => {
    render(ui({ control: "agent", onTakeOver: () => Promise.reject(new Error("The browser is gone.")) }));
    click("Take over");
    await act(async () => {});
    expect(screen.getByRole("alert").textContent).toBe("The browser is gone.");
    expect(screen.queryByText("You're in control")).toBeNull();
    expect(slot().hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("button", { name: "Take over" })).toBeTruthy();
  });

  it("keeps the button and its focus in place both ways, with nobody controlling it", async () => {
    render(ui());
    const button = screen.getByRole("button", { name: "Take over" });
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("button", { name: "Hand back" })).toBe(button);
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("button", { name: "Take over" })).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(slot().hasAttribute("inert")).toBe(true);
  });

  it("believes the caller as soon as the caller says who has it", async () => {
    const { rerender } = render(ui({ control: "agent" }));
    await act(async () => click("Take over"));
    rerender(ui({ control: "you" }));
    // Another tab handed it back
    rerender(ui({ control: "agent" }));
    expect(screen.queryByText("You're in control")).toBeNull();
  });

  it("says the step in words, without the picture and for screen readers", () => {
    render(ui({ children: undefined, cursor: undefined }));
    expect(line()).toBe("Type the name Harbor");
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Opening the page" })).toBeTruthy();
    const all = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(all.map((s) => s.textContent)).toEqual(["Open the setup: Done", "Type the name, Harbor: Running", "Continue: Queued"]);
    expect(all[1].getAttribute("aria-current")).toBe("step");
  });

  it("moves the pointer by transform in percent, inside the page, and presses once for every click", () => {
    const { rerender } = render(ui({ cursor: { x: 40, y: 130, click: 1 } }));
    const el = layer();
    expect(el.style.transform).toBe("translate(40%, 100%)");
    const press = el.querySelector("i");
    rerender(ui({ cursor: { x: 60, y: 20, click: 1 } }));
    expect(layer()).toBe(el);
    expect(el.querySelector("i")).toBe(press);
    rerender(ui({ cursor: { x: 60, y: 20, click: 2 } }));
    expect(el.querySelector("i")).not.toBe(press);
  });

  it("shows how it ended: done without Take over, failed with the reason and with it", () => {
    const { rerender } = render(ui({ status: "done", current: 3 }));
    expect(line()).toBe("3 steps done");
    expect(screen.queryByRole("button")).toBeNull();
    expect(layer().hasAttribute("data-gone")).toBe(true);
    rerender(ui({ status: "failed", note: "Continue did nothing three times." }));
    expect(line()).toBe("Continue did nothing three times.");
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take over" })).toBeTruthy();
  });

  it("has no button without a handler, and copes with no steps", () => {
    render(ui({ steps: [], current: undefined, status: "queued", onTakeOver: undefined }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(line()).toBe("Opening the browser");
  });
});
