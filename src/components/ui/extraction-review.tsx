"use client";

import { ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { Announce, ChartError, curve, cx, formatCost, formatCount, formatDay, Hidden, localDay, parseDay, plural, prefersReducedMotion, reveal, StatusGlyph, Style, useAction, useControllable, useNow, useRoving, Wire, WireLayer } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Checkbox } from "./checkbox-clean";
import { IconButton } from "./icon-button-clean";
import { Select } from "./select-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TagInput } from "./tag-input-clean";
import { TextField } from "./text-field-clean";

/*
 * Extraction Review – checking what an agent pulled out of a document, field by field, against the words it came from.
 * Built for this kit from specs/components/extraction-review.md.
 *
 * What was hard is not lending a value more trust than it has. A quote is looked up in the text and not believed: if it
 * isn't there, the field says so, and no line is drawn to something similar. "Not in the document" is an answer like
 * any other, from the agent as well as from the person. And a correction is only half of one without its reason, since
 * the reason is what an agent can learn from.
 *
 * The text with its marks and the lines are shared with source-map, which imports them from here.
 */

/* ---------- Fields and their words (kernel? shared with source-map) ---------- */

export type FieldType = "string" | "number" | "money" | "date" | "boolean" | "list";
export type FieldValue = string | number | boolean | string[];
export type FieldOrigin = {
  /** The system it was looked up in: "Orders" */
  source: string;
  /** What was asked: `orders.get("48213")` */
  call?: string;
  /** What came back, in a few words */
  record?: string;
};
export type SourceField = {
  id: string;
  label: string;
  type?: FieldType;
  /** Leave it out for "Not in the document". A date is "2026-12-26", money is dollars as a number */
  value?: FieldValue | null;
  /** The exact words it came from */
  quote?: string;
  /** Where in the text the quote starts, roughly, in characters. It picks one when the same words are there twice */
  near?: number;
  /** For a value that isn't in the text but was looked up */
  from?: FieldOrigin;
  /** Still being read */
  pending?: boolean;
};
export type SourceDoc = {
  id: string;
  title: string;
  /** Where it came from and when: "Support inbox, Dec 24" */
  meta?: string;
  text: string;
  fields: SourceField[];
};

const TWIN: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-" };
/** One space for any white space, plain quotes and dashes. `at` says where each character stood */
function flatten(text: string) {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const space = /\s/.test(text[i]);
    if (space && flat.endsWith(" ")) continue;
    flat += space ? " " : (TWIN[text[i]] ?? text[i]);
    at.push(i);
  }
  return { flat, at };
}
// Scripts that put spaces between words. In the others a quote may begin anywhere
const WORDY = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]/u;

/**
 * Where these words stand in the text, or null. Only white space and the shape of quotes and dashes may differ. A piece
 * of a longer word or number is not a match: "482" is no evidence in "48213", nor "41.6" in "41.60".
 */
export function findQuote(text: string, quote: string | undefined, near?: number): { from: number; to: number; count: number } | null {
  const wanted = flatten(quote ?? "").flat.trim();
  if (!wanted) return null;
  const { flat, at } = flatten(text);
  const hits: { from: number; to: number }[] = [];
  for (let i = flat.indexOf(wanted); i >= 0; i = flat.indexOf(wanted, i + 1)) {
    const end = i + wanted.length;
    const cut = (WORDY.test(wanted[0]) && i > 0 && WORDY.test(flat[i - 1])) || (WORDY.test(wanted[wanted.length - 1]) && end < flat.length && WORDY.test(flat[end]));
    const within = (/\d/.test(wanted[0]) && /\d[.,]$/.test(flat.slice(0, i))) || (/\d$/.test(wanted) && /^[.,]\d/.test(flat.slice(end)));
    if (!cut && !within) hits.push({ from: at[i], to: at[end - 1] + 1 });
  }
  if (!hits.length) return null;
  const best = near === undefined ? hits[0] : hits.reduce((a, b) => (Math.abs(b.from - near) < Math.abs(a.from - near) ? b : a));
  return { ...best, count: hits.length };
}

export type FieldState = "pending" | "absent" | "found" | "looked-up" | "invented" | "unsourced";
/** What stands behind a value. `invented`: a quote was given, but the text doesn't contain it */
export function fieldState(field: SourceField, found: { count: number } | null): FieldState {
  if (field.pending) return "pending";
  if (field.value === undefined || field.value === null || field.value === "" || (Array.isArray(field.value) && !field.value.length)) return "absent";
  if (found) return "found";
  return field.quote ? "invented" : field.from ? "looked-up" : "unsourced";
}

