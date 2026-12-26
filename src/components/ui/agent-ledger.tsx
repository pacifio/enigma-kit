"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AgentMark, Announce, cx, Fold, formatAgo, Hidden, plural, Style, useControllable, useGlide, useNow, useRoving, type Agent } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Ledger – every change an agent made in your systems, each with its undo.
 * Built for this kit from specs/components/agent-ledger.md.
 *
 * The work is in what hangs on what. Undo always takes along everything that builds on a change, says so in its label
 * ("Undo 3"), and lights those rows up while it is pointed at or focused. Two things can't be shown by light alone:
 * what can't be taken back, and what is out of sight. In both cases the first press opens the row and names them, and
 * the second one acts. That also covers touch, where nothing can be pointed at.
 */

export type LedgerEntry = {
  id: string;
  /** What was done, in the past: "Raised the price of the Pro plan" */
  title: string;
  agent: Pick<Agent, "id" | "name" | "color">;
  /** Where: "Billing", "Mail" */
  system?: string;
  /** Epoch ms */
  at: number;
  /** Before and after. Or a sentence in `detail` */
  change?: [before: string, after: string];
  detail?: string;
  /** false for what can't be taken back: a sent email, a payout */
  reversible?: boolean;
  /** Ids of the changes this one builds on */
  dependsOn?: string[];
};

