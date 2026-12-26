"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { Announce, AgentMark, cx, Marked, plural, rankBy, reveal, StatusGlyph, Style, useAction, useCalmText, useControllable, useFollow, type Agent } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { Popover } from "./popover-clean";
import type { ResponseStatus } from "./response-stream";
import { Loading, Skeleton } from "./skeleton-clean";
import { TagInput } from "./tag-input-clean";
import { TextField } from "./text-field-clean";

/*
 * Mail Compose – an email an agent writes while you watch, and that becomes yours with the first key you press.
 * Built for this kit from specs/components/mail-compose.md.
 *
 * What was hard is the text with pills in it. Browsers edit such text each in their own way, so none of them does it
 * here: every edit is a change to a plain string, "Dear {first name},", and the screen is drawn from that string. A
 * pill is a run of characters that only goes as a whole, and what is sent can't differ from what is shown. The
 * exception is a keyboard that composes (accents, Chinese, most phones): it writes first, and is read afterwards.
 */

export type Mail = {
  /** Email addresses */
  to: string[];
  subject: string;
  /** Plain text. {first name} is a variable */
  body: string;
};
export type MailContact = { name: string; email: string };

export type MailComposeProps = {
  /** While the agent writes, let `body` grow. What a person types comes back through onChange */
  mail?: Mail;
  defaultMail?: Mail;
  onChange?: (mail: Mail) => void;
  status?: ResponseStatus;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What went wrong and what to do, in a sentence. Shown when failed */
  error?: string;
  /** Stop, Escape, or the first key in the subject or the text */
  onStop?: () => void;
  /** Lets the agent write it, again if there is text already. ⌘Z brings back what stood there */
  onDraft?: () => void;
  /** Names that become pills, without braces. Without them every {word} does */
  variables?: string[];
  contacts?: MailContact[];
  /** Who it is from, as text */
  from?: string;
  /** Resolves once the mail is safe with you. Reject, and it stays here, ready to be sent again */
  onSend: (mail: Mail) => unknown;
  /** Hold the mail back for `undoFor`, and take it back here. The component keeps the text, not the promise to wait */
  onUndo?: () => unknown;
  /** How long Undo is offered, in ms. It waits while someone points at it */
  undoFor?: number;
  loading?: boolean;
  className?: string;
};

const NOTHING: Mail = { to: [], subject: "", body: "" };
const ADDRESS = /^[^\s@<>(),;]+@[^\s@<>(),;]+\.[^\s@.<>(),;]{2,}$/;
/** "Mara Lind <Mara@Example.com>" is an address with a name around it. Only the domain is the same in any case */
const clean = (text: string) => (/<([^<>]+)>\s*$/.exec(text)?.[1] ?? text).trim().replace(/@.*$/, (domain) => domain.toLowerCase());
const checkAddress = (text: string): true | string => ADDRESS.test(text) || (/@/.test(text) ? `"${text}" isn't complete. An address looks like mara@example.com.` : `"${text}" isn't an address or one of your contacts.`);

/* ---------- The text ---------- */

export type MailPart = { text: string; /** Its name, if it is a pill */ variable?: string };

/** The text in runs of plain characters and pills. Joined, they are the text again */
export function mailParts(body: string, variables?: readonly string[]): MailPart[] {
  const parts: MailPart[] = [];
  let at = 0;
  for (const m of body.matchAll(/\{([^{}\n]{1,40})\}/g)) {
    if (!m[1].trim() || (variables && !variables.includes(m[1]))) continue;
    if (m.index > at) parts.push({ text: body.slice(at, m.index) });
    parts.push({ text: m[0], variable: m[1] });
    at = m.index + m[0].length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}

/** Puts `text` in place of what is between two places. A pill that is only touched goes as a whole */
export function editMail(body: string, from: number, to: number, text: string, variables?: readonly string[]): { body: string; caret: number } {
  let [a, b] = from < to ? [from, to] : [to, from];
  let at = 0;
  for (const p of mailParts(body, variables)) {
    const end = at + p.text.length;
    if (p.variable !== undefined) {
      // A caret that ended up inside a pill stands behind it
      if (a === b && a > at && a < end) a = b = end;
      if (a > at && a < end) a = at;
      if (b > at && b < end) b = end;
    }
    at = end;
  }
  return { body: body.slice(0, a) + text + body.slice(b), caret: a + text.length };
}

/** Where one step from `at` leads: over a whole pill, or over one letter, however many characters that takes */
export function stepMail(body: string, at: number, by: 1 | -1, variables?: readonly string[]): number {
  let start = 0;
  for (const p of mailParts(body, variables)) {
    const end = start + p.text.length;
    if (by < 0 ? at > start && at <= end : at >= start && at < end) {
      if (p.variable !== undefined) return by < 0 ? start : end;
      const letters = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(by < 0 ? body.slice(start, at) : body.slice(at, end))];
      return at + by * (letters.at(by < 0 ? -1 : 0)?.segment.length ?? 0);
    }
    start = end;
  }
  return at;
}

