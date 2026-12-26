"use client";

import { useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, ArrowDown01Icon, ArrowUp02Icon, Attachment01Icon, Cancel01Icon, File01Icon, PlusSignIcon, StopIcon } from "@hugeicons/core-free-icons";
import { Announce, cx, Hidden, plural, Style, useAction, useControllable, useGlide, useSize, Marked, rankBy, reveal } from "@/kernel";
import { Button } from "./button-clean";
import { DropdownMenu, type DropdownMenuItem } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { ModelPicker, type ModelPickerProps } from "./model-picker";
import { Popover } from "./popover-clean";
import { Spinner } from "./spinner-clean";
import { TextArea } from "./text-area-clean";

/*
 * Chat Composer – the field an AI product lives in: write, attach, point at things with @ and /, send, stop.
 * Built for this kit from specs/components/chat-composer.md. "@ and / open one menu in one place" is an idea from
 * Beautiful UI's Prompt Bar (MIT).
 *
 * What was hard is never losing or sending words by accident. Enter belongs to the keyboard while it composes, text
 * and attachments stay until the message has gone through, what is typed meanwhile stays as well, and Send and Stop
 * share one place, where the second click of a double click does nothing.
 */

/** A file, a picture, or anything else that goes along, such as a chart's range */
export type ComposerAttachment = {
  id: string;
  name: string;
  /** Quiet text after the name: "2.4 MB", "Mar 3 to 9" */
  detail?: string;
  /** A picture's address, for a small preview */
  preview?: string;
  /** 16px, in place of the file icon */
  icon?: ReactNode;
  status?: "ready" | "uploading" | "failed";
};
export type ComposerMode = { id: string; label: string; description?: string; icon?: DropdownMenuItem["icon"] };
/** A button in the row. With `on` it is a switch */
export type ComposerTool = { id: string; label: string; icon: DropdownMenuItem["icon"]; on?: boolean; onSelect: () => void };
/** Something a person can point at: @ for people, files and agents, / for commands */
export type ComposerReference = { id: string; label: string; hint?: string; icon?: ReactNode; trigger?: "@" | "/" };
export type ComposerMessage = { text: string; attachments: ComposerAttachment[]; mode?: string; /** Ids of the references still in the text */ references: string[] };

export type ChatComposerProps = {
  /** The draft. Keep it wherever it should survive a reload, and hand it back in */
  value?: string;
  defaultValue?: string;
  onChange?: (text: string) => void;
  /** Resolves once the message is safe: then text and attachments go. Reject, and both stay where they are */
  onSend: (message: ComposerMessage) => unknown;
  /** An answer is on its way. Send becomes Stop */
  running?: boolean;
  onStop?: () => unknown;
  attachments?: ComposerAttachment[];
  onAttachmentsChange?: (attachments: ComposerAttachment[]) => void;
  /** Files that were chosen, pasted or dropped. Add them to attachments, upload them. Leave it out to take none */
  onAttach?: (files: File[]) => void;
  /** Offers "Try again" on an attachment that failed */
  onRetry?: (id: string) => void;
  /** For the file dialog, such as "image/*,.pdf" */
  accept?: string;
  modes?: ComposerMode[];
  mode?: string;
  defaultMode?: string;
  onModeChange?: (id: string) => void;
  model?: ModelPickerProps;
  tools?: ComposerTool[];
  references?: ComposerReference[];
  /** Something you know that stands in the way: "You're offline. This is sent once you're back" */
  error?: string;
  placeholder?: string;
  /** Names the field */
  "aria-label"?: string;
  disabled?: boolean;
  /** The text field itself, to put the focus there */
  ref?: Ref<HTMLTextAreaElement>;
  className?: string;
};

