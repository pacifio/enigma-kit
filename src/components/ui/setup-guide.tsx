"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Announce, Chevron, cx, Fold, plural, StatusGlyph, Style, useAction, useControllable } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Checkbox } from "./checkbox-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Setup Guide – what is left to set up, in groups, with the next step open.
 * Built for this kit from specs/components/setup-guide.md.
 *
 * It keeps no progress of its own. What is done and what is skipped comes in with the steps, so a reload or another
 * device shows the same, and a step is done when the thing itself happened. Only a step nobody can detect gets a box
 * to tick. What was hard is moving on by itself without pulling something away: only what opened by itself closes
 * by itself.
 */

export type SetupStep = {
  id: string;
  /** What to do: "Connect your calendar" */
  title: string;
  /** Why, or how, in a sentence or two. Shown while the step is open */
  text?: string;
  /** Leads to where it is done: "Connect" */
  action?: string;
  done?: boolean;
  skipped?: boolean;
  /** Nothing in the product can tell that it happened, so the person ticks it */
  manual?: boolean;
  /** Can't be skipped */
  required?: boolean;
};
export type SetupGroup = { id: string; title: string; steps: SetupStep[] };

export type SetupGuideProps = {
  /** With what is done and skipped so far. Keep that on your server, and hand it in again when it changes */
  groups: SetupGroup[];
  /** The step's button was pressed: go there. The step is done when it comes back as done, not now */
  onStart?: (step: SetupStep) => unknown;
  /** Skipped, or taken up again. Without it nothing can be skipped */
  onSkip?: (step: SetupStep, skipped: boolean) => unknown;
  /** A step with `manual` was ticked, or not any more */
  onTick?: (step: SetupStep, done: boolean) => unknown;
  /** Put away: only a button stays, which brings it back */
  away?: boolean;
  defaultAway?: boolean;
  onAwayChange?: (away: boolean) => void;
  /** It has congratulated. Keep this too, or it does so again after a reload */
  finished?: boolean;
  defaultFinished?: boolean;
  onFinishedChange?: (finished: boolean) => void;
  title?: string;
  /** What is possible now: "Your first agent can start." */
  doneText?: string;
  loading?: boolean;
  className?: string;
};

const settled = (s: SetupStep) => !!s.done || !!s.skipped;

/** How far it is, over all groups. `next` is the first step that is neither done nor skipped */
export function setupProgress(groups: SetupGroup[]): { total: number; done: number; skipped: number; next: SetupStep | undefined; complete: boolean } {
  const all = groups.flatMap((g) => g.steps);
  const done = all.filter((s) => s.done).length;
  const skipped = all.filter((s) => s.skipped && !s.done).length;
  return { total: all.length, done, skipped, next: all.find((s) => !settled(s)), complete: all.length > 0 && done + skipped === all.length };
}

