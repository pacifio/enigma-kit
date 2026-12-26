// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findMatch, rankBy } from "@/kernel";
import { Combobox, type ComboboxOption } from "./combobox";

const options: ComboboxOption[] = [
  { value: "maya", label: "Maya Chen", hint: "Designer", group: "Design" },
  { value: "bjorn", label: "Björn Dahl", group: "Design" },
  { value: "sara", label: "Sara Okafor", group: "Engineering" },
  { value: "marek", label: "Marek Nowak", group: "Engineering", disabled: true },
];
const field = () => screen.getByRole("combobox") as HTMLInputElement;
const names = () => screen.queryAllByRole("option").map((o) => o.textContent);
const active = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "")?.textContent ?? null;
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const key = (k: string, more = {}) => fireEvent.keyDown(field(), { key: k, ...more });
/** A promise to answer by hand */
function later<T>() {
  let ok!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((ok = a), (fail = b)));
  return { promise, ok, fail };
}

describe("finding", () => {
  it("puts the start of the name first, then the start of a word, then anywhere", () => {
    const found = rankBy(["Alarm", "The Marble", "Marble", "Xmar"], "mar", (label) => ({ label }));
    expect(found).toEqual(["Marble", "The Marble", "Xmar"]);
    expect(rankBy(["Undo", "Redo"], "o", (label) => ({ label }))).toEqual(["Undo", "Redo"]);
  });
  it("ignores accents, but not the vowels of Bangla", () => {
    expect(findMatch("Björn Dahl", "bjorn")).toEqual({ rank: 0, from: 0, to: 5 });
    expect(findMatch("Remarks about Mars", "mars")).toEqual({ rank: 1, from: 14, to: 18 });
    expect(findMatch("কি", "কা")).toBeNull();
  });
});

