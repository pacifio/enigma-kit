"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Announce, Chevron, cx, Fold, keysTaken, Marked, plural, prefersReducedMotion, rankBy, Style, toggled, useControllable, useRoving } from "@/kernel";
import { Kbd } from "./kbd-clean";
import { ScrollFade } from "./scroll-fade";
import { TextField } from "./text-field-clean";

/*
 * Nav Panel – the left side of an app with many places: a search, groups that fold, and hundreds of rows.
 * Two highlights lie under the rows and never belong to one: a faint one flows after the pointer, a firm one after the
 * current place. The edge in front leaves first and the other one follows, so a highlight stretches on its way like a
 * drop. Their two edges are registered lengths, counted from the top of the list; that is why a group folding above
 * moves them along instead of pulling them long. Moving the pointer renders nothing.
 */

export type NavPanelItem = {
  /** Unique in the whole panel */
  id: string;
  label: string;
  /** With an address the row is a link. Without onSelect the browser follows it */
  href?: string;
  /** Also found by the search, but not shown */
  keywords?: string;
  /** Short and quiet at the end of the row: "New", "12" */
  note?: ReactNode;
};
export type NavPanelGroup = { id: string; /** Without one the rows stand on their own and can't be folded: "Overview" at the top */ label?: string; items: NavPanelItem[]; /** 14px, in front of the title */ icon?: ReactNode };

export type NavPanelProps = {
  /** Names the panel: "Components" */
  label: string;
  groups: NavPanelGroup[];
  current?: string | null;
  defaultCurrent?: string | null;
  onSelect?: (id: string) => void;
  /** Above the search: a logo, a workspace */
  header?: ReactNode;
  /** Below the list, always in sight */
  footer?: ReactNode;
  query?: string;
  defaultQuery?: string;
  onQueryChange?: (query: string) => void;
  /** false leaves the search out, for a short list */
  searchable?: boolean;
  placeholder?: string;
  /** This key goes to the search from anywhere on the page. null for none */
  hotkey?: string | null;
  /** Ids of the groups that are folded */
  closed?: string[];
  defaultClosed?: string[];
  onClosedChange?: (closed: string[]) => void;
  className?: string;
};

type Row = NavPanelItem & { group?: string };

/** Px that a title covers at the top, and the fade at the bottom */
const TITLE = 32;
const EDGE = 56;

