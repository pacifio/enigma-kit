"use client";

import { useRef, useState, type ReactNode } from "react";
import { AgentMark, Announce, cx, Hidden, isOver, plural, STATUS, StatusGlyph, StatusTag, Style, useAction, useCalm, type Agent, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Computer Use – an agent that works in a browser, watched by a person who can take the screen from it at any time.
 * Built for this kit from specs/components/computer-use.md.
 *
 * The page comes from the caller; this draws the frame, the agent's pointer and one line that says the step in
 * words. What was hard is Take over. It can't wait for a server: the click itself hands the screen over, the request
 * follows, and only if that fails does the frame give the screen back and say so. While the agent has the screen the
 * page is inert, so nobody types into a form together with it.
 */

export type ScreenControl = "agent" | "you";
export type ScreenStep = {
  id: string;
  /** "Type the company name" */
  label: string;
  /** What it types, picks or opens: "Harbor Bakery" */
  detail?: string;
};

export type ComputerUseProps = {
  agent: Pick<Agent, "id" | "name" | "color">;
  /** The page: a video, a canvas, a picture or an iframe. It fills the frame. Without it the frame says that it is opening */
  children?: ReactNode;
  /** Width by height of the page */
  ratio?: number;
  url?: string;
  /** Planned and done, in order */
  steps: ScreenStep[];
  /** Index of the step it is on. Default: the last one, for steps that are only known as they happen */
  current?: number;
  status?: RunStatus;
  /** Why it failed or what it needs, and what to do. In place of the step */
  note?: string;
  /** In percent of the page. Raise `click` with every click */
  cursor?: { x: number; y: number; click?: number };
  /** Who has the screen. Without it the frame keeps track by itself */
  control?: ScreenControl;
  /** The screen changes hands on the click. Return a promise: if it rejects, the agent has it again and the reason shows */
  onTakeOver?: () => void | Promise<unknown>;
  onHandBack?: () => void | Promise<unknown>;
  className?: string;
};

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50);

