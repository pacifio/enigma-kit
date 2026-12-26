"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, cx, Fold, Hidden, plural, StatusGlyph, Style, useControllable, useRoving, keysTaken } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Decision Card – an agent's question above the composer: numbered answers, a row for your own words, "Later".
 * Built for this kit from specs/components/decision-card.md. The idea of one card that takes several small questions
 * in turn is from Beautiful UI's Approval Card (MIT, © Shane Levine).
 *
 * The hard part is not to take an answer nobody gave. A number answers at once, so it has to stay deaf while someone
 * types, while a key is held down, and right after an answer, when the next question has just come up under the same
 * finger. That is why every answer passes `tooSoon`, and why the focus goes to the next question and not to its first
 * option.
 */

export type DecisionOption = {
  id: string;
  title: string;
  /** What it means, in one line */
  summary?: ReactNode;
  /** Says "Recommended" next to it. Mark one at most */
  recommended?: boolean;
  /** A picture, a diff, a sample – shown under the summary */
  preview?: ReactNode;
};
export type Decision = {
  id: string;
  question: string;
  /** Who asks – read before the question */
  agent?: string;
  /** Why it asks, or for which task */
  detail?: ReactNode;
  /** Two to five */
  options: DecisionOption[];
  /** false leaves out the row for your own words */
  ownWords?: boolean;
};
export type DecisionAnswer = { option: string } | { text: string };

export type DecisionCardProps = {
  /** Oldest first. Answered ones stay as one line until you take them out */
  decisions: Decision[];
  /** By decision id */
  answers?: Record<string, DecisionAnswer>;
  defaultAnswers?: Record<string, DecisionAnswer>;
  onAnswersChange?: (answers: Record<string, DecisionAnswer>) => void;
  /**
   * The answer. Put `answerText` into the thread as the person's message. Return a promise and the card locks until it
   * settles; if it rejects, the question stays open and the card says why.
   */
  onAnswer?: (decision: Decision, answer: DecisionAnswer) => void | Promise<unknown>;
  /** Folded to one line by "Later". It stays until it is answered */
  folded?: boolean;
  defaultFolded?: boolean;
  onFoldedChange?: (folded: boolean) => void;
  /** Its outline, while the questions are on their way */
  loading?: boolean;
  className?: string;
};

/** The answer as the message that goes into the thread: "Which queue? Kafka" */
export function answerText(decision: Decision, answer: DecisionAnswer): string {
  return `${decision.question} ${answerLabel(decision, answer)}`;
}
const answerLabel = (d: Decision, a: DecisionAnswer) => ("text" in a ? a.text : (d.options.find((o) => o.id === a.option)?.title ?? a.option));

/** Two answers closer together than this are one double click, or one key held down */
const APART = 400;
/** Settled lines before "Show all" */
const KEPT = 3;

