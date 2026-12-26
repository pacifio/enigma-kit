// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FieldErrors, StepperForm, type FormStep, type StepperFormProps } from "./stepper-form";
import { TextField } from "./text-field-clean";

type V = { name: string; slug: string; note: string };
const steps: FormStep<V>[] = [
  { id: "space", title: "Workspace", heading: "Name it", fields: ["name", "slug"], validate: (v) => ({ name: v.name ? undefined : "Give it a name", slug: v.slug.length > 2 ? undefined : "At least three letters" }), render: ({ text }) => <><TextField label="Name" {...text("name")} /><TextField label="Address" {...text("slug")} /></> },
  { id: "extra", title: "Extra", heading: "Anything else", fields: ["note"], render: ({ text }) => <><TextField label="Note" {...text("note")} /><input aria-label="Loose" /></> },
  { id: "review", title: "Review", heading: "Check it", render: ({ values, goTo }) => <button type="button" onClick={() => goTo("space")}>Edit {values.name}</button> },
];
const setup = (props: Partial<StepperFormProps<V>> = {}) => {
  const onSubmit = vi.fn<(v: V) => void | Promise<unknown>>();
  const view = render(<StepperForm steps={steps} defaultValues={{ name: "", slug: "", note: "" }} onSubmit={onSubmit} submitLabel="Create" {...props} />);
  return { onSubmit, ...view };
};
const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const heading = () => screen.getByRole("heading").textContent;
const fill = () => {
  type("Name", "Harbor");
  type("Address", "harbor");
  click("Continue");
};

