"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, BubbleChatIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, plural, Style, useAction, useControllable, useGlide, useNow, Marked, rankBy, reveal, useSearch } from "@/kernel";
import { Button } from "./button-clean";
import { Dialog } from "./dialog-clean";
import { Kbd } from "./kbd-clean";
import { Skeleton } from "./skeleton-clean";
import { Spinner } from "./spinner-clean";

/*
 * Command Menu – everything a product can do, from one field.
 * Built for this kit from specs/components/command-menu.md.
 *
 * With nothing typed it is a menu in sections, the commands someone keeps using on top. With text it is one list, best
 * match first. What was hard is holding still: results that come in late go below what is there, and the row someone
 * is on stays where it is, also when the new results don't contain it. A thousand commands open at once, because only
 * the rows near the top are drawn.
 */

export type Command = {
  id: string;
  /** What it does: "Merge pull request", "Go to runs" */
  label: string;
  /** Quiet text after the label. Searched as well */
  hint?: string;
  /** 16px: an icon, a logo, an AgentMark */
  icon?: ReactNode;
  /** The section it stands in while nothing is typed */
  group?: string;
  /** Other words that should find it */
  keywords?: string;
  /** Its shortcut elsewhere in the product, such as ["mod", "B"]. Shown only */
  keys?: readonly string[];
  /** Opens a second page to pick from instead of running. A function is asked once, when the page opens */
  page?: { placeholder?: string; commands: Command[] | (() => Promise<Command[]>) };
};

export type CommandMenuProps = {
  commands: Command[];
  /**
   * Runs one. `path` holds the commands whose pages led to it. Return a promise and the menu waits, then closes; if it
   * rejects, the menu stays open and says why
   */
  onRun?: (command: Command, path: Command[]) => void | Promise<unknown>;
  /** How often and when (epoch ms) each was run, by id. Puts the usual ones on top. Keep it where you keep settings */
  usage?: Record<string, { count: number; last: number }>;
  /** Finds more elsewhere: files, runs, customers. They go below the commands that match */
  onSearch?: (query: string, signal: AbortSignal) => Promise<Command[]>;
  /** Adds a last row that hands the typed text to an agent */
  onAsk?: (text: string) => void | Promise<unknown>;
  /** Default: Ask the agent “…” */
  askLabel?: (text: string) => string;
  loading?: boolean;
  placeholder?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** ⌘ or Ctrl with this letter opens and closes it from anywhere. null for none */
  hotkey?: string | null;
  /** On the page instead of in a dialog, for a start screen */
  inline?: boolean;
  /** Epoch ms, for weighing `usage` */
  now?: number;
  className?: string;
};

type Row = { key: string; section: string; command?: Command; digit?: number };
const ASK = "\u0000ask";
const SUGGESTED = "Suggested";
const STEP = 40;
const WEEK = 7 * 24 * 3_600_000;

export function CommandMenu({ open: openProp, defaultOpen = false, onOpenChange, hotkey = "k", inline = false, className, ...rest }: CommandMenuProps) {
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  // Lives outside the dialog: what ran is said after it has gone
  const [said, setSaid] = useState("");
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const mod = /Mac|iP(hone|ad|od)/.test(navigator.platform) ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod || e.altKey || e.shiftKey || e.defaultPrevented || e.isComposing || e.key.toLowerCase() !== hotkey) return;
      e.preventDefault();
      if (inline) field.current?.focus();
      else setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey, inline, setOpen]);

  const panel = <Panel {...rest} inline={inline} field={field} close={() => setOpen(false)} onRan={(label) => setSaid(`${label}: done`)} />;
  return (
    <>
      <Style name="command-menu">{css}</Style>
      {inline ? <div className={cx("ds-cmdk__card", className)}>{panel}</div> : (
        <Dialog open={open} onOpenChange={setOpen} title="Command menu" width={600} closeButton={false} className={cx("ds-cmdk__dialog", className)}>{panel}</Dialog>
      )}
      <Announce>{said}</Announce>
    </>
  );
}

type PanelProps = Omit<CommandMenuProps, "open" | "defaultOpen" | "onOpenChange" | "hotkey" | "className"> & {
  field: RefObject<HTMLInputElement | null>;
  close: () => void;
  onRan: (label: string) => void;
};
type Page = { command: Command; query: string; at: string | null };

