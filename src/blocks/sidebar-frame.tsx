"use client"; // check-ok: catalog – shared frame of the five sidebars

import { SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEventHandler, type KeyboardEvent, type KeyboardEventHandler, type MouseEvent, type ReactNode, type Ref } from "react";
import { ChartError, Chevron, cx, DUR, Fold, formatNumber, formatCount, formatPercent, Hidden, plural, Style, useControllable, useDrag, useGlide, useRoving } from "@/kernel";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Kbd } from "@/components/ui/kbd-clean";
import { ScrollArea } from "@/components/ui/scroll-area-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { Tooltip } from "@/components/ui/tooltip-clean";

/*
 * Sidebar Frame – what the five side menus share: head, scrolling middle, foot, and the way it becomes a rail.
 * Built for this kit from docs/engines/shell.md. The one line for all icons and the highlight that glides from row to
 * row are from Beautiful UI's Sidebar Nav (MIT, © Shane Levine, licenses/beautiful-ui-MIT.txt).
 *
 * Every lead (icon, logo, face, ring) is centered 26px from the edge, which is the middle of the 52px rail. So the
 * rail is the same rows with a smaller width: nothing is swapped, nothing moves sideways, and the focus stays where
 * it was. What was hard is everything that is no icon, such as a tree or a chart: `SidebarSwap` folds it away and
 * puts one icon in its place.
 */

export const SIDEBAR_RAIL = 52;
const WIDTH = { usual: 264, least: 220, most: 380 };

type Frame = { rail: boolean; setRail: (rail: boolean) => void; current: string | null; select: (id: string) => void; handled: boolean };
const FrameContext = createContext<Frame>({ rail: false, setRail: () => {}, current: null, select: () => {}, handled: false });
/** Whether the menu is a rail right now, and where the person is. For the parts of a menu */
export const useSidebar = () => useContext(FrameContext);

/** What a click on a place does. A link is left to the browser for a new tab, and when nobody handles it */
export function useGoTo() {
  const { select, handled } = useSidebar();
  return (e: MouseEvent, { id, href, onOpen }: { id?: string; href?: string; onOpen?: () => void }) => {
    if (href && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
    if (href && (onOpen || handled)) e.preventDefault();
    if (onOpen) onOpen();
    else if (id !== undefined) select(id);
  };
}

export type SidebarFrameProps = {
  /** Names the menu: "Nordwind" */
  label: string;
  /** Store it, so that it survives a reload */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** The id of the place the person is in */
  current?: string | null;
  defaultCurrent?: string | null;
  onSelect?: (id: string) => void;
  /** Which list stands in the middle, if there are several. Each keeps its own scroll position */
  view?: string;
  /** Px, 220 to 380. The edge can be dragged when onWidthChange is given */
  width?: number;
  defaultWidth?: number;
  onWidthChange?: (width: number) => void;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

export function SidebarFrame({ label, collapsed, defaultCollapsed = false, onCollapsedChange, current: currentProp, defaultCurrent = null, onSelect, view = "", width: widthProp, defaultWidth = WIDTH.usual, onWidthChange, header, footer, children, error, onRetry, className }: SidebarFrameProps) {
  const root = useRef<HTMLElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [rail, setRail] = useControllable(collapsed, defaultCollapsed, onCollapsedChange);
  const [current, select] = useControllable<string | null>(currentProp, defaultCurrent, onSelect as (id: string | null) => void);
  const [width, setWidth] = useControllable(widthProp, defaultWidth, onWidthChange);
  const handled = !!onSelect;
  const frame = useMemo<Frame>(() => ({ rail, setRail, current, select, handled }), [rail, setRail, current, select, handled]);

  // The highlight glides only when the person goes somewhere, not when rows above it come, go or fold
  const was = useRef({ current, view });
  useGlide(middle, { duration: DUR.fold, enabled: was.current.current !== current && was.current.view === view });
  useEffect(() => void (was.current = { current, view }), [current, view]);

  // Each list comes back where it was left
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = places.current.get(view) ?? 0;
  }, [view]);

  // Closed from outside while the focus was in something the rail doesn't have
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (rail && at && root.current?.contains(at) && at.closest("[inert]")) root.current.querySelector<HTMLElement>("[data-toggle]")?.focus();
  }, [rail]);

  return (
    <FrameContext value={frame}>
      <nav ref={root} className={cx("ds-side", className)} aria-label={label} data-rail={rail || undefined} style={{ "--side-w": `${clamp(width)}px` } as CSSProperties}>
        <Style name="sidebar-frame">{css}</Style>
        {header && <div className="ds-side__head">{header}</div>}
        {/* Its bar lies over the rows. The browser's own would take a third of the rail */}
        <ScrollArea className="ds-side__scroll" fade viewportRef={scroller} aria-label={`${label}, places`} onScroll={(e) => void places.current.set(view, e.currentTarget.scrollTop)}>
          <div ref={middle} className="ds-side__middle">
            {error && <SidebarSwap wide={<ChartError text={error} onRetry={onRetry} />} />}
            {children}
          </div>
        </ScrollArea>
        <div className="ds-side__foot">
          {footer}
          <SidebarItem data-toggle="" icon={<HugeiconsIcon icon={SidebarLeftIcon} size={16} strokeWidth={1.5} />} label={rail ? "Expand menu" : "Collapse menu"} quiet onOpen={() => setRail(!rail)} />
        </div>
        {onWidthChange && !rail && <Edge width={clamp(width)} onChange={setWidth} root={root} />}
      </nav>
    </FrameContext>
  );
}

