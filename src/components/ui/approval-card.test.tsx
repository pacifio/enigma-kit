// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalCard } from "./approval-card";

const button = (name: string) => screen.getByRole("button", { name });
const settle = () => act(async () => {});

describe("ApprovalCard", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("sends one decision however often it is pressed", async () => {
    let finish = () => {};
    const onDecide = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<ApprovalCard title="Merge" onDecide={onDecide} />);
    fireEvent.click(button("Approve"));
    fireEvent.click(button("Approve"));
    fireEvent.click(button("Deny"));
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(onDecide).toHaveBeenCalledWith("approved", { always: false });
    await act(async () => finish());
    expect(screen.getByText("Approved")).toBeTruthy();
  });

  it("stays open and says why when the action fails", async () => {
    const onDecide = vi.fn().mockRejectedValueOnce(new Error("The branch is protected.")).mockResolvedValueOnce(undefined);
    render(<ApprovalCard title="Merge" onDecide={onDecide} />);
    fireEvent.click(button("Approve"));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("The branch is protected.");
    fireEvent.click(button("Approve"));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onDecide).toHaveBeenCalledTimes(2);
  });

  it("counts running out of time as no, and stands still while someone is reading", async () => {
    const onStatusChange = vi.fn();
    const { container } = render(<ApprovalCard title="Refund" expiresIn={5} onStatusChange={onStatusChange} onAskAgain={() => {}} />);
    const card = container.querySelector(".ds-appr")!;
    await act(async () => void vi.advanceTimersByTime(2000));
    fireEvent.pointerEnter(card);
    await act(async () => void vi.advanceTimersByTime(20_000));
    expect(onStatusChange).not.toHaveBeenCalled();
    fireEvent.pointerLeave(card);
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(onStatusChange).toHaveBeenCalledExactlyOnceWith("expired");
    expect(screen.getByText(/Nobody answered in time/)).toBeTruthy();
    expect(button("Ask again")).toBeTruthy();
  });

  it("answers to the keyboard only from inside, and focuses nothing by itself", async () => {
    const onDecide = vi.fn();
    render(<ApprovalCard title="Merge" risk="high" onDecide={onDecide} />);
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.keyDown(button("Deny"), { key: "Enter" });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.keyDown(button("Deny"), { key: "Enter", metaKey: true });
    expect(onDecide).toHaveBeenCalledWith("approved", { always: false });
  });

  it("tells expired, denied and approved apart in words", () => {
    const texts = (["expired", "denied", "approved"] as const).map((status) => {
      const { container, unmount } = render(<ApprovalCard title="x" status={status} />);
      const text = container.querySelector(".ds-appr__title p")!.textContent;
      unmount();
      return text;
    });
    expect(new Set(texts).size).toBe(3);
  });

  it("moves the focus to the title when its buttons fold away", async () => {
    render(<ApprovalCard title="Merge" onDecide={() => Promise.resolve()} />);
    button("Approve").focus();
    await act(async () => void fireEvent.click(button("Approve")));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Merge" }));
  });
});
