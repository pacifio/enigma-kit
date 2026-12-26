import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps the later of two sizes for the same thing, and everything else", () => {
    expect(cn("px-3 text-[13px] gap-1.5 rounded-full text-ink", "px-2.5 text-[12.5px]", undefined, "pl-1.5 text-ink-2")).toBe("gap-1.5 rounded-full text-ink px-2.5 text-[12.5px] pl-1.5 text-ink-2");
    expect(cn("hover:px-3 focus-visible:ring-2", false, "px-3")).toBe("hover:px-3 focus-visible:ring-2 px-3");
  });
});
