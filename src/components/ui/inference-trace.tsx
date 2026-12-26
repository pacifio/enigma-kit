"use client";

import { useRef, useState, type ReactNode } from "react";
import { Announce, axisSpan, cx, fits, formatCount, formatDuration, Hidden, isLive, lanePlaces, linear, pickLanes, STATUS, StatusGlyph, StatusTag, Style, TimeBar, TimeLanes, TimeMore, TimeNow, TimeTicks, TimeWait, unionLength, useCalm, useNow, useSize, zoomTicks, TimeMark, TimeBeside, type Run, type Span, type TimeLane } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Inference Trace – where the time of one request to a local model went: loading, reading the prompt, writing.
 * Built for this kit from specs/components/inference-trace.md, on the lanes shared with blocked-on-you.
 *
 * Two numbers matter, the time to the first token and the tokens per second, and both are easy to get wrong. A model
 * that had to be loaded first looks slow although it isn't, so loading is a number of its own and the time to the
 * first token starts when the model is ready. The line in the picture stands where the token really came. Speed is
 * measured over the time spent writing, not over the whole request.
 */

export type InferencePhase = "load" | "tokenize" | "prefill" | "cache" | "decode" | "stream" | "other";

/** One step of the request, times in ms since it was sent. Without `end` it goes on */
export type InferenceStep = Pick<Span, "id" | "name" | "status" | "start" | "end" | "detail" | "error"> & {
  /** "load" is kept out of the time to the first token, "decode" is what the speed is measured over */
  phase?: InferencePhase;
};

