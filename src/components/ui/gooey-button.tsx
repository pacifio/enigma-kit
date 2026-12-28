"use client";

import { useEffect, useId, useRef, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cx, Style, useControllable, useSize } from "@/kernel";

/*
 * Gooey Button – a round button that lets go of a card, the way a drop leaves the tap.
 * Built for this kit from specs/components/gooey-button.md. The effect is after Skiper UI's Skiper 46 by @gurvinder-singh02
 * (https://skiper-ui.com), which is itself after nextjs.org. No code of theirs is in here.
 *
 * What was hard is that the filter that melts two shapes into one also melts letters. So the shapes lie on a layer of
 * their own, without any content, and the button and the card stand on top of it, sharp. The drop travels first and
 * grows then; on the way back it shrinks first. That order is what makes the neck between the two.
 */

export type GooeyButtonProps = {
  /** What the button is about, for screen readers. It names the card as well */
  label: string;
  /** 16 to 20px, in the middle of the button */
  icon: ReactNode;
  /** What stands on the card */
  children: ReactNode;
  /** Where the card goes. It doesn't flip: choose the side that has room */
  side?: "top" | "bottom";
  /** Which edges line up. Take start or end in a corner of the window */
  align?: "start" | "center" | "end";
  /** Of the card, in px. Never wider than the window */
  width?: number;
  /** Leave it out and the button keeps track itself: a pointer, a tap, Enter and Space open it */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function GooeyButton({ label, icon, children, side = "top", align = "center", width = 200, open: openProp, defaultOpen = false, onOpenChange, className }: GooeyButtonProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const over = useRef(false);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const { height } = useSize(card);
  const change = (next: boolean) => { if (next !== open) setOpen(next); };

  // A tap somewhere else closes it. On a phone the button never had the focus, so blur says nothing there
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    // Dark in both themes, like a tooltip in the light one: what stands on the card reads its tokens from here
    <div
      ref={root} className={cx("ds-goo", className)} data-theme="dark" data-side={side} data-align={align} data-open={open || undefined}
      style={{ "--goo-w": `min(${Math.max(SIZE, width)}px, 100vw - 32px)`, "--goo-h": `${height}px` } as CSSProperties}
      onPointerEnter={(e: PointerEvent) => { if (e.pointerType === "touch") return; over.current = true; change(true); }}
      onPointerLeave={(e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        over.current = false;
        // Somebody who is working in the card with the keyboard keeps it
        if (!card.current?.contains(document.activeElement)) change(false);
      }}
      onBlur={(e: FocusEvent) => { if (!over.current && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) change(false); }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "Escape" || !open) return;
        // Only this closes: a dialog around it stays open
        e.preventDefault();
        e.stopPropagation();
        if (card.current?.contains(document.activeElement)) root.current?.querySelector<HTMLElement>(".ds-goo__button")?.focus();
        change(false);
      }}
    >
      <Style name="gooey-button">{css}</Style>
      <span className="ds-goo__shapes" style={{ filter: `url(#${uid}) var(--goo-shade)` }} aria-hidden="true">
        <span className="ds-goo__drop" />
        <span className="ds-goo__dot" />
      </span>
      <svg className="ds-goo__filter" width="0" height="0" aria-hidden="true">
        {/* Blurred until the two touch, then every half-clear pixel is made solid or nothing */}
        <filter id={uid} colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4.4" result="blur" />
          <feColorMatrix in="blur" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -7" result="goo" />
          <feComposite in="SourceGraphic" in2="goo" operator="over" />
        </filter>
      </svg>
      {/* Under a pointer it is open already, and a click must not take it away */}
      <button type="button" className="ds-goo__button" aria-label={label} aria-expanded={open} aria-controls={`${uid}-card`} onClick={() => change(over.current || !open)}>{icon}</button>
      <div ref={card} id={`${uid}-card`} className="ds-goo__card" role="group" aria-label={label}>{children}</div>
    </div>
  );
}

const SIZE = 40;

