"use client";

import { Mic01Icon, NoteEditIcon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, RichText, StatusGlyph, Style, useAction, useCalmText, useControllable, useFollow, type Agent } from "@/kernel";
import { Button } from "./button-clean";
import { ChatComposer } from "./chat-composer";
import { CodeBlock } from "./code-block-clean";
import { IconButton } from "./icon-button-clean";
import { MessageActions } from "./message-actions-clean";
import type { ResponseStatus } from "./response-stream";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Writing Assistant – a small chat for drafting: pick a suggestion, type, or say it.
 * Built for this kit from specs/components/writing-assistant.md.
 *
 * What was hard is speech. A recognizer changes its mind until a sentence is over, so what it only guesses stands in
 * gray above the field, and only what it is sure of goes into the field, as text like any other: it can be changed, and
 * nothing is sent until somebody sends it. Where the browser can't listen there is no microphone, and nothing else is
 * different.
 */

/* ---------- Dictation (kernel? any field could take it) ---------- */

/** Something that turns speech into text: the browser, or your own service */
export type Dictation = {
  /** Starts to listen and returns how to stop. After stop() a last sentence may still come; after stop(true) nothing does */
  start: (on: {
    /** `final` words won't change anymore. The others replace the guess before */
    words: (text: string, final: boolean) => void;
    /** It stopped, by itself or because it was told to. `problem` is a sentence that says what to do */
    end: (problem?: string) => void;
  }) => (now?: boolean) => void;
};

type Heard = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
type Recognizer = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void };
const recognizer = () => {
  const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const PROBLEM: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it next to the page's address, then try again.",
  "service-not-allowed": "This browser doesn't allow dictation here. You can type instead.",
  "audio-capture": "No microphone was found. Plug one in, or type instead.",
  "no-speech": "Nothing was heard. Try again a little closer to the microphone.",
  network: "Dictation needs a connection. What you said so far is in the field.",
};

/**
 * The browser's own speech recognition, or null where there is none. Some browsers send the sound to their maker to
 * turn it into text: say so in your product, or bring a service of your own
 */
export function browserDictation(lang?: string): Dictation | null {
  const Recognition = typeof window === "undefined" ? undefined : recognizer();
  if (!Recognition) return null;
  return {
    start(on) {
      const r = new Recognition();
      let problem: string | undefined;
      r.lang = lang ?? (document.documentElement.lang || navigator.language);
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let guess = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const said = e.results[i][0].transcript;
          if (e.results[i].isFinal) on.words(said, true);
          else guess += said;
        }
        on.words(guess, false);
      };
      r.onerror = (e) => void (problem = e.error === "aborted" ? undefined : (PROBLEM[e.error] ?? "Dictation stopped. Try again, or type instead."));
      r.onend = () => on.end(problem);
      r.start();
      return (now) => (now ? r.abort() : r.stop());
    },
  };
}

/** Puts spoken words into a text, with a space on each side where one belongs */
export function addSpoken(text: string, spoken: string, at = text.length): { text: string; at: number } {
  const words = spoken.trim();
  if (!words) return { text, at };
  const [before, after] = [text.slice(0, at), text.slice(at)];
  const put = `${before && !/\s$/.test(before) ? " " : ""}${words}`;
  return { text: `${before}${put}${after && !/^[\s.,;:!?)]/.test(after) ? " " : ""}${after}`, at: before.length + put.length };
}

/** Listening as state: whether it does, what it guesses right now, and what went wrong. `onWords` gets what is certain */
function useDictation(source: Dictation | null, onWords: (words: string) => void) {
  const [listening, setListening] = useState(false);
  const [guess, setGuess] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const take = useRef<{ stop: (now?: boolean) => void; guess: string } | null>(null);
  const report = useRef(onWords);
  report.current = onWords;
  useEffect(() => () => {
    const t = take.current;
    take.current = null;
    t?.stop(true);
  }, []);
  function start() {
    if (take.current || !source) return;
    const mine = { stop: (_?: boolean) => {}, guess: "" };
    take.current = mine;
    setProblem(null);
    setGuess("");
    setListening(true);
    const end = (text?: string) => {
      if (take.current !== mine) return;
      take.current = null;
      // A sentence that was never finished is still something somebody said
      if (mine.guess) report.current(mine.guess);
      setGuess("");
      setListening(false);
      setProblem(text ?? null);
    };
    try {
      mine.stop = source.start({
        words: (text, final) => {
          if (take.current !== mine) return;
          mine.guess = final ? "" : text.trim();
          setGuess(mine.guess);
          if (final && text.trim()) report.current(text.trim());
        },
        end,
      });
    } catch {
      end("Dictation didn't start. Try again, or type instead.");
    }
  }
  /** Ends it at once and hands back what was only guessed */
  function cut(): string {
    const mine = take.current;
    take.current = null;
    mine?.stop(true);
    setGuess("");
    setListening(false);
    return mine?.guess ?? "";
  }
  return { listening, guess, problem, start, stop: () => take.current?.stop(), cut, forget: () => setProblem(null) };
}

