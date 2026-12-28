// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GooeyButton, type GooeyButtonProps } from "./gooey-button";

const show = (props: Partial<GooeyButtonProps> = {}) => {
  render(<><GooeyButton label="Run 4812" icon={<svg />} {...props}><a href="#steps">3 failed steps</a></GooeyButton><button type="button">Elsewhere</button></>);
  const button = screen.getByRole("button", { name: "Run 4812" });
  return { button, root: button.parentElement!, isOpen: () => button.getAttribute("aria-expanded") === "true" };
};
// jsdom has no PointerEvent with a type of its own, and a mouse is what it says when there is none
const enter = (el: Element, pointerType = "mouse") => fireEvent(el, Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType }));
const leave = (el: Element, pointerType = "mouse") => fireEvent(el, Object.assign(new MouseEvent("pointerout", { bubbles: true }), { pointerType }));

describe("GooeyButton", () => {
  it("names the button and the card, and ties them together", () => {
    const { button } = show({ defaultOpen: true });
    const card = screen.getByRole("group", { name: "Run 4812" });
    expect(button.getAttribute("aria-controls")).toBe(card.id);
    expect(button.getAttribute("type")).toBe("button");
  });
  it("opens under a pointer, stays for a click, and closes when the pointer leaves", () => {
    const { root, button, isOpen } = show();
    expect(isOpen()).toBe(false);
    enter(root);
    expect(isOpen()).toBe(true);
    fireEvent.click(button);
    expect(isOpen()).toBe(true);
    leave(root);
    expect(isOpen()).toBe(false);
  });
  it("opens and closes with a tap, and closes with a tap elsewhere", () => {
    const { root, button, isOpen } = show();
    enter(root, "touch");
    expect(isOpen()).toBe(false);
    fireEvent.click(button);
    expect(isOpen()).toBe(true);
    fireEvent.click(button);
    expect(isOpen()).toBe(false);
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole("link"));
    expect(isOpen()).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(isOpen()).toBe(false);
  });
  it("works from the keyboard, and Escape brings the focus back to the button", async () => {
    const { button, isOpen } = show();
    await userEvent.tab();
    expect(document.activeElement).toBe(button);
    expect(isOpen()).toBe(false);
    await userEvent.keyboard("{Enter}");
    expect(isOpen()).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("link"));
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });
  it("closes when the focus moves on", async () => {
    const { isOpen } = show();
    await userEvent.tab();
    await userEvent.keyboard(" ");
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
    expect(isOpen()).toBe(false);
  });
  it("keeps the card while somebody works in it, also when the pointer leaves", () => {
    const { root, isOpen } = show();
    enter(root);
    screen.getByRole("link").focus();
    leave(root);
    expect(isOpen()).toBe(true);
  });
  it("leaves Escape to a dialog around it when nothing is open", () => {
    const outside = vi.fn();
    render(<div onKeyDown={outside}><GooeyButton label="Help" icon={null}>Text</GooeyButton></div>);
    const button = screen.getByRole("button", { name: "Help" });
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: "Escape" });
    expect(outside).not.toHaveBeenCalled();
    fireEvent.keyDown(button, { key: "Escape" });
    expect(outside).toHaveBeenCalledTimes(1);
  });
  it("can be controlled, and says a change once", () => {
    const onOpenChange = vi.fn();
    const { root, isOpen } = show({ open: false, onOpenChange });
    enter(root);
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(isOpen()).toBe(false);
    leave(root);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });
  it("keeps the content out of the layer that melts", () => {
    const { root } = show({ defaultOpen: true });
    const shapes = root.querySelector<HTMLElement>(".ds-goo__shapes")!;
    expect(shapes.textContent).toBe("");
    expect(shapes.getAttribute("aria-hidden")).toBe("true");
    const id = /url\("?#([^")]+)"?\)/.exec(shapes.style.filter)?.[1];
    expect(id && document.getElementById(id)?.tagName.toLowerCase()).toBe("filter");
  });
});