const css = `
.ds-goo { --goo-size: ${SIZE}px; --goo-gap: 12px; --goo-pad: 8px; --goo-shade: drop-shadow(0 0 0.5px var(--ds-wire)) drop-shadow(0 0 0.5px var(--ds-wire)); position: relative; display: inline-block; width: var(--goo-size); height: var(--goo-size); font: 400 13px/20px var(--ds-font); color: var(--ds-ink); text-align: start; }

/* ---------- The shapes ---------- */
/* As large as everything that can melt, and some room for the blur. Safari cuts the filter off at this box */
.ds-goo__shapes { position: absolute; width: calc(var(--goo-w) + 2 * var(--goo-pad)); height: calc(var(--goo-h) + var(--goo-gap) + var(--goo-size) + 2 * var(--goo-pad)); pointer-events: none; }
.ds-goo__filter { position: absolute; }
.ds-goo__dot, .ds-goo__drop { position: absolute; box-sizing: border-box; width: var(--goo-size); height: var(--goo-size); border-radius: calc(var(--goo-size) / 2); background: var(--ds-overlay); }
.ds-goo__drop { --goo-y: 0px; transform: translate(var(--goo-x, 0px), var(--goo-y)); transition: transform var(--ds-dur-4) var(--ds-ease) 160ms, width var(--ds-dur-4) var(--ds-ease) 80ms, height var(--ds-dur-4) var(--ds-ease) 80ms, border-radius var(--ds-dur-4) var(--ds-ease) 80ms; }
.ds-goo[data-open] .ds-goo__drop { width: var(--goo-w); height: var(--goo-h); border-radius: var(--ds-radius-lg); transition: transform var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease) 120ms, height var(--ds-dur-5) var(--ds-ease) 120ms, border-radius var(--ds-dur-5) var(--ds-ease) 120ms; }

.ds-goo[data-side="top"] .ds-goo__shapes { bottom: calc(-1 * var(--goo-pad)); }
.ds-goo[data-side="top"] :is(.ds-goo__dot, .ds-goo__drop) { bottom: var(--goo-pad); }
.ds-goo[data-side="top"][data-open] .ds-goo__drop { --goo-y: calc(-1 * (var(--goo-size) + var(--goo-gap))); }
.ds-goo[data-side="bottom"] .ds-goo__shapes { top: calc(-1 * var(--goo-pad)); }
.ds-goo[data-side="bottom"] :is(.ds-goo__dot, .ds-goo__drop) { top: var(--goo-pad); }
.ds-goo[data-side="bottom"][data-open] .ds-goo__drop { --goo-y: calc(var(--goo-size) + var(--goo-gap)); }

.ds-goo[data-align="start"] .ds-goo__shapes { inset-inline-start: calc(-1 * var(--goo-pad)); }
.ds-goo[data-align="start"] :is(.ds-goo__dot, .ds-goo__drop) { inset-inline-start: var(--goo-pad); }
.ds-goo[data-align="end"] .ds-goo__shapes { inset-inline-end: calc(-1 * var(--goo-pad)); }
.ds-goo[data-align="end"] :is(.ds-goo__dot, .ds-goo__drop) { inset-inline-end: var(--goo-pad); }
.ds-goo[data-align="center"] .ds-goo__shapes { left: 50%; transform: translateX(-50%); }
.ds-goo[data-align="center"] :is(.ds-goo__dot, .ds-goo__drop) { --goo-x: -50%; left: 50%; }
.ds-goo[data-align="center"] .ds-goo__dot { transform: translateX(-50%); }

/* ---------- What stands on them ---------- */
/* The text comes when the card is wide enough for it, and is gone before that shrinks */
.ds-goo__button { all: unset; position: absolute; z-index: 2; inset: 0; display: grid; place-items: center; border-radius: 50%; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ds-goo__button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-goo__card { position: absolute; z-index: 1; box-sizing: border-box; width: var(--goo-w); padding: 12px 14px; overflow-wrap: anywhere; opacity: 0; filter: blur(4px); visibility: hidden; transition: opacity var(--ds-dur-1) ease, filter var(--ds-dur-1) ease, visibility 0s var(--ds-dur-1); }
.ds-goo[data-open] .ds-goo__card { opacity: 1; filter: none; visibility: visible; transition: opacity var(--ds-dur-3) ease 240ms, filter var(--ds-dur-3) ease 240ms, visibility 0s; }
/* A bridge over the gap, so the pointer gets across without closing it */
.ds-goo__card::before { content: ""; position: absolute; inset-inline: 0; height: var(--goo-gap); }
.ds-goo[data-side="top"] .ds-goo__card { bottom: calc(100% + var(--goo-gap)); }
.ds-goo[data-side="top"] .ds-goo__card::before { top: 100%; }
.ds-goo[data-side="bottom"] .ds-goo__card { top: calc(100% + var(--goo-gap)); }
.ds-goo[data-side="bottom"] .ds-goo__card::before { bottom: 100%; }
.ds-goo[data-align="start"] .ds-goo__card { inset-inline-start: 0; }
.ds-goo[data-align="end"] .ds-goo__card { inset-inline-end: 0; }
.ds-goo[data-align="center"] .ds-goo__card { left: 50%; transform: translateX(-50%); }

/* Nothing travels or grows: the card is there, or it isn't */
@media (prefers-reduced-motion: reduce) {
  .ds-goo .ds-goo__drop, .ds-goo[data-open] .ds-goo__drop { transition: none; }
  .ds-goo .ds-goo__card, .ds-goo[data-open] .ds-goo__card { filter: none; transition: opacity var(--ds-dur-1) ease; }
}
/* Windows takes the grounds away in its high contrast mode. The card gets a line instead */
@media (forced-colors: active) {
  .ds-goo__shapes { display: none; }
  .ds-goo__button, .ds-goo__card { background: Canvas; border: 1px solid; }
}
`;