describe("Combobox", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("never lets a late answer replace a newer one, and keeps the old results until then", async () => {
    const answers: Record<string, ReturnType<typeof later<ComboboxOption[]>>> = {};
    const signals: Record<string, AbortSignal> = {};
    render(<Combobox label="Client" options={[{ value: "x", label: "Recent" }]} onSearch={(q, signal) => ((signals[q] = signal), (answers[q] = later<ComboboxOption[]>()).promise)} />);
    type("h");
    expect(names()).toEqual(["Recent"]);
    type("ha");
    expect(signals.h.aborted).toBe(true);
    await act(async () => answers.ha.ok([{ value: "2", label: "Harbor" }]));
    expect(names()).toEqual(["Harbor"]);
    await act(async () => answers.h.ok([{ value: "1", label: "Late" }]));
    expect(names()).toEqual(["Harbor"]);
    type("harx");
    expect(names()).toEqual(["Harbor"]);
    // Enter would take something that doesn't fit the text
    expect(active()).toBeNull();
  });

  it("does nothing on Enter while the results are old, unless a person moved to one", async () => {
    const onChange = vi.fn();
    render(<Combobox label="Client" options={options} onSearch={() => new Promise(() => {})} onChange={onChange} />);
    type("zoe");
    key("Enter");
    expect(onChange).not.toHaveBeenCalled();
    key("ArrowDown");
    key("Enter");
    expect(onChange).toHaveBeenCalledExactlyOnceWith(["maya"], [options[0]]);
  });

  it("says why a search failed, keeps the text, and tries again", async () => {
    const onSearch = vi.fn().mockRejectedValueOnce(new Error("Offline.")).mockResolvedValueOnce([{ value: "1", label: "Harbor" }]);
    render(<Combobox label="Client" options={[]} onSearch={onSearch} />);
    await act(async () => type("har"));
    expect(screen.getByRole("alert").textContent).toContain("Offline.");
    expect(field().value).toBe("har");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(names()).toEqual(["Harbor"]);
  });

  it("offers to create only what doesn't exist, whatever the case, and only once the search has answered", async () => {
    const { unmount } = render(<Combobox label="People" options={options} onCreate={() => {}} />);
    type("  maya   chen ");
    expect(names()).toEqual(["Maya ChenDesigner"]);
    type("maya");
    expect(names()).toEqual(["Maya ChenDesigner", "Create “maya”"]);
    unmount();
    const answer = later<ComboboxOption[]>();
    render(<Combobox label="People" options={[]} onSearch={() => answer.promise} onCreate={() => {}} />);
    type("zoe");
    expect(names()).toEqual([]);
    await act(async () => answer.ok([{ value: "z", label: "Zoe" }]));
    expect(names()).toEqual(["Zoe"]);
  });

  it("creates once, picks it, and keeps the text when that fails", async () => {
    const first = later<ComboboxOption>();
    const onCreate = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce({ value: "9", label: "Zoe" });
    const onChange = vi.fn();
    render(<Combobox label="People" multiple options={options} onCreate={onCreate} onChange={onChange} />);
    type("Zoe");
    key("Enter");
    key("Enter");
    expect(onCreate).toHaveBeenCalledTimes(1);
    await act(async () => first.fail(new Error("No seats left.")));
    expect(screen.getByRole("alert").textContent).toBe("No seats left.");
    expect(field().value).toBe("Zoe");
    await act(async () => void key("Enter"));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(["9"], [{ value: "9", label: "Zoe" }]);
    expect(screen.getByRole("button", { name: "Remove Zoe" })).toBeTruthy();
    expect(field().value).toBe("");
  });

  it("arms the last chip with Backspace and removes it with the second one", async () => {
    const onChange = vi.fn();
    render(<Combobox label="People" multiple options={options} defaultValue={["maya", "sara"]} onChange={onChange} />);
    key("Backspace");
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("Sara Okafor. Press Backspace to remove");
    key("ArrowLeft");
    key("Backspace");
    expect(onChange).toHaveBeenLastCalledWith(["sara"], [options[2]]);
    // With text in the field Backspace is just Backspace
    type("m");
    key("Backspace");
    key("Backspace");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("walks with the arrows past what can't be picked, picks many without closing, one with", () => {
    const { unmount } = render(<Combobox label="People" multiple options={options} />);
    key("ArrowDown");
    expect(active()).toBe("Maya ChenDesigner");
    key("ArrowUp");
    expect(active()).toBe("Sara Okafor");
    key("Enter");
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(active()).toBe("Sara Okafor");
    fireEvent.click(screen.getByRole("option", { name: /Marek/ }));
    expect(screen.queryByRole("button", { name: "Remove Marek Nowak" })).toBeNull();
    unmount();
    render(<Combobox label="Owner" options={options} />);
    type("okaf");
    key("Enter");
    expect(field().value).toBe("Sara Okafor");
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  it("leaves Enter to a composition", () => {
    const onChange = vi.fn();
    render(<Combobox label="People" options={options} onChange={onChange} />);
    type("ma");
    key("Enter", { isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
    key("Enter");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps a single choice when unfinished text is left behind, and drops it when the field was emptied", () => {
    const onChange = vi.fn();
    render(<><Combobox label="Owner" options={options} defaultValue={["maya"]} onChange={onChange} /><button type="button">Next</button></>);
    field().focus();
    type("sar");
    act(() => screen.getByRole("button", { name: "Next" }).focus());
    expect(field().value).toBe("Maya Chen");
    expect(onChange).not.toHaveBeenCalled();
    act(() => field().focus());
    type("");
    act(() => screen.getByRole("button", { name: "Next" }).focus());
    expect(onChange).toHaveBeenCalledExactlyOnceWith([], []);
  });

  it("clears with Escape what was typed, after closing the list", () => {
    render(<Combobox label="Owner" options={options} defaultValue={["maya"]} />);
    type("x");
    key("Escape");
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(field().value).toBe("x");
    key("Escape");
    expect(field().value).toBe("Maya Chen");
  });

  it("draws only the first rows of a very long list, and the rest on the way down", () => {
    render(<Combobox label="File" options={Array.from({ length: 1000 }, (_, i) => ({ value: `${i}`, label: `File ${i}` }))} />);
    key("ArrowDown");
    const list = screen.getByRole("listbox");
    expect(within(list).getAllByRole("option").length).toBeLessThan(100);
    expect(within(list).getAllByRole("option")[0].getAttribute("aria-setsize")).toBe("1000");
    key("ArrowUp");
    expect(active()).toBe("File 999");
  });

  it("works controlled, shows an unknown value as it is, and says what is missing when empty", () => {
    const onOpenChange = vi.fn();
    render(<Combobox label="Owner" options={[]} value={["gone"]} open={false} onOpenChange={onOpenChange} />);
    expect(field().value).toBe("gone");
    key("ArrowDown");
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