/** Mounted afresh each time the dialog opens, so it always starts at the beginning */
function Panel({ commands, onRun, usage, onSearch, onAsk, askLabel = (t) => `Ask the agent “${t}”`, loading = false, placeholder = "Type a command or search…", inline, now: nowProp, field, close, onRan }: PanelProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const now = useNow(false, 60_000, nowProp);
  const [typed, setTyped] = useState("");
  /** The row someone moved to. null: the first one */
  const [at, setAt] = useState<string | null>(null);
  /** The pages opened so far, each with what was typed before, for the way back */
  const [pages, setPages] = useState<Page[]>([]);
  const [room, setRoom] = useState(STEP);
  const { busy, error, run, clearError } = useAction(root);
  const query = typed.trim();
  const path = pages.map((p) => p.command);
  const page = path.at(-1)?.page;

  const search = useSearch(onSearch);
  const loads = typeof page?.commands === "function" ? page.commands : null;
  const loader = useSearch<Command>(loads ? () => loads() : undefined);
  const pageId = loads ? path.at(-1)!.id : "";
  useLayoutEffect(() => loader.ask(pageId), [pageId]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = page ? (loads ? loader.items ?? [] : page.commands as Command[]) : commands;
  const waiting = page ? loader.pending : loading;
  const fresh = useMemo(
    () => arrange(here, { query, usage: page ? undefined : usage, now, found: page ? undefined : search.items ?? undefined, ask: !!onAsk && !page }),
    [here, query, page, usage, now, search.items, onAsk],
  );
  // Results that arrive while someone is on a row don't move that row
  const before = useRef<{ query: string; rows: Row[] }>({ query, rows: [] });
  const rows = query && before.current.query === query ? holdStill(before.current.rows, fresh, at) : fresh;
  useEffect(() => void (before.current = { query, rows }));

  const moved = at === null ? -1 : rows.findIndex((r) => r.key === at);
  // Nothing is chosen by itself while the only rows are old results or the way out
  const settled = !search.pending || !!(rows[0]?.command && commands.includes(rows[0].command));
  const active = moved >= 0 ? moved : rows.length && settled ? 0 : -1;
  const shown = rows.slice(0, Math.max(room, active + STEP / 2));
  const running = busy ? rows.find((r) => r.key === busy) : undefined;

  const wasOpen = useRef(false);
  useGlide(list, { duration: 160, enabled: wasOpen.current });
  const key = rows[active]?.key;
  useLayoutEffect(() => {
    reveal(list.current, active);
    wasOpen.current = true;
  }, [active, key]);

  function start(next: string, row: string | null = null) {
    setTyped(next);
    setAt(row);
    setRoom(STEP);
    clearError();
  }
  function type(next: string) {
    start(next);
    if (!page) search.ask(next.trim());
  }
  function go(i: number) {
    if (!rows.length) return;
    const next = (i + rows.length) % rows.length;
    setAt(rows[next].key);
    if (next >= room) setRoom(next + STEP);
  }
  function back() {
    const last = pages.at(-1);
    if (!last) return;
    setPages(pages.slice(0, -1));
    // The results found before the page was opened are still there
    start(last.query, last.at);
  }
  function fire(r: Row | undefined) {
    if (!r || busy) return;
    const { command } = r;
    if (command?.page) {
      setPages([...pages, { command, query: typed, at: command.id }]);
      return start("");
    }
    const label = command?.label ?? askLabel(query);
    setAt(r.key);
    run(r.key, () => (command ? onRun?.(command, path) : onAsk?.(query)), {
      done: () => {
        onRan(label);
        close();
        setPages([]);
        start("");
        search.ask("");
      },
      fallback: `“${label}” didn't work. Nothing was changed.`,
    });
  }

  function onKeyDown(e: KeyboardEvent) {
    // Keys that end a Japanese or Chinese composition belong to the keyboard
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const digit = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey ? rows.find((r) => r.digit === Number(e.key)) : undefined;
    if (digit) fire(digit);
    else if (e.key === "ArrowDown") go(active + 1);
    else if (e.key === "ArrowUp") go(active < 0 ? -1 : active - 1);
    else if (e.key === "Enter") fire(rows[active]);
    else if (e.key === "Backspace" && !typed && pages.length) back();
    // Clears first. Closing is the dialog's own Escape otherwise, but it leaves the key to an open list – this one
    else if (e.key === "Escape" && typed) type("");
    else if (e.key === "Escape" && !inline) close();
    // From section to section. On the page itself Tab has to lead out again
    else if (e.key === "Tab" && !inline) {
      const starts = rows.flatMap((r, i) => (i === 0 || rows[i - 1].section !== r.section ? [i] : []));
      const now = starts.findLastIndex((i) => i <= active);
      if (starts.length) go(starts[(now + (e.shiftKey ? -1 : 1) + starts.length) % starts.length]);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const optionId = (r: Row) => `${uid}-${encodeURIComponent(r.key)}`;
  const failed = (page ? loader.error : search.error) ?? null;
  const found = rows.filter((r) => r.command).length;
  // One row with an icon, and the names of all of them line up behind it
  const icons = rows.some((r) => !r.command || r.command.icon);
  return (
    <div ref={root} className="ds-cmdk" onKeyDown={onKeyDown}>
      <div className="ds-cmdk__field">
        {pages.length ? path.map((c, i) => <span key={c.id} className="ds-cmdk__crumb" title={c.label}>{i > 0 && "› "}{c.label}</span>)
          : <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />}
        <input
          ref={field} type="text" role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false} data-autofocus
          aria-label={path.at(-1)?.label ?? "Search commands"} aria-expanded="true" aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={rows[active] ? optionId(rows[active]) : undefined}
          placeholder={page ? page.placeholder ?? "Search…" : placeholder} value={typed} onChange={(e) => type(e.target.value)}
        />
        {(search.pending || (page && waiting) || running) && <Spinner size={14} />}
      </div>

      <div
        ref={list} id={`${uid}-list`} role="listbox" aria-label={path.at(-1)?.label ?? "Commands"} aria-busy={waiting || search.pending || undefined} className="ds-cmdk__list"
        onPointerDown={(e) => e.preventDefault()}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (shown.length < rows.length && el.scrollTop + el.clientHeight > el.scrollHeight - 300) setRoom(shown.length + STEP);
        }}
      >
        {sections(shown).map((s) => (
          <div key={s.name || "–"} role="group" aria-label={s.name || undefined}>
            {s.name && <p className="ds-cmdk__group" aria-hidden="true">{s.name}</p>}
            {s.rows.map(([r, i]) => (
              <div
                key={r.key} id={optionId(r)} role="option" tabIndex={-1} className="ds-cmdk__row" data-index={i} data-at={i === active || undefined}
                aria-selected={i === active} aria-setsize={rows.length} aria-posinset={i + 1} onPointerMove={() => i !== active && setAt(r.key)} onClick={() => fire(r)}
              >
                {i === active && <span className="ds-cmdk__light" data-glide="light" />}
                {icons && <span className="ds-cmdk__icon" aria-hidden="true">{r.command ? r.command.icon : <HugeiconsIcon icon={BubbleChatIcon} size={16} strokeWidth={1.8} />}</span>}
                <span className="ds-cmdk__text" title={r.command?.label}>
                  {r.command ? <Marked text={r.command.label} query={query} /> : <span>{askLabel(query)}</span>}
                  {r.command?.hint && <span className="ds-cmdk__hint">{r.command.hint}</span>}
                </span>
                {r === running ? <span className="ds-cmdk__hint">Working…</span>
                  : r.command?.page ? <HugeiconsIcon className="ds-cmdk__more" icon={ArrowRight01Icon} size={14} strokeWidth={1.8} aria-hidden="true" />
                  : r.digit ? <Kbd aria-hidden="true" keys={["mod", String(r.digit)]} />
                  : r.command?.keys && <Kbd aria-hidden="true" keys={r.command.keys} />}
              </div>
            ))}
          </div>
        ))}
        {waiting && !here.length && !query && [148, 196, 120, 172].map((w) => (
          <div key={w} className="ds-cmdk__row" aria-hidden="true"><Skeleton width={16} height={16} radius={4} /><Skeleton width={w} height={10} line /></div>
        ))}
      </div>
      {!rows.length && !failed && !(waiting && !query) && (
        <p className="ds-cmdk__note">{waiting || search.pending ? "Searching…" : query ? `Nothing found for “${query}”` : page ? "There is nothing to pick from here yet." : "No commands yet. They show up here as soon as there is something to do."}</p>
      )}
      {(failed || error) && (
        <div className="ds-cmdk__note" role="alert">
          <span className="ds-cmdk__failed">{error?.text ?? failed}</span>
          {!error && <Button size="sm" variant="secondary" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={() => (page ? loader.ask(pageId) : search.ask(query))}>Try again</Button>}
        </div>
      )}
      {(rows.length > 0 || !inline || pages.length > 0) && <footer className="ds-cmdk__foot" aria-hidden="true">
        {rows.length > 0 && <span><Kbd keys="enter" /> {rows[active]?.command?.page ? "Open" : "Run"}</span>}
        {!inline && !query && sections(rows).length > 1 && <span><Kbd keys="tab" /> Next section</span>}
        {pages.length > 0 && !typed && <span><Kbd keys="backspace" /> Back</span>}
        {(!!typed || !inline) && <span><Kbd keys="esc" /> {typed ? "Clear" : "Close"}</span>}
      </footer>}
      <Announce>{failed || error ? "" : query && !search.pending ? plural(found, "command") : path.at(-1)?.label ?? ""}</Announce>
    </div>
  );
}