export function NavPanel({ label, groups, current: currentProp, defaultCurrent = null, onSelect, header, footer, query: queryProp, defaultQuery = "", onQueryChange, searchable = true, placeholder = "Search", hotkey = "/", closed: closedProp, defaultClosed = [], onClosedChange, className }: NavPanelProps) {
  const uid = useId();
  const field = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [current, select] = useControllable<string | null>(currentProp, defaultCurrent, onSelect as (id: string | null) => void);
  const [query, setQuery] = useControllable(queryProp, defaultQuery, onQueryChange);
  const [closed, setClosed] = useControllable(closedProp, defaultClosed, onClosedChange);
  const q = useDeferredValue(query).trim();

  const all = useMemo<Row[]>(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label }))), [groups]);
  const found = useMemo(() => (q ? rankBy(all, q, (i) => ({ label: i.label, more: `${i.keywords ?? ""} ${i.group ?? ""}` })) : null), [all, q]);
  // Rows in the order the arrow keys go through them. What is folded away can't be reached
  const rows = useMemo<NavPanelItem[]>(() => found ?? groups.flatMap((g) => (g.label && closed.includes(g.id) ? [] : g.items)), [found, groups, closed]);
  const places = useMemo(() => new Map(rows.map((r, i) => [r.id, i])), [rows]);
  const keys = useRoving(rows.length);
  const [inside, setInside] = useState(false);
  const here = current === null ? -1 : (places.get(current) ?? -1);
  // Tab lands on the current place. Once inside, on the row somebody moved to
  const stop = inside || here < 0 ? keys.current : here;

  const { hover, mark, follow, leave } = useHighlights(list, here, rows);

  // A new place comes into the middle, also when it was chosen elsewhere – unless it is in plain sight already.
  // After a search the whole list is back, and so is the place in it
  const seen = useRef(false);
  useLayoutEffect(() => {
    const box = view.current;
    const el = box?.querySelector<HTMLElement>(`[data-index="${here}"]`);
    const still = !seen.current || prefersReducedMotion();
    seen.current = true;
    if (!box || !el) return;
    const at = el.offsetTop - box.scrollTop;
    if (at >= TITLE && at + el.offsetHeight <= box.clientHeight - EDGE) return;
    box.scrollTo?.({ top: el.offsetTop - (box.clientHeight - el.offsetHeight) / 2, behavior: still ? "instant" : "smooth" });
  }, [current, !found]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hotkey || !searchable) return;
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.key !== hotkey || e.metaKey || e.ctrlKey || e.altKey || keysTaken(e, root.current)) return;
      e.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [hotkey, searchable]);

  const row = (item: NavPanelItem, group?: string) => {
    const i = places.get(item.id);
    const props = {
      ...(i === undefined ? { tabIndex: -1 } : keys.item(i)),
      ...(i === undefined ? null : { tabIndex: i === stop ? 0 : -1, "data-index": i }),
      className: "ds-nav__row",
      "aria-current": item.id === current ? ("page" as const) : undefined,
      onClick: (e: MouseEvent) => {
        if (item.href && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
        if (item.href && onSelect) e.preventDefault();
        select(item.id);
      },
    };
    const inner = (
      <>
        <span className="ds-nav__name">{q ? <Marked text={item.label} query={q} /> : item.label}</span>
        {(group ?? item.note) && <span className="ds-nav__note">{group ?? item.note}</span>}
      </>
    );
    return <li key={item.id}>{item.href ? <a {...props} href={item.href}>{inner}</a> : <button {...props} type="button">{inner}</button>}</li>;
  };

  const onFieldKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && query) {
      // Only empties the field: a dialog around the panel stays open
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
    } else if (e.key === "ArrowDown" && rows.length) {
      e.preventDefault();
      keys.focus(0);
    } else if (e.key === "Enter" && q && rows.length) list.current?.querySelector<HTMLElement>('[data-index="0"]')?.click();
  };

  return (
    <nav ref={root} className={cx("ds-nav", className)} aria-label={label}>
      <Style name="nav-panel">{css}</Style>
      {(header || searchable) && (
        <div className="ds-nav__head">
          {header}
          {searchable && (
            <TextField
              ref={field} size="sm" type="search" aria-label={`${placeholder} ${label.toLowerCase()}`} aria-controls={`${uid}-list`} placeholder={placeholder} value={query}
              prefix={<HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.5} />} suffix={hotkey && !query ? <Kbd keys={hotkey} aria-hidden="true" /> : undefined}
              clearable onClear={() => setQuery("")} onChange={(e) => setQuery(e.target.value)} onKeyDown={onFieldKey}
            />
          )}
        </div>
      )}
      <ScrollFade className="ds-nav__scroll" edges="end" size={EDGE} color="var(--nav-ground)" bar={false} viewportRef={view} aria-label={`${label}, list`}>
        <div
          ref={list} id={`${uid}-list`} className="ds-nav__list" onPointerOver={follow} onPointerLeave={leave}
          onKeyDown={(e) => { if (e.key === "ArrowUp" && (e.target as HTMLElement).dataset.index === "0") field.current?.focus(); }}
          onFocus={() => setInside(true)} onBlur={(e) => setInside(e.currentTarget.contains(e.relatedTarget))}
        >
          <i ref={hover} className="ds-nav__light" data-kind="hover" aria-hidden="true" />
          <i ref={mark} className="ds-nav__light" data-kind="here" aria-hidden="true" />
          {found ? (
            found.length ? <ul className="ds-nav__found" aria-label={plural(found.length, "result", "results")}>{found.map((r) => row(r, r.group))}</ul> : <p className="ds-nav__none">Nothing found for “{query.trim()}”.</p>
          ) : (
            groups.map((g) => {
              if (!g.label) return <ul key={g.id}>{g.items.map((i) => row(i))}</ul>;
              const open = !closed.includes(g.id);
              return (
                <section key={g.id} aria-labelledby={`${uid}-${g.id}`}>
                  <h3 className="ds-nav__title">
                    <button type="button" aria-expanded={open} aria-controls={`${uid}-${g.id}-c`} onClick={() => setClosed(toggled(closed, g.id))}>
                      {g.icon && <span className="ds-nav__icon" aria-hidden="true">{g.icon}</span>}
                      <span id={`${uid}-${g.id}`} className="ds-nav__name">{g.label}</span>
                      <Chevron open={open} />
                      {!open && g.items.some((i) => i.id === current) && <span className="ds-nav__dot" title="You are in here" />}
                      <span className="ds-nav__count">{g.items.length}</span>
                    </button>
                  </h3>
                  <Fold open={open} id={`${uid}-${g.id}-c`}><ul>{g.items.map((i) => row(i))}</ul></Fold>
                </section>
              );
            })
          )}
        </div>
      </ScrollFade>
      {footer && <div className="ds-nav__foot">{footer}</div>}
      <Announce>{q ? plural(found?.length ?? 0, "result", "results") : ""}</Announce>
    </nav>
  );
}

