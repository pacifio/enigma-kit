// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { environmentEntry, inOrder, PlatformSidebar, type PlatformEnvironment, type PlatformMode } from "./platform-sidebar";

const env = (id: string, more: Partial<PlatformEnvironment> = {}): PlatformEnvironment => ({ id, name: id, kind: "preview", deploy: "done", ...more });
const modes: PlatformMode[] = [
  { id: "app", label: "Platform", icon: null, places: [{ id: "models", label: "Models" }, { id: "data", label: "Datasets" }], environments: [env("staging", { kind: "staging", deploy: "failed" }), env("eu", { kind: "production" })] },
  { id: "ask", label: "Assistant", icon: null, places: [{ id: "new", label: "New chat" }], groups: [{ id: "chats", title: "Chats", items: [{ id: "c1", label: "Why did it fail?" }] }] },
];
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const here = () => document.querySelector("[aria-current='page']:not([hidden] *)")?.textContent ?? null;

describe("environments", () => {
  it("puts production first and says so when its name doesn't", () => {
    expect(inOrder([env("a"), env("b", { kind: "production" }), env("c")]).map((e) => e.id)).toEqual(["b", "a", "c"]);
    expect(environmentEntry(env("eu", { kind: "production", version: "v2" })).note).toBe("Production · v2");
    expect(environmentEntry(env("Production EU", { kind: "production", version: "v2" })).note).toBe("v2");
  });

  it("tells production from staging by its tile and by a word, in the rail too", () => {
    render(<PlatformSidebar workspace={{ name: "N" }} modes={modes.slice(0, 1)} defaultCollapsed />);
    const rows = within(screen.getByRole("list", { name: "Environments" })).getAllByRole("button");
    expect(rows.map((r) => r.querySelector("[data-kind]")!.getAttribute("data-kind"))).toEqual(["production", "staging"]);
    act(() => rows[0].focus());
    expect(screen.getByRole("tooltip").textContent).toBe("eu, Production, Live");
  });

  it("says how a deploy stands in words", () => {
    render(<PlatformSidebar workspace={{ name: "N" }} modes={modes.slice(0, 1)} />);
    expect(button(/^staging.*Failed/)).toBeTruthy();
    expect(button(/^eu.*Live/)).toBeTruthy();
  });

  it("keeps production and a failed one in sight among many", () => {
    const environments = [...Array.from({ length: 30 }, (_, i) => env(`p${i}`, { deploy: i === 20 ? "failed" : "done" })), env("eu", { kind: "production" })];
    render(<PlatformSidebar workspace={{ name: "N" }} modes={[{ ...modes[0], environments }]} />);
    expect(button(/^eu/)).toBeTruthy();
    expect(button(/^p20/)).toBeTruthy();
    expect(button("24 more")).toBeTruthy();
  });
});

describe("modes", () => {
  it("brings back the selection and the scroll position of each", async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();
    const onSelect = vi.fn();
    const { container } = render(<PlatformSidebar workspace={{ name: "N" }} modes={modes} onModeChange={onModeChange} onSelect={onSelect} />);
    const box = container.querySelector<HTMLElement>(".ui-sac__viewport")!;
    await user.click(button("Datasets"));
    box.scrollTop = 90;
    fireEvent.scroll(box);
    await user.click(screen.getByRole("radio", { name: "Assistant" }));
    expect(onModeChange).toHaveBeenLastCalledWith("ask", undefined);
    expect([here(), box.scrollTop]).toEqual([null, 0]);
    expect(screen.queryByRole("button", { name: "Datasets" })).toBeNull();
    await user.click(button("Why did it fail?"));
    await user.click(screen.getByRole("radio", { name: "Platform" }));
    expect(onModeChange).toHaveBeenLastCalledWith("app", "data");
    expect([here(), box.scrollTop]).toEqual(["Datasets", 90]);
    await user.click(screen.getByRole("radio", { name: "Assistant" }));
    expect(here()).toBe("Why did it fail?");
    expect(onSelect.mock.calls).toEqual([["data", "app"], ["c1", "ask"]]);
  });

  it("can be switched in the rail", async () => {
    const user = userEvent.setup();
    render(<PlatformSidebar workspace={{ name: "N" }} modes={modes} defaultCollapsed />);
    await user.click(button("Assistant"));
    expect(button("Assistant").getAttribute("aria-pressed")).toBe("true");
    expect(button("New chat")).toBeTruthy();
  });

  it("follows a mode and a place from outside", () => {
    render(<PlatformSidebar workspace={{ name: "N" }} modes={modes} mode="ask" current={{ ask: "c1" }} />);
    expect(here()).toBe("Why did it fail?");
  });
});

describe("states", () => {
  it("explains an empty list and offers the first step", async () => {
    const add = vi.fn();
    render(<PlatformSidebar workspace={{ name: "N" }} modes={[{ ...modes[0], environments: [] }]} onAddEnvironment={add} />);
    expect(screen.getByText(/No environments yet/)).toBeTruthy();
    await userEvent.setup().click(button("Add an environment"));
    expect(add).toHaveBeenCalled();
  });
  it("keeps what is known when loading failed", () => {
    render(<PlatformSidebar workspace={{ name: "N" }} modes={modes} error="No answer." onRetry={() => {}} />);
    expect(screen.getByRole("alert").textContent).toContain("No answer.");
    expect(button("Models")).toBeTruthy();
  });
});
