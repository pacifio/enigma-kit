// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { applyChange, DataTable, invertChange, parseTsv, readNumber, readValue, shortColumns, writeTsv, type DataColumn, type DataRow, type DataTableProps, type RowChange } from "./data-table";

const columns: DataColumn[] = [
  { id: "name", title: "Name" }, { id: "state", title: "State", kind: "tag", options: ["Open", "Closed"] }, { id: "seats", title: "Seats", kind: "number" }, { id: "note", title: "Note" }, { id: "fixed", title: "Fixed", readOnly: true },
];
const rows = (): DataRow[] => ["Ada", "Bo", "Cy", "Di", "Ed"].map((name, i) => ({ id: name, name, state: i % 2 ? "Closed" : "Open", seats: (i + 1) * 10, note: `n${i}`, fixed: "x" }));
let last: DataRow[] = [];
const onRowsChange = vi.fn((r: DataRow[]) => { last = r; });
const table = (props: Partial<DataTableProps> = {}) => {
  last = props.defaultRows ?? rows();
  onRowsChange.mockClear();
  return render(<DataTable title="Desks" columns={columns} defaultRows={rows()} onRowsChange={onRowsChange} {...props} />);
};
const cell = (r: number, c: number) => document.querySelector<HTMLElement>(`tr[data-index="${r}"] [data-c="${c}"]`)!;
const pick = (r: number, c: number, more = {}) => { fireEvent.pointerDown(cell(r, c), { button: 0, pointerId: 1, isPrimary: true, ...more }); act(() => cell(r, c).focus()); };
const key = (k: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key: k, ...more });
const at = () => { const el = document.activeElement as HTMLElement; return [Number(el.closest("tr")?.dataset.index), Number(el.dataset.c)]; };
const column = (c: number) => [...document.querySelectorAll(`tbody [data-c="${c}"]`)].map((x) => x.textContent);
const board = (text = "") => ({ data: text, getData: () => text, setData(_: string, v: string) { this.data = v; } });
function clip(kind: "copy" | "cut" | "paste", data = board()) {
  const e = createEvent[kind](document.activeElement!, { clipboardData: data });
  fireEvent(document.activeElement!, e);
  return data;
}
const undo = () => screen.getByRole("button", { name: /^Undo/ });

describe("the clipboard's text", () => {
  it("reads what a spreadsheet writes: quotes, tabs and line breaks inside a cell, and the line break at the end", () => {
    expect(parseTsv('a\tb\r\nc\t"two\nlines"\r\n')).toEqual([["a", "b"], ["c", "two\nlines"]]);
    expect(parseTsv('"say ""hi"""\t"tab\there"')).toEqual([['say "hi"', "tab\there"]]);
    expect(parseTsv('5" pipe\t"open')).toEqual([['5" pipe', '"open']]);
    expect(parseTsv("\t\n\tx")).toEqual([["", ""], ["", "x"]]);
  });
  it("comes back the same", () => {
    const block = [["a\tb", 'c"d', null], [12.5, "e\nf", "g"]];
    expect(parseTsv(writeTsv(block))).toEqual([["a\tb", 'c"d', ""], ["12.5", "e\nf", "g"]]);
  });
});

describe("readNumber", () => {
  it("knows how people write numbers", () => {
    const cases: [string, number | null][] = [["1,204.50", 1204.5], ["$1,204", 1204], ["1.204,50 €", 1204.5], ["12,5", 12.5], ["−3", -3], ["(40)", -40], ["1.5", 1.5], ["1 200", 1200], ["8%", 8], ["ten", null], ["1-2", null], ["", null]];
    for (const [text, n] of cases) expect([text, readNumber(text)]).toEqual([text, n]);
  });
  it("lets only a tag's choices in, whatever their case", () => {
    expect(readValue("open", columns[1])).toEqual({ value: "Open" });
    expect(readValue("maybe", columns[1])).toHaveProperty("why");
    expect(readValue("  ", columns[2])).toEqual({ value: null });
  });
});

