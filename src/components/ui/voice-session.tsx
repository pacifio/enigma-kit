"use client";

import { Settings01Icon } from "@hugeicons/core-free-icons";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { AgentMark, Announce, cx, formatClock, formatDuration, Hidden, keysTaken, Style, useAction, useFollow, useSize, type Agent } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { DropdownMenu, type DropdownMenuItem } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { ScrollArea } from "./scroll-area-clean";

/*
 * Voice Session – a live call with an agent: both voices, the pause between them, and the words.
 * Built for this kit from specs/components/voice-session.md. It never asks for the microphone: how loud somebody is
 * comes from the page, which has the call.
 *
 * What was hard is that sound comes ten and more times a second and React must not notice. So the levels go into a
 * buffer of their own, voiceLevels(), and the canvas draws itself from it. That buffer is also the only clock: all
 * times are ms into the call, the lanes, the turns and the timer read the same one, and when nothing is pushed (on
 * hold), everything stands still together. The pause between two voices is not a number somebody passes in. It is the
 * distance between the end of one turn and the start of the next, so the lanes and the number can't disagree.
 */

export type VoiceStatus = "connecting" | "listening" | "thinking" | "speaking" | "ended";
export type VoiceSide = "person" | "agent";
/** One step on the way from the last word heard to the first one said */
export type VoiceLatency = { label: string; ms: number };
export type VoiceTurn = {
  id: string;
  speaker: VoiceSide;
  text: string;
  /** First sound, in ms into the call */
  at: number;
  /** Last sound. Leave it out while the turn goes on */
  endedAt?: number;
  /** How much of the text has been said, in characters. Without it all of it */
  spoken?: number;
  /** Somebody spoke over it: what comes after `spoken` was never heard */
  interrupted?: boolean;
  /** Where the pause before this turn went */
  latency?: VoiceLatency[];
};

/** How long one bar in the lanes stands for, in ms */
export const VOICE_SLOT = 80;
const KEPT = 1024;
export type VoiceLevels = {
  /** `at` in ms into the call, loudness from 0 to 1. Also push silence: it moves the lanes and the clock */
  push: (at: number, loud: Partial<Record<VoiceSide, number>>) => void;
  loud: (side: VoiceSide, slot: number) => number;
  /** The latest moment pushed */
  readonly at: number;
  subscribe: (listener: () => void) => () => void;
};

/** The last minute and a bit of both voices. Make one per call and push to it as often as you like: the loudest of each 80ms stays */
export function voiceLevels(): VoiceLevels {
  const rows = { person: new Float32Array(KEPT), agent: new Float32Array(KEPT) };
  const listeners = new Set<() => void>();
  let at = 0;
  let head = 0;
  return {
    get at() { return at; },
    push(t, loud) {
      if (!Number.isFinite(t) || t < 0) return;
      const slot = Math.floor(t / VOICE_SLOT);
      for (let s = Math.max(head + 1, slot - KEPT + 1); s <= slot; s++) rows.person[s % KEPT] = rows.agent[s % KEPT] = 0;
      head = Math.max(head, slot);
      at = Math.max(at, t);
      if (slot > head - KEPT) for (const side of ["person", "agent"] as const) rows[side][slot % KEPT] = Math.max(rows[side][slot % KEPT], Math.min(1, loud[side] || 0));
      listeners.forEach((l) => l());
    },
    loud: (side, slot) => (slot < 0 || slot > head || slot <= head - KEPT ? 0 : rows[side][slot % KEPT]),
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
  };
}

