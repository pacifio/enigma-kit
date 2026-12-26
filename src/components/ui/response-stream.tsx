"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AgentMark, Announce, cx, formatCount, formatDuration, RichText, StatusGlyph, Style, useWordStream, wholeWords, type Agent } from "@/kernel";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { MessageActions } from "./message-actions-clean";

/*
 * Response Stream – one answer from its first word to its last, however it gets there.
 * Built for this kit from specs/components/response-stream.md; the worked example for the "Text that streams" family.
 *
 * `text` only ever grows. What is on screen can be behind it: words come at an even pace, stand still when someone
 * stops the answer, and wait while someone selects a passage. Nothing is lost by that, because the full text is
 * always there and the screen catches up.
 */

export type ResponseStatus = "streaming" | "stopped" | "failed" | "done";

export type ResponseStreamProps = {
  /** Everything received so far. Keep appending to the same string, also after Continue and Retry */
  text: string;
  status: ResponseStatus;
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What went wrong and what to do, in a sentence. Shown when failed */
  error?: string;
  tokens?: number;
  /** How long it took, in ms */
  took?: number;
  /** Also on Escape, while the focus is somewhere in this answer */
  onStop?: () => void;
  onContinue?: () => void;
  onRetry?: () => void;
  onRegenerate?: () => void;
  onFeedback?: (kind: "up" | "down" | null, reason?: string) => void;
  /** Your chip for a citation such as [1] */
  cite?: (id: string) => ReactNode;
  className?: string;
};

export function ResponseStream({ text, status, agent = { id: "assistant", name: "Assistant" }, error, tokens, took, onStop, onContinue, onRetry, onRegenerate, onFeedback, cite, className }: ResponseStreamProps) {
  const body = useRef<HTMLDivElement>(null);
  const streaming = status === "streaming";
  // Until the answer is complete its last word may be half of one. That half stays off the screen, also when it stops there
  const { shown, done } = useWordStream(status === "done" ? text : wholeWords(text, true), { streaming });

  // Changing a text node throws away the selection in it. So while someone selects, the text on screen waits
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    if (done) return;
    const look = () => {
      const s = document.getSelection();
      setSelecting(!!s && !s.isCollapsed && !!body.current?.contains(s.anchorNode));
    };
    document.addEventListener("selectionchange", look);
    return () => {
      document.removeEventListener("selectionchange", look);
      setSelecting(false);
    };
  }, [done]);
  const kept = useRef(shown);
  const held = status === "stopped" || selecting;
  if (!held) kept.current = shown;
  const visible = held ? kept.current : shown;
  const writing = streaming || (!held && !done);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !streaming || !onStop || e.defaultPrevented) return;
    e.preventDefault();
    onStop();
  }

  const facts = [tokens !== undefined && `${formatCount(tokens)} tokens`, took !== undefined && formatDuration(took)].filter(Boolean).join(", ");
  return (
    <article className={cx("ds-resp", className)} data-status={status} aria-label={`Answer from ${agent.name}`} aria-busy={writing} onKeyDown={onKeyDown}>
      <Style name="response-stream">{css}</Style>
      <header>
        <AgentMark id={agent.id} color={agent.color} working={writing} />
        <span>{agent.name}</span>
      </header>
      <div className="ds-resp__body" ref={body}>
        <RichText text={visible} streaming={writing || status === "stopped"} cite={cite} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} />
      </div>
      {/* One height in every state, so the buttons are where people aim and the page under it stays put */}
      <footer>
        {status === "streaming" && (<><span>{text ? "Writing" : "Starting"}</span>{onStop && <Button size="sm" variant="secondary" onClick={onStop} aria-keyshortcuts="Escape">Stop</Button>}</>)}
        {status === "stopped" && (<><span>Stopped</span>{onContinue && <Button size="sm" variant="secondary" onClick={onContinue}>Continue</Button>}</>)}
        {status === "failed" && (<><span className="ds-resp__error"><StatusGlyph status="failed" />{error ?? "The answer broke off."}</span>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Retry from here</Button>}</>)}
        {status === "done" && (<><MessageActions quiet={false} text={text} actions={["copy", ...(onRegenerate ? (["regenerate"] as const) : []), ...(onFeedback ? (["feedback"] as const) : [])]} onRegenerate={onRegenerate} onFeedback={onFeedback} />{facts && <span className="ds-resp__facts">{facts}</span>}</>)}
      </footer>
      <Announce>{status === "done" ? "Answer ready" : status === "failed" ? `The answer broke off. ${error ?? ""}` : status === "stopped" ? "Answer stopped" : ""}</Announce>
    </article>
  );
}

const css = `
.ds-resp { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-resp header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-weight: 500; }
.ds-resp__body { min-height: 20px; line-height: 21px; }
.ds-resp footer { display: flex; align-items: center; gap: 8px; min-height: 32px; margin-top: 8px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-resp__error { display: flex; align-items: flex-start; gap: 6px; min-width: 0; color: var(--ds-danger); }
.ds-resp__facts { margin-inline-start: auto; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-resp footer > button { flex: none; }
`;