const clamp = (w: number) => Math.round(Math.min(WIDTH.most, Math.max(WIDTH.least, Number.isFinite(w) ? w : WIDTH.usual)));

/** The edge a person drags. Arrow keys do the same in steps of 8 */
function Edge({ width, onChange, root }: { width: number; onChange: (w: number) => void; root: { current: HTMLElement | null } }) {
  const from = useRef(width);
  const way = () => (root.current && getComputedStyle(root.current).direction === "rtl" ? -1 : 1);
  const { dragging, handle } = useDrag({ onStart: () => { from.current = width; }, onMove: (s) => onChange(clamp(from.current + s.dx * way())), onEnd: (_, cancelled) => { if (cancelled) onChange(from.current); } });
  function onKeyDown(e: KeyboardEvent) {
    const to = { ArrowRight: width + 8 * way(), ArrowLeft: width - 8 * way(), Home: WIDTH.least, End: WIDTH.most, Enter: WIDTH.usual }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(clamp(to));
  }
  return <div className="ds-side__edge" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Width of the menu" aria-valuemin={WIDTH.least} aria-valuemax={WIDTH.most} aria-valuenow={width} data-dragging={dragging || undefined} {...handle} onKeyDown={onKeyDown} onDoubleClick={() => onChange(WIDTH.usual)} />;
}

/* ---------- A row ---------- */

export type SidebarItemProps = {
  /** Left out for things that are no place, such as Search */
  id?: string;
  label: string;
  /** 16px, or up to 24px: an avatar, a mark, a ring */
  icon?: ReactNode;
  /** A quiet second line */
  note?: ReactNode;
  /** Shown up to 99. Zero shows nothing, but keeps the room for it */
  count?: number;
  /** What is counted: "unread". It is part of the row's name */
  counts?: string;
  /** quiet: how many there are. unread: something new. needs: it waits for a person */
  tone?: "quiet" | "unread" | "needs";
  /** Something runs there now, and how much if you know: a live dot */
  live?: number | boolean;
  /** Short text at the end: "4m", "v2.4" */
  aside?: ReactNode;
  /** "mod+K" */
  shortcut?: string | string[];
  /** A dot on the icon, only in the rail, for what the row says in words otherwise */
  dot?: "live" | "needs" | "failed" | "unread";
  /** The tooltip in the rail. The label and its count, if left out */
  tip?: string;
  /** With an address the row is a link. Without onSelect or onOpen the browser follows it */
  href?: string;
  /** Instead of the menu's onSelect */
  onOpen?: () => void;
  current?: boolean;
  /** Opens something under it: shows a chevron */
  expanded?: boolean;
  controls?: string;
  /** A control beside the row, such as a switch. Give it these props, then arrow keys work from it too */
  end?: (keys: SidebarKeys) => ReactNode;
  /** Muted: an action rather than a place, or something that is switched off */
  quiet?: boolean;
  "data-toggle"?: string;
};
export type SidebarKeys = { tabIndex?: number; onKeyDown?: KeyboardEventHandler; onFocus?: FocusEventHandler };