// Something for the caret to stand in where there is no letter: between two pills, in an empty last line
const SPOT = "\u200b";
const strip = (text: string) => text.replaceAll(SPOT, "");
const read = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) return strip((node as Text).data);
  if (node instanceof HTMLElement && node.dataset.variable !== undefined) return `{${node.dataset.variable}}`;
  // Only a browser puts these in, while it composes
  if (node.nodeName === "BR") return "\n";
  return [...node.childNodes].map(read).join("");
};

/** Draws the text. What hasn't changed stays, and with it a selection in it */
function paint(el: HTMLElement, body: string, variables?: readonly string[]) {
  const parts = mailParts(body, variables);
  const runs: MailPart[] = [];
  parts.forEach((p, i) => {
    if (p.variable === undefined) {
      const text = (i > 0 && p.text.startsWith("\n") ? SPOT : "") + p.text + (p.text.endsWith("\n") ? SPOT : "");
      runs.push({ text });
      return;
    }
    if (i === 0 || parts[i - 1].variable !== undefined) runs.push({ text: SPOT });
    runs.push(p);
    if (i === parts.length - 1) runs.push({ text: SPOT });
  });
  runs.forEach((run, i) => {
    const old = el.childNodes[i];
    if (run.variable === undefined) {
      if (old instanceof Text) {
        if (old.data !== run.text) old.data = run.text;
      } else el.insertBefore(document.createTextNode(run.text), old ?? null);
    } else if (!(old instanceof HTMLElement && old.dataset.variable === run.variable)) {
      const pill = document.createElement("span");
      pill.className = "ds-mail__pill";
      pill.contentEditable = "false";
      pill.dataset.variable = run.variable;
      pill.textContent = run.text;
      el.insertBefore(pill, old ?? null);
    }
  });
  while (el.childNodes.length > runs.length) el.lastChild!.remove();
}

/** Places in the string for places in the page, and back */
function offsetOf(el: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.setStart(el, 0);
  range.setEnd(node, offset);
  return read(range.cloneContents()).length;
}
function placeOf(el: HTMLElement, at: number): [Node, number] {
  let left = at;
  for (const node of el.childNodes) {
    const length = read(node).length;
    if (node instanceof Text && left <= length) {
      let i = 0;
      for (let seen = 0; seen < left || node.data[i] === SPOT; i++) if (node.data[i] !== SPOT) seen++;
      return [node, i];
    }
    left -= length;
    if (left < 0) break;
  }
  return [el, el.childNodes.length];
}
function selectionIn(el: HTMLElement | null): [number, number] | null {
  const s = document.getSelection();
  if (!el || !s?.rangeCount || !el.contains(s.anchorNode) || !el.contains(s.focusNode)) return null;
  const r = s.getRangeAt(0);
  return [offsetOf(el, r.startContainer, r.startOffset), offsetOf(el, r.endContainer, r.endOffset)];
}

export type MailTextHandle = { insert: (text: string) => void; focus: () => void };

/**
 * kernel? A field for text with variables in it. `value` is always the plain text, and pills are only how it looks.
 */