export const valueInWords = (value: FieldValue | null | undefined, type?: FieldType): string =>
  value === null || value === undefined ? "Not in the document" : Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? (value ? "Yes" : "No") : type === "date" ? formatDay(String(value)) : type === "money" && typeof value === "number" ? formatCost(value) : String(value);

/** The text cut at every place where a quote begins or ends. Two quotes may share words, so a piece knows all of its fields */
export function cutQuotes(text: string, quotes: readonly ({ from: number; to: number } | null)[]): { text: string; fields: number[] }[] {
  const cuts = [...new Set([0, text.length, ...quotes.flatMap((q) => (q ? [q.from, q.to] : []))])].sort((a, b) => a - b);
  return cuts.slice(1).map((to, i) => ({ text: text.slice(cuts[i], to), fields: quotes.flatMap((q, k) => (q && q.from <= cuts[i] && q.to >= to ? [k] : [])) }));
}

/** The document, with every quote marked. `reveal` is the field whose words are scrolled into its box */
export function SourceText({ text, quotes, lit, reveal, label, onPoint, onPick, onScroll }: {
  text: string; quotes: readonly ({ from: number; to: number } | null)[];
  /** Fields whose words stand out */
  lit: readonly number[]; reveal?: number | null; label: string;
  onPoint?: (field: number | null) => void; onPick?: (field: number) => void; onScroll?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pieces = useMemo(() => cutQuotes(text, quotes), [text, quotes]);
  // The shortest quote under the pointer is the one that is meant
  const meant = (fields: number[]) => fields.reduce((a, b) => (quotes[b]!.to - quotes[b]!.from < quotes[a]!.to - quotes[a]!.from ? b : a));
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = box.current;
    const mark = reveal === null || reveal === undefined ? null : el?.querySelector<HTMLElement>(`[data-quotes~="${reveal}"]`);
    const smooth = !first.current && !prefersReducedMotion();
    first.current = false;
    if (!el || !mark) return;
    const [a, b] = [el.getBoundingClientRect(), mark.getBoundingClientRect()];
    if (b.top >= a.top + 8 && b.bottom <= a.bottom - 8) return;
    // Only this box: scrolling the page would take the field away from under the pointer
    el.scrollTo?.({ top: el.scrollTop + b.top - a.top - a.height / 3, behavior: smooth ? "smooth" : "auto" });
  }, [reveal, text]);
  return (
    <div ref={box} className="ds-srctext" data-scroll="" tabIndex={0} role="region" aria-label={label} onScroll={onScroll}>
      <Style name="source-text">{textCss}</Style>
      <p dir="auto">
        {pieces.map((p, i) => !p.fields.length ? <span key={i}>{p.text}</span> : (
          // For the pointer only. The same can be done in the list of fields, which has the keys
          <mark
            key={i} data-quotes={p.fields.join(" ")} data-lit={p.fields.some((f) => lit.includes(f)) || undefined} data-pick={onPick ? "" : undefined}
            onPointerEnter={onPoint && (() => onPoint(meant(p.fields)))} onPointerLeave={onPoint && (() => onPoint(null))} onClick={onPick && (() => onPick(meant(p.fields)))}
          >{p.text}</mark>
        ))}
      </p>
    </div>
  );
}
const textCss = `
.ds-srctext { position: relative; overflow: auto; overscroll-behavior: contain; font: 400 13px/24px var(--ds-font); color: var(--ds-ink); }
.ds-srctext:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-srctext > p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-srctext mark { padding: 1px 0; border-radius: 3px; color: inherit; background: none; -webkit-box-decoration-break: clone; box-decoration-break: clone; transition: background var(--ds-dur-1) ease; }
.ds-srctext mark[data-pick] { cursor: pointer; }
.ds-srctext mark[data-lit] { background: var(--ds-accent-soft); }
`;

/** One field's line: a stroke under each line of its words, and from the first one a way to the field */
export type SourceLine = { under: { x1: number; x2: number; y: number }[]; way: string | null };

/**
 * Measures the words themselves, line by line, because a quote wraps with the text. Rows carry data-field with the
 * index of their field. What is scrolled out of its box gets no line; columns that stand on top of each other neither.
 * Call the returned function when something scrolls.
 */