/** The two lights under the rows. They are moved by hand, so a pointer that runs down the list renders nothing */
function useHighlights(list: { current: HTMLElement | null }, here: number, rows: unknown) {
  const hover = useRef<HTMLElement>(null);
  const mark = useRef<HTMLElement>(null);
  const place = (light: HTMLElement | null, row: HTMLElement | null, glide: boolean) => {
    if (!light) return;
    if (!row) return light.removeAttribute("data-on");
    const [from, to] = [row.offsetTop, row.offsetTop + row.offsetHeight];
    const was = parseFloat(light.style.getPropertyValue("--from")) || 0;
    const moves = glide && light.hasAttribute("data-on");
    light.toggleAttribute("data-still", !moves);
    light.dataset.way = from < was ? "up" : "down";
    light.style.setProperty("--from", `${from}px`);
    light.style.setProperty("--to", `${to}px`);
    // Appears where it is needed: without reading in between, the browser would let it travel there first
    if (!moves) void light.offsetTop;
    light.removeAttribute("data-still");
    light.setAttribute("data-on", "");
  };
  const row = (i: number) => list.current?.querySelector<HTMLElement>(`[data-index="${i}"]`) ?? null;
  const at = useRef({ here, rows });
  useLayoutEffect(() => {
    // Glides when the person goes somewhere, not when the list around the place changed
    place(mark.current, here < 0 ? null : row(here), at.current.rows === rows && at.current.here !== here);
    if (at.current.rows !== rows) hover.current?.removeAttribute("data-on");
    at.current = { here, rows };
  });
  // A group that folds above moves the row without a render
  useEffect(() => {
    if (!list.current) return;
    const ro = new ResizeObserver(() => { if (at.current.here >= 0) place(mark.current, row(at.current.here), false); });
    ro.observe(list.current);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    hover, mark,
    follow: (e: PointerEvent) => { if (e.pointerType !== "touch") place(hover.current, (e.target as HTMLElement).closest<HTMLElement>(".ds-nav__row"), true); },
    leave: () => hover.current?.removeAttribute("data-on"),
  };
}

const css = `
@property --from { syntax: "<length>"; inherits: false; initial-value: 0px; }
@property --to { syntax: "<length>"; inherits: false; initial-value: 0px; }
.ds-nav { --nav-ground: var(--panel-ground, var(--ds-page)); display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; height: 100%; min-height: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--nav-ground); }
.ds-nav__head { flex: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 12px 12px 8px; }
.ds-nav__scroll { flex: 1; }
.ds-nav__list { position: relative; padding: 0 8px 40px; }
.ds-nav__list ul { display: grid; grid-template-columns: minmax(0, 1fr); margin: 0; padding: 4px 0 12px; list-style: none; }

/* The titles stay in sight, and rows run out under them */
.ds-nav__title { position: sticky; top: 0; z-index: 2; margin: 0 -8px; padding: 0 8px; font: 500 12px/16px var(--ds-font); }
/* Solid behind the words, and running out just below them */
.ds-nav__title::before { content: ""; position: absolute; z-index: 1; inset: 0 0 -10px; background: linear-gradient(var(--nav-ground) 68%, transparent); pointer-events: none; }
.ds-nav__title > button { all: unset; position: relative; z-index: 2; display: flex; align-items: center; gap: 6px; box-sizing: border-box; width: 100%; height: ${TITLE}px; padding: 0 8px; border-radius: var(--ds-radius); color: var(--ds-muted); cursor: pointer; transition: color var(--ds-dur-1) ease; -webkit-tap-highlight-color: transparent; }
.ds-nav__title > button > svg { opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-nav__title > button:is(:hover, :focus-visible, [aria-expanded="false"]) > svg { opacity: 1; }
.ds-nav__icon { flex: none; display: grid; place-items: center; width: 14px; height: 14px; }
.ds-nav__count { margin-inline-start: auto; font-weight: 400; font-variant-numeric: tabular-nums; }
.ds-nav__dot { width: 5px; height: 5px; border-radius: 50%; background: var(--ds-ink); }

.ds-nav__row { all: unset; position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%; min-width: 0; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); color: var(--ds-muted); cursor: pointer; transition: color var(--ds-dur-1) ease; -webkit-tap-highlight-color: transparent; }
.ds-nav__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: transform var(--ds-dur-3) var(--ds-ease); }
.ds-nav__row .ds-nav__name { flex: 1; }
.ds-nav__note { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-nav__row[aria-current] { color: var(--ds-ink); }
@media (hover: hover) {
  .ds-nav__row:hover, .ds-nav__title > button:hover { color: var(--ds-ink); }
  .ds-nav__row:hover .ds-nav__name { transform: translateX(2px); }
  .ds-nav__row:hover .ds-nav__name:dir(rtl) { transform: translateX(-2px); }
}
:is(.ds-nav__row, .ds-nav__title > button):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }

/* The edge in front takes half the time of the one behind */
.ds-nav__light { position: absolute; top: var(--from); inset-inline: 8px; height: calc(var(--to) - var(--from)); border-radius: var(--ds-radius); pointer-events: none; opacity: 0; transition: opacity var(--ds-dur-2) ease; }
.ds-nav__light[data-on] { opacity: 1; transition: opacity var(--ds-dur-2) ease, --from var(--ds-dur-4) var(--ds-ease), --to var(--ds-dur-2) var(--ds-ease); }
.ds-nav__light[data-on][data-way="up"] { transition: opacity var(--ds-dur-2) ease, --from var(--ds-dur-2) var(--ds-ease), --to var(--ds-dur-4) var(--ds-ease); }
.ds-nav__light[data-still] { transition: none; }
.ds-nav__light[data-kind="hover"] { background: var(--ds-subtle); }
.ds-nav__light[data-kind="here"] { background: var(--ds-subtle-strong); box-shadow: inset 0 0 0 0.5px var(--ds-border); }

.ds-nav__none { margin: 12px 8px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-nav__foot { flex: none; padding: 8px 12px 12px; }
@media (pointer: coarse) { .ds-nav__row { height: 36px; } }
@media (prefers-reduced-motion: reduce) {
  .ds-nav__light, .ds-nav__light[data-on], .ds-nav__light[data-on][data-way="up"] { transition: opacity var(--ds-dur-2) ease; }
  .ds-nav__name { transition: none; }
  .ds-nav__row:hover .ds-nav__name { transform: none; }
}
`;
