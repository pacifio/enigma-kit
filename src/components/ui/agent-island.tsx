"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, formatClock, Hidden, STATUS, StatusGlyph, Style, useAction, useControllable, useGlide, useCalm, usePassed, useMorph, type Agent, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";

/*
 * Agent Island – what an agent does right now, in one line that floats over the page and opens into its last steps.
 * Built for this kit from specs/components/agent-island.md.
 *
 * The line is as wide as its words, so a new step changes its shape. What was hard is speed: an agent can take ten
 * steps a second and nobody reads that. The island shows a step for at least 400ms and then the newest one, skipping
 * those in between; what matters, such as the end of the run, doesn't wait. It is one element: the mark, the time and
 * the button that opens it are the same ones in the pill and in the panel.
 */

export type IslandStep = {
  id: string;
  /** What it does, in the present: "Reading session.ts" */
  label: string;
  /** One fact: "212 lines" */
  detail?: string;
};

export type AgentIslandProps = {
  agent: Pick<Agent, "id" | "name" | "color">;
  /** So far and in order. The last one is what it does now */
  steps: IslandStep[];
  /** "queued" is a run that hasn't begun, "idle" none at all */
  status?: "idle" | RunStatus;
  /** 0–1. Leave it out rather than guess */
  progress?: number;
  /** How long it has been working, in ms */
  elapsed?: number;
  /** In place of "Done" or "Failed": what came of it, in a few words */
  summary?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Without them there are no buttons. Return a promise and the button waits for it; if it rejects, the panel says why */
  onPause?: () => void | Promise<unknown>;
  /** After Pause, and for a few seconds after Stop */
  onResume?: () => void | Promise<unknown>;
  onStop?: () => void | Promise<unknown>;
  className?: string;
};

const WORD: Partial<Record<"idle" | RunStatus, string>> = { idle: "Ready", queued: "Starting" };
/** How long Stop can be taken back */
const OFFER = 8000;

