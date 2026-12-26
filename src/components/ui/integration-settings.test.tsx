// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { IntegrationSettings, nameChanges, readAddress, type IntegrationSettingsProps, type LeaveGuard } from "./integration-settings";

// jsdom has no dialogs
HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };

const settings = { enabled: true, address: "https://shop.example.com", timeZone: "Europe/Berlin" };
const base: IntegrationSettingsProps = { name: "Orders", settings, savedKey: { end: "DEMO" }, timeZones: ["Europe/Berlin", "Asia/Dhaka"], onSave: () => {} };
const SECRET = "not-a-real-key-9876";
const button = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
/** Every place a value could hide in the page: text, attributes, and what stands in fields */
const inPage = (secret: string) => document.documentElement.outerHTML.includes(secret) || [...document.querySelectorAll("input, textarea")].some((i) => (i as HTMLInputElement).value.includes(secret));

describe("readAddress", () => {
  it("completes what people type and refuses what would be unsafe", () => {
    expect(readAddress(" shop.example.com/ ")).toEqual({ address: "https://shop.example.com" });
    expect(readAddress("https://shop.example.com/api/?v=2")).toEqual({ address: "https://shop.example.com/api?v=2" });
    expect(readAddress("http://localhost:3000")).toEqual({ address: "http://localhost:3000" });
    expect(readAddress("")).toEqual({ address: "" });
    for (const bad of ["http://shop.example.com", "shop", "javascript://alert.example.com", "https://me:pw@shop.example.com", "a b.com"]) expect(readAddress(bad)).toHaveProperty("error");
  });
});

it("names what changed", () => {
  expect(nameChanges({ enabled: false, key: "", timeZone: "UTC" }, "Orders")).toBe("Orders switched off, API key and time zone");
  expect(nameChanges({ key: null }, "Orders")).toBe("API key removed");
});