export function MailText({ value, onEdit, variables, readOnly, writing, placeholder, label, ref, body, view }: {
  value: string; onEdit: (value: string) => void; variables?: readonly string[]; readOnly?: boolean; writing?: boolean; placeholder?: string; label: string;
  ref?: RefObject<MailTextHandle | null>; body: RefObject<HTMLDivElement | null>; /** What scrolls */ view: RefObject<HTMLDivElement | null>;
}) {
  const now = useRef(value);
  const composing = useRef(false);
  const last = useRef<[number, number]>([value.length, value.length]);
  const past = useRef<{ value: string; at: number }[]>([]);
  const future = useRef<{ value: string; at: number }[]>([]);
  const kind = useRef("");
  const names = variables?.join("\n");

  useLayoutEffect(() => {
    if (!body.current || composing.current) return;
    if (value !== now.current) {
      // Someone else changed it: an agent wrote, or a template was put in. All of it is one step to undo
      if (kind.current !== "outside") past.current.push({ value: now.current, at: last.current[0] });
      kind.current = "outside";
      now.current = value;
    }
    if (read(body.current) !== value || names !== undefined) paint(body.current, value, variables);
    else if (!body.current.childNodes.length && value) paint(body.current, value, variables);
  }, [value, names]); // eslint-disable-line react-hooks/exhaustive-deps

  function select(a: number, b = a) {
    const el = body.current;
    if (!el) return;
    const s = document.getSelection();
    const [from, to] = [placeOf(el, a), placeOf(el, b)];
    s?.setBaseAndExtent(from[0], from[1], to[0], to[1]);
    last.current = [a, b];
    // The browser only scrolls to a caret it has moved itself
    const line = s?.rangeCount ? s.getRangeAt(0).getClientRects?.()[0] : undefined;
    const box = view.current?.getBoundingClientRect();
    if (!line || !box || !view.current) return;
    if (line.bottom > box.bottom - 12) view.current.scrollTop += line.bottom - box.bottom + 12;
    else if (line.top < box.top + 12) view.current.scrollTop -= box.top + 12 - line.top;
  }
  function put(next: string, caret: number, how: string) {
    if (next === now.current) return;
    // Letters of one word are one step to undo
    if (how !== kind.current || how === "step") past.current.push({ value: now.current, at: last.current[0] });
    kind.current = how;
    future.current = [];
    now.current = next;
    paint(body.current!, next, variables);
    select(caret);
    onEdit(next);
  }
  function change(from: number, to: number, text: string, how = "step") {
    const next = editMail(now.current, from, to, text, variables);
    put(next.body, next.caret, how);
  }
  function travel(back: boolean) {
    const step = (back ? past : future).current.pop();
    if (!step) return;
    (back ? future : past).current.push({ value: now.current, at: last.current[0] });
    kind.current = "";
    now.current = step.value;
    paint(body.current!, step.value, variables);
    select(Math.min(step.at, step.value.length));
    onEdit(step.value);
  }

  const act = useRef({ onBefore: (_: InputEvent) => {}, onRead: () => {} });
  act.current = {
    onBefore(e) {
      if (readOnly) return e.preventDefault();
      // It has to write into the page itself. What it wrote is read in onRead
      if (e.isComposing || e.inputType === "insertCompositionText") return;
      e.preventDefault();
      const el = body.current!;
      const [a, b] = selectionIn(el) ?? last.current;
      const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
      if (e.inputType === "insertText") return change(a, b, text, /\s/.test(text) ? "step" : "typing");
      if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") return change(a, b, "\n");
      if (e.inputType === "insertReplacementText") {
        const r = e.getTargetRanges?.()[0];
        return r && change(offsetOf(el, r.startContainer, r.startOffset), offsetOf(el, r.endContainer, r.endOffset), text);
      }
      if (!e.inputType.startsWith("delete") || e.inputType === "deleteByDrag") return;
      if (a !== b) return change(a, b, "");
      const by = e.inputType.endsWith("Forward") ? 1 : -1;
      const step = stepMail(now.current, a, by, variables);
      const pill = mailParts(now.current.slice(Math.min(a, step), Math.max(a, step)), variables)[0]?.variable !== undefined;
      // A word or a line at once: the browser knows how far that goes. Next to a pill it is the pill
      const r = pill || /^deleteContent/.test(e.inputType) ? undefined : e.getTargetRanges?.()[0];
      if (r) change(offsetOf(el, r.startContainer, r.startOffset), offsetOf(el, r.endContainer, r.endOffset), "");
      else if (step !== a) change(a, step, "", pill ? "step" : "deleting");
    },
    onRead() {
      const el = body.current!;
      const next = read(el);
      const at = selectionIn(el)?.[0] ?? next.length;
      if (next !== now.current) {
        if (kind.current !== "typing") past.current.push({ value: now.current, at: last.current[0] });
        kind.current = "typing";
        future.current = [];
        now.current = next;
        last.current = [at, at];
        onEdit(next);
      }
      if (composing.current) return;
      paint(el, next, variables);
      if (document.activeElement === el) select(at);
    },
  };
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    // React has no beforeinput that says what is about to happen
    const before = (e: Event) => act.current.onBefore(e as InputEvent);
    const start = () => void (composing.current = true);
    const end = () => {
      composing.current = false;
      act.current.onRead();
    };
    const input = () => act.current.onRead();
    const remember = () => {
      const at = document.activeElement === el && selectionIn(el);
      if (at) last.current = at;
    };
    el.addEventListener("beforeinput", before);
    el.addEventListener("compositionstart", start);
    el.addEventListener("compositionend", end);
    el.addEventListener("input", input);
    document.addEventListener("selectionchange", remember);
    return () => {
      el.removeEventListener("beforeinput", before);
      el.removeEventListener("compositionstart", start);
      el.removeEventListener("compositionend", end);
      el.removeEventListener("input", input);
      document.removeEventListener("selectionchange", remember);
    };
  }, [body]);

  useLayoutEffect(() => {
    if (!ref) return;
    ref.current = {
      insert: (text) => {
        body.current?.focus({ preventScroll: true });
        change(...last.current, text);
      },
      focus: () => {
        body.current?.focus({ preventScroll: true });
        select(...last.current);
      },
    };
  });

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || readOnly) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && /^[zy]$/i.test(e.key)) {
      e.preventDefault();
      travel(e.key.toLowerCase() === "z" && !e.shiftKey);
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !mod && !e.altKey && !e.shiftKey) {
      // Over a pill in one step, instead of one for each invisible spot beside it
      const at = selectionIn(body.current);
      if (!at || at[0] !== at[1]) return;
      const by = (e.key === "ArrowRight") === (getComputedStyle(e.currentTarget).direction !== "rtl") ? 1 : -1;
      const to = stepMail(now.current, at[0], by, variables);
      if (mailParts(now.current.slice(Math.min(at[0], to), Math.max(at[0], to)), variables)[0]?.variable === undefined) return;
      e.preventDefault();
      select(to);
    }
  }
  function onCopy(e: ClipboardEvent) {
    const at = selectionIn(body.current);
    if (!at || at[0] === at[1]) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", now.current.slice(...at));
    if (e.type === "cut" && !readOnly) change(...at, "");
  }
  return (
    <div
      ref={body} className="ds-mail__text" role="textbox" aria-multiline="true" aria-label={label} aria-readonly={readOnly || undefined} aria-busy={writing || undefined} tabIndex={0} dir="auto"
      contentEditable={!readOnly} suppressContentEditableWarning spellCheck data-placeholder={placeholder} data-empty={!value || undefined}
      onKeyDown={onKeyDown} onCopy={onCopy} onCut={onCopy} onDrop={(e) => e.preventDefault()}
      onPaste={(e) => {
        e.preventDefault();
        const text = strip(e.clipboardData.getData("text/plain")).replace(/\r\n?/g, "\n");
        if (text && !readOnly) change(...(selectionIn(body.current) ?? last.current), text);
      }}
      onClick={(e) => {
        // A pill is one thing, so a click takes all of it
        const pill = (e.target as Element).closest<HTMLElement>("[data-variable]");
        if (!pill || !body.current) return;
        const start = offsetOf(body.current, body.current, [...body.current.childNodes].indexOf(pill));
        select(start, start + read(pill).length);
      }}
    />
  );
}

