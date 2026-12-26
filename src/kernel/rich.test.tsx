// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { allot, parseInline, parseRich, RichText, useFollow } from "@/kernel";

describe("allot", () => {
  it("always adds up and never hides a part", () => {
    for (const [v, n] of [[[1, 1, 1], 10], [[98, 1, 1], 20], [[5000, 1, 1, 1, 1], 12], [[0, 3, 0, 7], 40], [[0.2, 0.3, 0.5], 7]] as const) {
      const out = allot([...v], n);
      expect(out.reduce((a, b) => a + b, 0)).toBe(n);
      v.forEach((x, i) => expect(out[i] > 0).toBe(x > 0));
    }
  });
  it("stays honest when there is too little room or nothing to show", () => {
    expect(allot([1, 9, 5, 7], 2)).toEqual([0, 1, 0, 1]);
    expect(allot([0, 0], 10)).toEqual([0, 0]);
    expect(allot([NaN, -4, 2], 3)).toEqual([0, 0, 3]);
    expect(allot([], 5)).toEqual([]);
  });
});

describe("parseRich", () => {
  it("reads the parts models use", () => {
    const [h, p, l, c] = parseRich("## Cause\nThe **coupon** is rounded `twice` [1].\n\n1. Fix\n2. Test\n   again\n\n```ts\nconst a = 1;\n```\n");
    expect(h).toMatchObject({ kind: "heading", level: 2 });
    expect(p).toMatchObject({ kind: "p", inline: [{ text: "The " }, { kind: "strong", text: "coupon" }, { text: " is rounded " }, { kind: "code", text: "twice" }, { text: " " }, { kind: "cite", id: "1" }, { text: "." }] });
    expect(l).toMatchObject({ kind: "list", ordered: true, items: [[{ text: "Fix" }], [{ text: "Test again" }]] });
    expect(c).toEqual({ kind: "code", lang: "ts", text: "const a = 1;", open: false });
  });
  it("shows no half markers while text arrives", () => {
    const full = "It is **done now** and `ok` with [the log](https://x.dev/a) [2].\n\n```js\nlet a\n```";
    for (let n = 1; n <= full.length; n++) {
      const text = parseRich(full.slice(0, n), true).flatMap((b) => ("inline" in b ? b.inline : [])).map((x) => (x.kind === "cite" ? "" : x.text)).join("");
      expect(text, full.slice(0, n)).not.toMatch(/\*\*|\]\(|https/);
    }
    expect(parseRich("```py\nprint(1", true)).toEqual([{ kind: "code", lang: "py", text: "print(1", open: true }]);
  });
  it("leaves ordinary text alone", () => {
    for (const s of ["2 * 3 * 4 = 24", "snake_case_name", "a[0] = b", "5 < 6 & 7 > 3"]) expect(parseInline(s)).toEqual([{ kind: "text", text: s }]);
  });
  it("can't be used to run code", () => {
    const { container } = render(<RichText text={'<img src=x onerror=alert(1)> [click](javascript:alert(1)) [ok](https://x.dev) **<b>x</b>**'} />);
    expect(container.querySelectorAll("img, b, script")).toHaveLength(0);
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://x.dev"]);
  });
});

describe("useFollow", () => {
  function List({ count }: { count: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const { following, unseen, jump } = useFollow(ref, count);
    return <><div ref={ref} data-testid="box"><div /></div>{!following && <button type="button" onClick={jump}>{unseen} new</button>}</>;
  }
  it("lets go when the reader scrolls up, counts, and comes back", () => {
    const { rerender } = render(<List count={3} />);
    const box = screen.getByTestId("box");
    Object.defineProperties(box, { scrollHeight: { value: 1000, configurable: true }, clientHeight: { value: 200 } });
    box.scrollTop = 300;
    act(() => void fireEvent.scroll(box));
    rerender(<List count={5} />);
    fireEvent.click(screen.getByRole("button", { name: "2 new" }));
    expect(box.scrollTop).toBe(1000);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
