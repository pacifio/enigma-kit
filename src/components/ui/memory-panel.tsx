"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Announce, cx, Fold, formatAgo, plural, Style, useControllable, useGlide, useNow, useRoving } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";
import { TextArea } from "./text-area-clean";

/*
 * Memory Panel – what the assistant remembers about someone, in groups, each entry to edit, pause or forget.
 * Built for this kit from specs/components/memory-panel.md.
 *
 * Two things must never be mixed up. The switch only stops the use and says that everything is kept. Forgetting is for
 * good, so it takes its time: the entry stays in its place, struck through, with Undo beside it, and onForget is called
 * when that time is over, or when the panel closes before. Until then nothing has happened anywhere else.
 */

export type Memory = {
  id: string;
  text: string;
  category: string;
  /** Where it was learned: "Chat about the checkout" */
  source?: string;
  /** When it was learned. Epoch ms */
  at?: number;
  /** Kept, but not used */
  paused?: boolean;
};

export type MemoryPanelProps = {
  /** In the order they are shown. Groups come in the order they appear, or as `categories` says */
  memories: Memory[];
  categories?: string[];
  /** Whether memory is used at all. The switch is there with a handler, or without `enabled` */
  enabled?: boolean;
  defaultEnabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
  /** "all" or one of the categories */
  category?: string;
  defaultCategory?: string;
  onCategoryChange?: (category: string) => void;
  /** Return a promise and the row waits for it; if it rejects, the row says why. The new text comes back in `memories` */
  onEdit?: (memory: Memory, text: string) => void | Promise<unknown>;
  onPause?: (memory: Memory, paused: boolean) => void | Promise<unknown>;
  /** Called once Undo is over, not on the click. If it rejects, the entry comes back and says why */
  onForget?: (memory: Memory) => void | Promise<unknown>;
  /** How long Undo is offered, in ms */
  undoFor?: number;
  /** Epoch ms, for "3d ago". Without it the panel keeps its own clock */
  now?: number;
  /** Rows per group before "Show more" */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

type Work = "edit" | "pause";

/** Entries by category: the named ones first, the others as they appear, empty ones left out */
export function groupMemories(memories: Memory[], categories: string[] = []): { category: string; items: Memory[] }[] {
  const names = [...new Set([...categories, ...memories.map((m) => m.category)])];
  return names.map((category) => ({ category, items: memories.filter((m) => m.category === category) })).filter((g) => g.items.length);
}

export function MemoryPanel({ memories, categories, enabled: enabledProp, defaultEnabled = true, onEnabledChange, category: categoryProp, defaultCategory = "all", onCategoryChange, onEdit, onPause, onForget, undoFor = 8000, now: nowProp, limit = 5, loading, title = "Memory", className }: MemoryPanelProps) {
  const [enabled, setEnabled] = useControllable(enabledProp, defaultEnabled, onEnabledChange);
  const [wanted, setCategory] = useControllable(categoryProp, defaultCategory, onCategoryChange);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<{ id: string; work: Work } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [whole, setWhole] = useState<string[]>([]);
  const locked = useRef(new Set<string>());
  const root = useRef<HTMLElement>(null);
  const groupsBox = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  if (open) last.current = open;

  const { leaving, gone, forget, undo } = useForgetting(memories, undoFor, onForget, (id, text) => {
    setError({ id, text });
    setOpen(id);
  });
  const kept = memories.filter((m) => !gone.includes(m.id));
  const counted = kept.filter((m) => !leaving.includes(m.id));
  const groups = groupMemories(kept, categories);
  const category = groups.some((g) => g.category === wanted) ? wanted : "all";
  const shown = groups.filter((g) => category === "all" || g.category === category).map((g) => ({ ...g, rows: whole.includes(g.category) ? g.items : g.items.slice(0, limit) }));
  const rows = shown.flatMap((g) => g.rows);
  const keys = useRoving(rows.length);
  useGlide(groupsBox);

  const clock = useNow(nowProp === undefined && kept.length > 0, 30_000);
  const now = nowProp ?? clock;

  /* ---- Focus stays with the entry through all its forms: row, editor, "Forgotten" ---- */
  const wants = useRef<string | null>(null);
  const inside = useRef(false);
  useLayoutEffect(() => {
    if (wants.current) {
      const el = root.current?.querySelector<HTMLElement>(`[data-memory="${CSS.escape(wants.current)}"]`);
      el?.focus();
      if (el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length);
    } else if (inside.current && document.activeElement === document.body) {
      if (rows.length) keys.focus(keys.current);
      else root.current?.querySelector<HTMLElement>("input")?.focus();
    }
    wants.current = null;
  });

  async function act(m: Memory, work: Work, call: () => void | Promise<unknown>) {
    if (locked.current.has(m.id)) return false;
    locked.current.add(m.id);
    setError(null);
    try {
      const result = call();
      if (result instanceof Promise) {
        setBusy({ id: m.id, work });
        await result;
      }
      return true;
    } catch (e) {
      setError({ id: m.id, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed." });
      return false;
    } finally {
      locked.current.delete(m.id);
      setBusy(null);
    }
  }
  async function save(m: Memory) {
    const text = editing!.text.trim();
    if (!text) return setError({ id: m.id, text: "There is nothing left to remember. Write something, or forget it." });
    if (text === m.text || (await act(m, "edit", () => onEdit!(m, text)))) stopEditing(m);
  }
  function stopEditing(m: Memory) {
    wants.current = m.id;
    setEditing(null);
    setError(null);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    wants.current = open;
    setOpen(null);
  }

  const leavingNow = memories.find((m) => m.id === leaving.at(-1));
  const off = `Memory is off. Nothing here is used and nothing is added. ${counted.length ? `${counted.length === 1 ? "Your entry is" : `All ${counted.length} entries are`} kept.` : ""}`.trim();
  return (
    <section ref={root} className={cx("ds-memory", className)} data-off={!enabled || undefined} aria-label={title} aria-busy={loading || undefined} onKeyDown={onKeyDown} onFocus={() => (inside.current = true)} onBlur={() => (inside.current = false)}>
      <Style name="memory-panel">{css}</Style>
      <header>
        <h3>{title}</h3>
        {!loading && (onEnabledChange || enabledProp === undefined) && <Switch size="sm" placement="end" label="Use memory" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
      </header>
      <Fold open={!enabled}><p className="ds-memory__off">{off}</p></Fold>
      {groups.length > 1 && (
        <div className="ds-memory__views">
          <SegmentedControl aria-label="Show" size="sm" value={category} onChange={(v) => { setCategory(v); setOpen(null); setEditing(null); }} options={["all", ...groups.map((g) => g.category)].map((v) => {
            const n = v === "all" ? counted.length : counted.filter((m) => m.category === v).length;
            return { value: v, label: `${v === "all" ? "All" : v}${n ? ` ${n}` : ""}` };
          })} />
        </div>
      )}

      <div ref={groupsBox} className="ds-memory__groups">
        {loading && !kept.length && [212, 164, 240].map((w) => <div key={w} className="ds-memory__row"><span className="ds-memory__bones"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.5} height={8} /></span></div>)}
        {shown.map((g) => (
          <section key={g.category} aria-label={g.category}>
            {category === "all" && <h4 data-glide={`group ${g.category}`}>{g.category}</h4>}
            <ul>
              {g.rows.map((m) => {
                const roving = keys.item(rows.indexOf(m));
                const isOpen = open === m.id;
                const learned = [m.source, m.at !== undefined && ago(m.at, now)].filter(Boolean).join(", ");
                const complaint = error?.id === m.id && <p className="ds-memory__error" role="alert">{error.text}</p>;
                if (leaving.includes(m.id)) {
                  return (
                    <li key={m.id} data-glide={m.id}>
                      <div className="ds-memory__row" data-gone>
                        <span className="ds-memory__text"><span className="ds-memory__title">{m.text}</span><span className="ds-memory__sub">Forgotten</span></span>
                        <Button size="sm" variant="secondary" data-memory={m.id} aria-label={`Undo: forget “${m.text}”`} onClick={() => { wants.current = m.id; undo(m.id); }} {...roving}>Undo</Button>
                      </div>
                    </li>
                  );
                }
                if (editing?.id === m.id) {
                  return (
                    <li key={m.id} data-glide={m.id} className="ds-memory__edit">
                      <TextArea
                        aria-label="What to remember" minRows={2} maxRows={6} data-memory={m.id} value={editing.text} readOnly={busy?.id === m.id} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} ref={roving.ref}
                        onFocus={roving.onFocus} onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(m); }
                          if (e.key === "Escape") { e.preventDefault(); stopEditing(m); }
                        }}
                      />
                      {complaint}
                      <div>
                        <Button size="sm" loading={busy?.id === m.id} onClick={() => save(m)}>Save</Button>
                        <Button size="sm" variant="secondary" disabled={busy?.id === m.id} onClick={() => stopEditing(m)}>Cancel</Button>
                      </div>
                    </li>
                  );
                }
                return (
                  <li key={m.id} data-glide={m.id}>
                    <button type="button" className="ds-memory__row" data-memory={m.id} data-paused={m.paused || undefined} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)} {...roving}>
                      <span className="ds-memory__text"><span className="ds-memory__title">{m.text}</span><span className="ds-memory__sub">{learned || "Origin unknown"}</span></span>
                      {m.paused && <Badge>Paused</Badge>}
                    </button>
                    <Fold open={isOpen}>
                      {last.current === m.id && (
                        <div className="ds-memory__more">
                          {complaint}
                          {(onEdit || onPause || onForget) && (
                            <div>
                              {onEdit && <Button size="sm" variant="secondary" onClick={() => { wants.current = m.id; setError(null); setEditing({ id: m.id, text: m.text }); }}>Edit</Button>}
                              {onPause && <Button size="sm" variant="secondary" loading={busy?.id === m.id} onClick={() => act(m, "pause", () => onPause(m, !m.paused))}>{m.paused ? "Resume" : "Pause"}</Button>}
                              {onForget && <Button size="sm" variant="ghost" onClick={() => { wants.current = m.id; setError(null); setOpen(null); forget(m.id); }}>Forget</Button>}
                            </div>
                          )}
                        </div>
                      )}
                    </Fold>
                  </li>
                );
              })}
            </ul>
            {g.items.length > g.rows.length && <Button size="sm" variant="ghost" className="ds-memory__rest" data-glide={`rest ${g.category}`} aria-label={`Show ${g.items.length - g.rows.length} more: ${g.category}`} onClick={() => { wants.current = g.items[g.rows.length].id; setWhole((w) => [...w, g.category]); }}>{`Show ${g.items.length - g.rows.length} more`}</Button>}
          </section>
        ))}
      </div>
      {!kept.length && !loading && <p className="ds-memory__empty">Nothing is remembered yet. What you tell the assistant about yourself shows up here.</p>}
      <Announce>{leavingNow ? `Forgotten: ${leavingNow.text}. You can undo it for ${Math.round(undoFor / 1000)} seconds` : enabled ? `${plural(counted.length, "entry", "entries")} remembered` : off}</Announce>
    </section>
  );
}