/* ---------- The mail ---------- */

export function MailCompose({
  mail: mailProp, defaultMail = NOTHING, onChange, status = "done", agent = { id: "writer", name: "Writer" }, error, onStop, onDraft, variables, contacts = [], from,
  onSend, onUndo, undoFor = 10_000, loading, className,
}: MailComposeProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const nowhere = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const text = useRef<MailTextHandle>(null);
  const [mail, setMail] = useControllable<Mail>(mailProp, defaultMail, onChange);
  const { busy, error: failed, run, clearError } = useAction<"send" | "undo">(root, heading);
  const [sent, setSent] = useState<Mail | null>(null);
  const [undoable, setUndoable] = useState(false);
  const [tried, setTried] = useState<"" | "blocked" | "bare">("");

  /* ---------- Whose text it is ---------- */

  const streaming = status === "streaming";
  const calm = useCalmText(body, mail.body, status);
  // From the first key on the text is the person's: what else arrives before the agent has stopped is not shown
  const [mine, setMine] = useState<{ body: string; subject: string } | null>(null);
  const [touched, setTouched] = useState(!streaming);
  const [was, setWas] = useState(status);
  if (was !== status) {
    setWas(status);
    if (streaming) setTouched(false);
    if (streaming || was === "streaming") setMine(null);
  }
  const catching = !touched && calm.writing && status !== "stopped" && status !== "failed";
  const writing = !mine && (streaming || catching);
  const shown = mine?.body ?? (touched || (status === "done" && !catching) ? mail.body : calm.visible.replace(/\{[^{}\n]*$/, ""));
  const subject = mine?.subject ?? mail.subject;
  const { following } = useFollow(writing ? view : nowhere, 0);

  function take(next: Partial<Mail>) {
    const whole = { ...mail, body: shown, subject, ...next };
    setTouched(true);
    setTried("");
    clearError();
    if (streaming) {
      setMine({ body: whole.body, subject: whole.subject });
      if (!mine) onStop?.();
    }
    setMail(whole);
  }

  /* ---------- Sending ---------- */

  const toField = useRef<HTMLInputElement>(null);
  const reason = () => {
    const left = toField.current?.value.trim();
    if (left) return `Finish or remove "${left}" first.`;
    return !mail.to.length ? "Add someone to send it to." : !shown.trim() ? "There is no text yet." : "";
  };
  const locked = !!sent || busy === "send";
  function send() {
    if (writing || locked || busy) return;
    if (reason()) return setTried("blocked");
    if (!subject.trim() && tried !== "bare") return setTried("bare");
    const whole = { to: mail.to, subject: subject.trim(), body: shown };
    setTried("");
    void run("send", () => onSend(whole), {
      fallback: "Not sent. The mail is still here, so you can try again.",
      done: () => {
        setSent(whole);
        setUndoable(!!onUndo);
      },
    });
  }
  const undo = () => run("undo", () => onUndo?.(), { fallback: "It has already gone out.", done: () => setSent(null) });
  const note = tried === "bare" ? "There is no subject. Send again to leave it out." : tried === "blocked" ? reason() : "";

  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!e.repeat) send();
    } else if (e.key === "Escape" && streaming && !mine && onStop) {
      e.preventDefault();
      take({});
    }
  }

  if (loading) {
    return (
      <Loading className={cx("ds-mail", className)} label="Loading the mail">
        <Style name="mail-compose">{css}</Style>
        <div className="ds-mail__wait"><Skeleton line width="46%" /><Skeleton line width="62%" /></div>
        <div className="ds-mail__wait">{["34%", "92%", "84%", "58%"].map((w) => <Skeleton key={w} line={22} width={w} />)}</div>
      </Loading>
    );
  }
  const people = sent ? (sent.to.length > 1 ? `${sent.to[0]} and ${plural(sent.to.length - 1, "other")}` : sent.to[0]) : "";
  return (
    <section ref={root} className={cx("ds-mail", className)} aria-label="New mail" data-locked={locked || undefined} onKeyDown={onKeyDown}>
      <Style name="mail-compose">{css}</Style>
      <h3 ref={heading} tabIndex={-1}>{sent ? "Sent mail" : "New mail"}</h3>
      {from && <div className="ds-mail__line"><span>From</span><p>{from}</p></div>}
      <div className="ds-mail__line">
        <label htmlFor={`${uid}-to`}>To</label>
        <Recipients id={`${uid}-to`} field={toField} value={mail.to} contacts={contacts} disabled={locked} onChange={(to) => { setTried(""); clearError(); setMail({ ...mail, ...(mine ?? {}), to }); }} />
      </div>
      <div className="ds-mail__line">
        <label htmlFor={`${uid}-subject`}>Subject</label>
        <TextField id={`${uid}-subject`} value={subject} readOnly={locked} dir="auto" autoComplete="off" onChange={(e) => take({ subject: e.target.value })} />
      </div>
      <div ref={view} className="ds-mail__view" data-following={following || undefined} onPointerDown={(e) => {
        // The white below the text leads into it as well
        if (e.target !== e.currentTarget || locked) return;
        e.preventDefault();
        text.current?.focus();
      }}>
        <MailText ref={text} body={body} view={view} label="Text" value={shown} variables={variables} writing={writing} readOnly={locked} placeholder={writing ? "" : onDraft ? "Write it yourself, or let the agent draft it" : "Write something"} onEdit={(next) => take({ body: next })} />
      </div>
      {(failed || note) && <p className="ds-mail__note" data-problem={!!failed || undefined} role={failed ? "alert" : "status"}>{failed?.text ?? note}</p>}
      <footer>
        {sent ? (
          <>
            <span className="ds-mail__state"><StatusGlyph status="done" /><span>Sent to {people}</span></span>
            {undoable && (
              <span className="ds-mail__undo" style={{ "--undo": `${undoFor}ms` } as CSSProperties} data-held={busy === "undo" || undefined}>
                <Button size="sm" variant="secondary" loading={busy === "undo"} onClick={undo}>Undo</Button>
                <i aria-hidden="true" onAnimationEnd={() => setUndoable(false)} />
              </span>
            )}
          </>
        ) : (
          <>
            {writing ? (
              <><span className="ds-mail__state"><AgentMark id={agent.id} color={agent.color} working /><span>{agent.name} is writing</span></span>{onStop && streaming && <Button size="sm" variant="secondary" onClick={() => take({})} aria-keyshortcuts="Escape">Stop</Button>}</>
            ) : (
              <>
                {status === "failed" && <span className="ds-mail__state" data-problem><StatusGlyph status="failed" /><span>{error ?? "The draft broke off."}</span></span>}
                {onDraft && <Button size="sm" variant="ghost" disabled={locked} icon={<AgentMark id={agent.id} color={agent.color} />} onClick={onDraft}>{shown.trim() ? "Write it again" : "Draft it"}</Button>}
                {!!variables?.length && (
                  <DropdownMenu
                    side="top" aria-label="Variables" items={variables.map((v) => ({ label: v, onSelect: () => text.current?.insert(`{${v}}`) }))}
                    trigger={({ triggerProps }) => <Button size="sm" variant="ghost" disabled={locked} {...triggerProps}>Insert variable</Button>}
                  />
                )}
              </>
            )}
            <Button className="ds-mail__send" variant="primary" disabled={writing} loading={busy === "send"} aria-keyshortcuts="Meta+Enter Control+Enter" onClick={send}>Send</Button>
          </>
        )}
      </footer>
      <Announce>{sent ? `Sent to ${people}${undoable ? `. You can undo it for ${Math.round(undoFor / 1000)} seconds` : ""}` : writing ? `${agent.name} is writing` : status === "failed" ? `The draft broke off. ${error ?? ""}` : status === "stopped" || touched ? "" : "The draft is ready"}</Announce>
    </section>
  );
}