/* ---------- The assistant ---------- */

export type AssistantMessage = {
  id: string;
  from: "person" | "assistant";
  text: string;
  /** Of an answer. Leave it out once it is done */
  status?: ResponseStatus;
  /** What went wrong and what to do, in a sentence. Shown when failed */
  error?: string;
};

export type WritingAssistantProps = {
  agent?: Pick<Agent, "id" | "name" | "color">;
  messages?: AssistantMessage[];
  /** Over the suggestions, while there are no messages */
  greeting?: string;
  hint?: string;
  /** Sent as they are when clicked */
  suggestions?: string[];
  /** Resolves once the message is safe. Reject, and it stays in the field */
  onSend: (text: string) => unknown;
  draft?: string;
  defaultDraft?: string;
  onDraftChange?: (text: string) => void;
  /** Also on Escape */
  onStop?: () => unknown;
  onContinue?: (id: string) => void;
  onRetry?: (id: string) => void;
  /** Puts an answer into whatever is being written */
  onInsert?: (text: string, id: string) => void;
  /** Starts over. Without it there is no such button */
  onNew?: () => void;
  /** Left out, the browser's own. null for none */
  dictation?: Dictation | null;
  placeholder?: string;
  /** Something that stands in the way of sending: "You're offline" */
  error?: string;
  loading?: boolean;
  className?: string;
};

const never = () => () => {};
const ASSISTANT = { id: "writer", name: "Writer" };