export type InferenceTraceProps = {
  model: { name: string; /** Quantization, machine */ detail?: string; /** 16px, the maker's logo */ icon?: ReactNode };
  /** In the order they start. Phases that overlap, such as decode and stream, each have their own row */
  steps: InferenceStep[];
  /** Of the whole request. Between two steps nothing may run although it isn't over */
  status: Run["status"];
  /** Epoch ms. Only needed when the component keeps its own clock */
  startedAt?: number;
  /** Ms since the request was sent. Left out: the clock while it runs, afterwards the end of the last step */
  now?: number;
  /** When the first token came, ms since the request was sent. Left out: when the first "decode" step began */
  firstToken?: number;
  /** Written so far */
  tokens?: number;
  /** Ms the axis shows. Use the same for two traces to compare them. Left out, it grows in round steps while the request runs */
  span?: number;
  /** Steps before the rest folds away. One that runs or failed is always there */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

export type InferenceNumbers = {
  /** Ms spent loading the model. 0 when it was in memory already */
  load: number;
  /** When the first token came, ms since the request. Null as long as there is none */
  firstAt: number | null;
  /** The time to it, without the loading before it */
  first: number | null;
  /** Tokens per second while it wrote */
  speed: number | null;
};

const started = (s: InferenceStep, now: number) => s.status !== "queued" && s.status !== "skipped" && s.start <= now;
const endOf = (s: InferenceStep, now: number) => Math.max(s.start, Math.min(now, s.end ?? (isLive(s.status) ? now : s.start)));

export function inferenceNumbers(steps: InferenceStep[], now: number, { firstToken, tokens }: { firstToken?: number; tokens?: number } = {}): InferenceNumbers {
  const there = steps.filter((s) => started(s, now));
  const during = (phase: InferencePhase, until = Infinity) => unionLength(there.filter((s) => s.phase === phase).map((s): [number, number] => [s.start, Math.min(until, endOf(s, now))]));
  const at = firstToken ?? there.filter((s) => s.phase === "decode").reduce((m, s) => Math.min(m, s.start), Infinity);
  const firstAt = Number.isFinite(at) && at <= now ? Math.max(0, at) : null;
  const wrote = during("decode");
  return {
    load: during("load"),
    firstAt,
    first: firstAt === null ? null : firstAt - during("load", firstAt),
    // The first moments of a request would give any number at all
    speed: tokens && wrote >= 100 ? tokens / (wrote / 1000) : null,
  };
}

/** 8.4 · 42.3 · 128 · 1.2K */
export const speedText = (perSecond: number) => (perSecond < 100 ? perSecond.toFixed(1) : formatCount(perSecond));

const FIRST = "\0first";

export function InferenceTrace({ model, steps, status, startedAt = 0, now: nowProp, firstToken, tokens, span, limit = 12, loading, title = "Inference trace", className }: InferenceTraceProps) {
  const field = useRef<HTMLDivElement>(null);
  const { width } = useSize(field);
  const [whole, setWhole] = useState(false);

  const live = isLive(status);
  // Ten times a second: all of it is over in a few seconds
  const wall = useNow(live, 100, nowProp === undefined ? undefined : 0);
  const seen = new Set<string>();
  const all = steps.filter((s) => !seen.has(s.id) && seen.add(s.id)).map((s) => ({ ...s, start: Math.max(0, s.start || 0) }));
  const last = all.reduce((m, s) => Math.max(m, s.start, s.end ?? 0), 0);
  const now = nowProp ?? (live ? Math.max(0, wall - startedAt) : last);

  const n = inferenceNumbers(all, now, { firstToken, tokens });
  // Changes ten times a second otherwise, and nobody can read that
  const fast = n.speed === null ? "–" : speedText(n.speed);
  const speed = useCalm(fast, fast, `${live}${n.speed === null}`, 1000);

  const px = width || 500;
  const length = Math.max(1, live ? now : last);
  // A finished one ends with room for the label behind its longest bar
  const axis = Math.max(span ?? 0, live ? (length > (span ?? 0) ? axisSpan(length) : 0) : length * (px / Math.max(px / 2, px - 72)));
  const x = linear([0, axis], [0, 100]);
  const ticks = zoomTicks([0, axis], px);

  const shown = whole ? all : pickLanes(all, limit, (s) => isLive(s.status) || s.status === "failed");
  const took = (s: InferenceStep) => {
    const ms = endOf(s, now) - s.start;
    return formatDuration(s.end === undefined ? Math.floor(ms / 100) * 100 : ms);
  };
  const waits = (s: InferenceStep) => !started(s, now);
  const lanes: TimeLane[] = [
    ...shown.map((s): TimeLane => ({
      id: s.id,
      label: <><StatusGlyph status={waits(s) && s.status !== "skipped" ? "queued" : s.status} /><span title={[s.name, s.detail].filter(Boolean).join(", ")} data-quiet={waits(s) || undefined}>{s.name}</span>{s.detail && <small>{s.detail}</small>}<Hidden>, {waits(s) ? STATUS[s.status === "skipped" ? "skipped" : "queued"].label : `${STATUS[s.status].label}, ${took(s)}`}</Hidden></>,
    })),
    { id: FIRST, label: <span data-quiet="">First token<Hidden>{n.firstAt === null ? ", none yet" : `, ${formatDuration(n.firstAt)} after the request`}</Hidden></span> },
  ];
  const places = lanePlaces(lanes);
  const roomFor = (text: string, from: number, to: number) => (fits(text, px * (1 - x(to) / 100) + 12) ? "after" : fits(text, px * (x(from) / 100)) ? "before" : null);
  const wrong = all.find((s) => s.status === "failed");
  const cold = all.some((s) => s.phase === "load" && started(s, now));
  const said = n.firstAt === null ? "" : `${formatDuration(n.firstAt)} after the request`;

  return (
    <section className={cx("ds-infer", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="inference-trace">{css}</Style>
      <header>
        {model.icon && <span className="ds-infer__icon" aria-hidden="true">{model.icon}</span>}
        <h3 title={model.name}>{model.name}</h3>
        {!loading && all.length > 0 && <StatusTag status={status} />}
      </header>
      {model.detail && <p className="ds-infer__detail">{model.detail}</p>}
      {loading && !all.length ? (
        <>
          <div className="ds-infer__nums">{[44, 56, 64, 40].map((w) => <div key={w}><Skeleton line="16px" width={w} height={8} /><Skeleton line="20px" width={w + 12} height={12} /></div>)}</div>
          <TimeWait label="Loading the trace" head="Step" />
        </>
      ) : !all.length ? (
        <p className="ds-infer__empty">No steps yet. They show up here as soon as the model gets a request.</p>
      ) : (
        <>
          <dl className="ds-infer__nums">
            <div><dt>Load</dt>{cold ? <dd>{formatDuration(n.load)}</dd> : <dd data-words="">{live && n.firstAt === null && !all.some((s) => started(s, now)) ? "–" : "Already in memory"}</dd>}</div>
            <div><dt>{cold ? "Then first token" : "First token"}</dt><dd>{n.first === null ? "–" : formatDuration(n.first)}</dd></div>
            <div><dt>Speed</dt><dd>{speed}{n.speed !== null && <small> tokens/s</small>}</dd></div>
            <div><dt>Tokens</dt><dd>{tokens === undefined ? "–" : formatCount(tokens)}</dd></div>
          </dl>
          {wrong && <p className="ds-infer__wrong">{wrong.name} failed{wrong.error ? `: ${wrong.error}` : "."}</p>}
          <TimeLanes lanes={lanes} head="Step" field={field}>
            <TimeTicks ticks={ticks.ticks} place={x} label={(t) => (t ? ticks.label(t) : "0")} />
            {live && <TimeNow at={`${x(Math.min(now, axis))}%`} />}
            {n.firstAt !== null && <><TimeMark at={x(n.firstAt)} /><TimeBeside at={x(n.firstAt)} place={places.get(FIRST)!} side={roomFor(said, n.firstAt, n.firstAt) ?? "after"}>{said}</TimeBeside></>}
            {shown.map((s) => {
              if (waits(s)) return null;
              const end = endOf(s, now);
              const word = s.status === "failed" || s.status === "stopped" ? STATUS[s.status].label : "";
              const text = [word, took(s)].filter(Boolean).join("  ");
              const side = roomFor(text, s.start, end);
              return (
                <TimeBar
                  key={s.id} id={s.id} place={places.get(s.id)!} start={x(s.start)} end={x(end)} open={s.end === undefined && isLive(s.status)}
                  color={s.status === "failed" ? "var(--ds-red)" : s.status === "running" ? "var(--ds-accent)" : "var(--ds-kind-agent)"}
                  side={side ?? undefined} label={side ? <>{word && <em data-bad={s.status === "failed" ? "" : undefined}>{word}</em>}{took(s)}</> : undefined}
                />
              );
            })}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} what="step" onToggle={() => setWhole(!whole)} />}
        </>
      )}
      <Announce>{loading || !all.length ? "" : `${STATUS[status].label}${live && n.firstAt !== null ? ", writing" : ""}`}</Announce>
    </section>
  );
}

const css = `
.ds-infer { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-infer header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-infer header > :not(h3) { flex: none; }
.ds-infer__icon { display: grid; place-items: center; width: 16px; height: 16px; color: var(--ds-muted); }
.ds-infer h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-infer__detail { margin: 0; padding: 2px 16px 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-infer__nums { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 16px; margin: 0; padding: 12px 16px; }
.ds-infer__nums dt { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-infer__nums dd { margin: 0; font-size: 15px; line-height: 20px; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-infer__nums dd[data-words] { font-size: 13px; }
.ds-infer__nums small { font-size: 12px; font-weight: 400; color: var(--ds-muted); }
.ds-infer__wrong { margin: 0; padding: 0 16px 12px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-infer__empty { margin: 0; padding: 18px 16px 24px; text-align: center; color: var(--ds-muted); }
.ds-infer .ds-time__names span[data-quiet] { color: var(--ds-muted); }
/* A detail without room next to the name wraps out of sight instead of making both of them short */
.ds-infer .ds-time__names > li { flex-wrap: wrap; align-content: flex-start; row-gap: 60px; overflow: clip; }
.ds-infer .ds-time__names > li > span:first-of-type { max-width: calc(100% - 22px); }
.ds-infer .ds-time__more { margin-top: 4px; }
.ds-infer .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
@container (max-width: 520px) {
  .ds-infer__nums { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-infer .ds-time__names .ds-glyph { border-radius: 50%; background: var(--ds-surface); }
}
`;
