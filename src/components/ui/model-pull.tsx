"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Announce, around, cx, formatBytes, formatBytesOf, formatPercent, Hidden, StatusGlyph, Style, useAction, useCalm, useNow, useSteady, type RunStatus } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { sayLeft } from "./dropzone";
import { Skeleton } from "./skeleton-clean";

/*
 * Model Pull – a model on its way to this machine: a bar per file, then the check, the loading, and Run.
 * Built for this kit from specs/components/model-pull.md.
 *
 * Speed is measured here, from the bytes that came in over the last seconds, so bytes from before a break never count as
 * fast ones. The time left is only written anew when it really is another one. After a failure nothing starts over: the
 * bars stand where they were, the card says how much is here, and the button is called Resume.
 */

export type PullPhase = "pulling" | "verifying" | "loading" | "ready" | "failed";
export type PullLayer = {
  id: string;
  /** What it is: "Weights" */
  label: string;
  /** Which one of several: "1 of 2" */
  part?: string;
  /** Only shown where there is room */
  digest?: string;
  /** Bytes */
  size: number;
  /** Bytes that are here. Keep them after a failure */
  done: number;
  /** Follows from the bytes and the phase if left out. Say so when one is being checked, is checked, or is broken */
  status?: "checking" | "checked" | "failed";
};

export type ModelPullProps = {
  model: { name: string; /** A tag or a quantization: "Q4" */ detail?: string; /** 16px. The caller's own */ icon?: ReactNode };
  layers: PullLayer[];
  phase: PullPhase;
  /** Bytes per second, if your downloader already averages it. Left out, it is measured from the bytes */
  speed?: number;
  /** 0 to 1, how much is in memory while it loads */
  loaded?: number;
  /** Why it stopped, as a sentence */
  error?: string;
  /** Both may return a promise: the button waits for it and says why it didn't work */
  onRun?: () => void | Promise<unknown>;
  onResume?: () => void | Promise<unknown>;
  /** Rows before the others go behind a button */
  max?: number;
  /** Epoch ms. Without it the card keeps its own clock while bytes come in */
  now?: number;
  /** The list of files isn't known yet */
  loading?: boolean;
  emptyText?: string;
  className?: string;
};

export type PullSample = { at: number; done: number };
/** Bytes per second over these samples. null while it is too early to say */
export function paceOf(samples: PullSample[]): number | null {
  const [a, b] = [samples[0], samples.at(-1)];
  return a && b && b.at - a.at >= 2000 ? Math.max(0, ((b.done - a.done) * 1000) / (b.at - a.at)) : null;
}

/** Looks at the bytes once a second and averages the last six. Starts over after every break. kernel? With dropzone's useTimeLeft */
function usePace(done: number, live: boolean, now: number): number | null {
  const seen = useRef<{ first: number | null; samples: PullSample[] }>({ first: null, samples: [] });
  const s = seen.current;
  if (!live || (s.samples.length && done < s.samples.at(-1)!.done)) seen.current = { first: null, samples: [] };
  // The first moment the shared clock shows may be an old one, from when nobody was listening
  else if (s.first === null) s.first = now;
  else if (now !== s.first && now !== s.samples.at(-1)?.at) s.samples = [...s.samples, { at: now, done }].slice(-7);
  return paceOf(seen.current.samples);
}

type State = "queued" | "pulling" | "stopped" | "pulled" | "checking" | "checked" | "failed";
/** Where one file stands */
export function layerState(l: PullLayer, phase: PullPhase): State {
  if (l.status) return l.status;
  if (phase === "loading" || phase === "ready") return "checked";
  if (l.done >= l.size) return "pulled";
  return l.done > 0 ? (phase === "failed" ? "stopped" : "pulling") : "queued";
}

const GLYPH: Record<State, RunStatus> = { queued: "queued", pulling: "running", stopped: "stopped", pulled: "done", checking: "running", checked: "done", failed: "failed" };
const SAYS: Record<State, string> = { queued: "waits", pulling: "downloading", stopped: "stopped", pulled: "downloaded", checking: "being checked", checked: "checked", failed: "failed" };
const PHASE: Record<PullPhase, { badge: string; tone: BadgeTone; step: number }> = {
  pulling: { badge: "Downloading", tone: "info", step: 0 }, verifying: { badge: "Checking", tone: "info", step: 1 }, loading: { badge: "Loading", tone: "info", step: 2 }, ready: { badge: "Ready", tone: "success", step: 3 }, failed: { badge: "Stopped", tone: "danger", step: 0 },
};
const STEPS = ["Download", "Check", "Load", "Ready"];