export function ComputerUse({ agent, children, ratio = 16 / 10, url, steps, current, status = "running", note, cursor, control, onTakeOver, onHandBack, className }: ComputerUseProps) {
  const root = useRef<HTMLElement>(null);
  const { busy, error, run } = useAction<ScreenControl>(root);
  // What was clicked counts until the caller says who has it
  const [asked, setAsked] = useState<ScreenControl | null>(null);
  const [told, setTold] = useState(control);
  if (told !== control) {
    setTold(control);
    setAsked(null);
  }
  const who = asked ?? control ?? "agent";
  const you = who === "you";
  function give(to: ScreenControl) {
    const before = asked;
    setAsked(to);
    void run(to, async () => {
      try {
        await (to === "you" ? onTakeOver : onHandBack)?.();
      } catch (e) {
        setAsked(before);
        throw e;
      }
    }, { fallback: to === "you" ? `That didn't get through. ${agent.name} still has the screen.` : `That didn't get through. You still have the screen.` });
  }

  const at = Math.min(steps.length, Math.max(0, current ?? steps.length - 1));
  // Steps can come faster than anyone reads
  const shown = useCalm({ at, step: steps[at] }, steps[at]?.id ?? "", `${status} ${who}`);
  const step = shown.step;
  const count = steps.length > 1 && current !== undefined && step ? `${shown.at + 1} of ${steps.length}` : "";
  const line = you
    ? { status: "paused" as const, text: step ? `${agent.name} waits at “${step.label}”` : `${agent.name} waits` }
    : note && status !== "running" ? { status, text: note }
    : status === "done" ? { status, text: steps.length ? `${plural(steps.length, "step")} done` : "Done" }
    : step ? { status, text: step.label, detail: step.detail }
    : { status, text: status === "running" || status === "queued" ? "Opening the browser" : STATUS[status].label };
  const mayTake = !!onTakeOver && !you && status !== "done" && status !== "stopped";
  const says = you ? "You're in control" : status === "running" ? `${count ? `Step ${count}: ` : ""}${line.text}` : `${STATUS[status].label}. ${line.text}`;

  return (
    <section ref={root} className={cx("ds-screen", className)} data-control={who} aria-label={`${agent.name}'s screen`}>
      <Style name="computer-use">{css}</Style>
      <header className="ds-screen__head">
        <AgentMark id={agent.id} color={agent.color} />
        <span className="ds-screen__name" title={agent.name}>{agent.name}</span>
        {url && <span className="ds-screen__url" title={url}><Hidden>is on </Hidden>{url}</span>}
        <span className="ds-screen__state">{you ? <Badge tone="info">You're in control</Badge> : (status === "waiting" || status === "failed" || status === "paused" || status === "stopped") && <StatusTag status={status} />}</span>
      </header>
      <div className="ds-screen__page" style={{ aspectRatio: ratio }}>
        <div className="ds-screen__slot" inert={!you && !!children}>
          {children ?? <Loading className="ds-screen__wait" label="Opening the page"><Skeleton width="30%" height={12} /><Skeleton width="56%" height={24} radius={6} /><Skeleton width="56%" height={24} radius={6} /></Loading>}
        </div>
        {cursor && (
          // As large as the page, so that percent of itself are percent of the page and only its transform changes
          <div className="ds-screen__layer" aria-hidden="true" data-gone={isOver(status) || !children || undefined} style={{ transform: `translate(${clamp(cursor.x)}%, ${clamp(cursor.y)}%)`, color: agent.color ?? "var(--ds-accent)" }}>
            {!!cursor.click && <i key={cursor.click} className="ds-screen__press" />}
            <svg width={18} height={18} viewBox="0 0 18 18"><path d="M1.6 2.7c-.3-.8.4-1.5 1.2-1.2l12.6 4.9c.9.3.8 1.6-.1 1.8L9.9 9.9l-1.7 5.4c-.2.9-1.5 1-1.8.1Z" fill="currentColor" stroke="var(--ds-surface)" strokeWidth={1.5} strokeLinejoin="round" /></svg>
            <span className="ds-screen__tag" data-start={cursor.x > 70 || undefined} data-up={cursor.y > 85 || undefined}>{agent.name}</span>
          </div>
        )}
      </div>
      <footer className="ds-screen__foot">
        <StatusGlyph status={line.status} />
        <p className="ds-screen__line" data-long={(note && !you && status !== "running") || undefined}>
          <span key={line.text} title={line.text}>{line.text}{"detail" in line && line.detail && <span className="ds-screen__detail"> {line.detail}</span>}</span>
        </p>
        {count && !you && status === "running" && <span className="ds-screen__count">{count}</span>}
        {/* One button in one place: what hands the screen back is where the hand already is */}
        {you ? onHandBack && <Button key="control" size="sm" loading={!!busy} onClick={() => give("agent")}>Hand back</Button>
          : mayTake && <Button key="control" size="sm" variant="secondary" loading={!!busy} onClick={() => give("you")}>Take over</Button>}
        {error && <p className="ds-screen__error" role="alert">{error.text}</p>}
      </footer>
      {/* On the screen there is only the step it is on; the way so far is here for those who can't see the page */}
      {steps.length > 0 && (
        <Hidden>
          <span role="list" aria-label="Steps">
            {steps.map((s, i) => (
              <span key={s.id} role="listitem" aria-current={i === at && !isOver(status) ? "step" : undefined}>
                {`${s.label}${s.detail ? `, ${s.detail}` : ""}: ${STATUS[i < at || status === "done" ? "done" : i > at ? "queued" : you ? "paused" : status].label}`}
              </span>
            ))}
          </span>
        </Hidden>
      )}
      <Announce>{says}</Announce>
    </section>
  );
}

const css = `
.ds-screen { container-type: inline-size; min-width: 0; position: relative; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-screen__head { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px 0 14px; }
.ds-screen__name { flex: 0 1 auto; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-screen__url { flex: 1 1 0; min-width: 0; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-screen__state { flex: none; display: flex; margin-inline-start: auto; }
.ds-screen__page { position: relative; overflow: clip; background: var(--ds-subtle); }
.ds-screen__slot { position: absolute; inset: 0; }
.ds-screen__slot > * { display: block; width: 100%; height: 100%; border: 0; object-fit: cover; }
.ds-screen .ds-screen__wait { display: grid; align-content: center; justify-items: center; gap: 12px; }
/* Lies over everything in the page, also over what the page itself puts on top */
.ds-screen__page::after { content: ""; position: absolute; z-index: 2; inset: 0; pointer-events: none; box-shadow: inset 0 0.5px 0 var(--ds-border), inset 0 -0.5px 0 var(--ds-border); transition: box-shadow var(--ds-dur-2) ease; }
.ds-screen[data-control="you"] .ds-screen__page::after { box-shadow: inset 0 0 0 2px var(--ds-accent); }
.ds-screen__layer { position: absolute; z-index: 1; inset: 0; pointer-events: none; transition: transform var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-3) ease; }
.ds-screen[data-control="you"] .ds-screen__layer { opacity: 0.35; }
.ds-screen .ds-screen__layer[data-gone] { opacity: 0; }
.ds-screen__layer > svg { position: absolute; left: -2px; top: -2px; overflow: visible; }
.ds-screen__press { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%; border: 2px solid currentColor; box-sizing: border-box; opacity: 0; animation: ds-screen-press 500ms var(--ds-ease) var(--ds-dur-5) backwards; }
.ds-screen__tag { position: absolute; left: 14px; top: 14px; max-width: 120px; padding: 1px 6px; border-radius: var(--ds-radius-sm); font-size: 11px; line-height: 16px; font-weight: 500; color: var(--ds-ink); background: var(--ds-surface); box-shadow: var(--ds-shadow-popover); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-screen__tag[data-start] { left: auto; right: calc(100% + 4px); }
.ds-screen__tag[data-up] { top: auto; bottom: calc(100% + 4px); }

.ds-screen__foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; min-height: 48px; box-sizing: border-box; padding: 10px 12px 10px 14px; }
.ds-screen p { margin: 0; }
.ds-screen__line { flex: 1 1 0; min-width: 0; }
.ds-screen__line > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; animation: ds-screen-in var(--ds-dur-3) ease; }
.ds-screen__line[data-long] > span { white-space: normal; overflow-wrap: anywhere; }
.ds-screen__detail { margin-inline-start: 4px; color: var(--ds-muted); }
.ds-screen__count { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-screen__error { flex: 1 1 100%; padding-top: 6px; padding-inline-start: 26px; color: var(--ds-danger); overflow-wrap: anywhere; }
@container (max-width: 340px) { .ds-screen__detail { display: none; } }
@keyframes ds-screen-in { from { opacity: 0; } }
/* The press waits until the pointer has arrived */
@keyframes ds-screen-press { from { opacity: 0.9; transform: scale(0.3); } to { opacity: 0; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) {
  .ds-screen__layer, .ds-screen__page::after { transition: none; }
  .ds-screen__line > span, .ds-screen__press { animation: none; }
}
`;