/* ---------- What stands where ---------- */

/** How usual a command is: every use counts, and half as much for each week since the last one */
export const weigh = (use: { count: number; last: number } | undefined, now: number) => (use ? use.count * 0.5 ** (Math.max(0, now - use.last) / WEEK) : 0);

/** The rows from top to bottom. Without text in sections, with text in one list ordered by match, then by use */
export function arrange(commands: Command[], { query = "", usage, now = 0, found = [], ask }: { query?: string; usage?: CommandMenuProps["usage"]; now?: number; found?: Command[]; ask?: boolean }): Row[] {
  const weight = (c: Command) => weigh(usage?.[c.id], now);
  if (query) {
    const own = rankBy(commands, query, (c) => ({ label: c.label, more: `${c.hint ?? ""} ${c.group ?? ""} ${c.keywords ?? ""}` }), (a, b) => weight(b) - weight(a));
    const has = new Set(own.map((c) => c.id));
    const rows: Row[] = [...own, ...found.filter((c) => !has.has(c.id))].map((command) => ({ key: command.id, section: "", command }));
    return ask ? [...rows, { key: ASK, section: "" }] : rows;
  }
  const usual = commands.filter((c) => weight(c) > 0.05).sort((a, b) => weight(b) - weight(a)).slice(0, 5);
  const groups = new Map<string, Row[]>();
  for (const command of commands) {
    // Each command stands in one place
    if (usual.includes(command)) continue;
    const section = command.group ?? "";
    if (!groups.has(section)) groups.set(section, []);
    groups.get(section)!.push({ key: command.id, section, command });
  }
  return [...usual.map((command, i) => ({ key: command.id, section: SUGGESTED, command, digit: i + 1 })), ...[...groups.values()].flat()];
}