export function DecisionCard({
  decisions, answers: answersProp, defaultAnswers = {}, onAnswersChange, onAnswer, folded: foldedProp, defaultFolded = false, onFoldedChange, loading, className,
}: DecisionCardProps) {
  const uid = useId();
  const [answers, setAnswers] = useControllable(answersProp, defaultAnswers, onAnswersChange);
  const [folded, setFolded] = useControllable(foldedProp, defaultFolded, onFoldedChange);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; answer: DecisionAnswer } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [all, setAll] = useState(false);
  const [did, setDid] = useState<string | null>(null);
  // A ref, not state: two clicks in the same frame must not both get through
  const locked = useRef(false);
  const lastTry = useRef(-Infinity);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Where the focus goes once the next question, or the folded line, is there
  const focusNext = useRef<"question" | "show" | null>(null);

  const waiting = decisions.filter((d) => !answers[d.id]);
  const settled = decisions.filter((d) => answers[d.id]);
  // The question someone is reading stays, also when an older one turns up in front of it
  const reading = useRef<string | null>(null);
  const place = (id: string | null) => waiting.findIndex((d) => d.id === id);
  const index = [place(at), place(reading.current), 0].find((i) => i >= 0)!;
  const current = waiting[index];
  reading.current = current?.id ?? null;
  const open = !!current && !folded;
  const draft = current ? (drafts[current.id] ?? "") : "";
  const sending = busy && busy.id === current?.id ? busy.answer : null;
  const own = current?.ownWords !== false;
  const rows = useRoving(current?.options.length ?? 0);

  const tooSoon = (time: number) => {
    const soon = time - lastTry.current < APART;
    lastTry.current = time;
    return soon;
  };

  async function send(answer: DecisionAnswer, time: number) {
    if (tooSoon(time) || locked.current || !current || folded) return;
    const decision = current;
    locked.current = true;
    setError(null);
    const inside = !!root.current?.contains(document.activeElement);
    try {
      const result = onAnswer?.(decision, answer);
      if (result instanceof Promise) {
        setBusy({ id: decision.id, answer });
        await result;
      }
      // The row that had the focus may be gone already, if the caller took the question out of the list
      if (inside && (document.activeElement === document.body || root.current?.contains(document.activeElement))) focusNext.current = "question";
      setDid(answerLabel(decision, answer));
      setAnswers((was) => (was[decision.id] ? was : { ...was, [decision.id]: answer }));
      setAt(null);
    } catch (e) {
      setError({ id: decision.id, text: e instanceof Error && e.message ? e.message : "That didn't work. The question is still open." });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function fold(next: boolean) {
    if (root.current?.contains(document.activeElement)) focusNext.current = next ? "show" : "question";
    setFolded(next);
  }

  // Number keys from anywhere on the page, except where they mean something else
  const pick = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  pick.current = (e) => {
    if (!current || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.isComposing || keysTaken(e, root.current)) return;
    const n = Number(e.key);
    if (!Number.isInteger(n) || n < 1 || n > current.options.length + (own ? 1 : 0)) return;
    e.preventDefault();
    // Held down: counts as the same press, so it also keeps the next question safe
    if (e.repeat) return void tooSoon(e.timeStamp);
    if (n > current.options.length) field.current?.focus();
    else send({ option: current.options[n - 1].id }, e.timeStamp);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => pick.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useLayoutEffect(() => {
    if (!focusNext.current) return;
    (focusNext.current === "show" ? show.current : heading.current)?.focus();
    focusNext.current = null;
  });

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented || e.nativeEvent.isComposing) return;
    e.preventDefault();
    fold(true);
  }
  const page = (by: number) => {
    if (locked.current) return;
    setAt(waiting[(index + by + waiting.length) % waiting.length].id);
    setError(null);
  };

  const last = settled.at(-1);
  const said = [
    did && `Answered: ${did}`,
    current && (folded ? `${plural(waiting.length, "question")} waiting` : `${current.agent ?? "An agent"} asks: ${current.question}`),
  ].filter(Boolean).join(". ");
  const lines = all ? settled : settled.slice(-KEPT);

  return (
    <>
      <Style name="decision-card">{css}</Style>
      {loading ? (
        <Loading className={cx("ds-ask", className)} label="Loading a question">
          <div className="ds-ask__head">
            <Skeleton width={16} height={16} radius="50%" style={{ marginTop: 2 }} />
            <div className="ds-ask__title"><Skeleton line width="62%" /><Skeleton line width="36%" /></div>
          </div>
          <div className="ds-ask__outline">{[34, 48, 40].map((w) => <Skeleton key={w} line={36} width={`${w}%`} />)}</div>
        </Loading>
      ) : current ? (
        <section ref={root} className={cx("ds-ask", className)} data-status="pending" aria-labelledby={`${uid}-q`} onKeyDown={onKeyDown}>
          <header className="ds-ask__head">
            <StatusGlyph status="waiting" />
            <div className="ds-ask__title">
              <h3 id={`${uid}-q`} ref={heading} tabIndex={-1} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); rows.focus(0); } }}>
                {current.agent && <span className="ds-ask__quiet">{current.agent} asks: </span>}
                {current.question}
              </h3>
              <p>{folded ? (waiting.length > 1 ? `${waiting.length} questions wait for you` : "Waits until you answer") : current.detail}</p>
            </div>
            {folded && <Button ref={show} size="sm" variant="secondary" onClick={() => fold(false)}>Answer</Button>}
          </header>
          <Fold open={!folded}>
            {/* A new question is a new list: nothing of the old one may stay pressed, busy or hovered */}
            <ol key={current.id} className="ds-ask__options" aria-label="Answers">
              {current.options.map((o, i) => {
                const mine = !!sending && "option" in sending && sending.option === o.id;
                const row = rows.item(i);
                return (
                  <li key={o.id}>
                    <button
                      type="button" className="ds-ask__row" aria-keyshortcuts={String(i + 1)} aria-busy={mine || undefined} aria-disabled={!!sending || undefined} data-off={(!!sending && !mine) || undefined}
                      {...row}
                      onClick={(e) => send({ option: o.id }, e.timeStamp)}
                      onKeyDown={(e) => {
                        if (own && e.key === "ArrowDown" && i === current.options.length - 1) {
                          e.preventDefault();
                          field.current?.focus();
                        } else row.onKeyDown(e);
                      }}
                    >
                      <span className="ds-ask__key" aria-hidden="true">{mine ? <StatusGlyph status="running" /> : <Kbd>{i + 1}</Kbd>}</span>
                      <span className="ds-ask__option">
                        <span>{o.title}{o.recommended && <> <Badge>Recommended</Badge></>}</span>
                        {o.summary && <span className="ds-ask__quiet">{o.summary}</span>}
                        {o.preview && <span className="ds-ask__preview">{o.preview}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
              {own && (
                <li className="ds-ask__own">
                  <span className="ds-ask__key" aria-hidden="true"><Kbd>{current.options.length + 1}</Kbd></span>
                  <TextField
                    ref={field} size="sm" aria-label="Your own answer" placeholder="Something else" autoComplete="off" value={draft} readOnly={!!sending}
                    onChange={(e) => setDrafts({ ...drafts, [current.id]: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === "Enter" && draft.trim()) {
                        e.preventDefault();
                        send({ text: draft.trim() }, e.timeStamp);
                      } else if (e.key === "ArrowUp" && !draft && current.options.length) {
                        e.preventDefault();
                        rows.focus(current.options.length - 1);
                      }
                    }}
                  />
                  {!!draft.trim() && <Button loading={!!sending && "text" in sending} disabled={!!sending && "option" in sending} onClick={(e) => send({ text: draft.trim() }, e.timeStamp)}>Send</Button>}
                </li>
              )}
            </ol>
            {error?.id === current.id && <p className="ds-ask__error" role="alert">{error.text}</p>}
            <footer className="ds-ask__foot">
              <div className="ds-ask__side">
                {waiting.length > 1 && (
                  <>
                    <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous question" onClick={() => page(-1)} aria-disabled={!!sending || undefined} />
                    <span><Hidden>Question </Hidden>{index + 1} of {waiting.length}</span>
                    <IconButton size="sm" icon={ArrowRight01Icon} label="Next question" onClick={() => page(1)} aria-disabled={!!sending || undefined} />
                  </>
                )}
              </div>
              <Button variant="ghost" onClick={() => fold(true)} aria-keyshortcuts="Escape">Later</Button>
            </footer>
          </Fold>
        </section>
      ) : last ? (
        <section ref={root} className={cx("ds-ask", className)} data-status="answered" aria-label="Your answers">
          {lines.map((d) => (
            <header key={d.id} className="ds-ask__head">
              <StatusGlyph status="done" />
              <div className="ds-ask__title">
                <h3 ref={d === last ? heading : undefined} tabIndex={-1}>
                  {d.agent && <span className="ds-ask__quiet">{d.agent} asked: </span>}
                  {d.question}
                </h3>
                <p>You answered: {answerLabel(d, answers[d.id])}</p>
              </div>
            </header>
          ))}
          {settled.length > KEPT && <div className="ds-ask__rest"><Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `${settled.length - KEPT} earlier`}</Button></div>}
        </section>
      ) : null}
      {/* Outside of the card, so a question that arrives when there was none is announced too */}
      <Announce>{said}</Announce>
    </>
  );
}

