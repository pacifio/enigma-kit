// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LinearFade } from "./linear-fade";

const draw = (el: React.ReactElement) => render(el).container.querySelector<HTMLElement>(".ds-lfade")!;

describe("LinearFade", () => {
  it("is one decorative box", () => {
    const { container } = render(<LinearFade edge="bottom" />);
    const all = container.querySelectorAll(".ds-lfade, .ds-lfade *");
    expect(all).toHaveLength(1);
    expect(all[0].getAttribute("aria-hidden")).toBe("true");
    expect(all[0].getAttribute("data-edge")).toBe("bottom");
  });
  it("comes and goes with what is behind the edge", () => {
    expect(draw(<LinearFade />).hasAttribute("data-shown")).toBe(true);
    expect(draw(<LinearFade shown={false} />).hasAttribute("data-shown")).toBe(false);
  });
  it("keeps its size and its solid part in bounds", () => {
    const el = draw(<LinearFade size={-5} solid={140} />);
    expect(el.style.getPropertyValue("--lfade-size")).toBe("0px");
    expect(el.style.getPropertyValue("--lfade-solid")).toBe("100%");
  });
});