export function ModelPull({ model, layers: given, phase, speed, loaded, error = "The download stopped.", onRun, onResume, max = 8, now: nowProp, loading, emptyText = "The files of this model aren't listed yet.", className }: ModelPullProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useAction<"run" | "resume">(root, heading);
  const [all, setAll] = useState(false);
  const layers = [...new Map([...given].reverse().map((l) => [l.id, l])).values()].reverse().map((l) => ({ ...l, size: Math.max(0, l.size || 0), done: Math.min(Math.max(0, l.size || 0), Math.max(0, l.done || 0)) }));
  const total = layers.reduce((n, l) => n + l.size, 0);
  const done = layers.reduce((n, l) => n + l.done, 0);
  const share = total ? done / total : 0;
  const empty = !layers.length;

  const live = phase === "pulling" && !loading && !empty && done < total;
  const now = useNow(live && speed === undefined, 1000, nowProp);
  const measured = usePace(done, live, now);
  const pace = live ? speed ?? measured : null;
  const left = useSteady(pace ? ((total - done) / pace) * 1000 : undefined, phase);
  const rate = pace === null ? "" : pace > 0 ? `${formatBytes(pace)}/s` : "No data is coming in";
  const printed = useCalm(rate, rate, phase, 2000);

  // Where a break ended, so that the person sees nothing was lost
  const [was, setWas] = useState<PullPhase>(phase);
  const [resumed, setResumed] = useState<number | null>(null);
  if (was !== phase) {
    setWas(phase);
    if (was === "failed" && phase === "pulling" && done > 0) setResumed(done);
  }

  const states = layers.map((l) => layerState(l, phase));
  const checked = states.filter((s) => s === "checked").length;
  const percent = formatPercent(Math.floor(share * 100) / 100);
  const [big, small] = {
    pulling: [percent, `${formatBytesOf(done, total)}${resumed !== null ? `, went on from ${formatBytes(resumed)}` : ""}`],
    verifying: ["Checking the files", `${checked} of ${layers.length} checked`],
    loading: ["Loading into memory", loaded === undefined || !Number.isFinite(loaded) ? "" : formatPercent(Math.floor(Math.min(1, Math.max(0, loaded)) * 100) / 100)],
    ready: ["Ready to run", `${formatBytes(total)} on this machine`],
    failed: [`Stopped at ${percent}`, done > 0 ? `${formatBytesOf(done, total)} are here and stay` : "Nothing is here yet"],
  }[phase];
  const at = Math.max(0, states.findIndex((s) => s !== "pulled" && s !== "checked"));
  const [from, to] = all ? [0, layers.length] : around(layers.length, at, Math.max(1, max));
  const { badge, tone, step } = PHASE[phase];

  return (
    <Card as="section" ref={root} className={cx("ds-pull", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="model-pull">{css}</Style>
      <header>
        {model.icon && <i aria-hidden="true">{model.icon}</i>}
        <h3 id={uid} ref={heading} tabIndex={-1} title={model.name}>{model.name}</h3>
        {model.detail && <span title={model.detail}>{model.detail}</span>}
        {!loading && !empty && <Badge tone={tone} live={phase === "pulling" || phase === "verifying" || phase === "loading"}>{badge}</Badge>}
      </header>
      {loading ? <div className="ds-pull__wait">{[38, 30, 44].map((w) => <Skeleton key={w} line={36} width={`${w}%`} />)}</div> : empty ? <p className="ds-pull__empty">{emptyText}</p> : (
        <>
          <div className="ds-pull__sum">
            <strong>{big}</strong>
            <span>{small}</span>
            {live && <span className="ds-pull__pace"><span>{printed}</span>{pace !== 0 && left !== undefined && <span>{sayLeft(left)}</span>}</span>}
          </div>
          <ul>
            {layers.slice(from, to).map((l, n) => {
              const s = states[from + n];
              return (
                <li key={l.id} data-state={s}>
                  <StatusGlyph status={s === "pulled" && phase === "verifying" ? "queued" : GLYPH[s]} />
                  <span className="ds-pull__name"><span title={l.label}>{l.label}</span>{l.part && <small title={l.part}>{l.part}</small>}{l.digest && <span className="ds-pull__digest" title={l.digest}>{l.digest}</span>}<Hidden>, {SAYS[s]}</Hidden></span>
                  <span className="ds-pull__bar" aria-hidden="true"><i style={{ transform: `scaleX(${l.size ? l.done / l.size : 0})` }} /></span>
                  <span className="ds-pull__size">{s === "failed" ? "Failed" : s === "pulling" || s === "stopped" ? formatBytesOf(l.done, l.size) : formatBytes(l.size)}</span>
                </li>
              );
            })}
          </ul>
          {(to - from < layers.length || all) && <Button size="sm" variant="ghost" className="ds-pull__more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${layers.length} files`}</Button>}
          <footer>
            {phase === "failed" ? <p role="alert">{action.error?.text ?? error}</p> : action.error ? <p role="alert">{action.error.text}</p> : (
              <ol aria-label="Steps">
                {STEPS.map((name, i) => <li key={name} aria-current={i === step ? "step" : undefined}><StatusGlyph status={i < step || phase === "ready" ? "done" : i === step ? "running" : "queued"} /><span>{name}</span>{i < step && <Hidden>, done</Hidden>}</li>)}
              </ol>
            )}
            {phase === "ready" && onRun && <Button size="sm" loading={action.busy === "run"} onClick={() => action.run("run", onRun, { fallback: "It couldn't be started. Try again." })}>Run</Button>}
            {phase === "failed" && onResume && <Button size="sm" loading={action.busy === "resume"} onClick={() => action.run("resume", onResume, { fallback: "It couldn't go on. Try again." })}>{done > 0 ? "Resume" : "Try again"}</Button>}
          </footer>
        </>
      )}
      <Announce>{loading || empty ? "" : phase === "failed" ? `${model.name} stopped at ${percent}` : `${model.name}: ${badge}`}</Announce>
    </Card>
  );
}

const css = `
.ds-pull.ds-pull { container-type: inline-size; gap: 0; padding: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-pull :is(h3, p, ul, ol) { margin: 0; padding: 0; list-style: none; }
.ds-pull header { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 2px 12px 0 16px; }
.ds-pull header > i { flex: none; display: grid; place-items: center; width: 16px; height: 16px; font-style: normal; }
.ds-pull h3 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-pull h3:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-pull header > span:not(.ui-bdgc) { flex: 0 1 auto; min-width: 32px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-pull header > .ui-bdgc { flex: none; margin-inline-start: auto; }
.ds-pull .ds-pull__empty { padding: 32px 16px 40px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-pull__wait { display: grid; padding: 0 16px 12px; }
.ds-pull__sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; padding: 0 16px 8px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-pull__sum strong { font-size: 20px; line-height: 28px; font-weight: 500; color: var(--ds-ink); }
.ds-pull__pace { flex: 1; display: flex; justify-content: flex-end; gap: 12px; min-height: 20px; white-space: nowrap; }
.ds-pull ul { padding: 0 4px; }
.ds-pull ul li { display: grid; grid-template-columns: 16px minmax(0, 1fr) minmax(80px, 28%) 104px; align-items: center; gap: 0 10px; height: 36px; padding: 0 12px; }
.ds-pull ul li > svg { color: var(--ds-muted); }
.ds-pull ul li[data-state="pulling"] > svg, .ds-pull ul li[data-state="checking"] > svg { color: var(--ds-accent); }
.ds-pull ul li[data-state="checked"] > svg { color: var(--ds-green); }
.ds-pull ul li[data-state="failed"] > :is(svg, .ds-pull__size) { color: var(--ds-danger); }
.ds-pull__name { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.ds-pull__name > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-pull__name > span:first-child { flex: 0 1 auto; min-width: 0; }
.ds-pull__name small { flex: 0 2 auto; min-width: 24px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-pull__name > .ds-pull__digest { display: none; flex: 0 9 auto; min-width: 48px; font: 400 11px/16px var(--ds-font-mono); color: var(--ds-muted); }
.ds-pull__bar { height: 4px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-pull__bar > i { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); transform-origin: left; transition: transform var(--ds-dur-5) linear, background-color var(--ds-dur-2) ease; }
.ds-pull:dir(rtl) .ds-pull__bar > i { transform-origin: right; }
.ds-pull li[data-state="pulling"] .ds-pull__bar > i { background: var(--ds-accent); }
.ds-pull li[data-state="checked"] .ds-pull__bar > i { background: var(--ds-green); }
.ds-pull li[data-state="failed"] .ds-pull__bar > i { background: var(--ds-red); }
.ds-pull li[data-state="checking"] .ds-pull__bar > i { animation: ds-pull-check 1.2s ease-in-out infinite; }
@keyframes ds-pull-check { 50% { opacity: 0.35; } }
.ds-pull__size { text-align: end; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-pull .ds-pull__more { align-self: flex-start; justify-self: start; margin: 0 8px; }
.ds-pull footer { display: flex; align-items: center; gap: 12px; min-height: 44px; margin-top: 4px; padding: 0 12px 0 16px; border-top: 0.5px solid var(--ds-border); }
.ds-pull footer > p { flex: 1; min-width: 0; padding: 6px 0; overflow-wrap: anywhere; color: var(--ds-danger); }
.ds-pull footer > button { flex: none; }
.ds-pull ol { flex: 1; display: flex; gap: 16px; min-width: 0; }
.ds-pull ol li { display: flex; align-items: center; gap: 6px; color: var(--ds-muted); }
.ds-pull ol li[aria-current] { color: var(--ds-ink); }
@container (min-width: 600px) { .ds-pull__name > .ds-pull__digest { display: block; } }
@container (max-width: 520px) {
  /* Two lines in every phase, so the files stay where they are when the next one begins */
  .ds-pull__sum { align-content: flex-start; min-height: 48px; }
  .ds-pull__pace { flex: 1 0 100%; justify-content: flex-start; }
  .ds-pull ul li { grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-rows: 20px 4px; align-content: center; gap: 4px 10px; height: 48px; }
  .ds-pull ul li > svg { grid-row: 1; }
  .ds-pull__bar { grid-column: 2 / -1; grid-row: 2; }
  .ds-pull__size { grid-column: 3; grid-row: 1; }
}
@container (max-width: 400px) { .ds-pull ol { gap: 12px; } .ds-pull ol li:not([aria-current]) > span:not(.ds-hidden) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@media (prefers-reduced-motion: reduce) { .ds-pull__bar > i { transition: none; } .ds-pull li[data-state="checking"] .ds-pull__bar > i { animation: none; } }
`;
