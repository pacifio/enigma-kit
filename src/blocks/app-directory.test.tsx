// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AppDirectory, filtersFrom, filtersToSearch, findApps, NO_FILTERS, type App } from "./app-directory";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
const KINDS = [{ id: "talk", label: "Messages" }, { id: "work", label: "Planning" }];
const APPS: App[] = [
  { id: "tracker", name: "Tracker", categories: ["work"], description: "Looks up issues.", receives: ["Titles of issues"], sends: ["Comments"] },
  { id: "chat", name: "Team chat", categories: ["talk"], connected: true, account: "ops@nordwind.example", receives: ["Answers"], sends: ["Questions"] },
  { id: "mail", name: "Mail", categories: ["talk"], connected: true, problem: "The sign-in ran out.", receives: ["Mails"], sends: [] },
  { id: "pay", name: "Payments", locked: "Ask an admin.", receives: ["Amounts"], sends: [] },
];
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const all = (more: Partial<Parameters<typeof AppDirectory>[0]> = {}) => <AppDirectory apps={APPS} categories={KINDS} appName="Nordwind" onConnect={() => {}} onDisconnect={() => {}} {...more} />;

describe("what is looked for", () => {
  it("goes into the address and comes back, next to what else is there", () => {
    const some = { query: "mail & more", category: "talk", show: "connected" } as const;
    expect(filtersToSearch(some, "?tab=apps&q=old")).toBe("?tab=apps&q=mail+%26+more&category=talk&show=connected");
    expect(filtersFrom(filtersToSearch(some))).toEqual(some);
    expect(filtersToSearch(NO_FILTERS, "?q=old")).toBe("");
    expect(filtersFrom("?show=nonsense&category=")).toEqual(NO_FILTERS);
  });
  it("finds by name and by what an app is for, and shows what needs somebody first", () => {
    expect(findApps(APPS, NO_FILTERS).map((a) => a.id)).toEqual(["mail", "tracker", "chat", "pay"]);
    expect(findApps(APPS, { ...NO_FILTERS, query: "issues" }).map((a) => a.id)).toEqual(["tracker"]);
    expect(findApps(APPS, { ...NO_FILTERS, query: "planning" }, KINDS).map((a) => a.id)).toEqual(["tracker"]);
    expect(findApps(APPS, { query: "", category: "talk", show: "connected" }).map((a) => a.id)).toEqual(["mail", "chat"]);
  });
});

describe("AppDirectory", () => {
  it("shows only what is connected with one click", () => {
    const onFiltersChange = vi.fn();
    render(all({ onFiltersChange }));
    fireEvent.click(screen.getByRole("radio", { name: /Connected/ }));
    expect(names()).toEqual(["Mail", "Team chat"]);
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith({ query: "", category: null, show: "connected" });
  });

  it("moves through the categories with the arrow keys", () => {
    render(all());
    const group = screen.getByRole("radiogroup", { name: "Category" });
    const first = within(group).getByRole("radio", { checked: true });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(within(group).getByRole("radio", { checked: true }).textContent).toContain("Messages");
    expect(names()).toEqual(["Mail", "Team chat"]);
    expect([...group.querySelectorAll("[tabindex='0']")]).toEqual([document.activeElement]);
  });

  it("comes back to where the list was scrolled, and to the card", () => {
    render(<div data-testid="box" style={{ overflowY: "auto" }}>{all()}</div>);
    const box = screen.getByTestId("box");
    box.scrollTop = 640;
    fireEvent.scroll(box);
    fireEvent.click(screen.getByRole("button", { name: "Tracker" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Tracker" }));
    // The page is short, so the browser scrolls up by itself
    box.scrollTop = 0;
    fireEvent.scroll(box);
    fireEvent.click(screen.getByRole("button", { name: "Integrations" }));
    expect(box.scrollTop).toBe(640);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tracker" }));
  });

  it("does the same when the address opens and closes the app", () => {
    let go!: (id: string | null) => void;
    const Host = () => { const [open, setOpen] = useState<string | null>(null); go = setOpen; return <div data-testid="box" style={{ overflowY: "scroll" }}>{all({ open })}</div>; };
    render(<Host />);
    const box = screen.getByTestId("box");
    box.scrollTop = 300;
    fireEvent.scroll(box);
    act(() => go("chat"));
    box.scrollTop = 0;
    fireEvent.scroll(box);
    act(() => go(null));
    expect(box.scrollTop).toBe(300);
  });

  it("lists what it may do before anybody signs in, and waits for the sign-in", async () => {
    let done!: () => void;
    const onConnect = vi.fn(() => new Promise<void>((r) => { done = r; }));
    render(all({ onConnect }));
    fireEvent.click(screen.getByRole("button", { name: "Connect Tracker" }));
    const dialog = screen.getByRole("dialog");
    expect(within(within(dialog).getByRole("group", { name: "Nordwind can read" })).getByText("Titles of issues")).toBeTruthy();
    expect(onConnect).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Go to sign-in" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Go to sign-in" }));
    expect(onConnect).toHaveBeenCalledExactlyOnceWith("tracker");
    await act(async () => done());
    await waitFor(() => expect(dialog.hasAttribute("open") && dialog.isConnected).toBe(false));
  });

  it("says in words why a sign-in failed, and forgets one that was given up", async () => {
    let fail!: (e: Error) => void;
    render(all({ onConnect: () => new Promise((_, no) => { fail = no; }) }));
    fireEvent.click(screen.getByRole("button", { name: "Connect Tracker" }));
    fireEvent.click(screen.getByRole("button", { name: "Go to sign-in" }));
    await act(async () => fail(new Error("access_denied")));
    expect(screen.getByRole("alert").textContent).toContain("The sign-in was cancelled");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
    await act(async () => fail(new Error("too late")));
    fireEvent.click(screen.getByRole("button", { name: "Connect Tracker" }));
    expect(screen.queryByText("too late")).toBeNull();
  });

  it("opens the question again when the sign-in came back with an error", () => {
    render(all({ returned: { id: "tracker", error: "expired" } }));
    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toContain("ran out");
  });

  it("asks before it disconnects, and keeps the reason when that fails", async () => {
    render(all({ defaultOpen: "chat", onDisconnect: () => Promise.reject(new Error("The service is down.")) }));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Team chat" }));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Disconnect" })); });
    expect(within(screen.getByRole("alertdialog")).getByRole("alert").textContent).toBe("The service is down.");
  });

  it("offers to look everywhere, and only then to request the app", async () => {
    const onRequest = vi.fn(() => Promise.resolve());
    render(all({ onRequest, defaultFilters: { query: "fax ", category: "talk", show: "all" } }));
    expect(screen.queryByRole("button", { name: "Request it" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Search all apps" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Request it" })); });
    expect(onRequest).toHaveBeenCalledExactlyOnceWith("fax");
    expect(screen.getByText("Your request is on its way.")).toBeTruthy();
  });

  it("shows more in steps and moves on to the first new one. What is locked has no button", () => {
    render(all({ max: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more of 4" }));
    expect(names().length).toBe(4);
    expect(document.activeElement!.textContent).toBe("Team chat");
    expect(screen.getByText("Ask an admin.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect Payments" })).toBeNull();
  });
});