const css = `
.ds-ask {
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); outline: 1px solid transparent;
  border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); container-type: inline-size;
}
.ds-ask__head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; }
.ds-ask__head + .ds-ask__head { padding-top: 0; }
.ds-ask__head > .ds-glyph { margin-top: 2px; }
.ds-ask__title { flex: 1; min-width: 0; }
.ds-ask h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-ask h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-ask p { margin: 0; overflow-wrap: anywhere; }
.ds-ask__title p { color: var(--ds-muted); }
.ds-ask__quiet { color: var(--ds-muted); font-weight: 400; }
.ds-ask__options { list-style: none; margin: -4px 0 0; padding: 0 8px 8px; }
.ds-ask__outline { padding: 0 16px 12px; }
.ds-ask__row { all: unset; box-sizing: border-box; display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-ask__row:hover { background: var(--ds-subtle); }
.ds-ask__row:active { background: var(--ds-subtle-strong); }
.ds-ask__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ask__row[aria-disabled] { cursor: default; }
.ds-ask__row[data-off] { color: var(--ds-muted); background: none; }
.ds-ask__key { flex: none; display: grid; place-items: center; width: 16px; height: 20px; }
.ds-ask__option { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
.ds-ask__option .ui-bdgc { margin-inline-start: 4px; vertical-align: 1px; }
.ds-ask__preview { margin-top: 6px; padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-ask__own { display: flex; align-items: center; gap: 8px; padding: 4px 8px; }
.ds-ask__own > .ui-tfc { flex: 1; min-width: 0; }
.ds-ask .ds-ask__error { margin: 0 16px 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-ask__foot { display: flex; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-ask__side { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; margin-inline-start: -6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-ask__rest { padding: 0 8px 8px; }
@media (pointer: coarse) { .ds-ask__row { min-height: 44px; } }
`;
