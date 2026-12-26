"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Announce, cx, plural, StatusGlyph, Style, useControllable, useRoving } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { Popover } from "./popover-clean";
import { Spinner } from "./spinner-clean";

/*
 * Inline Diff – a rewrite shown inside the text it changes, to accept or reject word by word.
 * Built for this kit from specs/components/inline-diff.md.
 *
 * The two texts are never edited. They become segments once, a decision per change sits next to them, and every text
 * that leaves here is derived from both. That is why "accept all" is the suggestion to the letter and undo is one step
 * back in a map. What was hard is reading it: changes with only a space between them are one change, or the
 * paragraph turns into confetti.
 */

export type DiffSegment = { type: "equal"; text: string } | { type: "change"; remove: string; insert: string };
/** By the number of the change, counted from 0. A change that isn't in here is still open */
export type DiffDecisions = Readonly<Record<number, "accepted" | "rejected">>;

export type InlineDiffProps = {
  /** The text as it is now. Other texts start a new review */
  original: string;
  suggested: string;
  /** What it is about, above the text: "Shorter, without jargon" */
  label?: string;
  decisions?: DiffDecisions;
  defaultDecisions?: DiffDecisions;
  onDecisionsChange?: (decisions: DiffDecisions) => void;
  /** The text so far, after every decision and undo. Open changes keep their original words */
  onChange?: (text: string) => void;
  /** The final text, each time the last open change is decided */
  onDone?: (text: string) => void;
  /** Only shows the changes */
  readOnly?: boolean;
  /** The suggestion is still being written: shows the original */
  loading?: boolean;
  /** Why there is no suggestion, in a sentence. Shows the original */
  error?: string;
  /** No card around it, for use inside another one */
  plain?: boolean;
  className?: string;
};

/* ---------- The difference ---------- */

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("en", { granularity: "word" }) : null;
const wordsOf = (text: string) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : (text.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []));
const sentencesOf = (text: string) => text.match(/[^.!?\n]*[.!?\n]*\s*/g)?.filter(Boolean) ?? [];
/** Cells of the comparison table, about 50ms of work */
const LIMIT = 9_000_000;

/** What both lists have in common, in order; everything between is a change */
function compare(a: string[], b: string[]): DiffSegment[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [n, m] = [a.length - start - end, b.length - start - end];
  const out: DiffSegment[] = [];
  const add = (type: "equal" | "remove" | "insert", text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (type === "equal") last?.type === "equal" ? (last.text += text) : out.push({ type, text });
    else if (last?.type === "change") last[type] += text;
    else out.push({ type: "change", remove: "", insert: "", [type]: text });
  };
  add("equal", a.slice(0, start).join(""));
  if (n * m > LIMIT) {
    add("remove", a.slice(start, start + n).join(""));
    add("insert", b.slice(start, start + m).join(""));
  } else {
    // table[i][j]: how much a from i on and b from j on have in common
    const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i][j] = a[start + i] === b[start + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[start + i] === b[start + j]) add("equal", a[start + i++]), j++;
      else if (i < n && (j === m || table[i + 1][j] >= table[i][j + 1])) add("remove", a[start + i++]);
      else add("insert", b[start + j++]);
    }
  }
  add("equal", a.slice(a.length - end).join(""));
  return out;
}

/** The changes from one text to the other, word by word. Two changes with only a space between them are one */
export function diffWords(original: string, suggested: string): DiffSegment[] {
  const a = wordsOf(original);
  const b = wordsOf(suggested);
  // A long document sentence by sentence first, then only the sentences that changed word by word
  const raw = a.length * b.length > LIMIT
    ? compare(sentencesOf(original), sentencesOf(suggested)).flatMap((s) => (s.type === "equal" ? [s] : compare(wordsOf(s.remove), wordsOf(s.insert))))
    : compare(a, b);
  const out: DiffSegment[] = [];
  raw.forEach((s, i) => {
    const last = out[out.length - 1];
    if (last?.type === "change" && s.type === "change") (last.remove += s.remove), (last.insert += s.insert);
    else if (last?.type === "change" && s.type === "equal" && !s.text.trim() && !s.text.includes("\n") && raw[i + 1]?.type === "change") (last.remove += s.text), (last.insert += s.text);
    else out.push({ ...s });
  });
  return out;
}