export function useSourceLines(root: RefObject<HTMLElement | null>, key: unknown): [Map<number, SourceLine>, () => void] {
  const [lines, setLines] = useState<Map<number, SourceLine>>(() => new Map());
  const last = useRef("");
  const read = useCallback(() => {
    const el = root.current;
    if (!el) return;
    const origin = el.getBoundingClientRect();
    // In a dialog that is still growing, or a scaled preview
    const scale = el.offsetWidth ? origin.width / el.offsetWidth || 1 : 1;
    const local = (r: DOMRect) => ({ left: (r.left - origin.left) / scale, right: (r.right - origin.left) / scale, top: (r.top - origin.top) / scale, bottom: (r.bottom - origin.top) / scale });
    const clip = (inner: Element) => { const box = inner.closest("[data-scroll]"); return box ? local(box.getBoundingClientRect()) : null; };
    const seen: { field: number; from: { x1: number; x2: number; y: number }; under: SourceLine["under"]; edge: number; end: { x: number; y: number } | null }[] = [];
    for (const row of el.querySelectorAll<HTMLElement>("[data-field]")) {
      const field = Number(row.dataset.field);
      const marks = [...el.querySelectorAll<HTMLElement>(`[data-quotes~="${field}"]`)];
      const view = marks[0] && clip(marks[0]);
      if (!view) continue;
      const parts: { x1: number; x2: number; y: number }[] = [];
      for (const r of marks.flatMap((m) => [...m.getClientRects()]).map(local)) {
        const same = parts.find((p) => Math.abs(p.y - r.bottom) < 6);
        if (same) { same.x1 = Math.min(same.x1, r.left); same.x2 = Math.max(same.x2, r.right); }
        else parts.push({ x1: r.left, x2: r.right, y: r.bottom });
      }
      const under = parts.filter((p) => p.y > view.top + 8 && p.y < view.bottom);
      const box = local(row.getBoundingClientRect());
      const around = clip(row);
      const y = (box.top + box.bottom) / 2;
      const right = box.left >= view.right;
      if (!under.length || (!right && box.right > view.left)) continue;
      seen.push({ field, from: under[0], under, edge: right ? view.right : view.left, end: around && (y < around.top || y > around.bottom) ? null : { x: right ? box.left : box.right, y } });
    }
    // Words on one line of text, or the same words for two fields: their strokes lie under one another, never on top
    const next = new Map<number, SourceLine>();
    const lanes: { y: number; n: number }[] = [];
    for (const s of seen.sort((a, b) => a.from.x1 - b.from.x1 || a.field - b.field).reverse()) {
      const lane = lanes.find((l) => Math.abs(l.y - s.from.y) < 6);
      const drop = Math.min(3, lane?.n ?? 0) * 2;
      if (lane) lane.n++;
      else lanes.push({ y: s.from.y, n: 1 });
      const y = s.from.y + drop;
      // Between the lines of text the way runs a little lower than the stroke, or the rest of the line would look marked too
      const start = { x: s.edge, y: y + 3 };
      const from = s.end && s.end.x < s.edge ? s.from.x1 : s.from.x2;
      const step = Math.sign(s.edge - from) * Math.min(6, Math.abs(s.edge - from) / 2);
      const way = s.end && `M${from} ${y}C${from + step} ${y} ${from + step} ${start.y} ${from + 2 * step} ${start.y}H${s.edge}${curve(start, s.end).replace(/^M[^C]*/, "")}`;
      next.set(s.field, { under: s.under.map((u) => ({ ...u, y: u.y + drop })), way });
    }
    const now = JSON.stringify([...next]);
    if (now === last.current) return;
    last.current = now;
    setLines(next);
  }, [root]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.querySelectorAll("[data-scroll], [data-scroll] > *").forEach((c) => ro.observe(c));
    // The text wraps anew with its real typeface, often without changing its height
    let on = true;
    void document.fonts?.ready.then(() => on && read());
    return () => { on = false; ro.disconnect(); };
  }, [root, read, key]);
  return [lines, read];
}

/** The measured lines. `show` leaves some out, `light` sends a glint along those that have just been found */
export function SourceLines({ lines, lit, show, light }: { lines: Map<number, SourceLine>; lit: readonly number[]; show?: readonly number[]; light?: (field: number) => string | undefined }) {
  // The lit ones last, so they lie on top
  const drawn = [...lines].filter(([i]) => !show || show.includes(i)).sort((a, b) => Number(lit.includes(a[0])) - Number(lit.includes(b[0])));
  return (
    <div className="ds-srclines" aria-hidden="true">
      <Style name="source-lines">{linesCss}</Style>
      <WireLayer width={1} height={1}>
        {drawn.map(([i, l]) => {
          const on = lit.includes(i);
          return (
            <g key={i} data-line={i}>
              {l.under.map((u, k) => <Wire key={k} d={`M${u.x1} ${u.y}H${u.x2}`} active={on} width={on ? 2 : 1.5} />)}
              {l.way && <Wire d={l.way} active={on} light={!!light?.(i)} lightKey={light?.(i)} />}
            </g>
          );
        })}
      </WireLayer>
    </div>
  );
}
const linesCss = `
.ds-srclines { position: absolute; inset: 0; pointer-events: none; }
/* They follow a scrolling text, so they may not lag behind it */
.ds-srclines .ds-wire > path:first-child { transition: none; }
`;

