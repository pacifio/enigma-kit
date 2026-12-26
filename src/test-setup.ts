/* What jsdom lacks and the kernel uses. Component tests start with: // @vitest-environment jsdom */
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// A failed query prints one line instead of the whole page
configure({ getElementError: (message) => Object.assign(new Error((message ?? "").split("\n\n")[0]), { name: "TestingLibraryElementError" }) });

if (typeof window !== "undefined") {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.CSS ??= {} as typeof CSS;
  window.CSS.escape ??= (s: string) => s.replace(/[^\w-]/g, "\\$&");
  Element.prototype.animate ??= (() => ({ cancel() {}, finished: Promise.resolve() })) as unknown as typeof Element.prototype.animate;
  afterEach(cleanup);
}