export type AgentLedgerProps = {
  /** All changes, in any order. The newest is shown first */
  entries: LedgerEntry[];
  undone?: string[];
  defaultUndone?: string[];
  onUndoneChange?: (ids: string[]) => void;
  /**
   * Revert these, in this order: what builds on a change comes before the change itself. Return a promise and the row
   * waits for it; if it rejects, nothing counts as undone and the row says why
   */
  onUndo?: (ids: string[]) => void | Promise<unknown>;
  /** Apply these again, in this order: what a change builds on comes first */
  onRedo?: (ids: string[]) => void | Promise<unknown>;
  /** Epoch ms. Without it the ledger keeps its own clock */
  now?: number;
  /** Rows before "Show more" */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

export type LedgerPlan = { ids: string[]; stays: LedgerEntry[] };

/** Everything that goes when `id` is undone, in the order to revert it, and what builds on it but can't be taken back */
export function undoPlan(entries: LedgerEntry[], id: string, undone: readonly string[] = []): LedgerPlan {
  const newest = [...entries].sort((a, b) => b.at - a.at);
  const ids: string[] = [];
  const stays: LedgerEntry[] = [];
  const seen = new Set<string>();
  const visit = (e: LedgerEntry) => {
    if (seen.has(e.id)) return;
    seen.add(e.id);
    // It stays as it is, so what was built on it still stands too
    if (e.reversible === false) return void stays.push(e);
    for (const next of newest) if (next.dependsOn?.includes(e.id)) visit(next);
    if (!undone.includes(e.id)) ids.push(e.id);
  };
  const first = entries.find((e) => e.id === id);
  if (first && first.reversible !== false) visit(first);
  return { ids, stays };
}

/** What has to come back for `id` to stand again, what it builds on first */
export function redoPlan(entries: LedgerEntry[], id: string, undone: readonly string[]): LedgerPlan {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const ids: string[] = [];
  const seen = new Set<string>();
  const visit = (at: string) => {
    if (seen.has(at) || !byId.has(at)) return;
    seen.add(at);
    byId.get(at)!.dependsOn?.forEach(visit);
    if (undone.includes(at)) ids.push(at);
  };
  visit(id);
  return { ids, stays: [] };
}

export function AgentLedger({ entries, undone: undoneProp, defaultUndone = [], onUndoneChange, onUndo, onRedo, now: nowProp, limit = 8, loading, title = "What changed", className }: AgentLedgerProps) {
  const [undone, setUndone] = useControllable(undoneProp, defaultUndone, onUndoneChange);
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [more, setMore] = useState(false);
  const [inside, setInside] = useState(false);
  const locked = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  const last = useRef<string | null>(null);
  if (open) last.current = open;

  const clock = useNow(nowProp === undefined && entries.length > 0, 30_000);
  const now = nowProp ?? clock;

  // The newest goes on top, but not while someone is about to press something: it waits behind a button until they leave
  const order = useRef<string[]>([]);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const sorted = [...entries].sort((a, b) => b.at - a.at).map((e) => e.id);
  order.current = inside && order.current.length ? order.current.filter((id) => byId.has(id)) : sorted;
  const held = entries.length - order.current.length;
  const [, redraw] = useState(0);
  const all = order.current.map((id) => byId.get(id)!);
  const rows = more ? all : all.slice(0, limit);
  const keys = useRoving(rows.length);
  useGlide(list);
  // The button that let the new ones in is gone now
  const toTop = useRef(false);
  useLayoutEffect(() => {
    if (toTop.current) keys.focus(0);
    toTop.current = false;
  });

  const planOf = (id: string) => (undone.includes(id) ? redoPlan(entries, id, undone) : undoPlan(entries, id, undone));
  const lit = pointed ?? asking;
  const plan = lit ? planOf(lit) : null;
  const name = (id: string) => byId.get(id)!.title;

  async function run(id: string) {
    const back = undone.includes(id);
    const call = back ? onRedo : onUndo;
    const { ids } = planOf(id);
    if (!call || !ids.length || locked.current) return;
    locked.current = true;
    setError(null);
    try {
      const result = call(ids);
      if (result instanceof Promise) {
        setBusy(id);
        await result;
      }
      setUndone((was) => (back ? was.filter((x) => !ids.includes(x)) : [...was, ...ids]));
      setAsking(null);
      if (asking === id) setOpen(null);
    } catch (e) {
      setError({ id, text: e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed." });
      setOpen(id);
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function press(id: string) {
    if (asking === id) {
      setAsking(null);
      setOpen(null);
      return;
    }
    const p = planOf(id);
    const outOfSight = p.ids.some((x) => !rows.some((r) => r.id === x));
    if (p.stays.length || outOfSight) {
      setAsking(id);
      setOpen(id);
      setError(null);
    } else run(id);
  }

  const ask = asking ? planOf(asking) : null;
  return (
    <section
      className={cx("ds-ledger", className)} aria-label={title} aria-busy={loading || undefined}
      onPointerEnter={() => setInside(true)} onPointerLeave={(e) => setInside(e.currentTarget.contains(document.activeElement))}
      onFocus={() => setInside(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setInside(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.preventDefault();
        setAsking(null);
        setOpen(null);
        keys.focus(rows.findIndex((r) => r.id === open));
      }}
    >
      <Style name="agent-ledger">{css}</Style>
      <header>
        <h3>{title}</h3>
        {held > 0 && <Button size="sm" variant="ghost" onClick={() => { order.current = sorted; toTop.current = true; redraw((n) => n + 1); }}>{`Show ${plural(held, "new change")}`}</Button>}
      </header>
      <ol ref={list}>
        {loading && !rows.length && [184, 236, 150].map((w) => (
          <li key={w} className="ds-ledger__row" style={{ paddingInlineStart: 12 }}><Skeleton width={16} height={16} radius={4} /><span className="ds-ledger__bones"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.6} height={8} /></span></li>
        ))}
        {rows.map((e, i) => {
          const isOpen = open === e.id;
          const gone = undone.includes(e.id);
          const own = planOf(e.id);
          const stuck = e.reversible === false;
          const call = gone ? onRedo : onUndo;
          const verb = gone ? "Redo" : "Undo";
          const label = own.ids.length > 1 ? `${verb} ${own.ids.length}` : verb;
          const along = plan && lit !== e.id && plan.ids.includes(e.id);
          const stays = plan?.stays.some((s) => s.id === e.id);
          const roving = keys.item(i);
          return (
            <li key={e.id} data-glide={e.id}>
              <div className="ds-ledger__row" data-lit={along || stays || (plan && lit === e.id) || undefined} data-undone={gone || undefined} data-open={isOpen || undefined}>
                <button type="button" className="ds-ledger__main" aria-expanded={isOpen} onClick={() => { setAsking(null); setOpen(isOpen ? null : e.id); }} {...roving}>
                  <AgentMark id={e.agent.id} color={gone ? "var(--ds-placeholder)" : e.agent.color} />
                  <span className="ds-ledger__text">
                    <span className="ds-ledger__title">{e.title}</span>
                    <span className="ds-ledger__sub">{what(e)}</span>
                  </span>
                  {along ? <Badge tone="info">{undone.includes(lit!) ? "Also redone" : "Also undone"}</Badge> : stays ? <Badge tone="warning">Stays</Badge> : gone ? <Badge>Undone</Badge> : null}
                  <time>{formatAgo(e.at, now)}</time>
                </button>
                <span className="ds-ledger__act">
                  {stuck ? <span className="ds-ledger__stuck">Can't undo</span> : call && (
                    <Button
                      size="sm" variant="secondary" loading={busy === e.id} disabled={!!busy && busy !== e.id} aria-label={`${label}: ${e.title}`} aria-expanded={asking === e.id || undefined}
                      tabIndex={i === keys.current ? 0 : -1} onKeyDown={roving.onKeyDown} onClick={() => press(e.id)} onPointerEnter={() => setPointed(e.id)} onPointerLeave={() => setPointed(null)}
                      onFocus={() => { roving.onFocus(); setPointed(e.id); }} onBlur={() => setPointed(null)}
                    >
                      {label}
                    </Button>
                  )}
                </span>
              </div>
              <Fold open={isOpen}>
                {last.current === e.id && (
                  <div className="ds-ledger__more">
                    <Consequences entry={e} gone={gone} plan={own} name={name} builtOn={(e.dependsOn ?? []).filter((d) => byId.has(d))} />
                    {error?.id === e.id && <p className="ds-ledger__error" role="alert">{error.text}</p>}
                    {asking === e.id && (
                      <div>
                        <Button size="sm" loading={busy === e.id} onClick={() => run(e.id)}>{`${verb} ${plural(own.ids.length, "change")}`}</Button>
                        <Button size="sm" variant="secondary" onClick={() => { setAsking(null); setOpen(null); keys.focus(i); }}>Cancel</Button>
                      </div>
                    )}
                  </div>
                )}
              </Fold>
            </li>
          );
        })}
      </ol>
      {loading && !rows.length && <Hidden>Loading the changes</Hidden>}
      {!loading && !rows.length && <p className="ds-ledger__empty">Nothing changed yet. Every change an agent makes in your systems is listed here.</p>}
      {all.length > rows.length && <div className="ds-ledger__rest"><Button size="sm" variant="ghost" onClick={() => setMore(true)}>{`Show ${all.length - rows.length} more`}</Button></div>}
      <Announce>{ask ? `${ask.stays.length ? `${ask.stays.map((s) => s.title).join(", ")} can't be taken back. ` : ""}Confirm to change ${plural(ask.ids.length, "entry", "entries")}` : undone.length ? `${plural(undone.length, "change")} undone` : "Nothing is undone"}</Announce>
    </section>
  );
}

function what(e: LedgerEntry): ReactNode {
  return (
    <>
      {e.system && `${e.system}: `}
      {e.change ? <>{e.change[0]} <span aria-hidden="true">→</span><Hidden>to</Hidden> {e.change[1]}</> : (e.detail ?? e.agent.name)}
    </>
  );
}

/** What undoing or redoing means, by name */
function Consequences({ entry, gone, plan, name, builtOn }: { entry: LedgerEntry; gone: boolean; plan: LedgerPlan; name: (id: string) => string; builtOn: string[] }) {
  const others = plan.ids.filter((id) => id !== entry.id);
  return (
    <>
      {entry.change && entry.detail && <p>{entry.detail}</p>}
      {builtOn.length > 0 && <p>Builds on: {builtOn.map(name).join(", ")}</p>}
      {entry.reversible === false ? <p>This can't be taken back.</p> : (
        <>
          {others.length > 0 && <><p>{gone ? "Redo brings back as well:" : "Undo takes along:"}</p><ul>{others.map((id) => <li key={id}>{name(id)}</li>)}</ul></>}
          {plan.stays.length > 0 && <><p className="ds-ledger__warn">Stays, because it can't be taken back:</p><ul>{plan.stays.map((s) => <li key={s.id}>{s.title}</li>)}</ul></>}
          {!others.length && !plan.stays.length && <p>{gone ? "Nothing else comes back with it." : "Nothing else builds on it."}</p>}
        </>
      )}
    </>
  );
}

const css = `
.ds-ledger { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-ledger header { display: flex; align-items: center; justify-content: space-between; height: 40px; padding: 2px 12px 0 16px; }
.ds-ledger h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-ledger > ol { position: relative; list-style: none; margin: 0; padding: 0 4px 4px; }
.ds-ledger__row { display: flex; align-items: center; gap: 10px; min-height: 48px; padding-inline-end: 12px; border-radius: var(--ds-radius); }
.ds-ledger__row:hover, .ds-ledger__row[data-lit] { background: var(--ds-subtle); }
.ds-ledger__main { all: unset; box-sizing: border-box; flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 48px; padding-inline-start: 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-ledger__main:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ledger__text, .ds-ledger__bones { flex: 1; min-width: 0; display: grid; }
.ds-ledger__title, .ds-ledger__sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ledger__sub, .ds-ledger__stuck { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
/* Open, a long title and its change are whole */
.ds-ledger__row[data-open] .ds-ledger__title, .ds-ledger__row[data-open] .ds-ledger__sub { white-space: normal; overflow-wrap: anywhere; }
.ds-ledger__row[data-open] .ds-ledger__main { padding-block: 6px; }
.ds-ledger__row[data-open] .ds-ledger__title { font-weight: 500; }
.ds-ledger__row[data-undone] .ds-ledger__title { color: var(--ds-muted); text-decoration: line-through; }
.ds-ledger time { flex: none; width: 32px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-ledger__act { flex: none; display: flex; justify-content: flex-end; min-width: 64px; }
.ds-ledger__more { display: grid; gap: 4px; padding: 2px 12px 12px 38px; }
.ds-ledger__more p { margin: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-ledger__more ul { list-style: none; margin: 0 0 4px; padding: 0; overflow-wrap: anywhere; }
.ds-ledger__more .ds-ledger__warn { color: var(--ds-warning); }
.ds-ledger__more .ds-ledger__error { color: var(--ds-danger); }
.ds-ledger__more > div { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 4px; }
.ds-ledger__empty { margin: 0; padding: 20px 24px 32px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-ledger__rest { padding: 0 8px 8px; }
/* Narrow: the state moves in front of the second line, so the title keeps the room */
@container (max-width: 380px) {
  .ds-ledger__main { display: grid; grid-template-columns: 16px 10px auto minmax(0, 1fr) auto; grid-template-rows: minmax(20px, auto) minmax(18px, auto); align-content: center; gap: 0; }
  .ds-ledger__text { display: contents; }
  .ds-ledger__main > :first-child { grid-area: 1 / 1 / 3 / 2; }
  .ds-ledger__title { grid-area: 1 / 3 / 2 / 6; }
  .ds-ledger__sub { grid-area: 2 / 4; line-height: 18px; }
  .ds-ledger__text + :not(time) { grid-area: 2 / 3; align-self: start; margin-inline-end: 6px; }
  .ds-ledger time { grid-area: 2 / 5; align-self: start; width: auto; margin-inline-start: 8px; font-size: 12px; line-height: 18px; }
}
`;