export type VoiceSessionProps = {
  agent: Pick<Agent, "id" | "name" | "color">;
  person?: { name: string; avatar?: string };
  /** What the call is about */
  topic?: string;
  status: VoiceStatus;
  /** Oldest first */
  turns: VoiceTurn[];
  /** From voiceLevels(). Without it there are no lanes and no clock */
  levels?: VoiceLevels;
  /** The longest pause that still feels like talking, in ms */
  budget?: number;
  /** On hold. Stop pushing levels then */
  paused?: boolean;
  onPauseChange?: (paused: boolean) => void | Promise<unknown>;
  /** Also on Escape, from anywhere on the page, while the agent speaks. The call shows it at once; if the promise rejects, it says why */
  onBargeIn?: () => void | Promise<unknown>;
  settings?: DropdownMenuItem[];
  /** Something the call needs: "Your microphone is off. Turn it on in the browser." */
  note?: string;
  className?: string;
};

/** The silence between the end of the person's turn and the start of the agent's answer. Undefined where there is none to measure */
export function pauseBefore(turns: readonly VoiceTurn[], i: number): number | undefined {
  const [before, turn] = [turns[i - 1], turns[i]];
  if (turn?.speaker !== "agent" || before?.speaker !== "person" || before.endedAt === undefined || turn.at < before.endedAt) return undefined;
  return turn.at - before.endedAt;
}