export function AgentIsland({ agent, steps, status = "running", progress, elapsed, summary, open: openProp, defaultOpen = false, onOpenChange, onPause, onResume, onStop, className }: AgentIslandProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  // Two locks: nothing holds Stop up, not even a Pause that is still on its way to the agent
  const turn = useAction<"pause" | "resume">(root, main);
  const halt = useAction<"stop">(root, main);
  const error = halt.error ?? turn.error;
  useGlide(shell);
  useMorph(shell);

  // Never more than one change in 400ms. A new state shows at once
  const seen = useCalm(steps, steps.at(-1)?.id ?? "", status);
  const last = seen.at(-1);
  const word = WORD[status] ?? STATUS[status as RunStatus].label;
  const over = status === "done" || status === "failed";
  const now = status === "running" ? (last?.label ?? "Starting") : over && summary ? summary : word;

  // Stop doesn't ask. For a few seconds it can be taken back instead
  const [stops, setStops] = useState(0);
  const offer = status === "stopped" && stops > 0;
  const offered = !usePassed(offer ? stops : null, OFFER, 1000) && offer;

  const live = status === "running" || status === "paused" || status === "waiting" || status === "queued";
  const first = status === "running" && onPause ? "pause" : onResume && (status === "paused" || offered) ? "resume" : null;
  function go(what: "pause" | "resume") {
    halt.clearError();
    void turn.run(what, () => (what === "pause" ? onPause : onResume)?.(), { fallback: what === "pause" ? "It didn't pause. Try again." : "It couldn't go on. Try again." });
  }
  function stop() {
    turn.clearError();
    void halt.run("stop", () => onStop?.(), { done: () => setStops((n) => n + 1), fallback: "It didn't stop. Try again." });
  }

  // A button that goes away under the focus hands it to the one that is left, or to the head
  const inside = useRef(false);
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) (main.current ?? toggle.current)?.focus();
  });
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !shell.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, setOpen]);
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  }

  const rows = seen.slice(-3);
  return (
    <div ref={root} className={cx("ds-island", className)} onKeyDown={onKeyDown} onFocus={() => (inside.current = true)} onBlur={() => (inside.current = false)}>
      <Style name="agent-island">{css}</Style>
      <div ref={shell} className="ds-island__shell" data-open={open || undefined}>
        <div className="ds-island__body">
          <div className="ds-island__head">
            <button ref={toggle} type="button" className="ds-island__toggle" aria-expanded={open} aria-controls={`${uid}-steps`} aria-label={`${agent.name}: ${now}`} title={open ? undefined : now} onClick={() => setOpen(!open)} />
            <span data-glide="mark"><AgentMark id={agent.id} color={agent.color} working={status === "running"} /></span>
            <span className="ds-island__now" aria-hidden="true"><span key={open ? agent.name : now}>{open ? agent.name : now}</span></span>
            {open && (status !== "running" || !last) && <span className="ds-island__word" aria-hidden="true">{over && summary ? summary : word}</span>}
            {elapsed !== undefined && status !== "idle" && <span className="ds-island__time" data-glide="time"><Hidden>Working for </Hidden>{formatClock(elapsed)}</span>}
            {status === "running" ? progress !== undefined && Number.isFinite(progress) && <Ring value={progress} /> : status !== "idle" && <StatusGlyph status={status} size={14} />}
          </div>
          {open && (
            <div id={`${uid}-steps`} className="ds-island__panel">
              {rows.length ? (
                <ol aria-label="Last steps">
                  {rows.map((s, i) => {
                    const at: RunStatus = i < rows.length - 1 || status === "idle" ? "done" : status;
                    return (
                      <li key={s.id} data-glide={`step-${s.id}`} aria-current={i === rows.length - 1 && live ? "step" : undefined}>
                        <StatusGlyph status={at} title={STATUS[at].label} />
                        <span title={s.label}>{s.label}</span>
                        {s.detail && <span className="ds-island__detail" title={s.detail}>{s.detail}</span>}
                      </li>
                    );
                  })}
                </ol>
              ) : <p className="ds-island__none">{live ? "The first step shows up here in a moment" : "Nothing to do right now"}</p>}
              {error && <p className="ds-island__error" role="alert">{error.text}</p>}
              {(first || (live && onStop)) && (
                <div className="ds-island__foot">
                  {offered && <span>You can still go on</span>}
                  {first && <Button ref={main} size="sm" variant="secondary" loading={!!turn.busy} onClick={() => go(first)}>{first === "pause" ? "Pause" : "Resume"}</Button>}
                  {live && onStop && <Button size="sm" variant="secondary" loading={!!halt.busy} onClick={stop}>Stop</Button>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <Announce>{`${agent.name}: ${now}`}</Announce>
    </div>
  );
}

const Ring = ({ value }: { value: number }) => (
  <svg className="ds-island__ring" width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <circle cx="8" cy="8" r="6" opacity={0.22} />
    <circle cx="8" cy="8" r="6" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - Math.min(1, Math.max(0, value))} transform="rotate(-90 8 8)" />
  </svg>
);

const css = `
/* It takes the room of one line, whatever it opens into. Where that line floats is up to the page */
.ds-island { position: relative; z-index: 4; box-sizing: border-box; display: flex; justify-content: center; width: 100%; height: 32px; pointer-events: none; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
/* The one somebody is in lies over its neighbors */
.ds-island:focus-within { z-index: 5; }
.ds-island__shell { box-sizing: border-box; align-self: flex-start; flex: 0 1 auto; min-width: 0; max-width: min(360px, 100%); overflow: clip; pointer-events: auto; background: var(--ds-overlay); border-radius: 16px; box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; transition: border-radius var(--ds-dur-4) var(--ds-ease); }
.ds-island__shell[data-open] { flex: none; width: 340px; max-width: 100%; border-radius: var(--ds-radius-lg); }
.ds-island p, .ds-island ol { margin: 0; padding: 0; list-style: none; }
.ds-island__head { position: relative; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 10px; }
[data-open] .ds-island__head { height: 44px; padding-inline: 14px; }
.ds-island__toggle { all: unset; position: absolute; inset: 0; border-radius: 16px; cursor: pointer; }
[data-open] .ds-island__toggle { border-radius: var(--ds-radius-lg); }
.ds-island__toggle:hover { background: var(--ds-subtle); }
.ds-island__toggle:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-island__head > :not(.ds-island__toggle) { position: relative; pointer-events: none; }
.ds-island__now { flex: 0 1 auto; min-width: 0; font-weight: 500; }
.ds-island__now > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; animation: ds-island-in var(--ds-dur-3) ease; }
.ds-island__word { flex: none; max-width: 55%; margin-inline-end: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-island__time { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-island__ring { flex: none; display: block; color: var(--ds-accent); }
.ds-island__ring circle { transition: stroke-dashoffset var(--ds-dur-4) var(--ds-ease); }

.ds-island__panel { animation: ds-island-in var(--ds-dur-4) ease; }
/* Always room for three, so nothing jumps while the first ones come in */
.ds-island__panel ol { height: 84px; padding-bottom: 8px; }
.ds-island__panel li { display: flex; align-items: center; gap: 8px; height: 28px; padding-inline: 14px; color: var(--ds-muted); animation: ds-island-in var(--ds-dur-3) ease; }
.ds-island__panel li:last-child { color: var(--ds-ink); }
.ds-island__panel li > span:nth-of-type(1) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-island__detail { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-island .ds-island__none { display: grid; place-items: center; height: 84px; padding: 0 14px 8px; text-align: center; color: var(--ds-muted); }
.ds-island .ds-island__error { padding: 0 14px 10px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-island__foot { display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding: 8px 10px; border-top: 0.5px solid var(--ds-border); }
.ds-island__foot > span { flex: 1; min-width: 0; padding-inline-start: 4px; color: var(--ds-muted); }
@keyframes ds-island-in { from { opacity: 0; } }
@media (pointer: coarse) { .ds-island__toggle::after { content: ""; position: absolute; inset: -6px 0; } }
@media (prefers-reduced-motion: reduce) {
  .ds-island__shell, .ds-island__ring circle { transition: none; }
  .ds-island__now > span, .ds-island__panel, .ds-island__panel li { animation: none; }
}
`;
