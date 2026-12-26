// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { NodeDetails, treeStep, useNodeBoxes, wirePath, Wires, type Box } from "./index";

const box = (x: number, y: number): Box => ({ x, y, width: 200, height: 60 });

describe("wirePath", () => {
  it("goes from the middle of one side to the middle of the facing one", () => {
    const d = wirePath(box(0, 0), box(300, 100), { axis: "right" });
    expect(d.startsWith("M200 30")).toBe(true);
    expect(d).toMatch(/130H300$|300 130$/);
  });
  it("stops short with a cross when it is broken", () => {
    expect(wirePath(box(0, 0), box(300, 100), { axis: "right", broken: true })).toMatch(/M285 127l6 6m0 -6l-6 6$/);
  });
});

describe("Wires", () => {
  it("leaves out a wire whose card isn't there yet", () => {
    const boxes = new Map([["a", box(0, 0)], ["b", box(0, 100)]]);
    const { container } = render(<Wires boxes={boxes} links={[{ id: "1", from: "a", to: "b" }, { id: "2", from: "a", to: "gone" }]} />);
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(1);
  });
  it("keeps every wire where it is in the page when one changes its color, or it would jump instead of easing", () => {
    const boxes = new Map([["a", box(0, 0)], ["b", box(0, 100)], ["c", box(200, 100)]]);
    const draw = (status: "running" | "done") => <Wires glide boxes={boxes} links={[{ id: "1", from: "a", to: "b", status }, { id: "2", from: "a", to: "c", status: "running" }]} />;
    const { container, rerender } = render(draw("running"));
    const layers = () => [...container.querySelectorAll<SVGElement>("svg")];
    const before = layers();
    rerender(draw("done"));
    expect(layers()).toEqual(before);
    // What runs still lies on top
    expect(Number(layers()[1].style.zIndex)).toBeGreaterThan(Number(layers()[0].style.zIndex));
  });
  it("doesn't ease before the diagram was on the screen, because it still measures until then", async () => {
    const { container } = render(<Wires glide boxes={new Map([["a", box(0, 0)], ["b", box(0, 100)]])} links={[{ id: "1", from: "a", to: "b" }]} />);
    expect(container.querySelector("svg")!.hasAttribute("data-fresh")).toBe(true);
    await waitFor(() => expect(container.querySelector("svg")!.hasAttribute("data-fresh")).toBe(false));
  });
});

describe("NodeDetails", () => {
  it("gives the focus back to the card when a button inside closes it", async () => {
    function Probe() {
      const card = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      return <><button ref={card} onClick={() => setOpen(true)}>Card</button><NodeDetails title="Details" open={open} onClose={() => setOpen(false)} anchor={card}><button onClick={() => setOpen(false)}>Go there</button></NodeDetails></>;
    }
    render(<Probe />);
    const card = screen.getByText("Card");
    card.focus();
    fireEvent.click(card);
    const go = screen.getByText("Go there");
    go.focus();
    fireEvent.click(go);
    await waitFor(() => expect(document.activeElement).toBe(card));
  });
});

describe("treeStep", () => {
  it("walks a tree in reading order", () => {
    const order = [{ id: "a" }, { id: "b", parentId: "a" }, { id: "c" }];
    expect(["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "End"].map((k) => treeStep(k, "b", order))).toEqual(["c", "a", undefined, "a", "c"]);
  });
});

describe("useNodeBoxes", () => {
  it("takes off how far a column inside is scrolled, when asked to", () => {
    const seen: Record<string, number | undefined> = {};
    function Probe({ scrolled }: { scrolled: boolean }) {
      const root = useRef<HTMLDivElement>(null);
      const [boxes] = useNodeBoxes(root, "", { scrolled });
      seen[String(scrolled)] = boxes.get("a")?.y;
      return <div ref={root}><div ref={(el) => { if (el) el.scrollTop = 40; }}><p data-node="a">A</p></div></div>;
    }
    render(<><Probe scrolled={false} /><Probe scrolled /></>);
    expect(seen).toEqual({ false: 0, true: -40 });
  });
});
