// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stackPlaces } from "@/kernel";
import { toast, Toaster } from "./toaster";

const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Toasts on screen, front first. One that fades out doesn't count */
const titles = () => [...document.querySelectorAll(".ds-toast:not([data-gone]) .ds-toast__text > p:first-child")].map((e) => e.textContent);
const card = (title: string) => screen.getByText(title, { selector: ".ds-toast p" }).closest<HTMLElement>(".ds-toast")!;
const heard = (role: string) => [...document.querySelectorAll(`.ds-toaster__say[role="${role}"] p`)].map((e) => e.textContent);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => toast.dismiss());
  vi.useRealTimers();
});

describe("stackPlaces", () => {
  it("cuts the cards behind to the front one and lets two peek out", () => {
    const { places, height } = stackPlaces([50, 90, 30, 40]);
    expect(places.map((p) => [p.y, p.height, p.hidden])).toEqual([[0, 50, false], [12, 50, false], [24, 50, false], [24, 50, true]]);
    expect(places.map((p) => p.scale)).toEqual([1, 0.95, 0.9, 0.9]);
    expect(height).toBe(74);
  });
  it("puts them in a row when open", () => {
    const { places, height } = stackPlaces([50, 90, 30], { open: true, gap: 10 });
    expect(places.map((p) => [p.y, p.height, p.scale])).toEqual([[0, 50, 1], [60, 90, 1], [160, 30, 1]]);
    expect(height).toBe(190);
  });
  it("is nothing without cards, and flat with one", () => {
    expect(stackPlaces([])).toEqual({ places: [], height: 0 });
    expect(stackPlaces([40]).height).toBe(40);
  });
});

