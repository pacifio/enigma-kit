import type { CSSProperties, ReactNode } from "react";

/* Layout helpers for demos – not part of the design system */

export const Stack = ({ children, gap = 16, width, style }: { children: ReactNode; gap?: number; width?: number | string; style?: CSSProperties }) => (
  <div style={{ display: "grid", gap, width, maxWidth: "100%", justifyItems: "stretch", ...style }}>{children}</div>
);
export const Row = ({ children, gap = 8, style }: { children: ReactNode; gap?: number; style?: CSSProperties }) => (
  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap, ...style }}>{children}</div>
);
export const Label = ({ children }: { children: ReactNode }) => (
  <p style={{ margin: 0, font: "500 11px/16px var(--ds-font)", color: "var(--ds-muted)" }}>{children}</p>
);
export const Text = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <span style={{ font: "400 13px/20px var(--ds-font)", color: muted ? "var(--ds-muted)" : "var(--ds-ink)" }}>{children}</span>
);
