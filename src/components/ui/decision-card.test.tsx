// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerText, DecisionCard, type Decision } from "./decision-card";

const queue: Decision = { id: "queue", agent: "Lead", question: "Which queue?", options: [{ id: "kafka", title: "Kafka" }, { id: "sqs", title: "SQS", recommended: true }, { id: "pg", title: "Postgres" }] };
const note: Decision = { id: "note", question: "Who reads it?", options: [{ id: "all", title: "Everyone" }, { id: "team", title: "The team" }] };
const last: Decision = { id: "when", question: "When?", options: [{ id: "now", title: "Now" }, { id: "later", title: "Tonight" }] };

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const field = () => screen.getByLabelText<HTMLInputElement>("Your own answer");
const settle = () => act(async () => {});
/** Events carry their own time: every one comes a second after the last, unless a test says otherwise */
let time = 0;
function press(el: Element, key: string, { after = 1000, ...init }: { after?: number; repeat?: boolean; metaKey?: boolean } = {}) {
  const e = createEvent.keyDown(el, { key, ...init });
  Object.defineProperty(e, "timeStamp", { value: (time += after) });
  fireEvent(el, e);
}
function click(el: Element, after = 1000) {
  const e = createEvent.click(el);
  Object.defineProperty(e, "timeStamp", { value: (time += after) });
  fireEvent(el, e);
}

describe("DecisionCard", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("never takes a number that was typed somewhere", () => {
    const onAnswer = vi.fn();
    render(
      <>
        <input aria-label="Composer" />
        <textarea aria-label="Long composer" />
        <div aria-label="Rich composer" contentEditable suppressContentEditableWarning><p>Hi</p></div>
        <div role="textbox" aria-label="Custom composer" tabIndex={0} />
        <ul role="listbox" aria-label="Files" tabIndex={0} />
        <DecisionCard decisions={[queue]} onAnswer={onAnswer} />
      </>,
    );
    for (const name of ["Composer", "Long composer", "Rich composer", "Custom composer", "Files", "Your own answer"]) press(screen.getByLabelText(name), "2");
    press(screen.getByText("Hi"), "2");
    press(document.body, "2", { metaKey: true });
    expect(onAnswer).not.toHaveBeenCalled();
    press(document.body, "2");
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(queue, { option: "sqs" });
  });

  it("labels the recommended option in words, wherever it is in the list", () => {
    render(<DecisionCard decisions={[queue]} />);
    expect(button("SQS Recommended")).toBeTruthy();
    expect(screen.getAllByText("Recommended")).toHaveLength(1);
  });

  it("sends one answer for two fast clicks, and leaves the next question alone", () => {
    const onAnswer = vi.fn();
    render(<DecisionCard decisions={[queue, note, last]} onAnswer={onAnswer} />);
    click(button("Kafka"));
    // The next question is there already, with its first option under the same pointer
    click(button("Everyone"), 120);
    press(document.body, "1", { after: 120 });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    // A key held down is one press, however long
    for (let i = 0; i < 30; i++) press(document.body, "1", { after: 40, repeat: true });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    press(document.body, "1");
    expect(onAnswer.mock.calls.map(([d]) => d.id)).toEqual(["queue", "note"]);
  });

  it("locks while the answer is on its way, stays open when it fails and says why", async () => {
    let fail = (_: Error) => {};
    const onAnswer = vi.fn(() => new Promise<void>((_, reject) => (fail = reject)));
    render(<DecisionCard decisions={[queue, note]} onAnswer={onAnswer} />);
    click(button("Kafka"));
    click(button(/SQS/));
    press(document.body, "3");
    click(button("Next question"));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(button("Kafka").getAttribute("aria-busy")).toBe("true");
    await act(async () => fail(new Error("The agent stopped.")));
    expect(screen.getByRole("alert").textContent).toBe("The agent stopped.");
    expect(screen.getByRole("heading").textContent).toContain("Which queue?");
    click(button("Kafka"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes your own words with Enter, and the next number leads to the field", () => {
    const onAnswer = vi.fn();
    render(<DecisionCard decisions={[queue]} onAnswer={onAnswer} />);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    press(document.body, "4");
    expect(document.activeElement).toBe(field());
    press(field(), "Enter");
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: " NATS " } });
    press(field(), "Enter");
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(queue, { text: "NATS" });
    expect(screen.getByText("You answered: NATS")).toBeTruthy();
  });

  it("moves with the arrows, from the question through the rows into the field and back", () => {
    render(<DecisionCard decisions={[queue]} />);
    expect(document.activeElement).toBe(document.body);
    screen.getByRole("heading").focus();
    press(screen.getByRole("heading"), "ArrowDown");
    expect(document.activeElement).toBe(button("Kafka"));
    press(button("Kafka"), "End");
    expect(document.activeElement).toBe(button("Postgres"));
    press(button("Postgres"), "ArrowDown");
    expect(document.activeElement).toBe(field());
    press(field(), "ArrowUp");
    expect(document.activeElement).toBe(button("Postgres"));
  });

  it("folds with Escape to one line that stays, keeps the draft and ignores numbers", () => {
    const onAnswer = vi.fn();
    render(<DecisionCard decisions={[queue, note]} onAnswer={onAnswer} />);
    field().focus();
    fireEvent.change(field(), { target: { value: "Maybe" } });
    press(field(), "Escape");
    expect(screen.getByText("2 questions wait for you")).toBeTruthy();
    expect(document.activeElement).toBe(button("Answer"));
    press(document.body, "1");
    expect(onAnswer).not.toHaveBeenCalled();
    click(button("Answer"));
    expect(field().value).toBe("Maybe");
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("keeps the focus and the place when the caller takes the question out first", async () => {
    const seen: string[] = [];
    function Chat() {
      const [open, setOpen] = useState([queue, note, last]);
      return <DecisionCard decisions={open} onAnswer={async (d, a) => { seen.push(answerText(d, a)); await null; setOpen((l) => l.filter((x) => x.id !== d.id)); await null; }} />;
    }
    render(<Chat />);
    button("Kafka").focus();
    click(button("Kafka"));
    await settle();
    expect(seen).toEqual(["Which queue? Kafka"]);
    expect(screen.getByText("1 of 2", { exact: false })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: /Who reads it/ }));
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("Answered: Kafka. An agent asks: Who reads it?");
  });

  it("doesn't change the question under the reader when an older one arrives", () => {
    const { rerender } = render(<DecisionCard decisions={[note]} />);
    rerender(<DecisionCard decisions={[queue, note]} />);
    expect(screen.getByRole("heading").textContent).toBe("Who reads it?");
    click(button("Next question"));
    expect(screen.getByRole("heading").textContent).toContain("Which queue?");
  });

  it("shows nothing without a question, and announces the first one that comes", async () => {
    const { container, rerender } = render(<DecisionCard decisions={[]} />);
    expect(container.querySelector("section")).toBeNull();
    rerender(<DecisionCard decisions={[queue]} />);
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("Lead asks: Which queue?");
  });
});