export function SetupGuide({
  groups, onStart, onSkip, onTick, away: awayProp, defaultAway = false, onAwayChange, finished: finishedProp, defaultFinished = false, onFinishedChange, title = "Get set up", doneText, loading, className,
}: SetupGuideProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [away, setAway] = useControllable(awayProp, defaultAway, onAwayChange);
  const [finished, setFinished] = useControllable(finishedProp, defaultFinished, onFinishedChange);
  const { busy, error, run, clearError } = useAction(root, heading);
  const { total, done, skipped, next, complete } = setupProgress(groups);
  const find = (id: string | null) => groups.flatMap((g) => g.steps).find((s) => s.id === id);

  /* ---------- What is open ---------- */

  // undefined: the next step, whichever that is. Once a person opened another one, that one stays until it is settled
  const [own, setOwn] = useState<{ id: string | null; open: boolean } | undefined>();
  const chosen = own?.id ? find(own.id) : undefined;
  if (own?.id && own.open && (!chosen || settled(chosen))) setOwn(undefined);
  const open = own === undefined ? (next?.id ?? null) : own.id;
  // Groups follow the open step, unless somebody folded or opened one
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const isOpen = (g: SetupGroup) => folds[g.id] ?? g.steps.some((s) => s.id === (open ?? next?.id));

  /* ---------- Where the focus goes ---------- */

  const goal = useRef<"next" | "pill" | "title" | null>(null);
  const toStep = () => (root.current?.querySelector<HTMLElement>('.ds-setup__step[data-open] button[aria-expanded="true"]') ?? heading.current)?.focus();
  useLayoutEffect(() => {
    // The step someone was in has folded away under them
    const at = document.activeElement;
    if (at?.closest("[inert]") && root.current?.contains(at)) toStep();
  }, [next?.id]);
  useLayoutEffect(() => {
    if (!goal.current || busy) return;
    const to = goal.current;
    goal.current = null;
    if (to === "next") toStep();
    else if (to === "pill") root.current?.querySelector("button")?.focus();
    else heading.current?.focus();
  });

  /* ---------- The end ---------- */

  const [cheer, setCheer] = useState(false);
  // Everything is settled, but somebody wants to see what was skipped
  const [looking, setLooking] = useState(false);
  if (looking && !complete) setLooking(false);
  if (cheer && !complete) setCheer(false);
  const leave = complete && !finished && !looking && !loading;
  useLayoutEffect(() => {
    if (!leave) return;
    // Told at once: whoever closes the page now has been congratulated
    setFinished(true);
    if (away) return;
    if (root.current?.contains(document.activeElement)) goal.current = "title";
    setCheer(true);
  }, [leave, away, setFinished]);

  const words = `${done} of ${total}`;
  const style = <Style name="setup-guide">{css}</Style>;

  if (loading) {
    if (away) return null;
    return (
      <Card as="section" className={cx("ds-setup", className)} aria-label={title}>
        {style}
        <Loading label="Loading the steps">
          <div className="ds-setup__head"><h3>{title}</h3></div>
          <div className="ds-setup__bar" />
          <div className="ds-setup__ghosts">{[120, 172, 144].map((w) => <div key={w}><Skeleton width={16} height={16} radius={8} /><Skeleton line height={10} width={w} /></div>)}</div>
        </Loading>
      </Card>
    );
  }
  if (!total || (complete && finished && !cheer && !looking)) return null;

  if (away && !cheer) {
    return (
      <div ref={root} className={cx("ds-setup__pill", className)}>
        {style}
        <Button size="sm" variant="secondary" aria-label={`${title}, ${words} done. Show`} onClick={() => { goal.current = "title"; setAway(false); }}>{`${title} · ${words}`}</Button>
      </div>
    );
  }

  const act = (key: string, call: () => unknown, moves?: boolean) => void run(key, call, { fallback: "That didn't work. Try again.", done: () => { if (moves) goal.current = "next"; } });

  return (
    <Card as="section" className={cx("ds-setup", className)} aria-labelledby={`${uid}-t`}>
      {style}
      <div ref={root}>
        {cheer ? (
          <div className="ds-setup__cheer">
            <StatusGlyph status="done" size={32} />
            <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>You're all set</h3>
            <p>{[doneText, skipped > 0 && `${plural(skipped, "step was", "steps were")} skipped.`].filter(Boolean).join(" ")}</p>
            <div>
              {skipped > 0 && <Button size="sm" variant="secondary" onClick={() => { goal.current = "title"; setLooking(true); setCheer(false); setFinished(false); setOwn(undefined); }}>Show what was skipped</Button>}
              <Button size="sm" onClick={() => setCheer(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="ds-setup__head">
              <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>{title}</h3>
              <span>{words}</span>
              <IconButton size="sm" icon={Cancel01Icon} label="Put away" onClick={() => { goal.current = "pill"; setLooking(false); setAway(true); }} />
            </div>
            <div className="ds-setup__bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${words} done${skipped ? `, ${skipped} skipped` : ""}`}>
              <i style={{ transform: `scaleX(${(done + skipped) / total})` }} data-skipped="" /><i style={{ transform: `scaleX(${done / total})` }} />
            </div>
            <div className="ds-setup__groups">
              {groups.filter((g) => g.steps.length).map((g) => {
                const left = g.steps.filter((s) => !settled(s)).length;
                const unfolded = groups.length === 1 || isOpen(g);
                const steps = (
                  <ul aria-label={g.title}>
                    {g.steps.map((s) => (
                      <Step
                        key={s.id} step={s} open={open === s.id} busy={busy} error={error?.action.endsWith(`:${s.id}`) ? error.text : undefined} onStart={onStart && ((x) => act(`start:${x.id}`, () => onStart(x)))}
                        onSkip={onSkip && ((x, on) => act(`skip:${x.id}`, () => onSkip(x, on), on))} onTick={onTick && ((x, on) => act(`tick:${x.id}`, () => onTick(x, on)))}
                        onToggle={() => { clearError(); setOwn({ id: open === s.id ? null : s.id, open: !settled(s) }); }}
                      />
                    ))}
                  </ul>
                );
                return (
                  <div key={g.id} className="ds-setup__group">
                    {groups.length > 1 && (
                      <button type="button" className="ds-setup__fold" aria-expanded={unfolded} aria-controls={`${uid}-${g.id}`} onClick={() => setFolds((f) => ({ ...f, [g.id]: !unfolded }))}>
                        <Chevron open={unfolded} /><span title={g.title}>{g.title}</span>
                        <span>{left ? `${left} left` : g.steps.every((s) => s.done) ? "Done" : `${g.steps.filter((s) => s.skipped && !s.done).length} skipped`}</span>
                      </button>
                    )}
                    {groups.length > 1 ? <Fold open={unfolded} id={`${uid}-${g.id}`}>{steps}</Fold> : steps}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
      <Announce>{cheer ? "You're all set" : `${words} done${next ? `. Next: ${next.title}` : ""}`}</Announce>
    </Card>
  );
}

function Step({ step: s, open, busy, error, onToggle, onStart, onSkip, onTick }: {
  step: SetupStep; open: boolean; busy: string | null; error?: string; onToggle: () => void; onStart?: (s: SetupStep) => void; onSkip?: (s: SetupStep, skipped: boolean) => void; onTick?: (s: SetupStep, done: boolean) => void;
}) {
  const id = useId();
  const skipped = s.skipped && !s.done;
  const start = !s.done && s.action && onStart;
  const skip = !s.done && (skipped || !s.required) && onSkip;
  const more = !!(s.text || start || skip);
  const line = <><span className="ds-setup__title" title={s.title}>{s.title}</span>{skipped && <span className="ds-setup__tag">Skipped</span>}</>;
  return (
    <li className="ds-setup__step" data-state={s.done ? "done" : skipped ? "skipped" : undefined} data-open={open || undefined}>
      <div className="ds-setup__row">
        {s.manual && onTick && !skipped ? <Checkbox aria-label={`${s.title}: done`} checked={!!s.done} disabled={!!busy} onChange={(e) => onTick(s, e.target.checked)} /> : <StatusGlyph status={s.done ? "done" : skipped ? "skipped" : "queued"} title={s.done ? "Done" : skipped ? "Skipped" : "Open"} />}
        {more ? <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}>{line}</button> : <div>{line}</div>}
      </div>
      {more && (
        <Fold open={open} id={id}>
          <div className="ds-setup__more">
            {s.text && <p>{s.text}</p>}
            {(start || skip) && (
              <div>
                {start && <Button size="sm" variant={skipped ? "secondary" : "primary"} loading={busy === `start:${s.id}`} disabled={!!busy && busy !== `start:${s.id}`} onClick={() => start(s)}>{s.action}</Button>}
                {skip && <Button size="sm" variant="ghost" loading={busy === `skip:${s.id}`} disabled={!!busy && busy !== `skip:${s.id}`} onClick={() => skip(s, !skipped)}>{skipped ? "Don't skip" : "Skip"}</Button>}
              </div>
            )}
          </div>
        </Fold>
      )}
      {error && <p className="ds-setup__error" role="alert">{error}</p>}
    </li>
  );
}

const css = `
.ds-setup.ds-setup { container-type: inline-size; padding: 0; gap: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-setup :is(h3, p, ul) { margin: 0; padding: 0; }
.ds-setup h3 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-setup h3:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-setup__head { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 2px 8px 0 16px; }
.ds-setup__head > span { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-setup__bar { position: relative; height: 4px; margin: 2px 16px 10px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-setup__bar > i { position: absolute; inset: 0; border-radius: 2px; background: var(--ds-green); transform-origin: left; transition: transform var(--ds-dur-5) var(--ds-ease); }
.ds-setup:dir(rtl) .ds-setup__bar > i { transform-origin: right; }
.ds-setup__bar > i[data-skipped] { background: var(--ds-placeholder); opacity: 0.6; }
.ds-setup__groups { padding: 0 4px 4px; }
.ds-setup__group + .ds-setup__group { margin-top: 1px; }
.ds-setup__fold { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; padding: 0 12px; border-radius: var(--ds-radius); font-weight: 500; cursor: pointer; }
.ds-setup__fold > svg { flex: none; width: 16px; color: var(--ds-muted); }
.ds-setup__fold > span:nth-of-type(1) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-setup__fold > span:last-child { flex: none; font-size: 12px; font-weight: 400; color: var(--ds-muted); }
.ds-setup__step { position: relative; list-style: none; border-radius: var(--ds-radius); }
.ds-setup__step[data-open] { background: var(--ds-subtle); }
.ds-setup__row { display: flex; align-items: center; gap: 10px; min-height: 36px; padding-inline-start: 12px; }
.ds-setup__row > :first-child { flex: none; }
.ds-setup__step[data-open] .ds-setup__row { align-items: flex-start; }
.ds-setup__step[data-open] .ds-setup__row > :first-child { margin-top: 10px; }
.ds-setup__row > svg { color: var(--ds-muted); }
.ds-setup__step[data-state="done"] .ds-setup__row > svg { color: var(--ds-green); }
.ds-setup__row > :last-child { all: unset; box-sizing: border-box; flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 36px; padding-inline-end: 12px; border-radius: var(--ds-radius); }
.ds-setup__row > button:last-child { cursor: pointer; }
/* The whole row opens it, except for the box to tick */
.ds-setup__row > button:last-child::after { content: ""; position: absolute; inset: 0 0 auto; height: 36px; border-radius: var(--ds-radius); }
.ds-setup__row > button:last-child:focus-visible::after, .ds-setup__fold:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-setup__row > .ui-chkc, .ds-setup__row > label { position: relative; z-index: 1; }
@media (hover: hover) { .ds-setup__fold:hover, .ds-setup__step:not([data-open]) .ds-setup__row > button:hover::after { background: var(--ds-subtle); } }
.ds-setup__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-setup__step[data-open] .ds-setup__title { white-space: normal; overflow-wrap: anywhere; padding-block: 8px; font-weight: 500; }
.ds-setup__step[data-state] .ds-setup__title { color: var(--ds-muted); }
.ds-setup__step[data-state="done"] .ds-setup__title { text-decoration: line-through; text-decoration-color: var(--ds-placeholder); }
.ds-setup__tag { flex: none; margin-inline-start: auto; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-setup__more { position: relative; padding: 0 12px 12px 38px; }
.ds-setup__more > p { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-setup__more > div { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.ds-setup__more > div > button[data-variant="ghost"]:only-child { margin-inline-start: -8px; }
.ds-setup .ds-setup__error { padding: 0 12px 10px 38px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-setup__ghosts { display: grid; gap: 20px; padding: 10px 16px 20px; }
.ds-setup__ghosts > div { display: flex; align-items: center; gap: 10px; }
.ds-setup__cheer { display: grid; justify-items: center; gap: 2px; padding: 28px 16px 24px; text-align: center; }
.ds-setup__cheer > svg { margin-bottom: 10px; color: var(--ds-green); animation: ds-setup-pop var(--ds-dur-5) var(--ds-ease); }
.ds-setup__cheer > h3 { font-size: 15px; line-height: 22px; }
.ds-setup__cheer > p { max-width: 100%; color: var(--ds-muted); overflow-wrap: anywhere; text-wrap: balance; }
.ds-setup__cheer > div { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 14px; }
.ds-setup__pill { display: inline-flex; font: 400 13px/20px var(--ds-font); font-variant-numeric: tabular-nums; }
@keyframes ds-setup-pop { from { opacity: 0; transform: scale(0.7); } }
@media (pointer: coarse) { .ds-setup__fold, .ds-setup__row, .ds-setup__row > :last-child { min-height: 44px; } .ds-setup__step[data-open] .ds-setup__row > :first-child { margin-top: 14px; } .ds-setup__row > button:last-child::after { height: 44px; } }
@media (prefers-reduced-motion: reduce) { .ds-setup__bar > i { transition: none; } .ds-setup__cheer > svg { animation: none; } }
`;