/** The text these decisions make. Open changes keep their original words */
export function decidedText(segments: DiffSegment[], decisions: DiffDecisions): string {
  let n = -1;
  return segments.map((s) => (s.type === "equal" ? s.text : decisions[++n] === "accepted" ? s.insert : s.remove)).join("");
}

/* ---------- The review ---------- */

/** Other texts are another review: decisions and undo start over with them */
export function InlineDiff(props: InlineDiffProps) {
  return <Review key={`${props.original}\u0000${props.suggested}`} {...props} />;
}

function Review({ original, suggested, label, decisions: given, defaultDecisions = {}, onDecisionsChange, onChange, onDone, readOnly, loading, error, plain, className }: InlineDiffProps) {
  const quiet = !!loading || !!error;
  const segments = useMemo<DiffSegment[]>(() => (quiet ? (original ? [{ type: "equal", text: original }] : []) : diffWords(original, suggested)), [quiet, original, suggested]);
  const changes = useMemo(() => segments.filter((s) => s.type === "change"), [segments]);
  const [decisions, setDecisions] = useControllable(given, defaultDecisions, (next) => {
    onDecisionsChange?.(next);
    const text = decidedText(segments, next);
    onChange?.(text);
    if (changes.every((_, i) => next[i])) onDone?.(text);
  });
  const [past, setPast] = useState<DiffDecisions[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  // Only what was decided here and now fades; what came in decided just stands there
  const fresh = useRef(new Set<number>());
  // Empty until someone went to a change, so the first "next" is the first one
  const anchor = useRef<HTMLElement | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const goTo = useRef<number | "undo" | null>(null);

  const waiting = changes.flatMap((_, i) => (decisions[i] ? [] : [i]));
  const keys = useRoving(waiting.length, { orientation: "both", loop: true });
  useLayoutEffect(() => {
    const to = goTo.current;
    goTo.current = null;
    if (to === null) return;
    if (to === "undo" || !waiting.length) undoButton.current?.focus();
    else keys.focus(to % waiting.length);
  });

  const left = (n: number) => (n ? `${plural(n, "change")} left` : "All changes reviewed");
  function decide(which: number[], as: "accepted" | "rejected") {
    if (!which.length) return;
    const next = { ...decisions };
    for (const i of which) {
      next[i] = as;
      fresh.current.add(i);
    }
    setPast((p) => [...p, decisions]);
    setOpen(null);
    // The next open change moves into the place of this one; after the last there is only Undo
    goTo.current = which.length > 1 || waiting.length === 1 ? "undo" : waiting.indexOf(which[0]);
    setSaid(`${which.length > 1 ? `${plural(which.length, "change")} ` : ""}${as === "accepted" ? "Accepted" : "Rejected"}. ${left(waiting.length - which.length)}`.replace(/changes (A|R)/, (_, c: string) => `changes ${c.toLowerCase()}`));
    setDecisions(next);
  }
  function undo() {
    const before = past[past.length - 1];
    if (!before) return;
    const back = changes.flatMap((_, i) => (before[i] ? [] : [i]));
    goTo.current = Math.max(0, back.findIndex((i) => decisions[i]));
    setPast(past.slice(0, -1));
    setSaid(`Undone. ${left(back.length)}`);
    setDecisions(before);
  }
  function onKeyDown(e: KeyboardEvent, i: number) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
    const key = e.key.toLowerCase();
    if (key === "y" || key === "enter") decide([i], "accepted");
    else if (key === "n" || key === "backspace") decide([i], "rejected");
    else return;
    e.preventDefault();
  }

  const accepted = changes.filter((_, i) => decisions[i] === "accepted").length;
  const shown = open !== null && waiting.includes(open) && !readOnly ? open : null;
  let n = -1;
  return (
    <section
      className={cx("ds-idiff", className)} data-plain={plain || undefined} aria-label={label ?? "Suggested changes"} aria-busy={loading}
      onKeyDown={(e) => {
        if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || !past.length) return;
        e.preventDefault();
        undo();
      }}
    >
      <Style name="inline-diff">{css}</Style>
      {label && <h3>{label}</h3>}
      <div className="ds-idiff__text" dir="auto">
        {segments.map((s, k) => {
          if (s.type === "equal") return <span key={k}>{s.text}</span>;
          const i = ++n;
          const now = decisions[i];
          if (now) return <span key={k} data-settled={fresh.current.has(i) ? now : undefined}>{now === "accepted" ? s.insert : s.remove}</span>;
          const both = <>{s.remove && <del><Seen text={s.remove} /></del>}{s.remove && s.insert && !/\s$/.test(s.remove) && <span className="ds-idiff__gap" />}{s.insert && <ins><Seen text={s.insert} /></ins>}</>;
          if (readOnly) return <span key={k} className="ds-idiff__change">{both}</span>;
          const item = keys.item(waiting.indexOf(i));
          return (
            // Not a <button>: that is one box, and a change has to break across lines like the words it stands for
            <span
              key={k} role="button" className="ds-idiff__change" data-open={shown === i || undefined} aria-label={`Change ${i + 1} of ${changes.length}: ${describe(s)}`} aria-keyshortcuts="Y N" {...item} tabIndex={item.tabIndex}
              onKeyDown={(e) => (onKeyDown(e, i), e.defaultPrevented || item.onKeyDown(e))}
              onFocus={(e) => {
                item.onFocus();
                anchor.current = e.currentTarget;
                setOpen(i);
              }}
              onClick={(e) => (e.currentTarget.focus(), (anchor.current = e.currentTarget), setOpen(i))}
            >
              {both}
            </span>
          );
        })}
        {!segments.length && <span className="ds-idiff__none">No text yet.</span>}
      </div>
      {shown !== null && (
        <Popover key={shown} open unstyled className="ds-idiff__ask" side="top" anchor={anchor} focusOnOpen={false} role="group" aria-label={`Change ${shown + 1} of ${changes.length}`} onClose={() => setOpen(null)}>
          <Button size="sm" variant="ghost" onClick={() => decide([shown], "rejected")}>Reject<Kbd keys="N" aria-hidden="true" /></Button>
          <Button size="sm" variant="ghost" onClick={() => decide([shown], "accepted")}>Accept<Kbd keys="Y" aria-hidden="true" /></Button>
        </Popover>
      )}
      {(!readOnly || quiet) && (
        <footer>
          {loading ? <span className="ds-idiff__state"><Spinner />Writing a suggestion</span>
            : error ? <span className="ds-idiff__state" data-failed=""><StatusGlyph status="failed" />{error}</span>
            : !changes.length ? <span className="ds-idiff__state">No changes suggested</span>
            : (
              <>
                {waiting.length ? (
                  <span className="ds-idiff__state">
                    {waiting.length > 1 && <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous change" onClick={() => keys.focus(keys.current - 1)} />}
                    {waiting.length > 1 && <IconButton size="sm" icon={ArrowRight01Icon} label="Next change" onClick={() => keys.focus(anchor.current ? keys.current + 1 : 0)} />}
                    <span>{waiting.length} left</span>
                  </span>
                ) : <span className="ds-idiff__state"><StatusGlyph status="done" />{accepted === changes.length ? "All accepted" : accepted ? `${accepted} of ${changes.length} accepted` : "All rejected"}</span>}
                {past.length > 0 && <Button ref={undoButton} size="sm" variant="ghost" onClick={undo} aria-keyshortcuts="Meta+Z Control+Z">Undo</Button>}
                {waiting.length > 0 && <Button size="sm" variant="ghost" onClick={() => decide(waiting, "rejected")}>{waiting.length > 1 ? "Reject all" : "Reject"}</Button>}
                {waiting.length > 0 && <Button size="sm" variant="secondary" onClick={() => decide(waiting, "accepted")}>{waiting.length > 1 ? "Accept all" : "Accept"}</Button>}
              </>
            )}
        </footer>
      )}
      <Announce wait={300}>{loading ? "Writing a suggestion" : error ?? (said || (changes.length ? plural(changes.length, "change") : "No changes suggested"))}</Announce>
    </section>
  );
}

