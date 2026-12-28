// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { entries } from "./entries";
import { Home, pack } from "./home";

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1100);
  return () => vi.restoreAllMocks();
});

describe("pack", () => {
  it("puts each card into the shortest column, close to the one above", () => {
    const { places, height } = pack([100, 300, 200, 50, 80], 3, 310, 5);
    expect(places.map((p) => [p.x, p.y])).toEqual([[0, 0], [105, 0], [210, 0], [0, 105], [0, 160]]);
    expect(places[0].width).toBe(100);
    expect(height).toBe(300);
  });
  it("is empty without cards", () => {
    expect(pack([], 3, 310)).toEqual({ places: [], height: 0 });
  });
});

/** The cards of the wall, without the links in the text above it */
const cards = () => within(screen.getByRole("list")).getAllByRole("link");

describe("the front page", () => {
  it("names the makers it is built on, with a way to each", () => {
    render(<Home entries={entries} />);
    expect(screen.getByRole("link", { name: "affectUI" }).getAttribute("href")).toBe("https://www.affectui.com/");
    expect(screen.getByRole("link", { name: "Beautiful UI" }).getAttribute("href")).toBe("https://www.beautifului.dev/");
  });
  it("shows a card for everything, in the order of the menu", () => {
    render(<Home entries={entries} />);
    expect(cards().map((a) => a.getAttribute("href"))).toEqual(entries.map((e) => `#${e.id}`));
  });
  it("searches from the keyboard, and shows everything again after Escape", async () => {
    render(<Home entries={entries} />);
    const field = screen.getByRole("searchbox", { name: "Search all components" });
    await userEvent.keyboard("/");
    expect(document.activeElement).toBe(field);
    await userEvent.type(field, "agent tree");
    await waitFor(() => expect(cards()[0].getAttribute("href")).toBe("#component/agent-tree"));
    expect(cards().length).toBeLessThan(entries.length);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(cards()).toHaveLength(entries.length));
  });
  it("says so when nothing is found", async () => {
    render(<Home entries={entries} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzzz" } });
    expect(await screen.findByText("Nothing found for “zzzz”.")).toBeTruthy();
  });
  it("remembers the size of the cards", async () => {
    const { unmount } = render(<Home entries={entries} />);
    await userEvent.click(screen.getByRole("radio", { name: "Large cards" }));
    unmount();
    render(<Home entries={entries} />);
    expect((screen.getByRole("radio", { name: "Large cards" }) as HTMLInputElement).getAttribute("aria-checked") ?? String((screen.getByRole("radio", { name: "Large cards" }) as HTMLInputElement).checked)).toBe("true");
  });
});