/** What was said and what wasn't, cut behind the word that was begun */
export function saidUntil({ text, spoken }: Pick<VoiceTurn, "text" | "spoken">): [string, string] {
  if (spoken === undefined || spoken >= text.length) return [text, ""];
  const cut = spoken <= 0 ? 0 : spoken + (/\S/.test(text[spoken - 1]) ? text.slice(spoken).match(/^\S*/)![0].length : 0);
  return [text.slice(0, cut), text.slice(cut)];
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
const WORD: Record<VoiceStatus, string> = { connecting: "Connecting", listening: "Listening", thinking: "Thinking", speaking: "Speaking", ended: "Ended" };
const TONE: Record<VoiceStatus, BadgeTone> = { connecting: "neutral", listening: "success", thinking: "info", speaking: "info", ended: "neutral" };
const YOU = { name: "You" };
/** Turns drawn before "earlier" */
const RECENT = 40;

export function VoiceSession({ agent, person = YOU, topic, status: given, turns, levels, budget = 800, paused = false, onPauseChange, onBargeIn, settings, note, className }: VoiceSessionProps) {
  const root = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const hold = useAction<"hold">(root);
  const cut = useAction<"cut">(root);
  const [all, setAll] = useState(false);
  const last = turns.at(-1);
  useFollow(scroller, turns.length);

  // Barging in counts from the key on. It ends with the turn it cut off, or when it didn't get through
  const [stopped, setStopped] = useState<string | null>(null);
  const status = given === "speaking" && stopped !== null && stopped === (last?.id ?? "") ? "listening" : given;
  const speaking = status === "speaking" && !paused;
  const barge = useCallback(() => {
    setStopped(last?.id ?? "");
    void cut.run("cut", async () => {
      try {
        await onBargeIn?.();
      } catch (e) {
        setStopped(null);
        throw e;
      }
    }, { fallback: `That didn't get through. ${agent.name} is still speaking.` });
  }, [last?.id, cut, onBargeIn, agent.name]);
  useEffect(() => {
    if (!speaking || !onBargeIn) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat || keysTaken(e, root.current)) return;
      e.preventDefault();
      barge();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [speaking, onBargeIn, barge]);

  const pauses = turns.map((_, i) => pauseBefore(turns, i));
  const measured = pauses.filter((p) => p !== undefined);
  const at = pauses.findLastIndex((p) => p !== undefined);
  // Since when it has been quiet: the person is done and the agent hasn't begun
  const since = status === "thinking" && last?.speaker === "person" ? last.endedAt : undefined;
  const live = status !== "ended" && status !== "connecting";
  const error = cut.error ?? hold.error;
  const nameOf = (side: VoiceSide) => (side === "agent" ? agent.name : person.name);
  const over = turns.findLast((t) => t.endedAt !== undefined);
  const shown = all ? turns : turns.slice(-RECENT);
  const word = paused && live ? "On hold" : WORD[status];

  return (
    <section ref={root} className={cx("ds-voice", className)} aria-label={`Call with ${agent.name}`}>
      <Style name="voice-session">{css}</Style>
      <header className="ds-voice__head">
        <AgentMark id={agent.id} color={agent.color} working={!paused && (status === "thinking" || status === "speaking")} />
        <h3 title={agent.name}>{agent.name}</h3>
        {topic && <span className="ds-voice__topic" title={topic}>{topic}</span>}
        <span className="ds-voice__state"><Badge tone={paused ? "neutral" : TONE[status]}>{word}</Badge></span>
        {!!settings?.length && <DropdownMenu align="end" items={settings} aria-label="Call settings" trigger={({ triggerProps }) => <IconButton size="sm" icon={Settings01Icon} label="Call settings" {...triggerProps} />} />}
      </header>
      {(note || error) && <p className="ds-voice__note" role="alert" data-error={!!error || undefined}>{error?.text ?? note}</p>}

      <ScrollArea className="ds-voice__words" viewportRef={scroller} aria-label="Transcript">
        {!turns.length ? (
          <p className="ds-voice__none">{status === "connecting" ? "You can talk as soon as it says Listening." : status === "ended" ? "Nothing was said." : "Say something. The words show up here."}</p>
        ) : (
          <ol>
            {turns.length > shown.length && <li className="ds-voice__earlier"><Button size="sm" variant="ghost" onClick={() => setAll(true)}>{turns.length - shown.length} earlier</Button></li>}
            {shown.map((t, i) => {
              const [said, rest] = saidUntil(t);
              const pause = pauses[turns.length - shown.length + i];
              return (
                <li key={t.id} data-speaker={t.speaker}>
                  <span className="ds-voice__who" title={nameOf(t.speaker)}>{nameOf(t.speaker)}</span>
                  <span className="ds-voice__said">
                    {said}
                    {rest && (t.interrupted ? <><Hidden> Interrupted. Not said: </Hidden><s>{rest}</s></> : <span className="ds-voice__ahead">{rest}</span>)}
                    {t.interrupted && <span className="ds-voice__cut" aria-hidden={!!rest || undefined}>Interrupted</span>}
                  </span>
                  {pause !== undefined && <span className="ds-voice__pause" data-over={pause > budget || undefined}><Hidden>Answered after </Hidden>{formatDuration(pause)}</span>}
                </li>
              );
            })}
          </ol>
        )}
      </ScrollArea>

      {levels && (
        <div className="ds-voice__lanes" style={{ "--agent": agent.color ?? "var(--ds-accent)" } as CSSProperties}>
          <span className="ds-voice__lane"><Avatar size={20} name={person.name} src={person.avatar} aria-hidden="true" /><span title={person.name}>{person.name}</span></span>
          <span className="ds-voice__lane"><span className="ds-voice__mark"><AgentMark id={agent.id} color={agent.color} /></span><span title={agent.name}>{agent.name}</span></span>
          <Lanes levels={levels} turns={turns} budget={budget} since={since} />
        </div>
      )}

      <div className="ds-voice__latency" role="group" aria-label="Pause before the answer">
        {since !== undefined && levels ? <Waited levels={levels} since={since} budget={budget} /> : <Pause ms={at < 0 ? undefined : pauses[at]} parts={turns[at]?.latency} budget={budget} />}
      </div>

      {status !== "connecting" && <footer className="ds-voice__foot">
        <span className="ds-voice__sum">
          {levels && <Clock levels={levels} />}
          {measured.length > 1 && <span>Usually {formatDuration(median(measured))}</span>}
        </span>
        {live && onPauseChange && <Button size="sm" variant="secondary" loading={!!hold.busy} onClick={() => void hold.run("hold", () => onPauseChange(!paused), { fallback: "That didn't get through. Try again." })}>{paused ? "Resume" : "Hold"}</Button>}
        {/* Always in the same place, so nobody has to look for it when it counts */}
        {live && onBargeIn && <Button size="sm" className="ds-voice__barge" variant={speaking ? "primary" : "secondary"} aria-disabled={!speaking || undefined} aria-keyshortcuts="Escape" onClick={() => speaking && barge()}><span className="ds-voice__key">Barge in <Kbd keys="esc" aria-hidden="true" /></span></Button>}
      </footer>}
      <Announce>{!live || paused ? `Call with ${agent.name}: ${word}` : over ? `${nameOf(over.speaker)}: ${saidUntil(over)[0]}` : word}</Announce>
    </section>
  );
}

/** Renders once a second, whatever is pushed */
function Clock({ levels }: { levels: VoiceLevels }) {
  const s = useSyncExternalStore(levels.subscribe, () => Math.floor(levels.at / 1000), () => 0);
  return <span className="ds-voice__clock"><Hidden>Call time </Hidden>{formatClock(s * 1000)}</span>;
}

/** Counts while it is quiet, in tenths of a second */
function Waited({ levels, since, budget }: { levels: VoiceLevels; since: number; budget: number }) {
  const tenth = useSyncExternalStore(levels.subscribe, () => Math.floor(Math.max(0, levels.at - since) / 100), () => 0);
  return <Pause ms={tenth * 100} budget={budget} live />;
}

const HUES = ["var(--ds-slate)", "var(--ds-indigo)", "var(--ds-teal)", "var(--ds-blue)", "var(--ds-purple)"];
function Pause({ ms, parts = [], budget, live }: { ms?: number; parts?: VoiceLatency[]; budget: number; live?: boolean }) {
  const known = parts.filter((p) => p.ms > 0);
  // What the parts don't explain is shown as well, or they would seem to add up
  const rest = ms === undefined ? 0 : ms - known.reduce((sum, p) => sum + p.ms, 0);
  const list = [...known, ...(known.length && rest >= 10 ? [{ label: "Not explained", ms: rest }] : [])];
  const whole = Math.max(budget * 1.25, ms ?? 0, list.reduce((sum, p) => sum + p.ms, 0));
  const over = ms !== undefined && ms > budget;
  const part = (n: number) => `${(n / whole) * 100}%`;
  return (
    <>
      <p className="ds-voice__number">
        <strong data-over={over || undefined}>{ms === undefined ? "–" : formatDuration(ms)}</strong>
        <span>{live ? "and still quiet" : "before the answer"}<span className={cx(over && !live && "ds-voice__most")}>, {formatDuration(budget)} at most</span></span>
        {over && !live && <Badge tone="danger">{formatDuration(ms - budget)} over</Badge>}
      </p>
      <div className="ds-voice__bar" aria-hidden="true">
        <span>{list.length ? list.map((p, i) => <i key={p.label} style={{ width: part(p.ms), background: p.label === "Not explained" ? "var(--ds-border-strong)" : HUES[i % HUES.length] }} />) : ms !== undefined && <i style={{ width: part(ms), background: over ? "var(--ds-red)" : "var(--ds-slate)" }} />}</span>
        <b style={{ insetInlineStart: part(budget) }} />
      </div>
      <ul className="ds-voice__parts">
        {list.map((p, i) => <li key={p.label}><i style={{ background: p.label === "Not explained" ? "var(--ds-border-strong)" : HUES[i % HUES.length] }} />{p.label} <span>{formatDuration(p.ms)}</span></li>)}
        {!list.length && <li>{live ? "Where it went shows up with the answer" : ms === undefined ? "Measured from your last word to the first of the answer" : "Nobody measured where it went"}</li>}
      </ul>
    </>
  );
}

/* ---------- The lanes: drawn from the buffer, past React ---------- */

const STEP = 4;
const LANE = 36;
const GAP = 18;
type Band = { from: number; to?: number; over: boolean; text?: string };

function Lanes({ levels, turns, budget, since }: { levels: VoiceLevels; turns: VoiceTurn[]; budget: number; since?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width } = useSize(box);
  const bands: Band[] = turns.flatMap((t, i) => {
    const ms = pauseBefore(turns, i);
    return ms === undefined ? [] : [{ from: t.at - ms, to: t.at, over: ms > budget, text: formatDuration(ms) }];
  });
  if (since !== undefined) bands.push({ from: since, over: false });
  const latest = useRef(bands);
  latest.current = bands;

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !width) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(width * dpr);
    el.height = Math.round((LANE * 2 + GAP) * dpr);
    const draw = () => paint(el, levels, latest.current, width, dpr);
    draw();
    const stop = levels.subscribe(draw);
    // A call on hold or over pushes nothing, but the page can still change between light and dark
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => (stop(), theme.disconnect());
  }, [levels, width]);
  // New turns move the bands also while nothing is pushed
  const key = bands.map((b) => `${b.from}-${b.to}`).join();
  useLayoutEffect(() => {
    if (canvas.current && width) paint(canvas.current, levels, latest.current, width, window.devicePixelRatio || 1);
  }, [key, levels, width]);
  return <div ref={box} className="ds-voice__canvas" aria-hidden="true"><canvas ref={canvas} /></div>;
}