export function WritingAssistant({
  agent = ASSISTANT, messages = [], greeting = "What should we write?", hint, suggestions = [], onSend, draft: draftProp, defaultDraft = "", onDraftChange, onStop, onContinue, onRetry, onInsert, onNew,
  dictation: given, placeholder = "Ask for a draft or a change", error, loading, className,
}: WritingAssistantProps) {
  const root = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useControllable(draftProp, defaultDraft, onDraftChange);
  const { busy, error: failed, run, clearError } = useAction(root, field);

  // On the server and in the first render there is no microphone, or the page would not match
  const able = useSyncExternalStore(never, () => !!recognizer(), () => false);
  const own = useRef<Dictation | null>(null);
  if (given === undefined && able) own.current ??= browserDictation();
  const source = given === undefined ? (able ? own.current : null) : given;

  /* ---------- What was said ---------- */

  // Where the next words go: at the caret, or behind the words before them
  const spot = useRef<number | null>(null);
  const restore = useRef(false);
  const latest = useRef(draft);
  latest.current = draft;
  const ear = useDictation(source, (words) => {
    const next = addSpoken(latest.current, words, Math.min(spot.current ?? Infinity, latest.current.length));
    latest.current = next.text;
    spot.current = next.at;
    restore.current = true;
    setDraft(next.text);
  });
  useEffect(() => {
    // Setting the text moved the caret to its end
    if (!restore.current || spot.current === null) return;
    restore.current = false;
    if (document.activeElement === field.current) field.current?.setSelectionRange(spot.current, spot.current);
  }, [draft]);
  function listen() {
    if (ear.listening) {
      ear.stop();
      // Now it is a text to go over
      return field.current?.focus();
    }
    spot.current = document.activeElement === field.current || spot.current !== null ? (field.current?.selectionEnd ?? null) : null;
    ear.start();
  }

  /* ---------- The conversation ---------- */

  const last = messages[messages.length - 1];
  const running = messages.some((m) => m.status === "streaming");
  const { following, unseen, jump } = useFollow(view, messages.length);
  // What stands gray and black on the screen is what goes out
  function send(text: string) {
    const more = ear.cut();
    spot.current = null;
    return onSend(addSpoken(text, more).text);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (ear.listening) ear.stop();
    else if (running && onStop) void run("stop", onStop);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  if (loading) {
    return (
      <Loading className={cx("ds-write", className)} label="Loading the conversation">
        <Style name="writing-assistant">{css}</Style>
        <div className="ds-write__card">
          <header><Skeleton width={16} height={16} radius={4} /><Skeleton line width={72} /></header>
          <div className="ds-write__view"><div className="ds-write__list"><div className="ds-write__mine"><Skeleton width={160} height={32} radius={10} /></div><div>{["96%", "88%", "52%"].map((w) => <Skeleton key={w} line={21} width={w} />)}</div></div></div>
          <div className="ds-write__box" />
        </div>
      </Loading>
    );
  }

  const trouble = failed?.text ?? ear.problem ?? error;
  return (
    <section ref={root} className={cx("ds-write", className)} aria-label={agent.name} onKeyDown={onKeyDown}>
      <Style name="writing-assistant">{css}</Style>
      <i className="ds-write__glow" aria-hidden="true" data-quiet={messages.length > 0 || undefined} data-live={running || undefined} />
      <div className="ds-write__card">
        <header>
          <AgentMark id={agent.id} color={agent.color} />
          <h3 title={agent.name}>{agent.name}</h3>
          {onNew && messages.length > 0 && <IconButton size="sm" icon={NoteEditIcon} label="New chat" onClick={() => { onNew(); field.current?.focus(); }} />}
        </header>
        {!messages.length ? (
          <div className="ds-write__hello">
            <p>{greeting}</p>
            {hint && <p>{hint}</p>}
            {suggestions.length > 0 && (
              <ul aria-label="Suggestions">
                {suggestions.map((s) => <li key={s}><Button size="sm" variant="secondary" loading={busy === s} disabled={!!busy} title={s} onClick={() => void run(s, () => send(s), { fallback: "Not sent. Try again." })}>{s}</Button></li>)}
              </ul>
            )}
          </div>
        ) : (
          <div className="ds-write__talk">
            <div ref={view} className="ds-write__view" tabIndex={0} role="log" aria-live="off" aria-label="Conversation">
              <div className="ds-write__list">
                {messages.map((m) => m.from === "person" ? <div key={m.id} className="ds-write__mine"><p dir="auto">{m.text}</p></div> : <Answer key={m.id} message={m} agent={agent} onContinue={onContinue} onRetry={onRetry} onInsert={onInsert} />)}
              </div>
            </div>
            {!following && <Button className="ds-write__jump" size="sm" variant="secondary" onClick={jump}>{unseen ? `${unseen} new` : "To the end"}</Button>}
          </div>
        )}
        <div
          className="ds-write__foot"
          onSelect={(e) => { if (e.target === field.current) spot.current = field.current.selectionEnd; }}
        >
          <Fold open={ear.listening}>
            <p className="ds-write__hear" aria-hidden="true"><i /><i /><i /><span dir="auto">{ear.guess || "Listening"}</span></p>
          </Fold>
          <ChatComposer
            ref={field} value={draft} onChange={(text) => { setDraft(text); if (failed) clearError(); if (ear.problem) ear.forget(); }} onSend={(m) => send(m.text)}
            running={running} onStop={onStop} placeholder={placeholder} error={trouble} aria-label={`Message to ${agent.name}`}
            tools={source ? [{ id: "speech", label: ear.listening ? "Stop dictating" : "Dictate", icon: Mic01Icon, on: ear.listening, onSelect: listen }] : []}
          />
        </div>
      </div>
      <Announce wait={300}>{ear.listening ? "Listening" : last?.from !== "assistant" || last.status === "streaming" ? "" : last.status === "failed" ? "The answer broke off" : last.status === "stopped" ? "Answer stopped" : `${agent.name}: ${last.text}`}</Announce>
    </section>
  );
}

function Answer({ message: m, agent, onContinue, onRetry, onInsert }: { message: AssistantMessage; agent: Pick<Agent, "name" | "id" | "color"> } & Pick<WritingAssistantProps, "onContinue" | "onRetry" | "onInsert">) {
  const body = useRef<HTMLDivElement>(null);
  const status = m.status ?? "done";
  const { visible, writing } = useCalmText(body, m.text, status);
  return (
    <article className="ds-write__answer" aria-label={`Answer from ${agent.name}`} aria-busy={writing}>
      <div ref={body}>
        <RichText text={visible} streaming={writing || status === "stopped"} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} />
      </div>
      {/* One height in every state, so nothing under it moves when the answer is done */}
      <footer>
        {status === "streaming" && <><AgentMark id={agent.id} color={agent.color} size={12} working={!visible} /><span>{visible ? "Writing" : "Starting"}</span></>}
        {status === "stopped" && <><span>Stopped</span>{onContinue && <Button size="sm" variant="secondary" onClick={() => onContinue(m.id)}>Continue</Button>}</>}
        {status === "failed" && <><span className="ds-write__error"><StatusGlyph status="failed" />{m.error ?? "The answer broke off."}</span>{onRetry && <Button size="sm" variant="secondary" onClick={() => onRetry(m.id)}>Try again</Button>}</>}
        {status === "done" && <>{onInsert && <Button size="sm" variant="secondary" onClick={() => onInsert(m.text, m.id)}>Insert</Button>}<MessageActions quiet={false} text={m.text} actions={["copy"]} /></>}
      </footer>
    </article>
  );
}