/** A value in full, and in words what stands behind it */
export function FieldSource({ field, state, count = 1 }: { field: SourceField; state: FieldState; /** How often the quote is in the text */ count?: number }) {
  const quote = field.quote?.trim();
  return (
    <div className="ds-origin">
      <Style name="field-source">{originCss}</Style>
      {state === "absent" ? <p data-quiet="">The agent found nothing for this in the document.</p> : <p>{valueInWords(field.value, field.type)}</p>}
      {state === "found" && <p data-quiet="">From “{quote}”{count > 1 && field.near === undefined && `. These words are there ${count} times, the first is marked`}</p>}
      {state === "invented" && <p data-doubt="">The agent quoted “{quote}”. These words aren't in the document.</p>}
      {state === "unsourced" && <p data-doubt="">The agent didn't say where this comes from.</p>}
      {field.from && state !== "absent" && (
        <dl>
          <div><dt>Looked up in</dt><dd>{field.from.source}</dd></div>
          {field.from.call && <div><dt>Call</dt><dd><code>{field.from.call}</code></dd></div>}
          {field.from.record && <div><dt>Answer</dt><dd>{field.from.record}</dd></div>}
        </dl>
      )}
    </div>
  );
}
const originCss = `
.ds-origin { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-origin :is(p, dl, dd) { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-origin p { max-height: 120px; overflow: auto; }
.ds-origin :is([data-quiet], dt) { color: var(--ds-muted); }
.ds-origin [data-doubt] { color: var(--ds-warning); }
.ds-origin dl { display: grid; gap: 4px; }
.ds-origin dl > div { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 8px; }
.ds-origin code { font: 400 12px/20px var(--ds-font-mono); }
`;

/* ---------- The review ---------- */

export type FieldReview =
  | { verdict: "right" }
  | { verdict: "wrong"; /** null: it isn't in the document */ value: FieldValue | null; reason: string };
/** Reviews by document id, then by field id */
export type Reviews = Record<string, Record<string, FieldReview>>;
export type ReviewCase = { docId: string; field: SourceField; /** null takes it back */ review: FieldReview | null };

export type ExtractionReviewProps = {
  docs: SourceDoc[];
  /** Id of the open document */
  doc?: string | null;
  defaultDoc?: string | null;
  onDocChange?: (id: string | null) => void;
  /** Id of the field being checked */
  field?: string | null;
  defaultField?: string | null;
  onFieldChange?: (id: string | null) => void;
  reviews?: Reviews;
  defaultReviews?: Reviews;
  onReviewsChange?: (reviews: Reviews) => void;
  /** Every answer on its own, with what the agent had said and why it was wrong. Return a promise and it only counts once that is kept */
  onSave?: (answer: ReviewCase) => unknown;
  /** What can have gone wrong */
  reasons?: string[];
  loading?: boolean;
  /** The documents couldn't be read. A sentence that says what to do */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const REASONS = ["Misread", "Wrong passage", "Wrong record", "Out of date", "Made up", "Overlooked"];
const TYPE: Record<FieldType, string> = { string: "Text", number: "Number", money: "Amount", date: "Date", boolean: "Yes or no", list: "List" };

export type Correction = { text: string; list: string[]; absent: boolean; reason: string | null };
/** What the person entered as a value, or what is wrong with it */
export function readCorrection(field: SourceField, draft: Correction, today: string): { value: FieldValue | null } | { errors: { value?: string; reason?: string } } {
  const errors: { value?: string; reason?: string } = {};
  const text = draft.text.trim();
  let value: FieldValue | null = null;
  if (!draft.absent) {
    if (field.type === "list") value = draft.list.length ? draft.list : null;
    else if (field.type === "boolean") value = text ? text === "yes" : null;
    else if (field.type === "date") {
      value = text ? parseDay(text, today) : null;
      if (text && !value) errors.value = "That isn't a day. Write it as 2026-12-26.";
    } else if (field.type === "number" || field.type === "money") {
      const n = Number(text.replace(/^\$\s*/, "").replace(/,(?=\d{3}(\D|$))/g, ""));
      if (text && !Number.isFinite(n)) errors.value = "That isn't a number. Leave out units and signs.";
      else value = text ? n : null;
    } else value = text || null;
    if (value === null) errors.value ??= "Enter the right value, or say that it isn't in the document.";
    else if (JSON.stringify(value) === JSON.stringify(field.value)) errors.value = "That is what the agent said. Change it, or go back and choose Looks right.";
  }
  if (!draft.reason) errors.reason = "Choose what went wrong. The agent learns from it.";
  return errors.value || errors.reason ? { errors } : { value };
}

export function ExtractionReview({
  docs, doc: docProp, defaultDoc = null, onDocChange, field: fieldProp, defaultField = null, onFieldChange, reviews: reviewsProp, defaultReviews = {}, onReviewsChange, onSave, reasons = REASONS,
  loading, error, onRetry, className,
}: ExtractionReviewProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [docId, setDoc] = useControllable<string | null>(docProp, defaultDoc, onDocChange);
  const [fieldId, setField] = useControllable<string | null>(fieldProp, defaultField, onFieldChange);
  const [reviews, setReviews] = useControllable<Reviews>(reviewsProp, defaultReviews, onReviewsChange);
  // Corrections that aren't saved yet, by document and field. Looking at another field in between doesn't cost them
  const [drafts, setDrafts] = useState<Record<string, Correction & { tried?: boolean }>>({});
  const [at, setAt] = useState<number | null>(null);
  const { busy, error: failed, run, clearError } = useAction<"right" | "wrong" | "undo">(root, heading);

  const place = Math.max(0, docs.findIndex((d) => d.id === docId));
  const doc: SourceDoc | undefined = docs[place];
  const fields = useMemo(() => doc?.fields ?? [], [doc]);
  const found = useMemo(() => fields.map((f) => (f.pending ? null : findQuote(doc!.text, f.quote, f.near))), [doc, fields]);
  const current = Math.max(0, fields.findIndex((f) => f.id === fieldId));
  const field: SourceField | undefined = fields[current];
  const mine = (doc && reviews[doc.id]) ?? {};
  const review = field && mine[field.id];
  const state = field && fieldState(field, found[current]);
  const key = `${doc?.id} ${field?.id}`;
  const draft = drafts[key];
  const today = localDay(useNow(!!draft, 60_000));
  const read = field && draft ? readCorrection(field, draft, today) : null;
  const errors = draft?.tried && read && "errors" in read ? read.errors : {};
  const checked = fields.filter((f) => mine[f.id]).length;
  const doubtful = fields.filter((f, i) => !mine[f.id] && ["invented", "unsourced"].includes(fieldState(f, found[i]))).length;

  const [lines, remeasure] = useSourceLines(body, `${doc?.id} ${fields.length} ${field?.id} ${loading}`);
  const lit = at === null ? [current] : [current, at];

  /* ---------- Going from field to field ---------- */

  const keys = useRoving(fields.length);
  const focus = useRef<"row" | "wrong" | "value" | "correct" | null>(null);
  const correct = useRef<HTMLButtonElement>(null);
  function pick(i: number) {
    if (!fields[i] || i === current) return;
    clearError();
    setField(fields[i].id);
  }
  function openDoc(by: number) {
    const next = docs[place + by];
    if (!next) return;
    clearError();
    setAt(null);
    setDoc(next.id);
    setField((next.fields.find((f) => !reviews[next.id]?.[f.id]) ?? next.fields[0])?.id ?? null);
  }
  // The focus goes where the person's own action leads, after the new content is there
  useLayoutEffect(() => {
    const to = focus.current;
    if (!to || busy) return;
    focus.current = null;
    if (to === "row") body.current?.querySelector<HTMLElement>(`[data-field="${current}"]`)?.focus();
    else if (to === "correct") correct.current?.focus();
    else {
      const form = root.current?.querySelector("form");
      const el = form?.querySelector<HTMLElement>(to === "wrong" ? '[aria-invalid="true"]' : "input, button");
      el?.focus();
      if (to === "value" && el instanceof HTMLInputElement) el.select();
    }
  });

  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => reveal(list.current, current), [current, doc?.id]);

  /* ---------- Answering ---------- */

  const setDraft = (next: Partial<Correction & { tried: boolean }> | null) =>
    setDrafts((all) => {
      const { [key]: before, ...rest } = all;
      return next ? { ...rest, [key]: { ...before, ...next } } : rest;
    });
  const agents = (f: SourceField): Correction => ({ text: f.type === "money" && typeof f.value === "number" ? f.value.toFixed(2) : typeof f.value === "boolean" ? (f.value ? "yes" : "no") : Array.isArray(f.value) || f.value === null || f.value === undefined ? "" : String(f.value), list: Array.isArray(f.value) ? f.value : [], absent: false, reason: null });
  function save(answer: FieldReview | null) {
    if (!doc || !field) return;
    const [d, f] = [doc.id, field];
    void run(answer?.verdict ?? "undo", () => onSave?.({ docId: d, field: f, review: answer }), {
      fallback: "That wasn't saved. Try again.",
      done: () => {
        setReviews((all) => {
          const { [f.id]: _, ...rest } = all[d] ?? {};
          return { ...all, [d]: answer ? { ...rest, [f.id]: answer } : rest };
        });
        if (!answer) return;
        setDraft(null);
        // On to the next one nobody has looked at. The focus lands on its row and not on its button, so that a
        // second press can't approve something unseen
        const order = [...fields.slice(current + 1), ...fields.slice(0, current)];
        const next = order.find((o) => !mine[o.id] && !o.pending);
        if (!next) return;
        focus.current = "row";
        setField(next.id);
      },
    });
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!draft || !read || busy) return;
    if ("errors" in read) {
      focus.current = "wrong";
      return setDraft({ tried: true });
    }
    save({ verdict: "wrong", value: read.value, reason: draft.reason! });
  }
  function leave() {
    focus.current = "correct";
    clearError();
    setDraft(null);
  }

  /* ---------- Drawing ---------- */

  if (loading && !docs.length) {
    return (
      <Loading className={cx("ds-xrev", className)} label="Loading the document">
        <Style name="extraction-review">{css}</Style>
        <header><div><Skeleton line width={200} /><Skeleton line={16} height={10} width={140} /></div></header>
        <div className="ds-xrev__body">
          <div>{["94%", "100%", "88%", "97%", "60%"].map((w) => <Skeleton key={w} line={24} width={w} />)}</div>
          <div className="ds-xrev__side"><div className="ds-xrev__list">{[72, 96, 60, 84].map((w) => <div key={w} className="ds-xrev__ghost"><Skeleton line={16} height={9} width={w} /><Skeleton line height={11} width={w + 40} /></div>)}</div></div>
        </div>
      </Loading>
    );
  }
  if (!doc) {
    return (
      <section className={cx("ds-xrev", className)} aria-label="Extraction review">
        <Style name="extraction-review">{css}</Style>
        {error ? <div className="ds-xrev__error"><ChartError text={error} onRetry={onRetry} /></div> : <p className="ds-xrev__empty">Nothing to check. Documents show up here once an agent has read them.</p>}
      </section>
    );
  }

  return (
    <section ref={root} className={cx("ds-xrev", className)} aria-labelledby={`${uid}-t`} aria-busy={loading || undefined}>
      <Style name="extraction-review">{css}</Style>
      <header>
        <div>
          <h3 id={`${uid}-t`} title={doc.title}>{doc.title}</h3>
          {doc.meta && <p>{doc.meta}</p>}
        </div>
        {docs.length > 1 && (
          <span className="ds-xrev__nav">
            <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous document" disabled={place === 0} onClick={() => openDoc(-1)} />
            <span>{formatCount(place + 1)} of {formatCount(docs.length)}</span>
            <IconButton size="sm" icon={ArrowRight01Icon} label="Next document" disabled={place === docs.length - 1} onClick={() => openDoc(1)} />
          </span>
        )}
      </header>
      {error && <div className="ds-xrev__error"><ChartError text={error} onRetry={onRetry} /></div>}
      <div ref={body} className="ds-xrev__body">
        <SourceText key={doc.id} text={doc.text} quotes={found} lit={lit} reveal={current} label={`Text of ${doc.title}`} onPoint={setAt} onPick={pick} onScroll={remeasure} />
        <SourceLines lines={lines} lit={lit} show={lit} />
        <div className="ds-xrev__side">
          {!field ? <p className="ds-xrev__empty">No fields were asked for in this document.</p> : (
            <>
              <ul ref={list} className="ds-xrev__list" data-scroll="" role="listbox" aria-label="Fields" onScroll={remeasure}>
                {fields.map((f, i) => (
                  <Row key={f.id} field={f} state={fieldState(f, found[i])} review={mine[f.id]} index={i} selected={i === current} draft={!!drafts[`${doc.id} ${f.id}`]}
                    roving={keys.item(i)} onPick={() => pick(i)} onPoint={setAt} />
                ))}
              </ul>
              <div className="ds-xrev__panel" role="group" aria-labelledby={`${uid}-f`}>
                <header>
                  <h4 id={`${uid}-f`} ref={heading} tabIndex={-1} title={field.label}>{field.label}</h4>
                  {field.type && <span>{TYPE[field.type]}</span>}
                  {fields.length > 1 && (
                    <span className="ds-xrev__nav">
                      <IconButton size="sm" icon={ArrowUp01Icon} label="Previous field" disabled={current === 0} onClick={() => pick(current - 1)} />
                      <IconButton size="sm" icon={ArrowDown01Icon} label="Next field" disabled={current === fields.length - 1} onClick={() => pick(current + 1)} />
                    </span>
                  )}
                </header>
                {state === "pending" ? <p className="ds-xrev__quiet">The agent is still reading this one.</p> : <FieldSource field={field} state={state!} count={found[current]?.count} />}
                {review && (
                  <div className="ds-xrev__done">
                    {review.verdict === "right" ? <p><StatusGlyph status="done" />Looks right</p> : (
                      <dl>
                        <div><dt>Corrected to</dt><dd>{valueInWords(review.value, field.type)}</dd></div>
                        <div><dt>Reason</dt><dd>{review.reason}</dd></div>
                      </dl>
                    )}
                    <Button size="sm" variant="ghost" loading={busy === "undo"} disabled={!!busy} onClick={() => save(null)}>Undo</Button>
                  </div>
                )}
                {!review && !draft && state !== "pending" && (
                  // The second click of a double click meant the field before: it does nothing, and takes no focus either
                  <div className="ds-xrev__acts" onMouseDown={(e) => e.detail > 1 && e.preventDefault()}>
                    <Button size="sm" variant="secondary" loading={busy === "right"} disabled={!!busy} onClick={(e) => e.detail < 2 && save({ verdict: "right" })}>Looks right</Button>
                    <Button size="sm" variant="ghost" ref={correct} disabled={!!busy} onClick={(e) => { if (e.detail > 1) return; focus.current = "value"; clearError(); setDraft(agents(field)); }}>Correct it</Button>
                  </div>
                )}
                {!review && draft && (
                  <form noValidate aria-label={`Correct ${field.label}`} onSubmit={onSubmit} onKeyDown={(e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !busy) { e.preventDefault(); e.stopPropagation(); leave(); } }}>
                    <Value field={field} draft={draft} error={errors.value} onChange={(v) => { clearError(); setDraft(v); }} />
                    {state !== "absent" && <Checkbox label="Not in the document" checked={draft.absent} disabled={!!busy} onChange={(e) => setDraft({ absent: e.target.checked })} />}
                    <Select label="What went wrong" placeholder="Choose a reason" options={reasons.map((r) => ({ value: r, label: r }))} value={draft.reason} error={errors.reason} disabled={!!busy} onChange={(v) => setDraft({ reason: v })} />
                    <div className="ds-xrev__acts">
                      <Button size="sm" type="submit" loading={busy === "wrong"}>Save correction</Button>
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={leave}>Cancel</Button>
                    </div>
                  </form>
                )}
                {failed && <p className="ds-xrev__failed" role="alert">{failed.text}</p>}
              </div>
            </>
          )}
        </div>
      </div>
      {fields.length > 0 && (
        <footer>
          <span>{checked === fields.length ? "All fields checked" : `${formatCount(checked)} of ${plural(fields.length, "field")} checked`}</span>
          {doubtful > 0 && <span>{plural(doubtful, "value")} {doubtful === 1 ? "has" : "have"} no source</span>}
        </footer>
      )}
      <Announce wait={300}>{checked === fields.length && checked ? "All fields checked" : `${formatCount(checked)} of ${plural(fields.length, "field")} checked`}</Announce>
    </section>
  );
}