describe("StepperForm", () => {
  it("keeps every value back and forth, also in a field the form knows nothing about", () => {
    setup();
    fill();
    type("Note", "Two words");
    type("Loose", "half a line");
    click("Back");
    expect([field("Name").value, field("Address").value]).toEqual(["Harbor", "harbor"]);
    click("Continue");
    expect([field("Note").value, field("Loose").value]).toEqual(["Two words", "half a line"]);
    click("Continue");
    click("Edit Harbor");
    expect(heading()).toBe("Name it");
  });

  it("opens the step an error of the server belongs to, at the field, until it is changed", async () => {
    const { onSubmit } = setup();
    onSubmit.mockRejectedValueOnce(new FieldErrors({ slug: "That address is taken" })).mockResolvedValueOnce(undefined);
    fill();
    click("Continue");
    await act(async () => click("Create"));
    expect(heading()).toBe("Name it");
    expect(document.activeElement).toBe(field("Address"));
    expect(screen.getByText("That address is taken")).toBeTruthy();
    // Nothing behind it is lost, and nobody gets past it with the same value
    click("Continue");
    expect(heading()).toBe("Name it");
    type("Address", "harbor-2");
    expect(screen.queryByText("That address is taken")).toBeNull();
    click("Continue");
    click("Continue");
    await act(async () => click("Create"));
    expect(onSubmit).toHaveBeenLastCalledWith({ name: "Harbor", slug: "harbor-2", note: "" });
    expect(screen.getByText("All set")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Done" }));
  });

  it("says other errors next to the button, and sends only once", async () => {
    let fail!: (e: Error) => void;
    const { onSubmit } = setup({ defaultValues: { name: "A", slug: "abc", note: "" }, defaultStep: "review" });
    onSubmit.mockReturnValueOnce(new Promise((_, no) => (fail = no)));
    click("Create");
    fireEvent.submit(screen.getByRole("form"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("You're offline. Nothing was created.")));
    expect(screen.getByRole("alert").textContent).toBe("You're offline. Nothing was created.");
    expect(heading()).toBe("Check it");
  });

  it("complains when a changed field is left, not while typing, not on the way back, and stops once it is right", () => {
    setup();
    type("Address", "ab");
    expect(screen.queryByText("At least three letters")).toBeNull();
    // Only passed through
    fireEvent.blur(field("Name"));
    expect(screen.queryByText("Give it a name")).toBeNull();
    fireEvent.blur(field("Address"));
    expect(screen.getByText("At least three letters")).toBeTruthy();
    type("Address", "abc");
    expect(screen.queryByText("At least three letters")).toBeNull();
  });

  it("goes to the first field that is wrong on Continue, and to the heading of a new step", () => {
    setup();
    expect(document.activeElement).toBe(document.body);
    type("Address", "abc");
    click("Continue");
    expect(document.activeElement).toBe(field("Name"));
    expect(field("Name").getAttribute("aria-invalid")).toBe("true");
    type("Name", "Harbor");
    // Enter in a field sends the form
    fireEvent.submit(screen.getByRole("form"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Anything else" }));
  });

  it("checks every step before it sends", () => {
    const { onSubmit, rerender } = setup({ values: { name: "A", slug: "abc", note: "" }, defaultStep: "review" });
    rerender(<StepperForm steps={steps} defaultValues={{ name: "", slug: "", note: "" }} values={{ name: "", slug: "abc", note: "" }} onSubmit={onSubmit} submitLabel="Create" />);
    expect(heading()).toBe("Check it");
    click("Create");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("Name"));
  });

  it("announces the step", async () => {
    vi.useFakeTimers();
    setup();
    fill();
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(screen.getAllByRole("status").some((s) => s.textContent === "Step 2 of 3: Extra")).toBe(true);
    vi.useRealTimers();
  });

  it("takes the step as a value, tells every change, and lets nobody in behind an unfinished one", () => {
    const onStepChange = vi.fn();
    const props = { steps, defaultValues: { name: "", slug: "", note: "" }, onSubmit: () => {}, onStepChange };
    const { rerender } = render(<StepperForm {...props} step="review" />);
    expect(heading()).toBe("Name it");
    type("Name", "Harbor");
    type("Address", "harbor");
    // Everything before "review" is fine now, but nobody is carried off while typing
    expect(heading()).toBe("Name it");
    click("Continue");
    expect(onStepChange).toHaveBeenCalledExactlyOnceWith("extra");
    rerender(<StepperForm {...props} step="extra" />);
    expect(heading()).toBe("Anything else");
    rerender(<StepperForm {...props} step="space" />);
    expect(heading()).toBe("Name it");
    expect(document.activeElement).not.toBe(field("Name"));
  });

  it("lets people go back to finished steps from the bar, not ahead to new ones", () => {
    setup();
    fill();
    const bar = within(screen.getByRole("list", { name: "Steps" }));
    expect(bar.getAllByRole("button").map((b) => b.textContent)).toEqual(["Workspace, done"]);
    expect(bar.getAllByRole("listitem").findIndex((li) => li.getAttribute("aria-current") === "step")).toBe(1);
    fireEvent.click(bar.getByRole("button"));
    expect(heading()).toBe("Name it");
    // Extra was open before
    expect(bar.getAllByRole("button").map((b) => b.textContent)).toEqual(["Extra, done"]);
  });

  it("shows its outline while the draft is loading, begins with the draft, and works controlled", () => {
    const onValuesChange = vi.fn();
    const { rerender, unmount } = render(<StepperForm loading steps={steps} defaultValues={{ name: "", slug: "", note: "" }} onSubmit={() => {}} />);
    expect(screen.getByRole("status", { name: "Loading your draft" })).toBeTruthy();
    rerender(<StepperForm steps={steps} defaultValues={{ name: "Draft", slug: "", note: "" }} onSubmit={() => {}} />);
    expect(field("Name").value).toBe("Draft");
    unmount();
    render(<StepperForm steps={steps} values={{ name: "A", slug: "", note: "" }} defaultValues={{ name: "", slug: "", note: "" }} onValuesChange={onValuesChange} onSubmit={() => {}} />);
    type("Name", "Ab");
    expect(onValuesChange).toHaveBeenCalledExactlyOnceWith({ name: "Ab", slug: "", note: "" });
    expect(field("Name").value).toBe("A");
  });
});