/** The same rows with the one someone is on back at the index it had, even if it is no longer among them */
export function holdStill<T extends { key: string }>(before: T[], after: T[], key: string | null): T[] {
  const i = key === null ? -1 : before.findIndex((r) => r.key === key);
  if (i < 0 || after[i]?.key === key) return after;
  const rest = after.filter((r) => r.key !== key);
  return [...rest.slice(0, i), after.find((r) => r.key === key) ?? before[i], ...rest.slice(i)];
}

function sections(rows: Row[]) {
  const out: { name: string; rows: [Row, number][] }[] = [];
  rows.forEach((r, i) => {
    if (out.at(-1)?.name !== r.section || !i) out.push({ name: r.section, rows: [] });
    out.at(-1)!.rows.push([r, i]);
  });
  return out;
}

const css = `
/* The dialog without its title bar: the field is the title. It hangs from the top, so it doesn't jump as the list gets shorter */
.ds-cmdk__dialog.ui-dlgc { align-items: flex-start; padding-block-start: min(16vh, 140px); }
.ds-cmdk__dialog .ui-dlgc__head { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
.ds-cmdk__dialog .ui-dlgc__body.ui-dlgc__body { padding: 0; overflow: hidden; background: none; }
.ds-cmdk__dialog .ds-cmdk__list { max-height: min(400px, 60vh); }
.ds-cmdk__card { border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; overflow: hidden; }
.ds-cmdk__card:focus-within { box-shadow: 0 0 0 1px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }

.ds-cmdk { display: flex; flex-direction: column; min-width: 0; container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-cmdk p { margin: 0; }
.ds-cmdk__field { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 0 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-cmdk__field > svg { flex: none; color: var(--ds-muted); }
.ds-cmdk__field > input { flex: 1; min-width: 96px; height: 44px; margin: 0; padding: 0; border: 0; background: none; font: inherit; font-size: 14px; color: inherit; outline: none; }
/* The only thing that can have the focus here, and the caret shows it */
.ds-cmdk__field > input:focus-visible { outline: none; }
/* check-ok: contrast – a real placeholder; the field has a name of its own */
.ds-cmdk__field > input::placeholder { color: var(--ds-placeholder); opacity: 1; }
.ds-cmdk__crumb { flex: 0 1 auto; min-width: 0; height: 24px; box-sizing: border-box; padding: 2px 8px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ds-cmdk__list { position: relative; min-height: 0; max-height: 400px; box-sizing: border-box; padding: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-cmdk__list:empty { display: none; }
.ds-cmdk__group { padding: 8px 12px 4px !important; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-cmdk__row { position: relative; display: flex; align-items: center; gap: 10px; box-sizing: border-box; min-height: 36px; padding: 0 12px; border-radius: calc(var(--ds-radius-lg) - 4px); cursor: pointer; user-select: none; outline: none; }
.ds-cmdk__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cmdk__row > * { position: relative; }
.ds-cmdk__light { position: absolute !important; inset: 0; border-radius: inherit; background: var(--ds-subtle-strong); }
.ds-cmdk__icon { display: grid; place-items: center; flex: none; width: 16px; height: 16px; color: var(--ds-muted); }
.ds-cmdk__row[data-at] .ds-cmdk__icon { color: var(--ds-ink); }
.ds-cmdk__text { flex: 1; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.ds-cmdk__text > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cmdk__hint { flex: 0 1000 auto; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-cmdk__more { flex: none; color: var(--ds-muted); }
.ds-cmdk__note { display: flex; align-items: center; gap: 12px; padding: 12px 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-cmdk__list:not(:empty) + .ds-cmdk__note { border-top: 0.5px solid var(--ds-border); }
.ds-cmdk__failed { flex: 1; min-width: 0; color: var(--ds-danger); }
.ds-cmdk__foot { display: flex; gap: 16px; padding: 8px 16px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-cmdk__foot > span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
@container (max-width: 420px) {
  .ds-cmdk__row .ds-cmdk__hint, .ds-cmdk__row .ui-kbdc { display: none; }
}
/* Not the dialog's sheet from the bottom: there the phone's keyboard would cover it */
@container ui-dlgc (max-width: 520px) {
  .ds-cmdk__dialog.ui-dlgc[open] .ui-dlgc__panel { width: 100%; margin: 0; border-radius: calc(var(--ds-radius-lg) + 4px); }
  .ds-cmdk__dialog.ui-dlgc[open]:not([data-leaving]) .ui-dlgc__panel { animation-name: ui-dlgc-in; }
  .ds-cmdk__dialog.ui-dlgc[data-leaving] .ui-dlgc__panel { animation-name: ui-dlgc-out; }
}
@media (pointer: coarse) {
  .ds-cmdk__field > input { font-size: 16px; }
  .ds-cmdk__row { min-height: 44px; font-size: 15px; }
  .ds-cmdk__foot { display: none; }
}
@media (prefers-reduced-motion: reduce) { .ds-cmdk__dialog .ui-dlgc__panel { animation-duration: 1ms; } }
`;
