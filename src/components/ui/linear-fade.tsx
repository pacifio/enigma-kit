"use client";

import type { CSSProperties } from "react";
import { cx, Style } from "@/kernel";

/*
 * Linear Fade – the color of the ground laid over an edge, so content runs out instead of being cut.
 * It is one box with one gradient. That is the point: nothing is blurred or masked, so the browser only slides the
 * content along under it, however much there is.
 */

export type LinearFadeProps = {
  /** The side where nothing of the content is left */
  edge?: "top" | "bottom" | "start" | "end";
  /** How far it reaches in from that side, in px */
  size?: number;
  /** How much of that is plain color before it starts to run out, in percent. For text that stands on it */
  solid?: number;
  /** What the content stands on */
  color?: string;
  /** Fades in and out, for an edge that has nothing behind it at times */
  shown?: boolean;
  className?: string;
};

export const LinearFade = ({ edge = "top", size = 48, solid = 0, color = "var(--ds-page)", shown = true, className }: LinearFadeProps) => (
  <>
    <Style name="linear-fade">{css}</Style>
    <span
      className={cx("ds-lfade", className)} data-edge={edge} data-shown={shown || undefined} aria-hidden="true"
      style={{ "--lfade-size": `${Math.max(0, size)}px`, "--lfade-color": color, "--lfade-solid": `${Math.min(100, Math.max(0, solid))}%` } as CSSProperties}
    />
  </>
);

const css = `
.ds-lfade { position: absolute; z-index: 1; display: block; pointer-events: none; opacity: 0; background: linear-gradient(var(--lfade-to), var(--lfade-color) var(--lfade-solid), transparent); transition: opacity var(--ds-dur-3) ease; }
.ds-lfade[data-shown] { opacity: 1; }
.ds-lfade[data-edge="top"] { --lfade-to: to bottom; inset: 0 0 auto; height: var(--lfade-size); }
.ds-lfade[data-edge="bottom"] { --lfade-to: to top; inset: auto 0 0; height: var(--lfade-size); }
.ds-lfade[data-edge="start"] { --lfade-to: to right; inset-block: 0; inset-inline-start: 0; width: var(--lfade-size); }
.ds-lfade[data-edge="end"] { --lfade-to: to left; inset-block: 0; inset-inline-end: 0; width: var(--lfade-size); }
.ds-lfade[data-edge="start"]:dir(rtl) { --lfade-to: to left; }
.ds-lfade[data-edge="end"]:dir(rtl) { --lfade-to: to right; }
@media (prefers-contrast: more) { .ds-lfade { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-lfade { transition: none; } }
`;
