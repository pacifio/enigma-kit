// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentMailroom, lineUp, placeOf, type AgentMailroomProps, type MailroomMail, type MailroomTeam } from "./agent-mailroom";

const teams: MailroomTeam[] = [{ id: "billing", name: "Billing", count: 9, agents: [{ id: "refunds", name: "Refunds" }] }, { id: "support", name: "Support" }];
const mail = (id: string, state: MailroomMail["state"], extra: Partial<MailroomMail> = {}): MailroomMail => ({ id, subject: `Subject ${id}`, from: `Person ${id}`, state, ...extra });
const base: AgentMailroomProps = { teams, now: 0, mail: [mail("a", "routed", { to: "refunds", why: "Money back", body: "Hello there" }), mail("b", "unsure", { guesses: ["support", "billing"], why: "Refund or bug?" }), mail("c", "new")] };
const names = (list: string) => within(screen.getByRole("list", { name: list })).queryAllByRole("listitem").map((l) => l.querySelector(".ds-node__name")!.textContent);
const open = (id: string) => screen.getAllByRole("button").find((b) => b.getAttribute("aria-haspopup") && b.textContent?.startsWith(`Subject ${id}`))!;

/** In steps, as the clock ticks: a render between two of them */
const pass = (ms: number) => { for (let i = 0; i < ms; i += 50) act(() => void vi.advanceTimersByTime(50)); };

describe("who stands where", () => {
  it("finds the team by itself or by its agent, and leaves nothing unseen", () => {
    expect([mail("1", "routed", { to: "support" }), mail("2", "routed", { to: "refunds" }), mail("3", "routed", { to: "gone" }), mail("4", "unsure"), mail("5", "reading")].map((m) => placeOf(m, teams)))
      .toEqual(["team support", "team billing", "you", "you", "inbox"]);
  });
  it("lines up what leaves the inbox, and moves everything else at once", () => {
    const { places, line } = lineUp(new Map([["a", "inbox"], ["b", "you"], ["gone", "inbox"]]), new Map([["a", "team x"], ["b", "team x"], ["new", "team y"]]));
    expect([...places]).toEqual([["a", "inbox"], ["new", "inbox"], ["b", "team x"]].sort((p, q) => ["a", "b", "new"].indexOf(p[0]) - ["a", "b", "new"].indexOf(q[0])));
    expect(line).toEqual(["a", "new"]);
  });
  it("gives back the same places when nothing changed, and holds what is open", () => {
    const places = new Map([["a", "inbox"]]);
    expect(lineUp(places, new Map([["a", "inbox"]])).places).toBe(places);
    expect(lineUp(places, new Map([["a", "you"]]), { held: "a" })).toEqual({ places, line: [] });
  });
  it("lets the oldest through when the line gets too long", () => {
    const wanted = new Map(Array.from({ length: 30 }, (_, i): [string, string] => [`${i}`, "you"]));
    const { places, line } = lineUp(new Map(), wanted, { most: 20 });
    expect(line.length).toBe(20);
    expect([...places].filter(([, p]) => p === "you").map(([id]) => id)).toEqual(Array.from({ length: 10 }, (_, i) => `${i}`));
  });
});

describe("in motion", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("sorts a burst of 20 one after the other, never two at once", () => {
    const { rerender } = render(<AgentMailroom {...base} limit={30} />);
    const burst = Array.from({ length: 20 }, (_, i) => mail(`n${i}`, "routed", { to: "support" }));
    rerender(<AgentMailroom {...base} limit={30} mail={[...base.mail, ...burst]} />);
    // Asked a hundred times, so not by its role. The names at the end are
    const there = () => document.querySelector('[aria-label="Latest for Support"]')?.childElementCount ?? 0;
    expect(there()).toBe(0);
    expect(names("Inbox").length).toBe(21);
    let before = 0;
    const seen: number[] = [];
    // 100: one tick of its clock, so a second card in the same step would be one too many
    for (let i = 0; i < 200 && before < 20; i++) {
      act(() => void vi.advanceTimersByTime(100));
      const now = there();
      expect(now - before).toBeLessThanOrEqual(1);
      if (now > before) seen.push(i * 100);
      before = now;
    }
    expect(before).toBe(20);
    // Each has its time: the light first, then the card
    seen.slice(1).forEach((t, i) => expect(t - seen[i]).toBeGreaterThanOrEqual(300));
    expect(names("Latest for Support")[0]).toBe("Subject n19");
    expect(names("Inbox")).toEqual(["Subject c"]);
  });

  it("doesn't take a mail away while someone reads it", () => {
    const { rerender } = render(<AgentMailroom {...base} />);
    fireEvent.click(open("c"));
    const after = [base.mail[0], base.mail[1], mail("c", "routed", { to: "support" })];
    rerender(<AgentMailroom {...base} mail={after} />);
    pass(3_000);
    expect(names("Inbox")).toEqual(["Subject c"]);
    fireEvent.click(open("c"));
    pass(1_000);
    expect(names("Latest for Support")).toEqual(["Subject c"]);
  });

  it("takes the focus along when a card moves on", () => {
    const { rerender } = render(<AgentMailroom {...base} />);
    open("c").focus();
    rerender(<AgentMailroom {...base} mail={[base.mail[0], base.mail[1], mail("c", "routed", { to: "support" })]} />);
    pass(1_000);
    expect(names("Latest for Support")).toEqual(["Subject c"]);
    expect(document.activeElement).toBe(open("c"));
  });
});

