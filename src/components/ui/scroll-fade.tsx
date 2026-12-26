"use client";

import { useRef, type CSSProperties, type ReactNode, type Ref, type UIEventHandler } from "react";
import { cx, Style, useScrollEdges } from "@/kernel";
import { LinearFade } from "./linear-fade";
import { ScrollArea } from "./scroll-area-clean";

/*
 * Scroll Fade – a scrolling box whose content runs out at the edges, for as long as there is more behind them.
 * With the color of the ground the fade is painted over the content, and the browser only slides the content along.
 * Without it the content itself is masked, which works on a picture as well but costs a little on every frame.
 * The scrolling, the slim bar and the tab stop are the kit's Scroll Area. Without a bar it is a plain box: nothing then
 * has to be measured while it scrolls.
 */

export type ScrollFadeProps = {
  children: ReactNode;
  orientation?: "vertical" | "horizontal";
  /** Which ends dissolve. "end" for a list whose headings stick to the top */
  edges?: "both" | "start" | "end";
  /** How far an edge reaches in, in px */
  size?: number;
  /** What the content stands on. Leave it out over a picture or a gradient */
  color?: string;
  /** false leaves the scroll bar out */
  bar?: boolean;
  /** The most it grows before it scrolls – or give it a height with className or style */
  maxHeight?: number | string;
  /** Names the box for screen readers, which reach it with Tab while it scrolls */
  "aria-label"?: string;
  /** The element that scrolls */
  viewportRef?: Ref<HTMLDivElement>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
};

export function ScrollFade({ children, orientation = "vertical", edges = "both", size = 48, color, bar = true, maxHeight, "aria-label": label, viewportRef, onScroll, className, style }: ScrollFadeProps) {
  const view = useRef<HTMLDivElement | null>(null);
  const more = useScrollEdges(view, orientation);
  const start = more.start && edges !== "end";
  const end = more.end && edges !== "start";
  const down = orientation === "vertical";
  const setView = (el: HTMLDivElement | null) => {
    view.current = el;
    if (typeof viewportRef === "function") viewportRef(el);
    else if (viewportRef) viewportRef.current = el;
  };
  return (
    <div className={cx("ds-sfade", className)} data-way={orientation} data-mask={!color || undefined} data-start={start || undefined} data-end={end || undefined} style={{ ...style, "--sfade": `${size}px` } as CSSProperties}>
      <Style name="scroll-fade">{css}</Style>
      <div className="ds-sfade__in">
        {bar ? (
          <ScrollArea className="ds-sfade__area" orientation={orientation} maxHeight={maxHeight} viewportRef={setView} onScroll={onScroll} aria-label={label}>{children}</ScrollArea>
        ) : (
          <div className="ds-sfade__area ds-sfade__plain" ref={setView} onScroll={onScroll} tabIndex={more.start || more.end ? 0 : undefined} role={label ? "region" : undefined} aria-label={label} style={maxHeight === undefined ? undefined : { maxHeight }}>{children}</div>
        )}
      </div>
      {color && edges !== "end" && <LinearFade edge={down ? "top" : "start"} size={size} color={color} shown={start} />}
      {color && edges !== "start" && <LinearFade edge={down ? "bottom" : "end"} size={size} color={color} shown={end} />}
    </div>
  );
}

const css = `
/* Registered, so the browser can move them: a gradient by itself doesn't animate */
@property --sfade-a { syntax: "<length>"; inherits: false; initial-value: 0px; }
@property --sfade-b { syntax: "<length>"; inherits: false; initial-value: 0px; }
.ds-sfade { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.ds-sfade__in { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.ds-sfade[data-mask] > .ds-sfade__in { --sfade-to: to bottom; mask-image: linear-gradient(var(--sfade-to), transparent, black var(--sfade-a), black calc(100% - var(--sfade-b)), transparent); transition: --sfade-a var(--ds-dur-3) var(--ds-ease), --sfade-b var(--ds-dur-3) var(--ds-ease); }
.ds-sfade[data-mask][data-way="horizontal"] > .ds-sfade__in { --sfade-to: to right; }
.ds-sfade[data-mask][data-way="horizontal"]:dir(rtl) > .ds-sfade__in { --sfade-to: to left; }
.ds-sfade[data-start] > .ds-sfade__in { --sfade-a: var(--sfade); }
.ds-sfade[data-end] > .ds-sfade__in { --sfade-b: var(--sfade); }
.ds-sfade__area { flex: 1; min-height: 0; }
.ds-sfade__plain { overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: none; }
.ds-sfade[data-way="horizontal"] .ds-sfade__plain { overflow: auto hidden; }
.ds-sfade__plain:focus { outline: none; }
.ds-sfade__plain:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) { .ds-sfade > .ds-sfade__in { transition: none; } }
@media (prefers-contrast: more) { .ds-sfade > .ds-sfade__in { mask-image: none; } }
`;
