// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fillPrompt, parsePrompt, PromptLibrary, type PromptTemplate } from "./prompt-library";

const text = (body: string, values: Record<string, string> = {}) => fillPrompt(parsePrompt(body), values);
const names = (body: string) => parsePrompt(body).flatMap((p) => ("name" in p ? [p.name] : []));

describe("parsePrompt", () => {
  it("finds the blanks", () => {
    expect(parsePrompt("Hi {name}, {name}!")).toEqual([{ text: "Hi " }, { name: "name" }, { text: ", " }, { name: "name" }, { text: "!" }]);
    expect(names("{first-name} {größe} {v_2}")).toEqual(["first-name", "größe", "v_2"]);
    expect(parsePrompt("")).toEqual([]);
  });
  it("can write a literal brace", () => {
    for (const same of ['{ "a": {"b": 1}}', "a { b } c", "\\d{3}", "{}", "}{", "{ name }", "{a b}"]) {
      expect(names(same)).toEqual([]);
      expect(text(same)).toBe(same);
    }
    expect(text("{{name}}", { name: "x" })).toBe("{name}");
    expect(text("{{{name}}}", { name: "x" })).toBe("{x}");
    expect(text("{{{{name}}}}", { name: "x" })).toBe("{{name}}");
    expect(text('{"a":{name}}', { name: "x" })).toBe('{"a":x}');
  });
  it("never reads what was typed as a blank", () => {
    expect(text("{a} {b}", { a: "{b}", b: "$& two" })).toBe("{b} $& two");
  });
});

const templates: PromptTemplate[] = [
  { id: "a", title: "Refund", category: "Support", body: "Tell {who} about {amount}.\n\n  Thank {who}. {{literal}} { }", variables: { amount: { description: "With its currency" } } },
  { id: "b", title: "Release note", body: "For {version} in {length}", variables: { length: { default: "80 words" } } },
  ...["C", "D", "E", "F"].map((t) => ({ id: t, title: `Prompt ${t}`, body: "Nothing to fill" })),
];
const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLTextAreaElement;
const preview = () => screen.getByRole("group", { name: /prompt$/i }).textContent;
const useButton = () => screen.getByRole("button", { name: "Use prompt" });

describe("PromptLibrary", () => {
  it("shows exactly what it sends, also with line breaks and spaces", async () => {
    const user = userEvent.setup();
    const onUse = vi.fn();
    render(<PromptLibrary templates={templates} onUse={onUse} />);
    await user.type(field("who"), "Mara  {{amount}");
    await user.click(field("amount"));
    await user.paste("one\n  two");
    const shown = preview();
    await user.click(useButton());
    expect(onUse.mock.calls[0][0]).toBe("Tell Mara  {amount} about one\n  two.\n\n  Thank Mara  {amount}. {literal} { }");
    expect(shown).toBe(onUse.mock.calls[0][0]);
    expect(onUse.mock.calls[0][2]).toEqual({ who: "Mara  {amount}", amount: "one\n  two" });
  });

  it("shares a value between two places", async () => {
    const user = userEvent.setup();
    render(<PromptLibrary templates={templates} onUse={() => {}} />);
    await user.type(field("who, the same again"), "Mara");
    expect(field("who").value).toBe("Mara");
  });

  it("keeps the button off until all is filled, and leads to what is missing", async () => {
    const user = userEvent.setup();
    const onUse = vi.fn();
    render(<PromptLibrary templates={templates} onUse={onUse} />);
    expect(useButton().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Still empty: who, amount")).toBeTruthy();
    await user.type(field("who"), "   ");
    await user.click(useButton());
    expect(onUse).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("who"));
    await user.keyboard("Mara{Enter}");
    expect(document.activeElement).toBe(field("amount"));
    await user.keyboard("41.60");
    expect(useButton().getAttribute("aria-disabled")).toBeNull();
    await user.keyboard("{Enter}");
    expect(onUse).toHaveBeenCalledTimes(1);
  });

  it("takes a default as filled and keeps what was typed for each prompt", async () => {
    const user = userEvent.setup();
    render(<PromptLibrary templates={templates} onUse={() => {}} />);
    await user.type(field("who"), "Mara");
    await user.click(screen.getByRole("option", { name: "Release note" }));
    expect(field("length").value).toBe("80 words");
    expect(screen.getByText("Still empty: version")).toBeTruthy();
    await user.click(screen.getByRole("option", { name: /Refund/ }));
    expect(field("who").value).toBe("Mara");
  });

  it("goes from the search into the list, along it, and clears with Escape", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<PromptLibrary templates={templates} onSelect={onSelect} onUse={() => {}} />);
    const search = screen.getByRole("searchbox");
    await user.type(search, "prompt");
    expect(screen.getAllByRole("option")).toHaveLength(4);
    await user.keyboard("{ArrowDown}");
    expect(onSelect).toHaveBeenLastCalledWith("C");
    await user.keyboard("{End}");
    expect(onSelect).toHaveBeenLastCalledWith("F");
    expect(screen.getByRole("option", { selected: true }).textContent).toBe("Prompt F");
    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("Nothing found for “zzz”")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("option")).toHaveLength(6);
  });

  it("keeps the words when using it fails", async () => {
    const user = userEvent.setup();
    render(<PromptLibrary templates={templates} defaultSelected="b" onUse={() => Promise.reject(new Error("Atlas is offline."))} />);
    await user.type(field("version"), "2.4{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("Atlas is offline.");
    expect(field("version").value).toBe("2.4");
  });

  it("says when there are none", () => {
    render(<PromptLibrary templates={[]} onUse={() => {}} />);
    expect(screen.getByText("No prompts yet")).toBeTruthy();
  });
});