/** Line breaks and lone spaces are changes too, and nobody sees them without a sign */
const Seen = ({ text }: { text: string }) => (text.trim() ? <>{text}</> : <>{text.split(/(\n)/).map((c, i) => (c === "\n" ? <span key={i}><i aria-hidden="true">↵</i>{c}</span> : c && <span key={i}><i aria-hidden="true">␣</i>{c}</span>))}</>);

const quote = (text: string) => (!text.trim() ? (text.includes("\n") ? "a line break" : "a space") : `“${text.trim().length > 120 ? `${text.trim().slice(0, 120)}…` : text.trim()}”`);
const describe = (s: { remove: string; insert: string }) => (!s.remove ? `add ${quote(s.insert)}` : !s.insert ? `remove ${quote(s.remove)}` : `replace ${quote(s.remove)} with ${quote(s.insert)}`);

const css = `
.ds-idiff { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-idiff[data-plain] { background: none; border-radius: 0; box-shadow: none; }
.ds-idiff h3 { margin: 0; padding: 12px 16px 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-weight: 400; overflow-wrap: anywhere; }
/* A long text scrolls, so the buttons for all of it stay in sight */
.ds-idiff__text { max-height: 440px; overflow: auto; padding: 12px 16px 14px; line-height: 24px; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-idiff[data-plain] :is(h3, .ds-idiff__text) { padding-inline: 0; }
.ds-idiff__none { color: var(--ds-muted); }
.ds-idiff :is(del, ins) { padding: 2px 1px; border-radius: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; transition: background var(--ds-dur-1) ease; }
/* Struck against underlined: the two are told apart without their colors */
.ds-idiff del { color: var(--ds-danger); background: var(--ds-danger-soft); text-decoration: line-through; text-decoration-thickness: 1px; }
.ds-idiff ins { color: var(--ds-success); background: var(--ds-success-soft); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.ds-idiff__gap { padding-inline-start: 3px; }
.ds-idiff i { font-style: normal; }
.ds-idiff [role="button"] { border-radius: 3px; cursor: pointer; outline: none; }
.ds-idiff [role="button"]:is(:hover, [data-open]) del { background: color-mix(in srgb, var(--ds-red) 20%, transparent); }
.ds-idiff [role="button"]:is(:hover, [data-open]) ins { background: color-mix(in srgb, var(--ds-green) 28%, transparent); }
.ds-idiff__text:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-idiff [role="button"]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-idiff [data-settled] { border-radius: 3px; animation: ds-idiff-settle var(--ds-dur-5) ease; }
.ds-idiff [data-settled="rejected"] { animation-name: ds-idiff-stay; }
.ds-idiff .ds-idiff__ask { display: flex; gap: 2px; padding: 3px; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-idiff__ask .ui-kbdc { margin-inline-start: 6px; }
.ds-idiff footer { display: flex; align-items: center; gap: 4px; min-height: 28px; padding: 6px 10px; border-top: 0.5px solid var(--ds-border); }
.ds-idiff[data-plain] footer { padding-inline: 0; }
.ds-idiff__state { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding-inline-start: 6px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-idiff__state:has(button) { gap: 0; padding-inline-start: 0; }
.ds-idiff__state > button + span { padding-inline-start: 6px; white-space: nowrap; }
.ds-idiff__state[data-failed] { color: var(--ds-danger); }
.ds-idiff[data-plain] .ds-idiff__state:not(:has(button)) { padding-inline-start: 0; }
.ds-idiff footer > button { flex: none; }
@keyframes ds-idiff-settle { from { background: var(--ds-success-soft); } }
@keyframes ds-idiff-stay { from { background: var(--ds-subtle-strong); } }
@media (pointer: coarse) { .ds-idiff__ask .ui-kbdc { display: none; } .ds-idiff__text { line-height: 28px; } }
@media (prefers-reduced-motion: reduce) { .ds-idiff [data-settled] { animation: none; } }
`;