const css = `
.ds-write { position: relative; isolation: isolate; container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-write :is(p, h3, ul) { margin: 0; }
.ds-write__card { display: grid; grid-template-columns: minmax(0, 1fr); padding: 8px; border-radius: calc(var(--ds-radius) + 12px); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
/* One gradient, blurred once. From then on the graphics card only moves the finished picture */
.ds-write__glow { position: absolute; z-index: -1; inset: 8px; border-radius: 40px; pointer-events: none; filter: blur(24px); opacity: 1; will-change: transform; transition: opacity var(--ds-dur-5) ease;
  background: linear-gradient(100deg, color-mix(in srgb, var(--ds-pink) 34%, transparent), color-mix(in srgb, var(--ds-purple) 32%, transparent) 45%, color-mix(in srgb, var(--ds-blue) 34%, transparent)); }
.ds-write__glow[data-quiet] { opacity: 0.45; }
.ds-write__glow[data-live] { animation: ds-write-glow 7s ease-in-out infinite alternate; }
.ds-write header { display: flex; align-items: center; gap: 8px; min-height: 28px; padding-inline: 8px 2px; }
.ds-write h3 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-write__hello { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: 2px; padding: 36px 8px 28px; text-align: center; }
.ds-write__hello > p { max-width: 100%; overflow-wrap: anywhere; text-wrap: balance; }
.ds-write__hello > p:first-child { font-size: 15px; line-height: 22px; font-weight: 500; }
.ds-write__hello > p + p { color: var(--ds-muted); }
.ds-write__hello ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 100%; margin-top: 14px; padding: 0; list-style: none; }
.ds-write__hello li { min-width: 0; max-width: 100%; }
.ds-write__hello li > button { max-width: 100%; }
.ds-write__talk { position: relative; min-width: 0; }
.ds-write__view { max-height: 340px; padding: 8px 8px 4px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-write__view:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-write__list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-write__mine { display: flex; justify-content: flex-end; padding-inline-start: 40px; }
.ds-write__mine > p { min-width: 0; padding: 6px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-subtle-strong); white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-write__answer { min-width: 0; line-height: 21px; }
.ds-write__answer > footer { display: flex; align-items: center; gap: 6px; min-height: 32px; margin-top: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-write__answer > footer > button { flex: none; }
.ds-write__error { display: flex; align-items: flex-start; gap: 6px; min-width: 0; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-write .ds-write__jump { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); }
.ds-write__foot { margin-top: 4px; }
.ds-write__box { height: 70px; border-radius: calc(var(--ds-radius) + 4px); box-shadow: var(--ds-shadow-card); }
/* What is only guessed is gray and stands outside the field, so nobody edits words that are about to change */
.ds-write__hear { display: flex; align-items: flex-end; gap: 2px; padding: 4px 8px 8px; color: var(--ds-muted); }
.ds-write__hear > i { flex: none; align-self: flex-start; width: 2px; height: 12px; margin-top: 4px; border-radius: 1px; background: var(--ds-accent); animation: ds-write-bar 900ms ease-in-out infinite alternate; }
.ds-write__hear > i:nth-child(2) { animation-delay: -600ms; }
.ds-write__hear > i:nth-child(3) { animation-delay: -300ms; }
.ds-write__hear > span { flex: 1; min-width: 0; margin-inline-start: 8px; max-height: 60px; overflow: hidden; overflow-wrap: anywhere; }
@keyframes ds-write-bar { from { transform: scaleY(0.35); } to { transform: none; } }
@keyframes ds-write-glow { from { transform: translate(-3%, 1%) rotate(-1.5deg); } to { transform: translate(3%, -1%) rotate(1.5deg); } }
@media (prefers-reduced-motion: reduce) { .ds-write__glow[data-live], .ds-write__hear > i { animation: none; } }
`;