it("sends an unsure one with one click, right away, and goes on to the next", () => {
  const onSend = vi.fn();
  const two = [...base.mail, mail("d", "unsure", { guesses: ["billing"] })];
  const { rerender } = render(<AgentMailroom {...base} mail={two} onSend={onSend} />);
  const button = screen.getByRole("button", { name: "Send “Subject b” to Support" });
  expect(within(button.closest("li")!).getAllByRole("button").map((b) => b.textContent)).toEqual(["Subject b", "Support", "Billing"]);
  button.focus();
  fireEvent.click(button);
  expect(onSend).toHaveBeenCalledExactlyOnceWith("b", "support");
  rerender(<AgentMailroom {...base} mail={two.map((m) => (m.id === "b" ? { ...m, state: "routed", to: "support" } : m))} onSend={onSend} />);
  expect(names("Latest for Support")).toEqual(["Subject b"]);
  expect(document.activeElement).toBe(open("d"));
  // The second half of a double click lands on the next card
  fireEvent.click(screen.getByRole("button", { name: "Send “Subject d” to Billing" }));
  expect(onSend).toHaveBeenCalledTimes(1);
});

it("says why it wasn't sent and keeps the card", async () => {
  render(<AgentMailroom {...base} onSend={() => Promise.reject(new Error("Support is closed."))} />);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Send “Subject b” to Support" })));
  expect(screen.getByRole("alert").textContent).toBe("Support is closed.");
  expect(names("Needs you")).toEqual(["Subject b"]);
});

it("opens a mail with its message, and every team to send it to", () => {
  render(<AgentMailroom {...base} onSend={() => {}} />);
  fireEvent.click(open("a"));
  expect(screen.getByRole("dialog", { name: "Subject a" }).textContent).toMatch(/Person a.*Billing, Refunds.*Money back.*Hello there/);
  fireEvent.click(open("b"));
  const details = screen.getByRole("dialog", { name: "Subject b" });
  expect(within(details).getAllByRole("button").map((b) => b.textContent)).toEqual(["Support", "Billing"]);
});

it("caps the inbox, counts the rest and opens it", () => {
  render(<AgentMailroom {...base} mail={Array.from({ length: 9 }, (_, i) => mail(`${i}`, "new"))} />);
  // The oldest is next to the dispatcher
  expect(names("Inbox")).toEqual(["Subject 2", "Subject 1", "Subject 0"]);
  fireEvent.click(screen.getByRole("button", { name: "6 more" }));
  expect(names("Inbox").length).toBe(9);
});

it("counts what a team had before, and lists all it got", () => {
  render(<AgentMailroom {...base} />);
  expect(screen.getByText("10 sorted, 1 needs you")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Billing.*10 sorted here/ }));
  expect(within(screen.getByRole("dialog", { name: "Billing" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Subject aPerson a"]);
});

it("is one stop for Tab, with arrow keys, and has no buttons without a handler", () => {
  render(<AgentMailroom {...base} />);
  const cards = screen.getAllByRole("button");
  expect(cards.filter((b) => b.tabIndex === 0)).toEqual([open("b")]);
  fireEvent.keyDown(open("b"), { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toMatch(/^Billing/);
  expect(screen.queryByRole("button", { name: /^Send/ })).toBeNull();
});

it("is empty, loads, and doesn't replay what was there when it loaded", () => {
  const { rerender } = render(<AgentMailroom mail={[]} teams={[]} />);
  expect(screen.getByText(/^No mail yet/)).toBeTruthy();
  rerender(<AgentMailroom mail={[]} teams={[]} loading key="b" />);
  expect(screen.queryByText(/No mail yet/)).toBeNull();
  rerender(<AgentMailroom {...base} key="b" />);
  expect(names("Latest for Billing")).toEqual(["Subject a"]);
});