/* ---------- Who gets it ---------- */

function Recipients({ id, field, value, contacts, disabled, onChange }: { id: string; field: RefObject<HTMLInputElement | null>; value: string[]; contacts: MailContact[]; disabled: boolean; onChange: (to: string[]) => void }) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const left = contacts.filter((c) => !value.includes(clean(c.email)));
  // Someone who types an address means that one, not a contact whose address looks like it
  const rows = query === null || disabled || ADDRESS.test(query) ? [] : (query.includes("@") ? left.filter((c) => c.email.toLowerCase().startsWith(query.toLowerCase())) : rankBy(left, query, (c) => ({ label: c.name, more: c.email }))).slice(0, 50);
  const open = rows.length > 0;
  const active = Math.min(at, rows.length - 1);
  // The bundled field has no slot for this, but it hands out its input
  useLayoutEffect(() => {
    const el = field.current;
    if (!el || !contacts.length) return;
    el.setAttribute("role", "combobox");
    el.setAttribute("aria-autocomplete", "list");
    el.setAttribute("aria-expanded", String(open));
    if (open) {
      el.setAttribute("aria-controls", `${uid}-list`);
      el.setAttribute("aria-activedescendant", `${uid}-${active}`);
      reveal(list.current, active);
    } else ["aria-controls", "aria-activedescendant"].forEach((a) => el.removeAttribute(a));
  });
  function pick(c: MailContact) {
    const el = field.current!;
    onChange([...value, clean(c.email)]);
    // Its text is its own as well, so it is emptied the way a person would
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setQuery(null);
    setAt(0);
  }
  function onKeyDownCapture(e: KeyboardEvent) {
    if (e.target !== field.current || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowDown" || (open && e.key === "ArrowUp")) {
      e.preventDefault();
      if (!open) return setQuery(field.current!.value.trim());
      setAt((active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
    } else if (open && (e.key === "Enter" || (e.key === "Tab" && query && !e.shiftKey))) {
      e.preventDefault();
      e.stopPropagation();
      pick(rows[active]);
    }
  }
  return (
    <div
      ref={box} onKeyDownCapture={onKeyDownCapture} onBlur={() => setQuery(null)}
      onInput={(e) => { const typed = (e.target as HTMLInputElement).value.trim(); setQuery(typed || null); setAt(0); }}
    >
      <TagInput id={id} ref={field} avatar value={value} onChange={onChange} normalize={clean} validate={checkAddress} placeholder={contacts.length ? "Name or address" : "Address"} disabled={disabled} />
      <Popover open={open} onClose={() => setQuery(null)} anchor={box} offset={4} focusOnOpen={false} unstyled role="presentation" className="ds-mail__menu">
        <div ref={list} id={`${uid}-list`} role="listbox" aria-label="Contacts" className="ds-mail__list">
          {rows.map((c, i) => (
            // The focus stays in the field
            <div key={c.email} id={`${uid}-${i}`} data-index={i} role="option" tabIndex={-1} aria-selected={i === active} className="ds-mail__option" onMouseDown={(e) => e.preventDefault()} onPointerMove={() => i !== active && setAt(i)} onClick={() => pick(c)}>
              <Avatar name={c.name} size={20} aria-hidden="true" />
              <span><Marked text={c.name} query={query ?? ""} /></span>
              <span>{c.email}</span>
            </div>
          ))}
        </div>
      </Popover>
    </div>
  );
}

const css = `
.ds-mail { container-type: inline-size; display: flex; flex-direction: column; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-mail :is(p, h3) { margin: 0; }
.ds-mail h3 { height: 40px; box-sizing: border-box; padding: 10px 16px; font-size: 13px; line-height: 20px; font-weight: 500; outline: none; }
.ds-mail h3:focus-visible { border-radius: var(--ds-radius); outline: 2px solid var(--ds-focus); outline-offset: -4px; }
.ds-mail__line { display: grid; grid-template-columns: 56px minmax(0, 1fr); align-items: start; margin-inline: 16px; padding-block: 4px; border-top: 0.5px solid var(--ds-border); }
.ds-mail__line > :first-child { padding-block: 6px; color: var(--ds-muted); }
.ds-mail__line > p { padding: 6px 10px; overflow-wrap: anywhere; }
/* The card is the box, so the fields' own ones go */
.ds-mail .ui-tagc .ui-tagc__box, .ds-mail .ui-tfc .ui-tfc__box, .ds-mail .ui-tagc .ui-tagc__box:is(:hover, :focus-within), .ds-mail .ui-tfc .ui-tfc__box:is(:hover, :focus-within) { background: none; box-shadow: none; }
.ds-mail .ui-tagc[data-disabled] { opacity: 1; }
.ds-mail .ui-tagc[data-disabled] .ui-tagc__input { display: none; }
.ds-mail__line > label:has(+ * :focus) { color: var(--ds-ink); }
.ds-mail__view { box-sizing: border-box; min-height: 160px; max-height: var(--mail-height, 340px); padding: 12px 16px; border-top: 0.5px solid var(--ds-border); overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; cursor: text; }
.ds-mail__text { min-height: 22px; line-height: 22px; white-space: pre-wrap; overflow-wrap: anywhere; outline: none; caret-color: var(--ds-ink); }
.ds-mail__text[data-empty]::before { content: attr(data-placeholder); float: inline-start; height: 0; color: var(--ds-muted); pointer-events: none; }
.ds-mail__text:focus-visible { outline: none; }
.ds-mail__view:has(:focus-visible) { box-shadow: inset 0 1px 0 0 var(--ds-border-strong); }
.ds-mail__pill { padding: 1px 4px; border-radius: var(--ds-radius-sm); background: var(--ds-accent-soft); color: var(--ds-accent-ink); white-space: nowrap; cursor: default; }
.ds-mail__pill::selection { background: color-mix(in srgb, var(--ds-accent) 30%, transparent); }
.ds-mail[data-locked] :is(.ds-mail__view, .ds-mail__pill) { cursor: default; }
.ds-mail__note { padding: 0 16px 10px; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-mail__note[data-problem], .ds-mail__state[data-problem] { color: var(--ds-danger); }
.ds-mail__state[data-problem] { flex: 1 0 100%; padding-bottom: 4px; }
.ds-mail__state[data-problem] + button { margin-inline-start: -8px; }
.ds-mail > footer { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 48px; box-sizing: border-box; padding: 8px 8px 8px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-mail > footer > :first-child:not(.ds-mail__state, .ds-mail__send) { margin-inline-start: -8px; }
.ds-mail__state { display: flex; align-items: center; gap: 8px; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-mail__state > span { min-width: 0; overflow-wrap: anywhere; }
.ds-mail > footer > .ds-mail__send, .ds-mail__undo { margin-inline-start: auto; }
.ds-mail__undo { position: relative; display: inline-flex; }
/* How long is left, and the clock itself: when it is through, the button goes. It stops for someone who is about to press */
.ds-mail__undo > i { position: absolute; inset: auto 8px 3px; height: 1.5px; border-radius: 1px; background: var(--ds-muted); transform-origin: left; animation: ds-mail-undo var(--undo) linear both; pointer-events: none; }
.ds-mail__undo:is(:hover, :focus-within, [data-held]) > i { animation-play-state: paused; }
.ds-mail__wait { display: grid; gap: 14px; padding: 16px; }
.ds-mail__wait + .ds-mail__wait { min-height: 180px; align-content: start; gap: 4px; border-top: 0.5px solid var(--ds-border); }
.ds-mail__menu { width: 320px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-mail__list { position: relative; max-height: 236px; box-sizing: border-box; padding: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-mail__option { display: flex; align-items: center; gap: 8px; min-height: 32px; box-sizing: border-box; padding: 6px 8px; border-radius: calc(var(--ds-radius-lg) - 4px); white-space: nowrap; cursor: pointer; outline: none; }
.ds-mail__option:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-mail__option[aria-selected="true"] { background: var(--ds-subtle-strong); }
.ds-mail__option > span:nth-last-child(-n+2) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-mail__option > span:last-child { color: var(--ds-muted); font-size: 12px; }
@keyframes ds-mail-undo { to { transform: scaleX(0); } }
@media (pointer: coarse) { .ds-mail__text { font-size: 16px; line-height: 26px; } .ds-mail__option { min-height: 44px; } }
/* The bar is a clock, so it keeps running, only in steps */
@media (prefers-reduced-motion: reduce) { .ds-mail__undo > i { animation-timing-function: steps(5, end); } }
`;