describe("changes", () => {
  it("each has an inverse that gives the same rows back, in the same places", () => {
    const before = rows();
    const change: RowChange = { what: "paste", cells: [{ row: "Bo", column: "seats", from: 20, to: 99 }], added: [{ row: { id: "new" }, at: 1 }, { row: { id: "end" }, at: 5 }], removed: [{ row: before[0], at: 0 }, { row: before[3], at: 3 }] };
    const after = applyChange(before, change);
    expect(after.map((r) => r.id)).toEqual(["Bo", "new", "Cy", "Ed", "end"]);
    expect(applyChange(after, invertChange(change))).toEqual(before);
    expect(applyChange(applyChange(after, invertChange(change)), change)).toEqual(after);
  });
});

it("takes the name, the state and two values for the two-line layout", () => {
  expect(shortColumns([columns[0], columns[3], columns[1], columns[2], columns[4]]).map((c) => c.id)).toEqual(["name", "state", "note", "seats"]);
  // Two numbers go before a text that stands in front of them
  expect(shortColumns([columns[0], columns[3], { id: "a", title: "A", kind: "number" }, { id: "b", title: "B", kind: "number" }, columns[1]]).map((c) => c.id)).toEqual(["name", "state", "a", "b"]);
  expect(shortColumns([columns[0]])).toHaveLength(1);
});