describe("Toaster", () => {
  it("shows what was called before it was there", async () => {
    toast("Early");
    render(<Toaster />);
    expect(titles()).toEqual(["Early"]);
    await tick(0);
    expect(heard("status")).toEqual(["Early"]);
  });

  it("is heard once per toast, also when three come at once, and errors as an alert", async () => {
    render(<Toaster />);
    act(() => {
      toast.success("Saved", { description: "All changes kept" });
      toast("Copied");
      toast.error("Not sent");
    });
    expect(heard("status").sort()).toEqual(["Copied", "Saved. All changes kept"]);
    expect(heard("alert")).toEqual(["Not sent"]);
    const node = document.querySelector('.ds-toaster__say[role="status"] p');
    await tick(1000);
    act(() => void toast("Another"));
    // The same node: nothing is read again because of a tick or a neighbor
    expect(document.contains(node)).toBe(true);
    expect(document.querySelector(".ds-toast [aria-live], .ds-toast [role='status']")).toBeNull();
  });

  it("shows three and says how many wait", async () => {
    render(<Toaster />);
    act(() => ["1", "2", "3", "4", "5"].forEach((t) => toast(t, { duration: Infinity })));
    expect(titles()).toEqual(["5", "4", "3"]);
    expect(screen.getByText("2 more")).toBeTruthy();
    act(() => toast.dismiss(card("5").dataset.toast));
    expect(titles()).toEqual(["4", "3", "2"]);
  });

  it("goes after its time, but not while someone points at it or the tab is hidden", async () => {
    render(<Toaster duration={4000} />);
    act(() => void toast("Saved"));
    await tick(3000);
    const region = screen.getByRole("region", { hidden: true });
    fireEvent.pointerEnter(region, { pointerType: "mouse" });
    await tick(60_000);
    expect(titles()).toEqual(["Saved"]);
    fireEvent.pointerLeave(region, { pointerType: "mouse" });
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await tick(60_000);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await tick(200);
    expect(titles()).toEqual(["Saved"]);
    await tick(1500);
    expect(titles()).toEqual([]);
    hidden.mockRestore();
  });

  it("keeps errors, running work and anything with an action", async () => {
    render(<Toaster />);
    act(() => {
      toast.error("Not sent");
      toast.loading("Uploading");
      toast("In the trash", { action: { label: "Undo", onClick: () => {} } });
    });
    await tick(600_000);
    expect(titles()).toHaveLength(3);
  });

  it("changes a promise toast in place", async () => {
    render(<Toaster />);
    let finish = (_: number) => {};
    act(() => void toast.promise(new Promise<number>((r) => (finish = r)), { loading: "Uploading", success: (n) => `Shared with ${n}`, error: "Failed" }));
    const el = card("Uploading");
    await act(async () => finish(4));
    expect(card("Shared with 4")).toBe(el);
    expect(heard("status")).toEqual(["Shared with 4"]);
    await tick(5000);
    expect(titles()).toEqual([]);
  });

  it("brings a failure back that was closed while it ran, but not a success", async () => {
    render(<Toaster />);
    let fail = (_: Error) => {};
    let finish = () => {};
    act(() => {
      toast.promise(new Promise((_, r) => (fail = r)), { loading: "One", success: "Fine", error: (e) => (e as Error).message }).catch(() => {});
      void toast.promise(new Promise<void>((r) => (finish = r)), { loading: "Two", success: "Fine", error: "Failed" });
      toast.dismiss();
    });
    await act(async () => (finish(), fail(new Error("Too large"))));
    expect(titles()).toEqual(["Too large"]);
  });

  it("lets nothing in while someone reads", async () => {
    render(<Toaster />);
    act(() => void toast("First", { duration: Infinity }));
    const region = screen.getByRole("region", { hidden: true });
    fireEvent.pointerEnter(region, { pointerType: "mouse" });
    act(() => void toast("Second", { duration: Infinity }));
    expect(titles()).toEqual(["First"]);
    expect(screen.getByText("1 more")).toBeTruthy();
    expect(heard("status")).toContain("Second");
    fireEvent.pointerLeave(region, { pointerType: "mouse" });
    expect(titles()).toEqual(["Second", "First"]);
  });

  it("is reached with F8, closed with Escape, and gives the focus back", () => {
    // jsdom hides a popover but can't show one, so nothing in it could take the focus
    render(<><button type="button">Page</button><Toaster inline /></>);
    act(() => ["1", "2"].forEach((t) => toast(t)));
    const page = screen.getByText("Page");
    page.focus();
    fireEvent.keyDown(page, { key: "F8" });
    expect(document.activeElement).toBe(card("2"));
    expect(card("1").hasAttribute("inert")).toBe(false);
    fireEvent.keyDown(card("2"), { key: "Escape" });
    expect(document.activeElement).toBe(card("1"));
    fireEvent.keyDown(card("1"), { key: "Escape" });
    expect(document.activeElement).toBe(page);
  });

  it("goes on counting after a click, even though the focus moved to the next toast", async () => {
    render(<Toaster inline />);
    act(() => void (toast("One"), toast("Two")));
    const region = screen.getByRole("region");
    fireEvent.pointerEnter(region, { pointerType: "mouse" });
    // What a browser says after a mouse click: focused, but not visibly
    const { matches } = Element.prototype;
    const mouse = vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, sel: string) {
      return sel !== ":focus-visible" && matches.call(this, sel);
    });
    const { querySelector } = Element.prototype;
    const none = vi.spyOn(Element.prototype, "querySelector").mockImplementation(function (this: Element, sel: string) {
      return sel === ":focus-visible" ? null : querySelector.call(this, sel);
    });
    const close = screen.getByRole("button", { name: "Close “Two”" });
    act(() => close.focus());
    fireEvent.click(close);
    fireEvent.pointerLeave(region, { pointerType: "mouse" });
    expect(document.activeElement).toBe(card("One"));
    await tick(5000);
    expect(titles()).toEqual([]);
    mouse.mockRestore();
    none.mockRestore();
  });

  it("runs an action once, waits for it, and says why it failed", async () => {
    render(<Toaster />);
    let fail = (_: Error) => {};
    const onClick = vi.fn(() => new Promise((_, r) => (fail = r)));
    const onDismiss = vi.fn();
    act(() => void toast("In the trash", { action: { label: "Undo", onClick }, onDismiss }));
    const undo = screen.getByRole("button", { name: "Undo", hidden: true });
    fireEvent.click(undo);
    fireEvent.click(undo);
    expect(onClick).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("It is gone for good.")));
    expect(screen.getByText("It is gone for good.")).toBeTruthy();
    onClick.mockResolvedValue(undefined);
    fireEvent.click(undo);
    await tick(0);
    expect(titles()).toEqual([]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("goes when swiped far enough", () => {
    render(<Toaster />);
    act(() => void toast("Saved"));
    const swipe = (to: number) => {
      fireEvent.pointerDown(card("Saved"), { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: to, clientY: 0 });
      fireEvent.pointerUp(window, { pointerId: 1, clientX: to, clientY: 0 });
    };
    swipe(30);
    expect(titles()).toEqual(["Saved"]);
    swipe(120);
    expect(titles()).toEqual([]);
  });

  it("sends a toast to the stack it was meant for", () => {
    render(<><Toaster /><Toaster id="side" label="Side" hotkey={null} /></>);
    act(() => void toast("Here", { toaster: "side" }));
    expect(card("Here").closest("section")!.getAttribute("aria-label")).toBe("Side");
    expect(titles()).toHaveLength(1);
  });
});
