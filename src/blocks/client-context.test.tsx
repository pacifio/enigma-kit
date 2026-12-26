// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ClientContext, cutAtReports, matches, type ClientContextProps, type ClientData, type ClientEntry } from "./client-context";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 });
  Element.prototype.scrollIntoView ??= () => {};
});

const NOW = Date.UTC(2026, 11, 26, 10);
const by = { name: "Lena Hart" };
const report: ClientEntry = { id: "r1", at: NOW - 9e6, kind: "report", title: "Q3 review", summary: "Three months", rows: [{ label: "Total", value: "$900" }] };
const a: ClientData = {
  numbers: [{ id: "n", label: "Spend", value: 111 }],
  entries: [
    { id: "a1", at: NOW - 7e6, kind: "note", by, text: "Don't run discounts, see @Q3 review" },
    report,
    { id: "a2", at: NOW - 8e6, kind: "app", app: "Web shop", text: "31 orders" },
    { id: "a3", at: NOW - 6e6, kind: "file", by, files: [{ id: "f", name: "Brand guide.pdf" }] },
  ],
};
const b: ClientData = { numbers: [{ id: "n", label: "Spend", value: 999 }], entries: [] };
const base: ClientContextProps = { clients: [{ id: "a", name: "Marlow Bakery" }, { id: "b", name: "Pine Cycles" }], data: { a, b }, me: by, now: NOW };
const switchTo = (name: string) => {
  const field = screen.getByRole("combobox", { name: "Client" });
  fireEvent.focus(field);
  fireEvent.click(field);
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name), hidden: true }));
};
const items = () => within(screen.getByRole("list", { name: "Newest first" })).getAllByRole("listitem").filter((l) => l.dataset.kind);

describe("matches", () => {
  it("finds words inside notes, reports and file names, in any order", () => {
    expect(matches(a.entries[0], "discounts run")).toBe(true);
    expect(matches(a.entries[0], "discounts video")).toBe(false);
    expect(matches(report, "900")).toBe(true);
    expect(matches(a.entries[3], "brand", "file")).toBe(true);
    expect(matches(a.entries[3], "brand", "note")).toBe(false);
  });
  it("counts a note with a file as a file", () => {
    expect(matches({ id: "x", at: 0, kind: "note", by, text: "", files: [{ id: "f", name: "a.pdf" }] }, "", "file")).toBe(true);
  });
});

describe("cutAtReports", () => {
  const known = [{ id: "1", title: "Q3 review" }, { id: "2", title: "Q3 review 2" }];
  it("takes the longest title, and only whole ones", () => {
    expect(cutAtReports("See @Q3 review 2, and @Q3 review.", known)).toEqual([{ text: "See " }, { text: "@Q3 review 2", report: "2" }, { text: ", and " }, { text: "@Q3 review", report: "1" }, { text: "." }]);
    expect(cutAtReports("mail@Q3 review @Q3 reviewer @nobody", known)).toEqual([{ text: "mail@Q3 review @Q3 reviewer @nobody" }]);
    expect(cutAtReports("", known)).toEqual([]);
  });
});

describe("ClientContext", () => {
  it("never shows the last client's numbers, neither while loading nor while rolling", () => {
    const { rerender } = render(<ClientContext {...base} data={{ a }} />);
    expect(screen.getAllByText("111").length).toBeGreaterThan(0);
    switchTo("Pine");
    expect(screen.queryByText("111")).toBeNull();
    expect(screen.queryByText(/discounts/)).toBeNull();
    expect(screen.getByRole("status", { name: "Loading Pine Cycles" })).toBeTruthy();
    rerender(<ClientContext {...base} />);
    // The first frame already has the new number: it doesn't count up from the old one
    expect(screen.getAllByText("999").length).toBe(2);
  });
  it("puts the newest on top, and finds text inside notes", () => {
    render(<ClientContext {...base} />);
    expect(items().map((l) => l.dataset.kind)).toEqual(["file", "note", "app", "report"]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "discount" } });
    expect(items()).toHaveLength(1);
    expect(items()[0].querySelector("mark")?.textContent).toBe("discounts");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zebra" } });
    expect(screen.getByText(/Nothing found for “zebra”/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
    expect(items()).toHaveLength(4);
  });
  it("leads from a name in a note to the open report, also when it is folded away", () => {
    render(<ClientContext {...base} max={2} />);
    expect(screen.queryByRole("button", { name: "Q3 review" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "@Q3 review" }));
    const title = screen.getByRole("button", { name: "Q3 review" });
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute("aria-expanded")).toBe("true");
  });
  const write = (text: string) => {
    const field = screen.getByRole("combobox", { name: /New note/ });
    fireEvent.change(field, { target: { value: text } });
    fireEvent.keyDown(field, { key: "Enter" });
  };
  it("shows a new note at once, offers a retry when it fails, and has it once when the data brings it", async () => {
    let no!: (e: Error) => void;
    const onAdd = vi.fn<NonNullable<ClientContextProps["onAdd"]>>().mockImplementationOnce(() => new Promise((_, x) => (no = x))).mockResolvedValueOnce({ id: "s9" });
    const { rerender } = render(<ClientContext {...base} onAdd={onAdd} />);
    write("They moved. See @Q3 review");
    expect(items()[0].textContent).toContain("They moved");
    expect(items()[0].textContent).toContain("Saving");
    expect(onAdd).toHaveBeenCalledWith("a", { text: "They moved. See @Q3 review", files: [], reports: ["r1"] });
    await act(async () => no(new Error("The connection dropped.")));
    expect(within(items()[0]).getByRole("alert").textContent).toContain("The connection dropped.");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    expect(screen.queryByRole("alert")).toBeNull();
    const li = items()[0];
    rerender(<ClientContext {...base} onAdd={onAdd} data={{ a: { ...a, entries: [...a.entries, { id: "s9", at: NOW, kind: "note", by, text: "They moved. See @Q3 review" }] }, b }} />);
    expect(items()).toHaveLength(5);
    expect(items()[0]).toBe(li);
  });
  it("keeps a draft and a lost note with their client", async () => {
    render(<ClientContext {...base} onAdd={() => Promise.reject(new Error("Offline."))} />);
    write("Lost one");
    await act(async () => {});
    fireEvent.change(screen.getByRole("combobox", { name: /New note/ }), { target: { value: "Half a tho" } });
    switchTo("Pine");
    expect((screen.getByRole("textbox", { name: /New note about Pine/ }) as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByText("Lost one")).toBeNull();
    expect(screen.getByText("1 note about Marlow Bakery wasn't saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByText("Lost one")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: /New note/ }) as HTMLTextAreaElement).value).toBe("Half a tho");
  });
  it("folds a long note, and unfolds it for a search", () => {
    const text = `${"word ".repeat(90)}needle`;
    render(<ClientContext {...base} data={{ a: { numbers: [], entries: [...a.entries, { id: "l", at: NOW, kind: "note", by, text }] } }} />);
    expect(screen.queryByText(/needle/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText(/needle/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "needle" } });
    expect(screen.getByText("needle").tagName).toBe("MARK");
  });
});