/** The @word or /word that ends at the caret. Not in the middle of a word, so addresses and paths stay text */
export function tokenAt(text: string, caret: number) {
  const hit = /(^|\s)([@/])([\p{L}\p{M}\p{N}_-]*)$/u.exec(text.slice(0, caret));
  return hit && { start: caret - hit[3].length - 1, trigger: hit[2] as "@" | "/", query: hit[3] };
}
const written = (r: ComposerReference) => `${r.trigger ?? "@"}${r.label}`;
/** Which references the text still names. "@Anna" doesn't name Ann */
export function named(text: string, references: ComposerReference[]) {
  const names = (r: ComposerReference) => {
    const at = [...text.matchAll(new RegExp(written(r).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gu"))];
    return at.some((m) => (m.index === 0 || /\s/.test(text[m.index - 1])) && !/^[\p{L}\p{M}\p{N}_-]/u.test(text.slice(m.index + m[0].length)));
  };
  return references.filter(names).map((r) => r.id);
}

export function ChatComposer({
  value, defaultValue = "", onChange, onSend, running = false, onStop, attachments = NONE, onAttachmentsChange, onAttach, onRetry, accept,
  modes = NONE, mode: modeProp, defaultMode, onModeChange, model, tools = NONE, references = NONE, error, placeholder = "Write a message",
  "aria-label": label = "Message", disabled = false, ref, className,
}: ChatComposerProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useControllable(value, defaultValue, onChange);
  const [mode, setMode] = useControllable<string>(modeProp, defaultMode ?? modes[0]?.id ?? "", onModeChange);
  const { busy, error: failed, run, clearError } = useAction<"send" | "stop">(root);
  // What stands there when the answer to "send" comes, not when it was asked
  const latest = useRef({ draft, attachments });
  latest.current = { draft, attachments };

  /* ---------- Sending ---------- */

  // Someone tried and couldn't: now the reason is shown, until it is gone
  const [tried, setTried] = useState(false);
  const broken = attachments.find((a) => a.status === "failed");
  const uploading = attachments.filter((a) => a.status === "uploading").length;
  const reason = running ? "Your text stays here until this answer is done or stopped."
    : broken ? `${broken.name} didn't upload. ${onRetry ? "Try again or remove it" : "Remove it"} to send.`
      : uploading ? `Waiting for ${plural(uploading, "upload")}.` : null;
  const empty = !draft.trim() && !attachments.length;
  if (tried && !reason) setTried(false);

  function send() {
    if (disabled || busy || empty) return;
    if (reason) return setTried(true);
    const sent = draft;
    const ids = new Set(attachments.map((a) => a.id));
    run("send", () => onSend({ text: sent.trim(), attachments, mode: mode || undefined, references: named(sent, references) }), {
      fallback: "Not sent. Your message is still here, so you can try again.",
      done: () => {
        const now = latest.current;
        // What was typed while it was on its way is the next message
        if (now.draft.startsWith(sent)) setDraft(now.draft.slice(sent.length).trimStart());
        if (ids.size) onAttachmentsChange?.(now.attachments.filter((a) => !ids.has(a.id)));
      },
    });
  }
  const stop = () => onStop && run("stop", onStop, { fallback: "It didn't stop. Try again." });

  /* ---------- @ and / ---------- */

  const [caret, setCaret] = useState(-1);
  const [dismissed, setDismissed] = useState(-1);
  const [at, setAt] = useState<string | null>(null);
  const place = useRef<number | null>(null);
  const token = caret < 0 || !references.length ? null : tokenAt(draft, caret);
  const rows = token ? rankBy(references.filter((r) => (r.trigger ?? "@") === token.trigger), token.query, (r) => ({ label: r.label, more: r.hint })).slice(0, 50) : NONE;
  const open = !!token && token.start !== dismissed && rows.length > 0 && !disabled;
  const active = Math.max(0, rows.findIndex((r) => r.id === at));
  const list = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useGlide(list, { duration: 160, enabled: wasOpen.current });
  useLayoutEffect(() => {
    wasOpen.current = open;
    if (open) reveal(list.current, active);
  }, [open, active]);
  useLayoutEffect(() => {
    if (place.current === null) return;
    field.current?.setSelectionRange(place.current, place.current);
    setCaret(place.current);
    place.current = null;
  }, [draft]);

  function pick(r: ComposerReference) {
    if (!token) return;
    const rest = draft.slice(caret);
    const text = `${written(r)}${/^\s/.test(rest) ? "" : " "}`;
    place.current = token.start + written(r).length + 1;
    setAt(null);
    setDraft(draft.slice(0, token.start) + text + rest);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter, arrows and Escape belong to the keyboard while it composes. Safari ends the composition first and
    // only then sends the Enter that ended it: that one carries 229
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setAt(rows[(active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].id);
    } else if (open && (e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
      e.preventDefault();
      pick(rows[active]);
    } else if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      // A key held down a moment too long after picking something is not a wish to send
      if (!e.repeat) send();
    }
  }

  /* ---------- Attachments ---------- */

  const [over, setOver] = useState(false);
  const takes = !!onAttach && !disabled;
  function onPaste(e: ClipboardEvent) {
    const pasted = [...e.clipboardData.files];
    // Cells and paragraphs come as text and as a picture of it. Then the text is meant
    if (!takes || !pasted.length || e.clipboardData.getData("text/plain")) return;
    e.preventDefault();
    onAttach(pasted);
  }
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!takes || !e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false);
      if (!takes || !e.dataTransfer.files.length) return;
      e.preventDefault();
      onAttach([...e.dataTransfer.files]);
      field.current?.focus();
    },
  };
  function remove(id: string) {
    onAttachmentsChange?.(attachments.filter((a) => a.id !== id));
    field.current?.focus();
  }

  /* ---------- The row ---------- */

  const current = modes.find((m) => m.id === mode);
  const line = useRef<HTMLDivElement>(null);
  const { width } = useSize(line);
  // Tools go into the plus menu from the last to the first, then the mode. The model and Send always stay
  const steps = tools.length + (modes.length ? 1 : 0);
  const fits = [width, current?.label, model?.value, model?.models.length, model?.settings?.thinking, steps].join("|");
  const [fold, setFold] = useState({ fits, moved: 0 });
  const moved = fold.fits === fits ? Math.min(fold.moved, steps) : 0;
  useLayoutEffect(() => {
    const el = line.current;
    if (el && moved < steps && el.scrollWidth > el.clientWidth) setFold({ fits, moved: moved + 1 });
  });
  const stay = Math.max(0, tools.length - moved);
  const modeMoved = moved > tools.length;
  const modeItems: DropdownMenuItem[] = modes.map((m) => ({ label: m.label, description: m.description, icon: m.icon, checked: m.id === mode, onSelect: () => setMode(m.id) }));
  const plus: DropdownMenuItem[] = [
    ...(onAttach ? [{ label: "Attach files", icon: Attachment01Icon as DropdownMenuItem["icon"], onSelect: () => files.current?.click() }] : []),
    ...tools.slice(stay).map((t): DropdownMenuItem => ({ label: t.label, icon: t.icon, checked: t.on, type: "checkbox", onSelect: t.onSelect })),
    ...(modeMoved ? [{ label: "Mode", description: current?.label, icon: current?.icon, submenu: modeItems }] : []),
  ];

  const phase = busy === "send" ? "sending" : busy === "stop" ? "stopping" : running ? "running" : "ready";
  const idle = disabled || phase === "sending" || phase === "stopping" || (phase === "running" ? !onStop : empty || !!reason);
  const problem = failed?.text ?? error;
  return (
    <div
      ref={root} className={cx("ds-composer", className)} data-over={over || undefined} data-disabled={disabled || undefined} {...drop}
      onPointerDown={(e) => {
        // Anywhere in the white leads into the field. Its own menus are children for React, not for the eye
        const el = e.target as HTMLElement;
        if (disabled || e.button !== 0 || !root.current?.contains(el) || el.closest("button, a, input, textarea, label, li, [popover], [role]")) return;
        e.preventDefault();
        field.current?.focus();
      }}
    >
      <Style name="chat-composer">{css}</Style>
      {attachments.length > 0 && (
        <ul className="ds-composer__files" aria-label="Attachments">
          {attachments.map((a) => (
            <li key={a.id} className="ds-composer__file" data-status={a.status}>
              <span className="ds-composer__lead" aria-hidden="true">
                {a.status === "uploading" ? <Spinner size={14} /> : a.status === "failed" ? <HugeiconsIcon icon={AlertCircleIcon} size={16} strokeWidth={1.8} />
                  : a.preview ? <img src={a.preview} alt="" /> : a.icon ?? <HugeiconsIcon icon={File01Icon} size={16} strokeWidth={1.8} />}
              </span>
              <span className="ds-composer__name" title={a.name}>{a.name}</span>
              {a.status === "uploading" && <Hidden>, uploading</Hidden>}
              {a.status === "failed" ? (
                <>
                  <span className="ds-composer__detail">Failed</span>
                  {onRetry && <Button size="sm" variant="ghost" onClick={() => onRetry(a.id)} aria-label={`Try again to upload ${a.name}`}>Try again</Button>}
                </>
              ) : a.detail && <span className="ds-composer__detail">{a.detail}</span>}
              {onAttachmentsChange && <IconButton size="sm" icon={Cancel01Icon} label={`Remove ${a.name}`} disabled={disabled || busy === "send"} onClick={() => remove(a.id)} />}
            </li>
          ))}
        </ul>
      )}
      <TextArea
        ref={(el) => {
          field.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        minRows={1} maxRows={8} value={draft} disabled={disabled} placeholder={placeholder} aria-label={label} enterKeyHint="send"
        role={references.length ? "combobox" : undefined} aria-autocomplete={references.length ? "list" : undefined} aria-expanded={references.length ? open : undefined}
        aria-controls={open ? `${uid}-list` : undefined} aria-activedescendant={open ? `${uid}-${active}` : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          setCaret(e.target.selectionEnd);
          setAt(null);
          clearError();
        }}
        onSelect={(e) => {
          const { selectionStart: from, selectionEnd: to } = e.currentTarget;
          setCaret(from === to ? to : -1);
          // Another word, another chance: Escape only counts for the word it was pressed in
          if (dismissed >= 0 && tokenAt(e.currentTarget.value, to)?.start !== dismissed) setDismissed(-1);
        }}
        onBlur={() => setCaret(-1)} onKeyDown={onKeyDown} onPaste={onPaste}
      />
      {(problem || (tried && reason)) && (
        <p className="ds-composer__note" data-problem={!!problem || undefined} role={problem ? "alert" : "status"}>{problem ?? reason}</p>
      )}
      <div ref={line} className="ds-composer__row" data-tight={moved >= steps || undefined}>
        {plus.length === 1 && onAttach ? <IconButton icon={PlusSignIcon} label="Attach files" disabled={disabled} onClick={plus[0].onSelect} />
          : plus.length > 0 && (
            <DropdownMenu
              side="top" aria-label="Add" items={plus}
              trigger={({ open, triggerProps }) => <IconButton icon={PlusSignIcon} label="Add" title={open ? "" : undefined} disabled={disabled} {...triggerProps} />}
            />
          )}
        {modes.length > 0 && !modeMoved && (
          <DropdownMenu
            side="top" aria-label="Mode" items={modeItems}
            trigger={({ triggerProps }) => (
              <Button variant="ghost" disabled={disabled} aria-label={`Mode: ${current?.label ?? "none"}`} iconRight={<HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.8} />} {...triggerProps}>
                {current?.label ?? "Mode"}
              </Button>
            )}
          />
        )}
        {tools.slice(0, stay).map((t) => <IconButton key={t.id} icon={t.icon} label={t.label} pressed={t.on} disabled={disabled} onClick={t.onSelect} />)}
        <span className="ds-composer__gap" />
        {model && <ModelPicker side="top" align="end" disabled={disabled} {...model} />}
        <IconButton
          className="ds-composer__send" variant="primary" data-phase={phase} aria-disabled={idle || undefined}
          icon={phase === "sending" || phase === "stopping" ? <Spinner size={14} /> : phase === "running" ? <HugeiconsIcon icon={StopIcon} size={14} fill="currentColor" /> : ArrowUp02Icon}
          label={{ sending: "Sending", stopping: "Stopping", running: "Stop", ready: "Send" }[phase]}
          onClick={(e) => {
            if (e.detail > 1 || disabled) return;
            if (phase === "running") return void stop();
            send();
            field.current?.focus();
          }}
        />
      </div>
      {over && <div className="ds-composer__drop" aria-hidden="true">Drop to attach</div>}
      {onAttach && (
        <input
          ref={files} type="file" multiple hidden accept={accept} aria-label="Attach files" tabIndex={-1}
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])];
            // Empty again, so the same file can be chosen twice in a row
            e.target.value = "";
            if (chosen.length) onAttach(chosen);
            field.current?.focus();
          }}
        />
      )}
      <Popover open={open} onClose={() => setDismissed(token?.start ?? -1)} anchor={root} side="top" offset={4} focusOnOpen={false} unstyled role="presentation" className="ds-composer__menu">
        <div ref={list} id={`${uid}-list`} role="listbox" aria-label={token?.trigger === "/" ? "Commands" : "References"} className="ds-composer__list">
          {rows.map((r, i) => (
            <div
              key={r.id} id={`${uid}-${i}`} data-index={i} role="option" tabIndex={-1} aria-selected={i === active} className="ds-composer__option"
              // The focus stays in the text
              onMouseDown={(e) => e.preventDefault()} onPointerMove={() => i !== active && setAt(r.id)} onClick={() => pick(r)}
            >
              {i === active && <span className="ds-composer__light" data-glide="light" />}
              {r.icon && <span className="ds-composer__lead">{r.icon}</span>}
              <span className="ds-composer__name"><Marked text={r.label} query={token?.query ?? ""} /></span>
              {r.hint && <span className="ds-composer__detail">{r.hint}</span>}
            </div>
          ))}
        </div>
        <p className="ds-composer__keys" aria-hidden="true"><span><Kbd keys="enter" /> Insert</span><span><Kbd keys="esc" /> Keep as text</span></p>
      </Popover>
      <Announce>{open ? plural(rows.length, "suggestion") : phase === "sending" ? "Sending" : ""}</Announce>
    </div>
  );
}