const ROW_NOTE: Partial<Record<FieldState, string>> = { invented: "Quote not found", unsourced: "No source" };

function Row({ field, state, review, index, selected, draft, roving, onPick, onPoint }: {
  field: SourceField; state: FieldState; review?: FieldReview; index: number; selected: boolean; draft: boolean;
  roving: ReturnType<ReturnType<typeof useRoving>["item"]>; onPick: () => void; onPoint: (i: number | null) => void;
}) {
  const wrong = review?.verdict === "wrong" ? review : null;
  const value = wrong ? wrong.value : state === "absent" ? null : field.value;
  const said = valueInWords(state === "absent" ? null : field.value, field.type);
  return (
    <li
      {...roving} role="option" tabIndex={selected ? 0 : -1} aria-selected={selected} className="ds-xrev__row" data-field={index} data-index={index} title={state === "pending" ? undefined : valueInWords(value, field.type)}
      // The arrow keys move the focus, and the field goes along with it
      onFocus={() => { roving.onFocus(); onPick(); }} onClick={onPick} onPointerEnter={() => onPoint(index)} onPointerLeave={() => onPoint(null)}
    >
      <span className="ds-xrev__label">{field.label}</span>
      {state === "pending" ? <><Skeleton line height={11} width={120} /><Hidden>Still reading</Hidden></> : (
        <span className="ds-xrev__value" data-none={value === null || undefined}>{wrong && <><del><Hidden>Was </Hidden>{said}</del><Hidden>, corrected to </Hidden></>}<span>{valueInWords(value, field.type)}</span></span>
      )}
      <span className="ds-xrev__end">
        {review ? (wrong ? <Badge>Corrected</Badge> : <StatusGlyph status="done" title="Looks right" />) : draft ? <Badge>Draft</Badge> : ROW_NOTE[state] ? <Badge tone="warning">{ROW_NOTE[state]}</Badge> : state === "looked-up" ? field.from!.source : null}
      </span>
    </li>
  );
}