describe("IntegrationSettings", () => {
  it("never has the key in the page after saving, and sends it once", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(() => Promise.resolve());
    render(<IntegrationSettings {...base} onSave={onSave} />);
    await user.click(button("Replace"));
    expect(document.activeElement).toBe(field("API key"));
    await user.type(field("API key"), SECRET);
    // Not as an attribute either, where a script that reads the page would find it
    expect(document.documentElement.outerHTML).not.toContain(SECRET);
    await user.click(button("Save"));
    expect(onSave).toHaveBeenCalledWith({ key: SECRET });
    await waitFor(() => expect(button("Replace")).toBeTruthy());
    expect(inPage(SECRET)).toBe(false);
    expect(screen.getByText("9876")).toBeTruthy();
    await user.click(button("Replace"));
    expect(field("API key").value).toBe("");
  });

  it("cuts a saved key down to four characters, even if it gets all of it", async () => {
    const user = userEvent.setup();
    render(<IntegrationSettings {...base} savedKey={{ end: SECRET }} />);
    expect(inPage(SECRET)).toBe(false);
    await user.click(button("Replace"));
    expect(inPage(SECRET)).toBe(false);
    expect(screen.getByText(/ends in 9876 stays in use/)).toBeTruthy();
  });

  it("asks before leaving with unsaved changes, and only then", async () => {
    const user = userEvent.setup();
    const guard = createRef<LeaveGuard>();
    const onDirtyChange = vi.fn();
    render(<IntegrationSettings {...base} ref={guard} onDirtyChange={onDirtyChange} />);
    const unload = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(await guard.current!.leave()).toBe(true);
    expect(unload()).toBe(false);
    await user.type(field("Address"), "/api");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(unload()).toBe(true);
    let left: Promise<boolean>;
    act(() => void (left = guard.current!.leave()));
    await user.click(screen.getByRole("button", { name: "Keep editing", hidden: true }));
    expect(await left!).toBe(false);
    expect(field("Address").value).toBe("https://shop.example.com/api");
    act(() => void (left = guard.current!.leave()));
    await user.click(screen.getByRole("button", { name: "Discard changes", hidden: true }));
    expect(await left!).toBe(true);
    expect(field("Address").value).toBe("https://shop.example.com");
    expect(unload()).toBe(false);
  });

  it("shows the bar only while something is different, says what, and sends just that", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<IntegrationSettings {...base} onSave={onSave} />);
    const bar = () => button("Save").closest("[inert]") === null;
    expect(document.querySelector(".ds-integ__bar")!.closest("[inert]")).toBeTruthy();
    await user.type(field("Address"), "x");
    expect(bar()).toBe(true);
    await user.type(field("Address"), "{Backspace}");
    expect(document.querySelector(".ds-integ__bar")!.closest("[inert]")).toBeTruthy();
    await user.click(screen.getByRole("combobox", { name: "Time zone" }));
    await user.click(screen.getByRole("option", { name: /Dhaka/, hidden: true }));
    expect(screen.getByText("Not saved: time zone")).toBeTruthy();
    await user.click(button("Save"));
    expect(onSave).toHaveBeenCalledWith({ timeZone: "Asia/Dhaka" });
    expect(document.querySelector(".ds-integ__bar")!.closest("[inert]")).toBeTruthy();
  });

  it("complains about the address when it is left, and doesn't save it", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<IntegrationSettings {...base} onSave={onSave} />);
    await user.clear(field("Address"));
    await user.type(field("Address"), "http://shop.example.com");
    expect(screen.queryByText(/Use https/)).toBeNull();
    await user.tab();
    expect(screen.getByText(/Use https/)).toBeTruthy();
    await user.click(button("Save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("Address"));
    await user.clear(field("Address"));
    await user.type(field("Address"), "new.example.com");
    expect(screen.queryByText(/Use https/)).toBeNull();
    await user.keyboard("{Enter}");
    expect(onSave).toHaveBeenCalledWith({ address: "https://new.example.com" });
  });

  it("says what stops before it is switched off", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<IntegrationSettings {...base} stops={["Agents can't look up orders."]} onSave={onSave} />);
    const cost = screen.getByText("Agents can't look up orders.");
    expect(cost.closest("[inert]")).toBeTruthy();
    await user.click(screen.getByRole("switch"));
    expect(cost.closest("[inert]")).toBeNull();
    expect(screen.getByText("Once you save, this stops:")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("keeps the draft and the key when saving fails", async () => {
    const user = userEvent.setup();
    render(<IntegrationSettings {...base} savedKey={null} onSave={() => Promise.reject(new Error("The key was refused."))} />);
    await user.type(field("API key"), SECRET);
    await user.click(button("Save"));
    expect((await screen.findByRole("alert")).textContent).toBe("The key was refused.");
    expect(field("API key").value).toBe(SECRET);
  });

  it("removes a key only with Save, and it can be kept", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<IntegrationSettings {...base} onSave={onSave} />);
    await user.click(button("Remove"));
    await user.click(button("Keep it"));
    await user.click(button("Remove"));
    await user.click(button("Save"));
    expect(onSave).toHaveBeenCalledWith({ key: null });
    expect(field("API key").value).toBe("");
  });

  it("tests what stands in the fields and answers in words, until something changes", async () => {
    const user = userEvent.setup();
    const onTest = vi.fn(() => Promise.resolve("Connected. 214 orders."));
    render(<IntegrationSettings {...base} onTest={onTest} />);
    await user.type(field("Address"), "/v2");
    await user.click(button("Test connection"));
    expect(await screen.findByText("Connected. 214 orders.")).toBeTruthy();
    expect(onTest).toHaveBeenCalledWith({ address: "https://shop.example.com/v2" });
    await user.type(field("Address"), "3");
    expect(screen.queryByText("Connected. 214 orders.")).toBeNull();
  });

  it("follows the server, and keeps what is being edited", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<IntegrationSettings {...base} />);
    await user.type(field("Address"), "/mine");
    rerender(<IntegrationSettings {...base} settings={{ ...settings, enabled: false }} />);
    expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(false);
    expect(field("Address").value).toBe("https://shop.example.com/mine");
    expect(screen.getByText("Not saved: address")).toBeTruthy();
  });

  it("offers nothing that isn't allowed, and says who can", () => {
    render(<IntegrationSettings {...base} locked="Ask Mara Lind." onTest={async () => ""} />);
    expect(screen.getByText("Ask Mara Lind.")).toBeTruthy();
    expect(field("Address").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Test connection" })).toBeNull();
  });
});