export function SidebarItem({ id, label, icon, note, count, counts = "", tone = "quiet", live, aside, shortcut, dot, tip, href, onOpen, current: here, expanded, controls, end, quiet, keys, rowRef, "data-toggle": toggle }: SidebarItemProps & { keys?: SidebarKeys; rowRef?: Ref<HTMLElement> }) {
  const { rail, current: place } = useSidebar();
  const go = useGoTo();
  const current = here ?? (id !== undefined && id === place);
  const n = count && count > 0 ? Math.floor(count) : 0;
  const counted = n ? `${formatNumber(n)}${counts && ` ${counts}`}` : "";
  const running = live ? `${typeof live === "number" ? `${live} ` : ""}running now` : "";
  const onClick = (e: MouseEvent) => go(e, { id, href, onOpen });
  const mark = dot ?? (n && tone !== "quiet" ? tone : live ? "live" : undefined);
  const inside = (
    <>
      <span className="ds-side__lead" aria-hidden="true">{icon}{mark && <i data-dot={mark} />}</span>
      <span className="ds-side__text">
        <span className="ds-side__label" title={rail ? undefined : label}>{label}{(counted || running) && <Hidden> {[counted, running].filter(Boolean).join(", ")}</Hidden>}</span>
        {note && <span className="ds-side__note">{note}</span>}
      </span>
      {(live || aside || shortcut || count !== undefined || expanded !== undefined) && (
        <span className="ds-side__tail">
          {live && <span className="ds-side__live" title={running} aria-hidden="true" />}
          {aside && <span className="ds-side__aside">{aside}</span>}
          {shortcut && <Kbd keys={shortcut} aria-hidden="true" />}
          {count !== undefined && <span className="ds-side__count" aria-hidden="true">{n > 0 && (tone === "quiet" ? (n > 99 ? "99+" : n) : <Badge count={n} tone={tone === "needs" ? "warning" : "neutral"} />)}</span>}
          {expanded !== undefined && <span className="ds-side__aside"><Chevron open={expanded} /></span>}
        </span>
      )}
    </>
  );
  const props = { ...keys, ref: rowRef as Ref<never>, className: "ds-side__go", "aria-current": current ? ("page" as const) : undefined, "aria-expanded": expanded, "aria-controls": controls, "data-toggle": toggle };
  return (
    <div className="ds-side__row" data-here={current || undefined} data-tall={note ? "" : undefined} data-quiet={quiet || undefined} data-bare={icon ? undefined : ""}>
      {current && <span className="ds-side__light" data-glide="here" />}
      <Tooltip content={tip ?? [label, counted, running].filter(Boolean).join(", ")} side="right" delay={200} offset={10} disabled={!rail}>
        {href ? <a {...props} href={href} onClick={onClick}>{inside}</a> : onOpen || id !== undefined ? <button {...props} type="button" onClick={onClick}>{inside}</button> : <div {...props}>{inside}</div>}
      </Tooltip>
      {end && <span className="ds-side__end" inert={rail}>{end({ tabIndex: keys?.tabIndex, onKeyDown: keys?.onKeyDown, onFocus: keys?.onFocus })}</span>}
    </div>
  );
}

