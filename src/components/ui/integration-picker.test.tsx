// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IntegrationPicker, pickerRows, signInWords, type Integration } from "./integration-picker";

// jsdom has <dialog> but can't open it
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };

const make = (id: string, more: Partial<Integration> = {}): Integration => ({ id, name: id, receives: [`${id} in`], sends: [`${id} out`], ...more });
const some = [make("Tracker"), make("Mail", { connected: true }), make("Files"), make("Chat", { connected: true, problem: "It ran out." }), make("Desk"), make("Store", { category: "Mailing" })];
const names = () => screen.getAllByRole("option").map((o) => o.getAttribute("title"));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("pickerRows", () => {
  it("puts what is connected first, and of that what doesn't work", () => {
    const { connected, available } = pickerRows(some, "");
    expect(connected.map((i) => i.id)).toEqual(["Chat", "Mail"]);
    expect(available.map((i) => i.id)).toEqual(["Tracker", "Files", "Desk", "Store"]);
  });
  it("keeps connected ones first while searching", () => {
    const all = [make("Mail one"), make("Old mail", { connected: true })];
    const found = pickerRows(all, "mail");
    expect([...found.connected, ...found.available].map((i) => i.id)).toEqual(["Old mail", "Mail one"]);
  });
});

describe("signInWords", () => {
  it("has words for the codes, and says what to do", () => {
    expect(signInWords("access_denied", "Tracker")).toMatch(/cancelled.*Try again/);
    expect(signInWords("temporarily_unavailable", "Tracker")).toMatch(/Tracker can't be reached/);
    expect(signInWords("weird_code", "Tracker")).toMatch(/\(weird_code\)/);
    expect(signInWords("toString", "Tracker")).toMatch(/\(toString\)/);
    expect(signInWords("The seat is taken.", "Tracker")).toBe("The seat is taken.");
    expect(signInWords("", "Tracker")).toMatch(/didn't work/);
  });
});

describe("IntegrationPicker", () => {
  it("lists what goes which way before the button", () => {
    render(<IntegrationPicker appName="Nordwind" integrations={some} defaultSelected="Tracker" onConnect={() => {}} />);
    const into = within(screen.getByRole("group", { name: "From Tracker to Nordwind" })).getByText("Tracker in");
    const out = within(screen.getByRole("group", { name: "From Nordwind to Tracker" })).getByText("Tracker out");
    for (const what of [into, out]) expect(what.compareDocumentPosition(button("Connect Tracker")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says so when nothing goes one way", () => {
    render(<IntegrationPicker appName="Nordwind" integrations={[make("Files", { sends: [] })]} />);
    expect(within(screen.getByRole("group", { name: "From Nordwind to Files" })).getByText("Nothing")).toBeTruthy();
  });

  it("explains a failed sign-in on the way back, with its service picked", async () => {
    const user = userEvent.setup();
    const onConnect = vi.fn(() => new Promise(() => {}));
    render(<IntegrationPicker appName="Nordwind" integrations={some} returned={{ id: "Files", error: "access_denied" }} onConnect={onConnect} />);
    expect(screen.getByRole("option", { selected: true }).title).toBe("Files");
    expect(screen.getByRole("alert").textContent).toBe(`Not connected. ${signInWords("access_denied", "Files")}`);
    await user.click(button("Try again to connect Files"));
    expect(onConnect).toHaveBeenCalledWith("Files");
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("option", { name: /Desk/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("puts a rejected sign-in into words, and can't start it twice", async () => {
    const user = userEvent.setup();
    let no = (_: Error) => {};
    const onConnect = vi.fn(() => new Promise((_, r) => { no = r; }));
    render(<IntegrationPicker appName="Nordwind" integrations={some} defaultSelected="Tracker" onConnect={onConnect} />);
    await user.click(button("Connect Tracker"));
    await user.click(button("Connect Tracker"));
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Waiting for the sign-in at Tracker.")).toBeTruthy();
    await act(async () => no(new Error("server_error")));
    expect(screen.getByRole("alert").textContent).toContain(signInWords("server_error", "Tracker"));
  });

  it("lets the person stop waiting for a window that never answers", async () => {
    const user = userEvent.setup();
    render(<IntegrationPicker appName="Nordwind" integrations={some} defaultSelected="Tracker" onConnect={() => new Promise(() => {})} />);
    await user.click(button("Connect Tracker"));
    await user.click(button("Stop waiting"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(button("Connect Tracker"));
    expect(button("Connect Tracker").getAttribute("aria-busy")).toBeNull();
  });

  it("doesn't wait forever when the browser brings the page back from its memory", async () => {
    const user = userEvent.setup();
    render(<IntegrationPicker appName="Nordwind" integrations={some} defaultSelected="Tracker" onConnect={() => new Promise(() => {})} />);
    await user.click(button("Connect Tracker"));
    await act(async () => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })));
    expect(screen.getByRole("alert").textContent).toContain("wasn't finished");
  });

  it("filters while typing, and hands the words and the pick out for the trip", async () => {
    const user = userEvent.setup();
    const onQueryChange = vi.fn();
    const onSelect = vi.fn();
    render(<IntegrationPicker appName="Nordwind" integrations={some} defaultSelected="Files" onQueryChange={onQueryChange} onSelect={onSelect} onConnect={() => {}} />);
    await user.type(screen.getByRole("searchbox"), "mail");
    expect(names()).toEqual(["Mail", "Store"]);
    expect(onQueryChange).toHaveBeenLastCalledWith("mail");
    // Shown, but not picked
    expect(screen.getByRole("group", { name: "Mail" })).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(onSelect).toHaveBeenLastCalledWith("Store");
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(button("Connect Store"));
    await user.keyboard("{Escape}");
    expect(names()).toHaveLength(6);
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
  });

  it("goes back and closes from the empty search", async () => {
    const user = userEvent.setup();
    const [onBack, onClose] = [vi.fn(), vi.fn()];
    render(<IntegrationPicker appName="Nordwind" integrations={some} onBack={onBack} onClose={onClose} />);
    await user.type(screen.getByRole("searchbox"), "a{ArrowLeft}{Escape}");
    expect(onBack).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard("{ArrowLeft}{Escape}");
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before it disconnects, and says what stops", async () => {
    const user = userEvent.setup();
    const onDisconnect = vi.fn(() => Promise.reject(new Error("Mail is busy.")));
    render(<IntegrationPicker appName="Nordwind" integrations={[make("Mail", { connected: true, account: "a@b.example", stops: "3 agents stop." })]} onDisconnect={onDisconnect} />);
    expect(screen.getByText("Connected as a@b.example")).toBeTruthy();
    await user.click(button("Disconnect Mail"));
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(screen.getByText(/3 agents stop\./)).toBeTruthy();
    await user.click(screen.getByText("Disconnect", { selector: ".ui-dlgc__btn-label" }));
    expect(onDisconnect).toHaveBeenCalledWith("Mail");
    expect((await screen.findByRole("alert")).textContent).toBe("Mail is busy.");
  });

  it("has no button for who may not, and none without a handler", () => {
    const { rerender } = render(<IntegrationPicker appName="Nordwind" integrations={[make("Pay", { locked: "Ask Mara Lind." })]} onConnect={() => {}} />);
    expect(screen.getByText("Ask Mara Lind.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<IntegrationPicker appName="Nordwind" integrations={[make("Pay")]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<IntegrationPicker appName="Nordwind" integrations={[]} />);
    expect(screen.getByText("No integrations yet")).toBeTruthy();
  });
});