const NONE: never[] = [];

const css = `
.ds-composer {
  position: relative; display: grid; grid-template-columns: minmax(0, 1fr); box-sizing: border-box; min-width: 0; padding: 4px; cursor: text;
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: calc(var(--ds-radius) + 4px); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent;
  transition: box-shadow 140ms ease;
}
.ds-composer p { margin: 0; }
.ds-composer:hover { box-shadow: 0 0 0 0.5px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-composer:has(textarea:focus) { box-shadow: 0 0 0 1px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-composer[data-disabled] { cursor: not-allowed; }
/* The composer is the box, so the field's own one goes */
.ds-composer .ui-tac .ui-tac__box, .ds-composer .ui-tac .ui-tac__box:hover, .ds-composer .ui-tac .ui-tac__box:focus-within { background: none; box-shadow: none; }
.ds-composer .ui-tac[data-disabled] .ui-tac__box { background: none; box-shadow: none; }
.ds-composer .ui-tac__input { padding: 6px 8px 8px; }

.ds-composer__files { display: flex; flex-wrap: wrap; gap: 4px; max-height: 146px; margin: 0; padding: 4px 4px 2px; list-style: none; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-composer__file { display: flex; align-items: center; gap: 6px; box-sizing: border-box; min-width: 0; max-width: 100%; height: 28px; padding-inline: 8px 2px; border-radius: var(--ds-radius); background: var(--ds-subtle-strong); cursor: default; }
.ds-composer__file > :last-child:not(button) { margin-inline-end: 6px; }
.ds-composer__lead { display: grid; place-items: center; flex: none; width: 16px; height: 16px; color: var(--ds-muted); }
.ds-composer__lead:has(> img) { width: 20px; height: 20px; margin-inline-start: -4px; }
.ds-composer__lead > img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 4px; }
.ds-composer__file[data-status="failed"] .ds-composer__lead, .ds-composer__file[data-status="failed"] .ds-composer__detail { color: var(--ds-danger); }
.ds-composer__name { min-width: 0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-composer__detail { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-composer .ds-composer__note { padding: 0 8px 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-composer .ds-composer__note[data-problem] { color: var(--ds-danger); }

.ds-composer__row { display: flex; align-items: center; gap: 2px; min-width: 0; }
.ds-composer__row > * { flex: none; }
.ds-composer__row > .ds-composer__gap { flex: 1 0 8px; }
.ds-composer__row[data-tight] > .ds-model { flex: 0 1 auto; }
.ds-composer__send { margin-inline-start: 6px; }
.ds-composer__send[aria-disabled] { cursor: default; }
.ds-composer__send[aria-disabled][data-phase="ready"] { color: var(--ds-muted); background: var(--ds-subtle-strong); box-shadow: none; }
.ds-composer__drop { position: absolute; inset: 0; z-index: 1; display: grid; place-items: center; border-radius: inherit; font-weight: 500; color: var(--ds-accent-ink); background: var(--ds-surface); box-shadow: inset 0 0 0 1.5px var(--ds-accent); pointer-events: none; }

.ds-composer__menu { display: flex; flex-direction: column; width: 320px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; cursor: default; }
.ds-composer__list { position: relative; min-height: 0; max-height: 236px; box-sizing: border-box; padding: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-composer__option { position: relative; display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 32px; padding: 6px 8px; border-radius: calc(var(--ds-radius-lg) - 4px); cursor: pointer; user-select: none; outline: none; }
.ds-composer__option:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-composer__option > :not(.ds-composer__light) { position: relative; }
.ds-composer__option > .ds-composer__detail, .ds-composer__file > .ds-composer__detail { flex: 0 1000 auto; }
.ds-composer__light { position: absolute; inset: 0; border-radius: inherit; background: var(--ds-subtle-strong); }
.ds-composer .ds-composer__keys { display: flex; gap: 16px; padding: 8px 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-composer__keys > span { display: inline-flex; align-items: center; gap: 6px; }
@media (pointer: coarse) {
  .ds-composer__file { height: 36px; }
  .ds-composer__option { min-height: 44px; font-size: 15px; }
  .ds-composer .ds-composer__keys { display: none; }
}
@media (prefers-reduced-motion: reduce) { .ds-composer { transition: none; } }
`;
