"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { Fragment, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import { AgentMark, Announce, cx, errorText, formatAgo, formatPercent, keysTaken, plural, reveal, StatusGlyph, Style, useControllable, useNow, useRoving, useDeck, type Agent, type Approval, type Risk } from "@/kernel";
import { FileDiff, type FileChange } from "./approval-gates";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { Popover } from "./popover-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";
import { TextField } from "./text-field-clean";

/*
 * Review Center – a queue of what agents want to do, worked through one by one without the mouse.
 * Built for this kit from specs/components/review-center.md. It is a deck without a stack: useDeck from approval-gates
 * says who is in front, a list beside it shows the rest.
 *
 * Speed is the point and the danger. A decision counts at once and is sent behind it, so nobody waits for a server;
 * if it fails, the item is back in the queue with the reason. Undo works on the decision itself, which keeps its item,
 * so it hits the right one after any number of others, and also when the item has left the data long ago.
 */

/** A spot the agent isn't sure about, with its own words on why */
export type Flag = { text: string; note: string; /** Where it looked: "Refund policy, section 4" */ source?: string };
export type ReviewText = string | (string | Flag)[];
export type ReviewItem = Pick<Approval, "id"> & {
  /** What will happen, after "wants to": "refund order 4821" */
  title: string;
  agent: Pick<Agent, "id" | "name" | "color">;
  risk: Risk;
  /** Epoch ms it started to wait */
  at: number;
  /** "Refund", "Migration" – the second line in the queue */
  type?: string;
  /** Why it wants this, in the agent's words */
  reason?: string;
  /** 0 to 1, how sure the agent is */
  confidence?: number;
  /** Labels are unique within an item */
  fields?: { label: string; value: ReviewText }[];
  body?: ReviewText;
  bodyLabel?: string;
  files?: FileChange[];
};
/** Only what the person changed */
export type ReviewEdits = { fields?: Record<string, string>; body?: string; files?: FileChange[] };
export type Reviewed = { item: ReviewItem; decision: "approved" | "denied"; /** One of `reasons` */ reason?: string; edits?: ReviewEdits; /** Epoch ms */ at: number };
export type ReviewFilter = "all" | "high" | "unsure" | "decided";