/* ---------- Many rows ---------- */

export type SidebarEntry = Omit<SidebarItemProps, "id" | "current" | "data-toggle" | "expanded" | "controls"> & {
  /** Unique in the whole menu */
  id: string;
  /** It failed or needs a person: a long list never folds it away */
  pressing?: boolean;
};

export type SidebarItemsProps = {
  items: SidebarEntry[];
  /** Names the list where no section title does */
  label?: string;
  /** Rows before "12 more". Whoever is pressing, and the current place, stay in sight */
  max?: number;
  /** What will be here, and what makes it appear */
  empty?: ReactNode;
  loading?: boolean;
  /** Height of the placeholders: with a second line or without */
  tall?: boolean;
};

/** What a long list shows before it is opened. The order stays as given */
export function shownEntries(items: SidebarEntry[], max: number, current: string | null): SidebarEntry[] {
  // One more than fits is shown: a button that hides a single row saves nothing
  return items.length <= max + 1 ? items : items.filter((e, i) => i < max || e.pressing || e.id === current);
}

/** Rows as one tab stop: arrow keys, Home and End inside, and Tab goes on to the next part */
export function SidebarItems({ items, label, max = Infinity, empty, loading, tall }: SidebarItemsProps) {
  const { current } = useSidebar();
  const [all, setAll] = useState(false);
  const [inside, setInside] = useState(false);
  const goTo = useRef<number | null>(null);
  const shown = all ? items : shownEntries(items, max, current);
  const keys = useRoving(shown.length);
  const here = shown.findIndex((e) => e.id === current);
  // Coming back, Tab lands on the current place. Inside, on the row somebody moved to
  const stop = inside || here < 0 ? keys.current : here;
  useLayoutEffect(() => {
    if (goTo.current !== null) keys.focus(goTo.current);
    goTo.current = null;
  });
  if (loading && !items.length) {
    return <Loading className="ds-side__ghosts" label={`Loading ${(label ?? "the list").toLowerCase()}`}>{[62, 84, 48].map((w) => <div key={w} className="ds-side__ghost" data-tall={tall ? "" : undefined}><Skeleton width={16} height={16} radius={4} /><span><Skeleton line="20px" height={10} width={`${w}%`} />{tall && <Skeleton line="16px" height={8} width="40%" />}</span></div>)}</Loading>;
  }
  if (!items.length) return empty ? <SidebarSwap wide={<p className="ds-side__empty">{empty}</p>} /> : null;
  return (
    <>
      <ul className="ds-side__list" aria-label={label} onFocus={() => setInside(true)} onBlur={(e) => setInside(e.currentTarget.contains(e.relatedTarget))}>
        {shown.map(({ pressing: _, ...entry }, i) => {
          const { ref, ...roving } = keys.item(i);
          return <li key={entry.id}><SidebarItem {...entry} rowRef={ref} keys={{ ...roving, tabIndex: i === stop ? 0 : -1 }} /></li>;
        })}
      </ul>
      {items.length > shown.length && (
        <SidebarSwap wide={<Button size="sm" variant="ghost" className="ds-side__more" onClick={() => { goTo.current = items.findIndex((e) => !shown.includes(e)); setAll(true); }}>{plural(items.length - shown.length, "more", "more")}</Button>} />
      )}
    </>
  );
}

/* ---------- Sections ---------- */

export type SidebarSectionProps = {
  title: string;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Said next to the title while it is folded: "2 failed" */
  hidden?: string;
  /** A small button beside the title */
  action?: { label: string; icon: ReactNode; onClick: () => void };
};