describe("DataTable", () => {
  it("puts a 3 by 4 block from a spreadsheet into 3 by 4 cells", () => {
    table();
    pick(1, 0);
    clip("paste", board("P1\tOpen\t1\tq1\r\nP2\tClosed\t1,000\tq2\r\nP3\tOpen\t$3\tq3\r\n"));
    expect(last.slice(1, 4).map((r) => [r.name, r.state, r.seats, r.note])).toEqual([["P1", "Open", 1, "q1"], ["P2", "Closed", 1000, "q2"], ["P3", "Open", 3, "q3"]]);
    expect([last[0], last[4]]).toEqual([rows()[0], rows()[4]]);
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(12);
    fireEvent.click(undo());
    expect(last).toEqual(rows());
  });

  it("adds the rows a block needs below the last one, and takes them away with one undo", () => {
    table();
    pick(4, 0);
    clip("paste", board("X\tOpen\nY\tClosed\nZ\tOpen"));
    expect(last).toHaveLength(7);
    expect(last.slice(4).map((r) => r.name)).toEqual(["X", "Y", "Z"]);
    expect(new Set(last.map((r) => r.id)).size).toBe(7);
    fireEvent.click(undo());
    expect(last).toEqual(rows());
  });

  it("takes a paste while it is still empty", () => {
    table({ defaultRows: [] });
    act(() => screen.getByRole("group", { name: /Paste some here/ }).focus());
    clip("paste", board("X\tOpen\t4\nY\tClosed\t5"));
    expect(last.map((r) => [r.name, r.state, r.seats])).toEqual([["X", "Open", 4], ["Y", "Closed", 5]]);
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(6);
  });

  it("stays usable when the app doesn't take a new row", () => {
    render(<DataTable title="Desks" columns={columns} rows={rows()} onRowsChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    act(() => document.querySelector<HTMLElement>("[data-at]")!.focus());
    const [r] = at();
    key("ArrowDown");
    expect(at()[0]).toBe(r + 1);
  });

  it("leaves out what doesn't fit a column and says so", () => {
    table();
    pick(0, 1);
    clip("paste", board("Maybe\tten\tfine\tno"));
    expect(last[0]).toMatchObject({ state: "Open", seats: 10, note: "fine", fixed: "x" });
    expect(screen.getByRole("alert").textContent).toMatch(/3 values left out.*State.*Seats.*Fixed/);
  });

  it("fills everything that is marked with one value", () => {
    table();
    pick(0, 2);
    pick(3, 2, { shiftKey: true });
    clip("paste", board("7"));
    expect(last.map((r) => r.seats)).toEqual([7, 7, 7, 7, 50]);
  });

  it("copies the plain values, and cuts them in one step", () => {
    table({ columns: columns.map((c) => (c.id === "seats" ? { ...c, format: (n) => `$${n}.00` } : c)) });
    expect(cell(0, 2).textContent).toBe("$10.00");
    pick(0, 2);
    key("ArrowDown", { shiftKey: true });
    key("ArrowRight", { shiftKey: true });
    expect(clip("copy").data).toBe("10\tn0\n20\tn1");
    expect(onRowsChange).not.toHaveBeenCalled();
    expect(clip("cut").data).toBe("10\tn0\n20\tn1");
    expect(last.slice(0, 2).map((r) => [r.seats, r.note])).toEqual([[null, null], [null, null]]);
    fireEvent.click(screen.getByRole("button", { name: "Undo cut" }));
    expect(last).toEqual(rows());
  });

  it("undoes edit, paste, clear, add and delete, one after the other, and redoes them", () => {
    table({ defaultSelected: ["Cy"] });
    const states = [rows()];
    const did = () => states.push(last);
    pick(0, 0);
    key("Enter");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ann" } });
    key("Enter");
    did();
    clip("paste", board("Pat\tClosed"));
    did();
    key("Delete");
    did();
    fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    did();
    key("Escape");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    did();
    expect(states.map((s) => s.length)).toEqual([5, 5, 5, 5, 6, 5]);
    expect(new Set(states.map((s) => JSON.stringify(s))).size).toBe(6);
    for (const what of ["delete", "add", "clear", "paste", "edit"]) {
      states.pop();
      fireEvent.click(screen.getByRole("button", { name: `Undo ${what}` }));
      expect(last).toEqual(states[states.length - 1]);
    }
    expect(undo()).toHaveProperty("disabled", true);
    pick(0, 0);
    key("z", { ctrlKey: true, shiftKey: true });
    expect(last[0].name).toBe("Ann");
    key("z", { metaKey: true });
    expect(last).toEqual(rows());
  });

  it("starts editing with what is typed. Enter saves and goes down, Tab saves and goes on, Escape restores", () => {
    table();
    pick(1, 2);
    key("4");
    expect(screen.getByRole("textbox")).toHaveProperty("value", "4");
    key("Enter");
    expect(last[1].seats).toBe(4);
    expect(at()).toEqual([2, 2]);
    key("F2");
    expect(screen.getByRole("textbox")).toHaveProperty("value", "30");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "31" } });
    key("Tab");
    expect(last[2].seats).toBe(31);
    expect(at()).toEqual([2, 3]);
    key("x");
    key("Escape");
    expect(last[2].note).toBe("n2");
    expect(at()).toEqual([2, 3]);
    expect(onRowsChange).toHaveBeenCalledTimes(2);
  });

  it("keeps a wrong number open and says why, and drops it when somebody leaves", () => {
    table();
    pick(0, 2);
    key("Enter");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ten" } });
    key("Enter");
    expect(screen.getByRole("alert").textContent).toContain("“ten” is not a number");
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    fireEvent.blur(screen.getByRole("textbox"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Seats stayed as it was");
    expect(onRowsChange).not.toHaveBeenCalled();
  });

  it("offers a tag's choices", async () => {
    table();
    pick(0, 1);
    key("Enter");
    const item = await screen.findByRole("menuitemradio", { name: "Closed" });
    fireEvent.click(item);
    expect(last[0].state).toBe("Closed");
    expect(screen.queryByRole("menu")).toBeNull();
    await waitFor(() => expect(at()).toEqual([0, 1]));
  });

  it("is one tab stop, and moves, jumps and marks with the keys", () => {
    table();
    expect(document.querySelectorAll('tbody [tabindex="0"]')).toHaveLength(1);
    pick(0, 0);
    key("ArrowRight");
    key("ArrowDown");
    expect(at()).toEqual([1, 1]);
    key("ArrowDown", { ctrlKey: true });
    expect(at()).toEqual([4, 1]);
    key("Home");
    expect(at()).toEqual([4, 0]);
    key("End", { ctrlKey: true });
    expect(at()).toEqual([4, 4]);
    key("ArrowUp", { shiftKey: true });
    key("ArrowLeft", { shiftKey: true });
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(4);
    key("Escape");
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
    key("a", { metaKey: true });
    expect(document.querySelectorAll('[aria-selected="true"]')).toHaveLength(25);
    // Tab is not taken, so nobody is caught in the table
    expect(key("Tab")).toBe(true);
    expect(document.querySelectorAll('tbody [tabindex="0"]')).toHaveLength(1);
    expect(document.querySelectorAll('thead [tabindex="0"]')).toHaveLength(1);
  });

  it("keeps the order while a sorted column is edited, and the marked cell on its row while sorting", () => {
    table();
    pick(0, 2);
    fireEvent.click(screen.getByRole("button", { name: "Seats" }));
    expect(column(0)).toEqual(["Ed", "Di", "Cy", "Bo", "Ada"]);
    expect(document.querySelector("[data-at]")!.closest("tr")!.dataset.index).toBe("4");
    act(() => cell(4, 2).focus());
    key("9");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "99" } });
    key("Enter");
    expect(column(0)).toEqual(["Ed", "Di", "Cy", "Bo", "Ada"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort again" }));
    expect(column(0)).toEqual(["Ada", "Ed", "Di", "Cy", "Bo"]);
    // The rows themselves never moved
    expect(last.map((r) => r.id)).toEqual(["Ada", "Bo", "Cy", "Di", "Ed"]);
  });

  it("keeps check marks through sorting and filtering and counts the hidden ones", () => {
    const onSelectedChange = vi.fn();
    const open = (r: DataRow) => r.state === "Open";
    const { rerender } = render(<DataTable title="Desks" columns={columns} rows={rows()} onSelectedChange={onSelectedChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Ada" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Bo" }));
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    rerender(<DataTable title="Desks" columns={columns} rows={rows()} onSelectedChange={onSelectedChange} filter={open} />);
    expect(screen.getByText(/2 selected/).textContent).toBe("2 selected, 1 hidden");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all rows" }));
    expect(onSelectedChange).toHaveBeenLastCalledWith(["Ada", "Bo", "Cy", "Ed"]);
    act(() => cell(0, 0).focus());
    key(" ", { shiftKey: true });
    expect(onSelectedChange).toHaveBeenLastCalledWith(["Bo", "Cy", "Ed"]);
  });

  it("changes nothing when it is for reading, and opens a row with Enter", () => {
    const onOpen = vi.fn();
    render(<DataTable title="Desks" columns={columns} rows={rows()} onOpen={onOpen} />);
    pick(1, 0);
    key("x");
    key("Delete");
    expect(screen.queryByRole("textbox")).toBeNull();
    key("Enter");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "Bo" }));
    for (const name of [/^Undo/, "Add row"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(column(0)[1]).toBe("Bo");
  });

  it("does what the menu of a row says", () => {
    table();
    fireEvent.contextMenu(cell(1, 0));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Insert row below" }));
    expect(last.map((r) => r.name ?? "–")).toEqual(["Ada", "Bo", "–", "Cy", "Di", "Ed"]);
    key("Escape");
    fireEvent.contextMenu(cell(0, 0));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Delete row" }));
    expect(last[0].name).toBe("Bo");
  });

  it("draws only the rows in sight of 5,000 and still reaches the last one", () => {
    render(<DataTable title="Many" columns={columns} rows={Array.from({ length: 5000 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}`, seats: i }))} />);
    expect(document.querySelectorAll("tr[data-index]").length).toBeLessThan(60);
    pick(0, 0);
    key("End", { ctrlKey: true });
    expect(at()).toEqual([4999, 4]);
  });

  it("pastes 3,000 rows below 2,000 with ids of their own", () => {
    table({ defaultRows: Array.from({ length: 2000 }, (_, i) => ({ id: `row-${i * 2}`, name: `Row ${i}` })) });
    pick(0, 0);
    key("End", { ctrlKey: true });
    key("Home");
    clip("paste", board(Array.from({ length: 3001 }, (_, i) => `New ${i}`).join("\n")));
    expect(last).toHaveLength(5000);
    expect(new Set(last.map((r) => r.id)).size).toBe(5000);
  });

  it("only opens addresses that are safe", () => {
    const site: DataColumn[] = [{ id: "name", title: "Name" }, { id: "a", title: "Site", kind: "link" }];
    render(<DataTable title="Links" columns={site} rows={[{ id: "1", name: "x", a: "shop.example.com" }, { id: "2", name: "y", a: "javascript:alert(1)" }]} />);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["https://shop.example.com"]);
  });

  it("says what is missing: no rows, no match, an error", () => {
    const { rerender } = render(<DataTable title="Desks" columns={columns} rows={[]} emptyText="No desks yet." />);
    expect(screen.getByText("No desks yet.")).toBeTruthy();
    rerender(<DataTable title="Desks" columns={columns} rows={rows()} filter={() => false} />);
    expect(screen.getByText("No row fits the filter.")).toBeTruthy();
    rerender(<DataTable title="Desks" columns={columns} rows={rows()} error="Not saved." onReload={() => {}} />);
    expect(screen.getByRole("alert").textContent).toContain("Not saved.");
    expect(column(0)).toHaveLength(5);
  });
});