export type ReviewCenterProps = {
  /** Everything that waits, in any order. What is decided hides by itself, whether you take it out or not */
  items: ReviewItem[];
  /** What was decided here, oldest first */
  reviewed?: Reviewed[];
  defaultReviewed?: Reviewed[];
  onReviewedChange?: (reviewed: Reviewed[]) => void;
  /** Sent behind the scenes. If the promise rejects, the item comes back and the reason is shown */
  onDecide?: (review: Reviewed) => void | Promise<unknown>;
  /** Shows Undo. Put the item back into `items` if you took it out. If it rejects, the decision stands */
  onUndo?: (review: Reviewed) => void | Promise<unknown>;
  filter?: ReviewFilter;
  defaultFilter?: ReviewFilter;
  onFilterChange?: (filter: ReviewFilter) => void;
  /** How long an item may wait, in ms. Past it, its row says so */
  waitLimit?: number;
  /** Below this the agent counts as unsure */
  unsureBelow?: number;
  /** Why something is rejected, up to nine. Picked with their number */
  reasons?: string[];
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const RISKS: Risk[] = ["high", "medium", "low"];
const RISK = { low: { tone: "neutral", label: "Low risk" }, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;

/** The riskiest first, and among equals the one that has waited longest */
export const sortReviews = (items: readonly ReviewItem[]): ReviewItem[] => [...items].sort((a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk) || a.at - b.at || a.id.localeCompare(b.id));
export const plainText = (t: ReviewText) => (typeof t === "string" ? t : t.map((p) => (typeof p === "string" ? p : p.text)).join(""));
const flagsOf = (item: ReviewItem): Flag[] => [...(item.fields ?? []).map((f) => f.value), item.body ?? ""].flatMap((t) => (typeof t === "string" ? [] : t.filter((p): p is Flag => typeof p !== "string")));

/** What a person made of the proposal, or undefined when they left it as it was */
export function reviewEdits(item: ReviewItem, draft: Readonly<Record<string, string>>): ReviewEdits | undefined {
  const fields = Object.fromEntries((item.fields ?? []).flatMap((f) => { const now = draft[`field:${f.label}`]; return now !== undefined && now !== plainText(f.value) ? [[f.label, now]] : []; }));
  const body = item.body !== undefined && draft.body !== undefined && draft.body !== plainText(item.body) ? { body: draft.body } : {};
  const files = item.files?.some((f) => draft[`file:${f.path}`] !== undefined && draft[`file:${f.path}`] !== f.after) ? { files: item.files.map((f) => ({ ...f, after: draft[`file:${f.path}`] ?? f.after })) } : {};
  const edits: ReviewEdits = { ...(Object.keys(fields).length && { fields }), ...body, ...files };
  return Object.keys(edits).length ? edits : undefined;
}

const KEYS: [keys: string, does: string][] = [["A", "Approve"], ["E", "Edit"], ["R", "Reject, then a number for the reason"], ["S", "Skip"], ["J", "Next"], ["K", "Previous"], ["F", "Next spot the agent is unsure about"], ["Z", "Undo"], ["?", "This list"]];
const REASONS = ["Wrong facts", "Wrong tone", "Not allowed", "Other"];

type Mode = { id: string; kind: "edit" | "reject" } | null;

export function ReviewCenter({
  items, reviewed: given, defaultReviewed = [], onReviewedChange, onDecide, onUndo, filter: filterProp, defaultFilter = "all", onFilterChange,
  waitLimit, unsureBelow = 0.7, reasons = REASONS, now: nowProp, loading, title = "Review", className,
}: ReviewCenterProps) {
  const uid = useId();
  const [reviewed, setReviewed] = useControllable(given, defaultReviewed, onReviewedChange);
  const [filter, setFilter] = useControllable(filterProp, defaultFilter, onFilterChange);
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState<Readonly<Record<string, string>>>({});
  const [help, setHelp] = useState(false);
  const [problems, setProblems] = useState<readonly { id: string; title: string; text: string }[]>([]);
  const [said, setSaid] = useState("");
  const now = useNow(items.length + reviewed.length > 0, 30_000, nowProp);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);

  /* ---- The queue ---- */
  const queue = sortReviews(items.filter((i) => !reviewed.some((r) => r.item.id === i.id)));
  const unsure = (i: ReviewItem) => i.confidence !== undefined && i.confidence < unsureBelow;
  const has = (i: ReviewItem) => filter === "high" ? i.risk === "high" : filter === "unsure" ? unsure(i) : true;
  // What arrives while someone points into the list would move the row they aim at, so it waits. The keys don't aim
  const [pointing, setPointing] = useState(false);
  const known = useRef<ReadonlySet<string>>(new Set());
  const news = pointing ? queue.filter((i) => !known.current.has(i.id)) : [];
  if (!pointing) known.current = new Set([...queue, ...reviewed.map((r) => r.item)].map((i) => i.id));
  const open = queue.filter((i) => has(i) && !news.includes(i));
  const deck = useDeck(open.map((i) => i.id));
  const past = [...reviewed].reverse();
  const done = useDeck(past.map((r) => r.item.id));
  const looking = filter === "decided";
  const here = looking ? done : deck;
  const rows = looking ? past.map((r) => r.item) : open;
  const item = rows[here.place];
  const review = looking ? past[done.place] : undefined;
  const upcoming = !looking && open.length > 1 ? open[(deck.place + 1) % open.length] : undefined;
  const keys = useRoving(rows.length);

  const editing = !!item && mode?.kind === "edit" && mode.id === item.id;
  const asking = !!item && mode?.kind === "reject" && mode.id === item.id;

  /* ---- The focus stays with the item: its title, unless someone walks the list ---- */
  const goTo = useRef<"title" | "field" | "edit" | "reason" | null>(null);
  const spots = { field: useRef<HTMLElement>(null), edit: useRef<HTMLButtonElement>(null), reason: useRef<HTMLButtonElement>(null) };
  useLayoutEffect(() => {
    const to = goTo.current;
    goTo.current = null;
    if (to) (to === "title" ? heading : spots[to]).current?.focus({ preventScroll: to === "title" });
  });
  useLayoutEffect(() => reveal(list.current, here.place), [here.front, here.place]);

  /* ---- Deciding ---- */
  const leftOver = (n: number) => (n ? `${n} left` : "Nothing left");
  function send(entry: Reviewed, call: () => unknown, back: (reviewed: Reviewed[]) => Reviewed[], then: string) {
    const fail = (e: unknown) => {
      setReviewed(back);
      setProblems((p) => [...p.filter((x) => x.id !== entry.item.id), { id: entry.item.id, title: entry.item.title, text: `${errorText(e, "That didn't work.")} ${then}` }].slice(-3));
    };
    try {
      Promise.resolve(call()).catch(fail);
    } catch (e) {
      fail(e);
    }
  }
  const isEntry = (a: Reviewed) => (b: Reviewed) => b.item.id === a.item.id && b.at === a.at;
  function decide(decision: "approved" | "denied", time: number, reason?: string) {
    if (!item || looking || deck.tooSoon(time)) return;
    const edits = decision === "approved" && editing ? reviewEdits(item, draft) : undefined;
    const entry: Reviewed = { item, decision, ...(reason && { reason }), ...(edits && { edits }), at: now };
    goTo.current = "title";
    setMode(null);
    setProblems((p) => p.filter((x) => x.id !== item.id));
    setSkipped((s) => s.filter((id) => id !== item.id));
    setReviewed((r) => [...r, entry]);
    setSaid(`${decision === "approved" ? (edits ? "Approved with changes" : "Approved") : "Rejected"}: ${item.title}. ${leftOver(open.length - 1)}`);
    send(entry, () => onDecide?.(entry), (r) => r.filter((x) => !isEntry(entry)(x)), "It is back in the queue.");
  }
  function undo(entry: Reviewed | undefined) {
    if (!entry || !onUndo) return;
    goTo.current = "title";
    setMode(null);
    setReviewed((r) => r.filter((x) => !isEntry(entry)(x)));
    if (!looking) {
      if (!has(entry.item)) setFilter("all");
      deck.go(entry.item.id);
    }
    setSaid(`Undone: ${entry.item.title}. It waits again`);
    send(entry, () => onUndo(entry), (r) => (r.some(isEntry(entry)) ? r : [...r, entry].sort((a, b) => a.at - b.at)), "The decision still stands.");
  }
  function step(by: number) {
    if (rows.length < 2) return;
    setMode(null);
    here.step(by);
  }
  function skip() {
    if (!item || looking || open.length < 2) return;
    setSkipped([...skipped.filter((id) => id !== item.id), item.id]);
    // The next one nobody has looked at yet, and round again once all were skipped
    const line = [...open.slice(deck.place + 1), ...open.slice(0, deck.place)];
    goTo.current = "title";
    setMode(null);
    deck.go((line.find((i) => !skipped.includes(i.id)) ?? line[0]).id);
    setSaid(`Skipped: ${item.title}`);
  }
  function edit() {
    if (!item || looking || !(item.fields?.length || item.body !== undefined || item.files?.length)) return;
    goTo.current = "field";
    setDraft({});
    setMode({ id: item.id, kind: "edit" });
  }
  function reject(time: number) {
    if (!item || looking) return;
    if (!reasons.length) return decide("denied", time);
    goTo.current = "reason";
    setMode({ id: item.id, kind: "reject" });
  }
  function leave() {
    goTo.current = editing ? "edit" : "title";
    setMode(null);
  }
  function nextFlag() {
    const all = [...(root.current?.querySelectorAll<HTMLElement>(".ds-review__item:not([hidden]) .ds-review__flag") ?? [])];
    all[(all.indexOf(document.activeElement as HTMLElement) + 1) % (all.length || 1)]?.focus();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!e.repeat) decide("approved", e.timeStamp);
      return;
    }
    if (e.key === "Escape" && mode) {
      e.preventDefault();
      return leave();
    }
    if (keysTaken(e.nativeEvent, root.current)) return;
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && key === "z" && !e.shiftKey && onUndo && reviewed.length) {
      e.preventDefault();
      return undo(looking ? review : past[0]);
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // While a reason is asked for, the numbers are the only answer besides Escape
    if (asking) {
      const n = Number(key);
      if (!e.repeat && Number.isInteger(n) && n >= 1 && n <= reasons.length) {
        e.preventDefault();
        decide("denied", e.timeStamp, reasons[n - 1]);
      }
      return;
    }
    const inList = !!list.current?.contains(document.activeElement);
    const move = (by: number) => ((goTo.current = inList ? null : "title"), step(by), inList && keys.focus((here.place + by + rows.length) % rows.length));
    const act: Record<string, (() => void) | false | undefined> = {
      a: () => decide("approved", e.timeStamp), e: edit, r: () => reject(e.timeStamp), s: skip, f: nextFlag, z: !!onUndo && (() => undo(looking ? review : past[0])),
      j: () => move(1), k: () => move(-1), arrowdown: () => move(1), arrowup: () => move(-1), "?": () => setHelp(!help),
    };
    if (!act[key]) return;
    e.preventDefault();
    // Only walking may be held down. Anything else is still the press that decided
    if (e.repeat && !["j", "k", "arrowdown", "arrowup"].includes(key)) return void deck.tooSoon(e.timeStamp);
    act[key]();
  }

  const count = (f: (i: ReviewItem) => boolean) => queue.filter(f).length;
  const groups = looking ? [{ label: "", items: rows }] : RISKS.map((r) => ({ label: RISK[r].label, items: rows.filter((i) => i.risk === r) })).filter((g) => g.items.length);
  const empty = loading ? null
    : looking ? "Nothing decided yet. Every decision is kept here, with its undo."
    : queue.length ? (filter === "high" ? "No item with a high risk is waiting." : "The agents are sure about everything that waits.")
    : reviewed.length ? "Everything is reviewed. New requests show up here."
    : "Nothing to review yet. When an agent needs a second pair of eyes, its work shows up here.";
  const undoable = onUndo && !looking ? past[0] : undefined;
  const latest = undoable && `${undoable.decision === "approved" ? "approved" : "rejected"} ${undoable.item.title}`;
  return (
    // Focusable by the mouse only, so that a click on plain text keeps the keys working
    <section ref={root} className={cx("ds-review", className)} aria-label={title} aria-busy={loading || undefined} tabIndex={-1} onKeyDown={onKeyDown}>
      <Style name="review-center">{css}</Style>
      <header className="ds-review__bar">
        <h2>{title}</h2>
        <SegmentedControl
          size="sm" variant="tray" aria-label="Show" value={filter} onChange={(f) => (setMode(null), setFilter(f))}
          options={[{ value: "all", label: "All", count: queue.length || undefined }, { value: "high", label: "High risk", count: count((i) => i.risk === "high") || undefined }, { value: "unsure", label: "Unsure", count: count(unsure) || undefined }, { value: "decided", label: "Decided", count: reviewed.length || undefined }]}
        />
        <span className="ds-review__help">
          <Button size="sm" variant="ghost" aria-keyshortcuts="?" aria-expanded={help} onClick={() => setHelp(!help)}>Keys<Kbd aria-hidden="true">?</Kbd></Button>
          <Popover open={help} onClose={() => setHelp(false)} align="end" title="Keys" focusOnOpen={false}>
            <dl className="ds-review__keys">{KEYS.filter(([k]) => k !== "Z" || onUndo).map(([k, does]) => <div key={k}><dt><Kbd size="md">{k}</Kbd></dt><dd>{does}</dd></div>)}</dl>
          </Popover>
        </span>
      </header>
      {problems.map((p) => (
        <div key={p.id} className="ds-review__problem" role="alert">
          <StatusGlyph status="failed" />
          <p><span>{p.title}: </span>{p.text}</p>
          {queue.some((i) => i.id === p.id) && item?.id !== p.id && <Button size="sm" variant="secondary" onClick={() => { goTo.current = "title"; setMode(null); setFilter("all"); deck.go(p.id); }}>Show</Button>}
          <IconButton size="sm" icon={Cancel01Icon} label={`Close the message about: ${p.title}`} onClick={() => setProblems(problems.filter((x) => x !== p))} />
        </div>
      ))}
      <div className="ds-review__work">
        {loading && !rows.length ? <Outline /> : !item ? (
          <div className="ds-review__empty">
            <h3 ref={heading} tabIndex={-1}>{empty}</h3>
            {undoable && <Button variant="secondary" onClick={() => undo(undoable)} aria-label={`Undo: ${latest}`}>Undo<Kbd aria-hidden="true">Z</Kbd></Button>}
          </div>
        ) : (
          <>
            <div className="ds-review__list" ref={list} onPointerEnter={(e) => e.pointerType === "mouse" && setPointing(true)} onPointerLeave={() => setPointing(false)}>
              {news.length > 0 && <Button size="sm" variant="secondary" className="ds-review__news" onClick={() => { setPointing(false); }}>Show {news.length} new</Button>}
              {groups.map((g) => (
                <Fragment key={g.label}>
                  {g.label && <h3 id={`${uid}-${g.label}`}>{g.label}</h3>}
                  <ul aria-labelledby={g.label ? `${uid}-${g.label}` : undefined} aria-label={g.label ? undefined : "Decided"}>
                    {g.items.map((i) => {
                      const at = rows.indexOf(i);
                      const mine = i === item;
                      const r = looking ? past[at] : undefined;
                      const late = !r && waitLimit !== undefined && now - i.at > waitLimit;
                      const roving = keys.item(at);
                      return (
                        <li key={i.id}>
                          <button
                            type="button" data-index={at} className="ds-review__row" aria-current={mine || undefined} {...roving} tabIndex={mine ? 0 : -1}
                            onClick={() => (setMode(null), here.go(i.id))} onFocus={() => { roving.onFocus(); if (!mine) { setMode(null); here.go(i.id); } }}
                          >
                            {r ? <StatusGlyph status={r.decision === "approved" ? "done" : "stopped"} /> : <AgentMark id={i.agent.id} color={i.agent.color} />}
                            <span className="ds-review__text">
                              <span>{i.title}</span>
                              <span>{late && <><span className="ds-review__late">Late</span> · </>}{r ? (r.decision === "approved" ? "Approved" : "Rejected") : skipped.includes(i.id) ? "Skipped" : (i.type ?? i.agent.name)}</span>
                            </span>
                            <time>{formatAgo(r ? r.at : i.at, now)}</time>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Fragment>
              ))}
            </div>
            <div className="ds-review__main">
              {/* The next one is built already, out of sight, so that it is there at once */}
              {[item, upcoming].map((i) => i && (
                <Item
                  key={i.id} item={i} hidden={i !== item} review={i === item ? review : undefined} heading={i === item ? heading : undefined} now={now} unsure={unsure(i)}
                  editing={i === item && editing} draft={draft} onDraft={(key, text) => setDraft({ ...draft, [key]: text })} field={spots.field} onFlags={nextFlag}
                />
              ))}
              {/* With keys, because a button that is reused lets its width run after the new words */}
              {asking ? (
                <footer key="why" className="ds-review__foot" role="group" aria-label="Why do you reject it?">
                  <span className="ds-review__why">Why?</span>
                  {reasons.slice(0, 9).map((r, i) => <Button key={r} size="sm" ref={i === 0 ? spots.reason : undefined} variant="secondary" aria-keyshortcuts={String(i + 1)} onClick={(e) => decide("denied", e.timeStamp, r)}>{r}<Kbd aria-hidden="true">{i + 1}</Kbd></Button>)}
                  <IconButton size="sm" icon={Cancel01Icon} label="Don't reject it" onClick={leave} aria-keyshortcuts="Escape" />
                </footer>
              ) : editing ? (
                <footer key="edit" className="ds-review__foot">
                  <span className="ds-review__side" />
                  <Button variant="ghost" onClick={leave} aria-keyshortcuts="Escape">Back</Button>
                  <Button variant={item.risk === "high" ? "destructive" : "primary"} onClick={(e) => decide("approved", e.timeStamp)} aria-keyshortcuts="Meta+Enter Control+Enter">Approve with changes</Button>
                </footer>
              ) : looking ? (
                <footer key="past" className="ds-review__foot">
                  <span className="ds-review__side" />
                  {onUndo && <Button variant="secondary" onClick={() => undo(review)} aria-keyshortcuts="Z">Undo<Kbd aria-hidden="true">Z</Kbd></Button>}
                </footer>
              ) : (
                <footer key="open" className="ds-review__foot">
                  <span className="ds-review__side">{undoable && <Button variant="ghost" onClick={() => undo(undoable)} aria-label={`Undo: ${latest}`} title={`Undo: ${latest}`} aria-keyshortcuts="Z Meta+Z Control+Z">Undo<Kbd aria-hidden="true">Z</Kbd></Button>}</span>
                  {open.length > 1 && <Button variant="ghost" onClick={skip} aria-keyshortcuts="S">Skip<Kbd aria-hidden="true">S</Kbd></Button>}
                  {(item.fields?.length || item.body !== undefined || item.files?.length) && <Button ref={spots.edit} variant="ghost" onClick={edit} aria-keyshortcuts="E">Edit<Kbd aria-hidden="true">E</Kbd></Button>}
                  <Button variant="ghost" onClick={(e) => reject(e.timeStamp)} aria-keyshortcuts="R">Reject<Kbd aria-hidden="true">R</Kbd></Button>
                  <Button variant={item.risk === "high" ? "destructive" : "primary"} onClick={(e) => decide("approved", e.timeStamp)} aria-keyshortcuts="A">Approve<Kbd aria-hidden="true">A</Kbd></Button>
                </footer>
              )}
            </div>
          </>
        )}
      </div>
      <Announce wait={300}>{[said, asking ? `Why do you reject it? ${reasons.map((r, i) => `${i + 1}, ${r}`).join(". ")}` : "", news.length ? `${plural(news.length, "new item")}` : ""].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

/** Everything about one item. It scrolls, the buttons below don't */
function Item({ item, hidden, review, heading, now, unsure, editing, draft, onDraft, field, onFlags }: {
  item: ReviewItem; hidden: boolean; review?: Reviewed; heading?: Ref<HTMLHeadingElement>; now: number; unsure: boolean; editing: boolean; draft: Readonly<Record<string, string>>; onDraft: (key: string, text: string) => void; field: RefObject<HTMLElement | null>; onFlags: () => void;
}) {
  const uid = useId();
  const { fields = [], files = [], body } = item;
  const flags = flagsOf(item);
  const [note, setNote] = useState<number | null>(null);
  // The marked words are gone while their text is edited, and gone things don't lose the focus
  if (editing && note !== null) setNote(null);
  const anchor = useRef<HTMLElement | null>(null);
  const first = (at: number) => (at === 0 ? (field as Ref<never>) : undefined);
  let n = -1;
  const show = (text: ReviewText): ReactNode => typeof text === "string" ? text : text.map((p, i) => {
    if (typeof p === "string") return <Fragment key={i}>{p}</Fragment>;
    const at = ++n;
    const on = (e: { currentTarget: HTMLElement }) => ((anchor.current = e.currentTarget), setNote(at));
    return (
      // Not a <button>: that is one box, and this has to break across lines like the words it marks
      <span key={i} role="button" tabIndex={0} className="ds-review__flag" aria-describedby={note === at ? `${uid}-note` : undefined} aria-expanded={note === at} onFocus={on} onClick={on} onPointerEnter={on}
        onPointerLeave={(e) => e.currentTarget !== document.activeElement && setNote(null)} onBlur={(e: FocusEvent) => anchor.current === e.currentTarget && setNote(null)}
        onKeyDown={(e) => { if (e.key === "Escape" && note !== null) { e.preventDefault(); setNote(null); } }}>{p.text}</span>
    );
  });
  const edits = review?.edits;
  return (
    <article className="ds-review__item" hidden={hidden} aria-labelledby={`${uid}-t`} tabIndex={editing || hidden ? undefined : 0}>
      <header>
        <AgentMark id={item.agent.id} color={item.agent.color} size={16} />
        <div>
          <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}><span className="ds-review__quiet">{item.agent.name} wants to: </span>{item.title}</h3>
          {item.reason && <p>{item.reason}</p>}
        </div>
        <Badge tone={RISK[item.risk].tone}>{RISK[item.risk].label}</Badge>
      </header>
      {review && <p className="ds-review__result">{review.decision === "approved" ? `Approved${edits ? " with changes" : ""}` : `Rejected${review.reason ? `: ${review.reason}` : ""}`}, {now - review.at < 45_000 ? "just now" : `${formatAgo(review.at, now)} ago`}</p>}
      {!review && !editing && (unsure || flags.length > 0) && (
        <div className="ds-review__doubt">
          {item.confidence !== undefined && unsure && <Badge tone="warning">{formatPercent(item.confidence)} sure</Badge>}
          {flags.length > 0 && <Button size="sm" variant="ghost" onClick={onFlags} aria-keyshortcuts="F">{plural(flags.length, "spot")} to check<Kbd aria-hidden="true">F</Kbd></Button>}
        </div>
      )}
      {editing ? (
        <div className="ds-review__edit">
          {fields.map((f, i) => <TextField key={f.label} ref={first(i)} label={f.label} value={draft[`field:${f.label}`] ?? plainText(f.value)} onChange={(e) => onDraft(`field:${f.label}`, e.target.value)} />)}
          {body !== undefined && <TextArea ref={first(fields.length)} label={item.bodyLabel ?? "Text"} minRows={4} maxRows={12} value={draft.body ?? plainText(body)} onChange={(e) => onDraft("body", e.target.value)} />}
          {files.map((f, i) => <TextArea key={f.path} ref={first(fields.length + (body !== undefined ? 1 : 0) + i)} label={f.path} inputClassName="ds-review__mono" spellCheck={false} minRows={3} maxRows={12} value={draft[`file:${f.path}`] ?? f.after} onChange={(e) => onDraft(`file:${f.path}`, e.target.value)} />)}
        </div>
      ) : (
        <>
          {fields.length > 0 && <dl>{fields.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{edits?.fields?.[f.label] !== undefined ? <>{edits.fields[f.label]} <span className="ds-review__quiet">instead of {plainText(f.value)}</span></> : show(f.value)}</dd></div>)}</dl>}
          {body !== undefined && (edits?.body !== undefined ? <FileDiff code={false} path={item.bodyLabel ?? "What you changed"} before={plainText(body)} after={edits.body} />
            : <div className="ds-review__body">{item.bodyLabel && <h4>{item.bodyLabel}</h4>}<p dir="auto">{show(body)}</p></div>)}
          {(edits?.files ?? files).map((f) => <FileDiff key={f.path} {...f} />)}
        </>
      )}
      {note !== null && flags[note] && !hidden && (
        <Popover open unstyled key={note} className="ds-review__note" anchor={anchor} focusOnOpen={false} role="tooltip" id={`${uid}-note`} onClose={() => setNote(null)}>
          <p>{flags[note].note}</p>
          {flags[note].source && <p>{flags[note].source}</p>}
        </Popover>
      )}
    </article>
  );
}

const Outline = () => (
  <>
    <Loading className="ds-review__list" label="Loading the queue">
      {[148, 120, 164, 104, 136].map((w) => <div key={w} className="ds-review__row"><Skeleton width={16} height={16} radius={4} /><span className="ds-review__text"><Skeleton line="20px" width={w} height={10} /><Skeleton line="16px" width={w * 0.5} height={8} /></span></div>)}
    </Loading>
    <div className="ds-review__main" aria-hidden="true">
      <div className="ds-review__item"><header><Skeleton width={16} height={16} radius={4} /><div><Skeleton line width="56%" /><Skeleton line width="72%" /></div></header><Skeleton height={112} radius={7} /></div>
      <div className="ds-review__foot"><span className="ds-review__side" /><Skeleton width={96} height={28} radius={7} /></div>
    </div>
  </>
);

const css = `
.ds-review { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-review :is(h2, h3, h4) { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.ds-review :is(p, dl, dd) { margin: 0; overflow-wrap: anywhere; }
.ds-review__quiet { color: var(--ds-muted); font-weight: 400; }
.ds-review__bar { display: flex; align-items: center; gap: 8px; min-height: 48px; box-sizing: border-box; padding: 8px 12px 8px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-review__bar > h2 { flex: 1; }
.ds-review__help { display: grid; }
.ds-review__keys { display: grid; gap: 6px; padding-top: 4px; }
.ds-review__keys > div { display: flex; align-items: center; gap: 10px; }
.ds-review__keys dt { width: 24px; }
.ds-review__problem { display: flex; align-items: center; gap: 8px; padding: 6px 12px 6px 16px; color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-review__problem p { flex: 1; min-width: 0; }
.ds-review__problem p > span { font-weight: 500; }
.ds-review__problem p::first-letter { text-transform: uppercase; }

/* As tall as it ever gets, so the buttons stay where they are from item to item */
.ds-review__work { display: grid; grid-template-columns: 264px minmax(0, 1fr); height: var(--review-height, 420px); }
.ds-review__list { position: relative; min-height: 0; overflow: auto; overscroll-behavior: contain; box-sizing: border-box; padding: 4px; border-inline-end: 0.5px solid var(--ds-border); }
.ds-review__list > h3 { padding: 8px 12px 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-weight: 400; }
.ds-review__list ul { list-style: none; margin: 0; padding: 0; }
.ds-review__list > .ds-review__news { position: sticky; top: 4px; z-index: 1; display: flex; margin: 0 auto 4px; }
.ds-review__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 12px; border-radius: var(--ds-radius); }
.ds-review__list button.ds-review__row { cursor: pointer; }
.ds-review__list button.ds-review__row:hover { background: var(--ds-subtle); }
.ds-review__list button.ds-review__row[aria-current] { background: var(--ds-subtle-strong); }
.ds-review__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-review__text { flex: 1; min-width: 0; display: grid; }
.ds-review__text > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-review__text > :first-child::first-letter { text-transform: uppercase; }
.ds-review__text > :last-child { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-review__late { color: var(--ds-danger); }
.ds-review time { flex: none; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }

.ds-review__main { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.ds-review__item { flex: 1; min-height: 0; overflow: auto; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; padding: 12px 16px 16px; animation: ds-review-rise var(--ds-dur-3) var(--ds-ease); }
.ds-review__item[hidden] { display: none; }
.ds-review__item > * { flex: none; }
.ds-review__item:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-review__item > header { display: flex; align-items: flex-start; gap: 10px; }
.ds-review__item > header > :first-child { margin-top: 2px; }
.ds-review__item > header > div { flex: 1; min-width: 0; }
.ds-review__item > header p, .ds-review__result { color: var(--ds-muted); }
.ds-review__result { padding-inline-start: 26px; }
.ds-review h3[tabindex] { border-radius: var(--ds-radius-sm); outline: none; }
.ds-review h3[tabindex]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-review__doubt { display: flex; align-items: center; gap: 4px; padding-inline-start: 26px; margin-block: -4px; }
.ds-review__item > dl { display: grid; gap: 4px; }
.ds-review__item > dl > div { display: flex; gap: 12px; }
.ds-review__item dt { flex: none; width: 96px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-review__item dd { flex: 1; min-width: 0; }
.ds-review__body { padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-review__body h4 { padding-bottom: 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-weight: 400; }
.ds-review__body p { white-space: pre-wrap; }
/* A line below as well as the tint: it is found without its color */
.ds-review__flag { padding: 1px 2px; border-radius: 3px; background: var(--ds-warning-soft); text-decoration: underline dotted var(--ds-orange); text-decoration-thickness: 1.5px; text-underline-offset: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; cursor: help; }
.ds-review__flag:hover { background: color-mix(in srgb, var(--ds-orange) 24%, transparent); }
.ds-review__flag:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-review .ds-review__note { max-width: 280px; padding: 8px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-review__note p + p { color: var(--ds-muted); font-size: 12px; line-height: 16px; padding-top: 2px; }
.ds-review__edit { display: grid; gap: 12px; }
.ds-review__edit .ds-review__mono { font-family: var(--ds-font-mono); font-size: 12px; }

.ds-review__foot { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 28px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-review__foot > button { flex: none; }
.ds-review__side { flex: 1; min-width: 0; margin-inline-start: -10px; }
.ds-review__why { flex: 1; color: var(--ds-muted); }
.ds-review button > .ui-kbdc, .ds-review button .ui-kbdc { margin-inline-start: 6px; }
.ds-review__empty { grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; }
.ds-review__empty h3 { max-width: 320px; color: var(--ds-muted); font-weight: 400; text-wrap: balance; }
@keyframes ds-review-rise { from { opacity: 0; translate: 0 4px; } }

@container (max-width: 640px) {
  .ds-review__bar { flex-wrap: wrap; }
  .ds-review__work { grid-template-columns: minmax(0, 1fr); height: auto; }
  /* The last row is cut in half, which says that there is more */
  .ds-review__list { max-height: 184px; border-inline-end: 0; border-bottom: 0.5px solid var(--ds-border); }
  .ds-review__item { overflow: visible; }
  .ds-review__empty { min-height: 160px; }
}
@container (max-width: 460px) {
  .ds-review__bar > .ui-segc { order: 1; flex-basis: 100%; }
  .ds-review__foot > button { flex: 1 1 auto; }
  .ds-review__side { flex: none; margin: 0; }
  .ds-review__side:empty { display: none; }
  .ds-review__why { flex-basis: 100%; }
  .ds-review :is(.ui-kbdc, .ui-segc__count):not(dt *) { display: none; }
}
@media (hover: none) and (pointer: coarse) { .ds-review button .ui-kbdc { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-review__item { animation: none; } }
`;
