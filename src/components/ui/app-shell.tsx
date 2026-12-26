"use client";

import { SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { cx, DUR, EASE, prefersReducedMotion, Style, useControllable, useSize } from "@/kernel";
import { IconButton } from "./icon-button-clean";
import { LinearFade } from "./linear-fade";

/*
 * App Shell – a panel on the left, and the page as a sheet that lies raised on the same ground.
 * The frame keeps the sheet's rounded top in place while the page scrolls inside it. The bottom is the sheet's own: it
 * runs straight out of the window, and its corners come up only with the end of the page. So nothing has to listen to
 * the scrolling, and the bar's fade is part of the sheet as well. In a narrow box the sheet fills it and the panel
 * becomes a drawer; what stands behind the drawer can't be reached then, and closing it brings the focus back.
 */

export type AppShellProps = {
  /** The panel on the left, such as a NavPanel */
  nav: ReactNode;
  /** Names the panel for the button that opens it in a narrow box: "components" */
  navLabel?: string;
  /** Over the page: a trail on the left, actions on the right */
  bar?: ReactNode;
  children: ReactNode;
  /** Changes with the page. The next one starts at the top and closes the drawer */
  pageKey?: string;
  /** Px */
  navWidth?: number;
  /** Below this width of its own box, in px, the panel is a drawer */
  narrowBelow?: number;
  /** Whether the drawer is open. Means nothing in a wide box */
  navOpen?: boolean;
  defaultNavOpen?: boolean;
  onNavOpenChange?: (open: boolean) => void;
  /** The element that scrolls the page */
  viewportRef?: Ref<HTMLDivElement>;
  className?: string;
};

export function AppShell({ nav, navLabel = "menu", bar, children, pageKey, navWidth = 264, narrowBelow = 760, navOpen, defaultNavOpen = false, onNavOpenChange, viewportRef, className }: AppShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const [wanted, setOpen] = useControllable(navOpen, defaultNavOpen, onNavOpenChange);
  const { width } = useSize(root);
  const narrow = width > 0 && width < narrowBelow;
  const open = narrow && wanted;
  const setView = (el: HTMLDivElement | null) => {
    view.current = el;
    if (typeof viewportRef === "function") viewportRef(el);
    else if (viewportRef) viewportRef.current = el;
  };

  const was = useRef(pageKey);
  useLayoutEffect(() => {
    if (was.current === pageKey) return;
    was.current = pageKey;
    if (view.current) view.current.scrollTop = 0;
    if (wanted) setOpen(false);
    if (prefersReducedMotion()) return;
    const run = page.current?.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: DUR.list, easing: EASE });
    return () => run?.cancel();
  }, [pageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Into the drawer, and back to its button
  const before = useRef(open);
  useLayoutEffect(() => {
    if (before.current === open) return;
    before.current = open;
    if (open) side.current?.focus({ preventScroll: true });
    else root.current?.querySelector<HTMLElement>(".ds-shell__menu button")?.focus({ preventScroll: true });
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    setOpen(false);
  };

  return (
    <div ref={root} className={cx("ds-shell", className)} data-narrow={narrow || undefined} data-open={open || undefined} style={{ "--shell-nav": `${navWidth}px` } as CSSProperties} onKeyDown={onKeyDown}>
      <Style name="app-shell">{css}</Style>
      <div ref={side} className="ds-shell__nav" tabIndex={-1} inert={narrow && !open}>{nav}</div>
      {narrow && <button type="button" className="ds-shell__scrim" tabIndex={-1} aria-label={`Close ${navLabel}`} inert={!open} onClick={() => setOpen(false)} />}
      <div className="ds-shell__main" inert={open}>
        <header className="ds-shell__bar">
          <LinearFade size={60} solid={52} color="var(--ds-sheet)" />
          {narrow && <span className="ds-shell__menu"><IconButton label={`Open ${navLabel}`} icon={<HugeiconsIcon icon={SidebarLeftIcon} size={16} strokeWidth={1.5} />} aria-expanded={open} onClick={() => setOpen(true)} /></span>}
          <div className="ds-shell__tools">{bar}</div>
        </header>
        <div ref={setView} className="ds-shell__view" tabIndex={0}>
          <div className="ds-shell__sheet">
            <main ref={page} className="ds-shell__page">{children}</main>
            <div className="ds-shell__end"><LinearFade edge="bottom" size={56} color="var(--ds-sheet)" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const css = `
.ds-shell { --shell-gap: 4px; --shell-round: 16px; position: relative; display: grid; grid-template-columns: var(--shell-nav) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); height: 100%; min-height: 0; overflow: clip; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-ground); }
.ds-shell__nav { --panel-ground: var(--ds-ground); min-width: 0; min-height: 0; outline: none; }
/* The frame: it holds the top of the sheet and lets the bottom of the window cut it */
.ds-shell__main { position: relative; min-width: 0; min-height: 0; margin: var(--shell-gap) var(--shell-gap) 0 0; border-radius: var(--shell-round) var(--shell-round) 0 0; overflow: clip; }
.ds-shell__main:dir(rtl) { margin: var(--shell-gap) 0 0 var(--shell-gap); }
.ds-shell__main::after { content: ""; position: absolute; z-index: 4; inset: 0 0 auto; box-sizing: border-box; height: var(--shell-round); border: 1px solid var(--ds-sheet-line); border-bottom: 0; border-radius: var(--shell-round) var(--shell-round) 0 0; pointer-events: none; }
.ds-shell__view { position: absolute; inset: 0; overflow: hidden auto; overscroll-behavior: none; scrollbar-width: none; }
.ds-shell__view:focus { outline: none; }
.ds-shell__view:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -4px; border-radius: var(--shell-round) var(--shell-round) 0 0; }
.ds-shell__sheet { box-sizing: border-box; display: flex; flex-direction: column; min-height: calc(100% - var(--shell-gap)); margin-bottom: var(--shell-gap); border: 1px solid var(--ds-sheet-line); border-top: 0; border-radius: 0 0 var(--shell-round) var(--shell-round); background: var(--ds-sheet); }
.ds-shell__bar { position: absolute; z-index: 3; inset: 1px 1px auto; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 8px 0 16px; border-radius: var(--shell-round) var(--shell-round) 0 0; pointer-events: none; }
.ds-shell__bar > .ds-lfade { border-radius: inherit; }
.ds-shell__bar > :not(.ds-lfade) { position: relative; z-index: 2; pointer-events: auto; }
.ds-shell__tools { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
.ds-shell__page { flex: 1; padding-block: 40px 56px; }
/* Sticks to the window and comes to rest at the end of the sheet, on the space below the page */
.ds-shell__end { position: sticky; z-index: 2; bottom: 0; flex: none; height: 0; pointer-events: none; }
.ds-shell__end > .ds-lfade { border-radius: 0 0 var(--shell-round) var(--shell-round); }

.ds-shell[data-narrow] { --shell-gap: 0px; --shell-round: 0px; grid-template-columns: minmax(0, 1fr); }
.ds-shell[data-narrow] > .ds-shell__main::after { display: none; }
.ds-shell[data-narrow] .ds-shell__sheet { border: 0; }
.ds-shell[data-narrow] > .ds-shell__nav { position: absolute; z-index: 5; inset-block: 0; inset-inline-start: 0; width: min(var(--shell-nav), calc(100% - 48px)); transform: translateX(-102%); transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-shell[data-narrow] > .ds-shell__nav:dir(rtl) { transform: translateX(102%); }
.ds-shell[data-open] > .ds-shell__nav { transform: none; box-shadow: var(--ds-shadow-popover); }
.ds-shell__scrim { all: unset; position: absolute; z-index: 4; inset: 0; background: color-mix(in srgb, var(--ds-ground) 72%, transparent); opacity: 0; transition: opacity var(--ds-dur-3) ease; }
.ds-shell[data-open] > .ds-shell__scrim { opacity: 1; }
.ds-shell__scrim:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -4px; }
/* There is no fade then, and the bar has to stand on something */
@media (prefers-contrast: more) { .ds-shell__bar { background: var(--ds-sheet); } }
@media (prefers-reduced-motion: reduce) { .ds-shell[data-narrow] > .ds-shell__nav { transition: none; } }
`;