/** A titled part that folds. In the rail its title becomes a hairline of the same height, so no icon moves up or down either */
export function SidebarSection({ title, children, open: openProp, defaultOpen = true, onOpenChange, hidden, action }: SidebarSectionProps) {
  const uid = useId();
  const { rail } = useSidebar();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  return (
    <div className="ds-side__section" role="group" aria-labelledby={`${uid}-t`}>
      <div className="ds-side__title" inert={rail}>
        <button type="button" aria-expanded={open} aria-controls={`${uid}-c`} onClick={() => setOpen(!open)}>
          <span id={`${uid}-t`} title={title}>{title}</span>
          <Chevron open={open} />
          {!open && hidden && <span className="ds-side__hidden">{hidden}</span>}
        </button>
        {action && <IconButton size="sm" icon={action.icon} label={action.label} onClick={action.onClick} />}
      </div>
      <Fold open={open} id={`${uid}-c`}>{children}</Fold>
    </div>
  );
}

/** For what is no row with an icon: a tree, a chart. The rail shows `rail` in its place, or nothing */
export function SidebarSwap({ wide, rail: small }: { wide: ReactNode; rail?: ReactNode }) {
  const { rail } = useSidebar();
  return (
    <>
      <Fold open={!rail}><div className="ds-side__wide">{wide}</div></Fold>
      {small && <Fold open={rail}>{small}</Fold>}
    </>
  );
}

/* ---------- Rows two or more menus have ---------- */

/** The one main button of a menu. Its icon stands on the line of all icons */
export function SidebarAction({ label, icon, busy, onClick }: { label: string; icon: ReactNode; busy?: boolean; onClick: () => unknown }) {
  const { rail } = useSidebar();
  return <Tooltip content={label} side="right" delay={200} offset={10} disabled={!rail}><Button className="ds-side__action" size="lg" icon={icon} loading={busy} onClick={() => void onClick()}>{label}</Button></Tooltip>;
}

export type SidebarUsageProps = {
  /** "GPU hours", "Task runs" */
  label: string;
  used: number;
  limit: number;
  /** "Resets Jan 1" */
  detail?: string;
  /** Shown from 90% on, when there is a reason for it */
  action?: { label: string; onClick: () => void };
  onOpen?: () => void;
};

const amount = (n: number) => (Math.abs(n) < 100_000 ? formatNumber(n, 1) : formatCount(n));

/** What is left of the month, as a ring the size of an icon and in words */
export function SidebarUsage({ label, used, limit, detail, action, onOpen }: SidebarUsageProps) {
  const known = Number.isFinite(used) && Number.isFinite(limit) && limit > 0;
  const share = known ? Math.max(0, used / limit) : 0;
  const left = limit - used;
  const words = !known ? "Not known yet" : left > 0 ? `${amount(left)} of ${amount(limit)} left` : left < 0 ? `${amount(-left)} over ${amount(limit)}` : `None of ${amount(limit)} left`;
  const tight = share >= 0.9;
  return (
    <SidebarItem
      label={label} note={<>{words}{known && <Hidden>, {formatPercent(share)} used</Hidden>}</>} aside={tight && action ? undefined : detail} tip={`${label}: ${words}${detail ? `. ${detail}` : ""}`} onOpen={onOpen}
      icon={
        <svg className="ds-side__ring" data-tight={share >= 1 ? "over" : tight || undefined} width={20} height={20} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.5}>
          <circle cx="10" cy="10" r="8" opacity={0.2} />
          <circle cx="10" cy="10" r="8" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - Math.min(1, share)} strokeLinecap={share > 0.02 ? "round" : "butt"} transform="rotate(-90 10 10)" opacity={share > 0 ? 1 : 0} />
        </svg>
      }
      end={tight && action ? () => <Button size="sm" variant="secondary" onClick={action.onClick}>{action.label}</Button> : undefined}
    />
  );
}