function paint(el: HTMLCanvasElement, levels: VoiceLevels, bands: Band[], width: number, dpr: number) {
  const c = el.getContext("2d");
  if (!c) return;
  const style = getComputedStyle(el);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const head = Math.floor(levels.at / VOICE_SLOT);
  const x = (at: number) => width - (head + 1 - at / VOICE_SLOT) * STEP;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, width, LANE * 2 + GAP);

  for (const b of bands) {
    const [from, to] = [Math.max(0, x(b.from)), x(b.to ?? levels.at)];
    if (to <= 0 || to <= from) continue;
    c.fillStyle = color(b.over ? "--ds-danger-soft" : "--ds-subtle-strong");
    c.fillRect(from, 0, to - from, LANE * 2 + GAP);
  }
  for (let i = 0; i * STEP < width; i++) {
    const slot = head - i;
    (["person", "agent"] as const).forEach((side, lane) => {
      const loud = levels.loud(side, slot);
      const h = Math.max(2, loud * LANE);
      c.fillStyle = color(loud < 0.03 ? "--ds-border-strong" : side === "agent" ? "--agent" : "--ds-ink");
      c.fillRect(width - (i + 1) * STEP + 1, lane * (LANE + GAP) + (LANE - h) / 2, 2, h);
    });
  }
  c.font = `500 11px ${style.fontFamily}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  let free = Infinity;
  for (const b of [...bands].reverse()) {
    if (!b.text || b.to === undefined) continue;
    const half = c.measureText(b.text).width / 2;
    const mid = Math.min(width - half, (x(b.from) + x(b.to)) / 2);
    // No room between two pauses: the newer one keeps its number
    if (mid - half < 0 || mid + half > free) continue;
    free = mid - half - 6;
    c.fillStyle = color(b.over ? "--ds-danger" : "--ds-muted");
    c.fillText(b.text, mid, LANE + GAP / 2 + 0.5);
  }
}

const css = `
.ds-voice { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-voice p, .ds-voice h3, .ds-voice ol, .ds-voice ul { margin: 0; padding: 0; list-style: none; }
.ds-voice__head { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 10px 0 16px; }
.ds-voice h3 { flex: 0 1 auto; min-width: 0; font: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-voice__topic { flex: 1 1 0; min-width: 0; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-voice__state { flex: none; display: flex; margin-inline-start: auto; }
.ds-voice .ds-voice__note { padding: 0 16px 10px; color: var(--ds-warning); overflow-wrap: anywhere; }
.ds-voice .ds-voice__note[data-error] { color: var(--ds-danger); }

/* The words come and go, the card keeps its height */
.ds-voice__words { height: 128px; border-block: 0.5px solid var(--ds-border); }
.ds-voice ol { display: grid; gap: 6px; padding: 10px 16px; }
.ds-voice ol > li { display: flex; align-items: baseline; gap: 12px; }
.ds-voice ol > .ds-voice__earlier { margin-inline-start: 68px; }
.ds-voice__who { flex: none; width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; }
.ds-voice__said { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-voice__ahead, .ds-voice__said s { color: var(--ds-muted); }
.ds-voice__cut { margin-inline-start: 6px; color: var(--ds-warning); font-size: 12px; white-space: nowrap; }
.ds-voice__pause { flex: none; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-voice__pause[data-over], .ds-voice__number [data-over] { color: var(--ds-danger); }
.ds-voice .ds-voice__none { display: grid; place-items: center; min-height: 126px; padding: 0 16px; text-align: center; color: var(--ds-muted); }

.ds-voice__lanes { display: grid; grid-template-columns: 96px minmax(0, 1fr); grid-template-rows: ${LANE}px ${LANE}px; gap: ${GAP}px 12px; padding: 12px 0 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-voice__lane { grid-column: 1; display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; }
.ds-voice__lane > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-voice__mark { flex: none; display: grid; place-items: center; width: 20px; height: 20px; }
.ds-voice__canvas { grid-area: 1 / 2 / 3 / 3; min-width: 0; overflow: clip; -webkit-mask-image: linear-gradient(to right, transparent, black 40px); mask-image: linear-gradient(to right, transparent, black 40px); }
.ds-voice__canvas canvas { display: block; width: 100%; height: 100%; }

.ds-voice__latency { padding: 12px 16px; }
.ds-voice__number { display: flex; align-items: baseline; gap: 8px; color: var(--ds-muted); }
.ds-voice__number strong { color: var(--ds-ink); font-size: 20px; line-height: 28px; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-voice__number > :last-child:not(:nth-child(2)) { margin-inline-start: auto; align-self: center; }
.ds-voice__bar { position: relative; margin-block: 8px 8px; }
.ds-voice__bar > span { display: flex; gap: 1px; height: 6px; border-radius: 3px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-voice__bar i { flex: none; box-sizing: border-box; }
/* Where the budget ends */
.ds-voice__bar b { position: absolute; inset-block: -3px; width: 2px; margin-inline-start: -1px; border-radius: 1px; background: var(--ds-ink); }
.ds-voice__parts { display: flex; flex-wrap: wrap; gap: 0 14px; color: var(--ds-muted); font-size: 12px; line-height: 20px; }
.ds-voice__key { display: inline-flex; align-items: center; gap: 6px; }
.ds-voice__parts li { display: flex; align-items: center; gap: 5px; }
.ds-voice__parts i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-voice__parts span { color: var(--ds-ink); font-variant-numeric: tabular-nums; }

.ds-voice__foot { display: flex; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; padding: 8px 10px 8px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-voice__sum { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 0 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-voice__clock { color: var(--ds-ink); }
.ds-voice .ds-voice__barge[aria-disabled] { color: var(--ds-muted); cursor: default; }
@container (max-width: 440px) {
  .ds-voice__topic { display: none; }
  .ds-voice__lanes { grid-template-columns: 20px minmax(0, 1fr); }
  .ds-voice__lane > :last-child:not(:first-child) { display: none; }
  .ds-voice ol > li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; }
  .ds-voice__who { width: auto; }
  .ds-voice__most { display: none; }
  /* Two rows of parts, also while there are none yet */
  .ds-voice__parts { min-height: 40px; align-content: start; }
  .ds-voice__said { grid-area: 2 / 1 / 3 / 3; }
  .ds-voice ol > .ds-voice__earlier { margin: 0; }
}
@media (pointer: coarse) { .ds-voice__barge .ui-kbdc { display: none; } }
`;