function Value({ field, draft, error, onChange }: { field: SourceField; draft: Correction; error?: string; onChange: (next: Partial<Correction>) => void }) {
  const off = draft.absent;
  if (field.type === "boolean") return <Select label="Right value" options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} value={draft.text || null} placeholder="Yes or no" error={error} disabled={off} onChange={(v) => onChange({ text: v })} />;
  if (field.type === "list") return <TagInput label="Right values" value={draft.list} error={error} disabled={off} onChange={(list) => onChange({ list })} />;
  return <TextField label="Right value" value={off ? "" : draft.text} error={error} disabled={off} inputMode={field.type === "number" || field.type === "money" ? "decimal" : undefined} autoComplete="off" onChange={(e) => onChange({ text: e.target.value })} />;
}

const css = `
.ds-xrev { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-xrev :is(h3, h4, p, dl, dd, ul) { margin: 0; }
.ds-xrev :is(h3, h4) { min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-xrev > header { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-xrev > header > div { flex: 1; min-width: 0; }
.ds-xrev > header p { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-xrev__nav { flex: none; display: flex; align-items: center; gap: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-xrev__quiet, .ds-xrev__empty { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-xrev__empty { padding: 24px 16px; text-align: center; text-wrap: balance; }
.ds-xrev__error { padding: 12px 12px 8px; }
.ds-xrev__body { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 320px); column-gap: 48px; align-items: start; padding: 12px 12px 12px 16px; }
/* Its box ends at the hairlines, so that a long text is cut off by them and not in the middle of the card */
.ds-xrev__body > .ds-srctext { max-height: 480px; margin-block: -12px; padding-block: 12px; }
.ds-xrev__side { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.ds-xrev__list { position: relative; list-style: none; max-height: 360px; padding: 0; overflow: auto; overscroll-behavior: contain; }
.ds-xrev__row, .ds-xrev__ghost { box-sizing: border-box; height: 48px; padding: 6px 12px; }
.ds-xrev__row { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 10px; align-items: center; border-radius: var(--ds-radius); cursor: pointer; }
.ds-xrev__row:hover { background: var(--ds-subtle); }
.ds-xrev__row[aria-selected="true"] { background: var(--ds-subtle-strong); }
.ds-xrev__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-xrev__label { grid-column: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-xrev__value { grid-column: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-xrev__value[data-none] > span { font-weight: 400; color: var(--ds-muted); }
.ds-xrev__value del { margin-inline-end: 6px; font-weight: 400; color: var(--ds-muted); }
.ds-xrev__end { grid-column: 2; grid-row: 1 / 3; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 20px; color: var(--ds-muted); }
.ds-xrev__panel { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px 12px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-xrev__panel > header { display: flex; align-items: center; gap: 8px; min-height: 24px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-xrev__panel > header > span:not(.ds-xrev__nav) { flex: none; }
.ds-xrev__panel > header > .ds-xrev__nav { margin-inline-start: auto; }
.ds-xrev h4 { color: var(--ds-ink); border-radius: var(--ds-radius-sm); outline: none; }
.ds-xrev h4:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-xrev dl { display: grid; gap: 4px; min-width: 0; }
.ds-xrev dl > div { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 8px; }
.ds-xrev dt { color: var(--ds-muted); }
.ds-xrev dd { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-xrev__acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.ds-xrev__done { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; margin-top: 4px; padding-top: 8px; border-top: 0.5px solid var(--ds-border); }
.ds-xrev__done > p { display: flex; align-items: center; gap: 6px; min-height: 24px; }
.ds-xrev__done > :first-child { flex: 1; min-width: 0; }
.ds-xrev form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-top: 4px; padding-top: 12px; border-top: 0.5px solid var(--ds-border); }
.ds-xrev__failed { color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-xrev > footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 16px; padding: 10px 16px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-xrev > footer > span + span { color: var(--ds-warning); }
@container (max-width: 640px) {
  .ds-xrev__body { grid-template-columns: minmax(0, 1fr); row-gap: 12px; padding: 12px; }
  .ds-xrev__body > .ds-srctext { max-height: 220px; margin: -12px -12px 0; padding-inline: 16px; border-bottom: 0.5px solid var(--ds-border); }
  /* No room for lines: the words of the open field are marked, and so is its row */
  .ds-xrev .ds-srclines { display: none; }
  .ds-xrev__list { max-height: 264px; }
}
`;