const css = `
.ds-side { position: relative; flex: none; display: flex; flex-direction: column; box-sizing: border-box; inline-size: var(--side-w); max-inline-size: 100%; height: 100%; min-height: 0; overflow: clip; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-inline-end: 0.5px solid var(--ds-border); transition: inline-size var(--ds-dur-4) var(--ds-ease); }
.ds-side[data-rail] { inline-size: ${SIDEBAR_RAIL}px; }
.ds-side:has(> [data-dragging]) { transition: none; }
.ds-side__head, .ds-side__foot { flex: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; padding: 8px; }
.ds-side__foot { border-top: 0.5px solid var(--ds-border); }
.ds-side__scroll { flex: 1; min-height: 0; }
.ds-side__middle { position: relative; padding: 0 8px 8px; }
.ds-side__head:empty { display: none; }
.ds-side__list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; margin: 0; padding: 0; list-style: none; }

.ds-side__row { position: relative; display: flex; align-items: center; min-width: 0; border-radius: var(--ds-radius); }
@media (hover: hover) { .ds-side__row:not([data-here]):has(> :is(a, button):hover) { background: var(--ds-subtle); } }
.ds-side__light { position: absolute; inset: 0; border-radius: inherit; background: var(--ds-subtle-strong); pointer-events: none; }
.ds-side__go { all: unset; position: relative; flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 32px; padding: 0 10px; border-radius: inherit; overflow: clip; -webkit-tap-highlight-color: transparent; }
:is(a, button).ds-side__go { cursor: pointer; }
.ds-side__row[data-tall] > .ds-side__go { height: 48px; }
.ds-side__go:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* A box of 16px whatever stands in it: the middle of an avatar is the middle of an icon */
.ds-side__lead { position: relative; flex: none; display: grid; grid-template: 16px / 16px; place-items: center; color: var(--ds-muted); }
.ds-side__row[data-here] .ds-side__lead, .ds-side__go:hover .ds-side__lead { color: var(--ds-ink); }
.ds-side__lead > i { position: absolute; top: -4px; inset-inline-end: -4px; width: 6px; height: 6px; border-radius: 50%; background: var(--ds-ink); box-shadow: 0 0 0 2px var(--ds-surface); opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-side__lead > i[data-dot="live"] { background: var(--ds-accent); }
.ds-side__lead > i[data-dot="needs"] { background: var(--ds-orange); }
/* A square, so that failed isn't only another color */
.ds-side__lead > i[data-dot="failed"] { background: var(--ds-red); border-radius: 1px; }
.ds-side[data-rail] .ds-side__lead > i { opacity: 1; }
/* Without an icon the words begin where the icon would */
.ds-side__row[data-bare] .ds-side__lead { display: none; }
.ds-side__text { flex: 1; min-width: 0; display: grid; }
.ds-side__label, .ds-side__note { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-side__label, .ds-side__note { position: relative; }
.ds-side__note { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-side__row[data-quiet] .ds-side__label { color: var(--ds-muted); }
.ds-side__tail { flex: none; display: flex; align-items: center; gap: 10px; min-width: 0; max-width: 50%; }
.ds-side__aside { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-side__aside > svg { display: block; }
/* Two lines: what is at the end belongs to the first one, and the second has the whole width */
.ds-side__row[data-tall] > .ds-side__go { display: grid; grid-template: 20px 16px / 16px minmax(0, 1fr) fit-content(50%); gap: 0; align-content: center; column-gap: 10px; }
.ds-side__row[data-tall] .ds-side__lead { grid-area: 1 / 1 / 3 / 2; align-self: center; }
.ds-side__row[data-tall] .ds-side__text { display: contents; }
.ds-side__row[data-tall] .ds-side__label { grid-area: 1 / 2; }
.ds-side__row[data-tall] .ds-side__note { grid-area: 2 / 2 / 3 / 4; }
.ds-side__row[data-tall] .ds-side__tail { grid-area: 1 / 3; max-width: none; }
.ds-side__row[data-tall] .ds-side__tail:has(> .ds-side__aside > svg) { align-self: center; grid-row: 1 / 3; }
/* Always as wide as "99+", so a count that changes moves nothing */
.ds-side__count { flex: none; display: flex; justify-content: flex-end; min-width: 32px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-side__live { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--ds-accent); animation: ds-side-live 1.6s ease-in-out infinite; }
@keyframes ds-side-live { 50% { opacity: 0.35; } }
.ds-side__end { flex: none; display: flex; align-items: center; padding-inline-end: 10px; }
/* The glyph ends where the counts end, not the button around it */
.ds-side__end > .ui-icbc { margin-inline-end: -5px; }
.ds-side__ring { color: var(--ds-muted); }
.ds-side__ring[data-tight] { color: var(--ds-orange); }
.ds-side__ring[data-tight="over"] { color: var(--ds-red); }
.ds-side__ring circle { transition: stroke-dashoffset var(--ds-dur-4) var(--ds-ease); }

/* The rail: the same rows, only narrower. What isn't the lead fades and is cut off */
.ds-side__go > :not(.ds-side__lead), .ds-side__label, .ds-side__note, .ds-side__end, .ds-side__title > *, .ds-side__title::after { transition: opacity var(--ds-dur-2) ease; }
.ds-side[data-rail] :is(.ds-side__go > :not(.ds-side__lead), .ds-side__label, .ds-side__note, .ds-side__title > *) { opacity: 0; }
.ds-side[data-rail] .ds-side__end { display: none; }
/* Keeps its width while the menu closes over it, or a chart would be squeezed on the way */
.ds-side__wide { box-sizing: border-box; inline-size: calc(var(--side-w) - 17px); }

.ds-side__section { margin-top: 8px; }
.ds-side__title { position: relative; display: flex; align-items: center; gap: 4px; height: 28px; padding-inline-end: 6px; }
.ds-side__title::after { content: ""; position: absolute; inset-inline: 10px; top: 50%; border-top: 0.5px solid var(--ds-border-strong); opacity: 0; }
.ds-side[data-rail] .ds-side__title::after { opacity: 1; }
.ds-side__title > button:first-child { all: unset; flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; box-sizing: border-box; height: 24px; padding: 0 10px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; color: var(--ds-muted); cursor: pointer; }
.ds-side__title > button:first-child:hover { color: var(--ds-ink); }
.ds-side__title > button:first-child:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-side__title > button:first-child > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-side__title > button:first-child > svg { opacity: 0; }
.ds-side__title:is(:hover, :focus-within) > button:first-child > svg, .ds-side__title > button[aria-expanded="false"] > svg { opacity: 1; }
.ds-side__hidden { flex: none; margin-inline-start: auto; }
.ds-side__empty { margin: 0; padding: 4px 10px 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); text-wrap: pretty; }
.ds-side__more.ds-side__more { margin: 2px 0 0 2px; color: var(--ds-muted); font-weight: 400; }
.ds-side__ghosts { display: grid; gap: 1px; }
.ds-side__ghost { display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 32px; padding: 0 10px; overflow: clip; }
.ds-side__ghost[data-tall] { height: 48px; }
.ds-side__ghost > span:last-child { flex: 1; min-width: 0; }

.ds-side__action.ds-side__action { justify-content: flex-start; gap: 10px; width: 100%; margin-block: 4px; padding: 0 10px; overflow: clip; }
.ds-side[data-rail] .ds-side__action > :last-child { opacity: 0; }

.ds-side__edge { position: absolute; z-index: 2; inset-block: 0; inset-inline-end: 0; width: 7px; cursor: col-resize; outline: none; }
.ds-side__edge::after { content: ""; position: absolute; inset-block: 0; inset-inline-end: 0; width: 2px; background: var(--ds-border-strong); opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-side__edge:is(:hover, [data-dragging])::after { opacity: 1; }
.ds-side__edge:focus-visible::after { opacity: 1; background: var(--ds-focus); }
@media (pointer: coarse) { .ds-side__go { height: 40px; } .ds-side__title { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-side, .ds-side__ring circle { transition: none; } .ds-side__live { animation: none; } }
`;