const ago = (at: number, now: number) => (formatAgo(at, now) === "now" ? "just now" : `${formatAgo(at, now)} ago`);

/**
 * kernel? Delete with a way back: an id is `leaving` for a while, and only then is `commit` called. Closing the panel
 * doesn't take the wish back, so what is still leaving is committed then. Counts ticks, not clock time: time that
 * passed in a hidden tab or before the first tick isn't held against anyone.
 */
function useForgetting(memories: Memory[], undoFor: number, commit: ((m: Memory) => void | Promise<unknown>) | undefined, onFail: (id: string, text: string) => void) {
  const [leaving, setLeaving] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const spent = useRef(new Map<string, number>());
  const before = useRef<number | null>(null);
  const latest = useRef({ memories, commit, onFail });
  latest.current = { memories, commit, onFail };
  const tick = useNow(leaving.length > 0, 250);

  const send = (id: string) => {
    if (!spent.current.delete(id)) return;
    const m = latest.current.memories.find((x) => x.id === id);
    if (!m) return;
    const fail = (e: unknown) => {
      setGone((g) => g.filter((x) => x !== id));
      latest.current.onFail(id, `It is still remembered. ${e instanceof Error && e.message ? e.message : "Forgetting it didn't work."}`);
    };
    try {
      const result = latest.current.commit?.(m);
      if (result instanceof Promise) result.catch(fail);
    } catch (e) {
      fail(e);
    }
  };
  useEffect(() => {
    if (!leaving.length) {
      before.current = null;
      return;
    }
    const step = before.current === null ? 0 : Math.min(500, Math.max(0, tick - before.current));
    before.current = tick;
    const over = leaving.filter((id) => {
      const total = (spent.current.get(id) ?? 0) + step;
      spent.current.set(id, total);
      return total >= undoFor;
    });
    if (!over.length) return;
    setGone((g) => [...g, ...over]);
    setLeaving((l) => l.filter((id) => !over.includes(id)));
    over.forEach(send);
  }, [tick, leaving, undoFor]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once the caller has taken an entry out, its id is free again
  useEffect(() => {
    const has = (id: string) => memories.some((m) => m.id === id);
    setGone((g) => (g.every(has) ? g : g.filter(has)));
    setLeaving((l) => (l.every(has) ? l : l.filter(has)));
  }, [memories]);
  useEffect(() => () => [...spent.current.keys()].forEach(send), []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    leaving, gone,
    forget: (id: string) => {
      if (spent.current.has(id)) return;
      spent.current.set(id, 0);
      setLeaving((l) => [...l, id]);
    },
    undo: (id: string) => {
      spent.current.delete(id);
      setLeaving((l) => l.filter((x) => x !== id));
    },
  };
}

const css = `
.ds-memory { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-memory p { margin: 0; }
.ds-memory header { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 40px; padding: 2px 16px 0; }
.ds-memory h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-memory__off { margin: 2px 8px 8px !important; padding: 8px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-memory__views { padding: 2px 12px 10px; overflow-x: auto; scrollbar-width: none; border-bottom: 0.5px solid var(--ds-border); }
.ds-memory__groups { position: relative; padding: 4px; }
.ds-memory__groups h4 { margin: 0; padding: 8px 12px 2px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-memory ul { list-style: none; margin: 0; padding: 0; }
.ds-memory__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-memory button.ds-memory__row { cursor: pointer; }
.ds-memory button.ds-memory__row:hover { background: var(--ds-subtle); }
.ds-memory button.ds-memory__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-memory__text, .ds-memory__bones { flex: 1; min-width: 0; display: grid; }
.ds-memory__title, .ds-memory__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-memory__sub { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
/* Open, the whole text is there */
.ds-memory__row[aria-expanded="true"] { padding-block: 6px; }
.ds-memory__row[aria-expanded="true"] .ds-memory__title { white-space: pre-line; overflow-wrap: anywhere; font-weight: 500; }
.ds-memory__row[data-paused] .ds-memory__title, .ds-memory[data-off] .ds-memory__title { color: var(--ds-muted); }
.ds-memory__row[data-gone] .ds-memory__title { color: var(--ds-muted); text-decoration: line-through; }
.ds-memory__more { display: grid; gap: 8px; padding: 2px 12px 12px; }
.ds-memory__more > div, .ds-memory__edit > div:last-child { display: flex; flex-wrap: wrap; gap: 6px; }
.ds-memory__edit { display: grid; gap: 8px; padding: 8px 12px 12px; }
.ds-memory__error { color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-memory .ds-memory__rest { margin: 2px 4px 4px; }
.ds-memory__empty { padding: 20px 24px 32px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
/* Narrow: the state moves in front of the second line, so the text keeps the room */
@container (max-width: 380px) {
  .ds-memory button.ds-memory__row { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: minmax(20px, auto) 18px; align-content: center; gap: 0; }
  .ds-memory button.ds-memory__row > .ds-memory__text { display: contents; }
  .ds-memory button .ds-memory__title { grid-area: 1 / 1 / 2 / 3; }
  .ds-memory button .ds-memory__sub { grid-area: 2 / 2; line-height: 18px; }
  .ds-memory button .ds-memory__text + * { grid-area: 2 / 1; margin-inline-end: 6px; }
}
`;
