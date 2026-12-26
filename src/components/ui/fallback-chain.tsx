"use client";

import { useRef, useState, type ReactNode } from "react";
import { InboxIcon, Message01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, around, cx, formatCost, formatDuration, isLive, isOver, plural, STATUS, StatusGlyph, Style, useAction, useNodeBoxes, useNow, useRoving, useSize, DIAGRAM_FROM, DiagramHead, NodeCard, NodeMeta, NodeDetails, Wires, type RunStatus, type Span, type Fact, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Fallback Chain – one request tries a list of models in order until one of them answers.
 * Built for this kit from specs/components/fallback-chain.md.
 *
 * The order is the point, so models stand in a column that never sorts, between the request and the response. A line
 * that broke stops short of its card with a cross; only the model that answered passes the line on. The total runs
 * from the first try to the answer: the person waited for the failed ones too.
 *
 * The second half of this file is what every diagram of the "Cards and wires" family shares: the node card, the
 * wires, the heading, the details. It is waiting for a place in the kernel.
 */

export type FallbackAttempt = Pick<Span, "id" | "status" | "end" | "cost" | "error"> & {
  model: string;
  /** Provider or region: "Europe". Next to the name */
  provider?: string;
  /** Ms since the chain began. Left out until it is tried */
  start?: number;
  /** More about this try, opened from its card: region, timeout, request id */
  facts?: Fact[];
};

/** Where the request comes from, or where the answer goes */
export type ChainEnd = { name: string; /** One quiet line */ line?: string; /** The whole prompt or answer, opened from the card */ text?: string; icon?: ReactNode };

export type FallbackChainProps = {
  /** All models in the order they are tried, also the ones not tried yet */
  attempts: FallbackAttempt[];
  /** What was asked: "Summarize ticket 4821" */
  title?: string;
  request?: ChainEnd;
  /** `line` and `text` show once a model answered */
  response?: ChainEnd;
  /** Epoch ms of the chain's 0. The running clock needs it, or `now` */
  startedAt?: number;
  /** Ms since the chain began. Without it the chain keeps its own clock while a model is tried */
  now?: number;
  /** Shows Retry once every model failed. Return a promise and the button waits for it */
  onRetry?: () => void | Promise<unknown>;
  /** Models shown at once; the rest is behind a button */
  limit?: number;
  loading?: boolean;
  className?: string;
};

export type ChainState = {
  /** queued: nothing tried yet · done: `at` answered · failed: nobody is left to try */
  status: "queued" | "running" | "done" | "failed" | "stopped";
  /** The model that counts right now: being tried, or the one that answered, or the last one tried */
  at: number;
  /** How many were tried, the one at work included */
  tries: number;
  /** First try to answer (or to the last failure, or to now), so failed tries and the gaps between them count */
  time?: number;
  cost?: number;
};

/** What a list of attempts adds up to */
export function chainState(attempts: FallbackAttempt[], now: number): ChainState {
  const tried = attempts.filter((a) => a.status !== "queued" && a.status !== "skipped");
  const winner = attempts.findIndex((a) => a.status === "done");
  const live = attempts.findIndex((a) => isLive(a.status) || a.status === "paused");
  const left = attempts.some((a) => a.status === "queued");
  const status = winner >= 0 ? "done" : live >= 0 ? "running" : attempts.some((a) => a.status === "stopped") ? "stopped" : !tried.length ? "queued" : left ? "running" : "failed";
  const starts = tried.map((a) => a.start).filter((s) => s !== undefined);
  const ends = tried.map((a) => a.end).filter((e) => e !== undefined);
  const end = winner >= 0 ? attempts[winner].end : status === "running" ? now : ends.length ? Math.max(...ends) : undefined;
  const priced = tried.filter((a) => Number.isFinite(a.cost));
  return {
    status, tries: tried.length,
    at: winner >= 0 ? winner : live >= 0 ? live : Math.max(0, attempts.lastIndexOf(tried[tried.length - 1])),
    time: starts.length && end !== undefined && Number.isFinite(end) ? Math.max(0, end - Math.min(...starts)) : undefined,
    cost: priced.length ? priced.reduce((sum, a) => sum + a.cost!, 0) : undefined,
  };
}

const SAYS: Record<RunStatus, string> = { queued: "Waits its turn", running: "Trying", waiting: "Needs you", paused: "Paused", done: "Answered", failed: "Failed without a reason", stopped: "Stopped", skipped: "Not needed" };
/** Longer reasons are cut after two lines and open whole */
const LONG = 60;

export function FallbackChain({ attempts, title = "Request", request = { name: "Request" }, response = { name: "Response" }, startedAt, now: nowProp, onRetry, limit = 6, loading, className }: FallbackChainProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { busy, error, run } = useAction<"retry">(root, heading);

  const active = attempts.some((a) => a.status === "running");
  const wall = useNow(active, 1000, nowProp === undefined && startedAt !== undefined ? undefined : 0);
  const now = nowProp ?? (startedAt === undefined ? NaN : wall - startedAt);
  const chain = chainState(attempts, now);
  const { status } = chain;
  const at = attempts[chain.at];
  const [from, to] = all ? [0, attempts.length] : around(attempts.length, chain.at, limit);
  const shown = attempts.slice(from, to);
  const nothing = !loading && !attempts.length;

  const [boxes] = useNodeBoxes(canvas, `${wide}|${!!loading}|${shown.map((a) => a.id).join()}`);
  const links: WireLink[] = loading
    ? BONES.flatMap((_, i) => [{ id: `in-${i}`, from: "request", to: `bone-${i}` }])
    : shown.map((a) => ({ id: a.id, from: "request", to: a.id, status: a.status, active: a.status === "done", broken: a.status === "failed" }));
  if (!loading && shown.includes(at)) {
    if (status === "done") links.push({ id: "out", from: at.id, to: "response", active: true });
    else if (at.status === "running") links.push({ id: "out", from: at.id, to: "response", status: "queued" });
  }
  // Each new try sends a light to its model, the answer one all the way through
  const lights = !at || !shown.includes(at) ? [] : status === "done" ? [{ id: `${at.id}-done`, through: ["request", at.id, "response"] }] : at.status === "running" ? [{ id: `${at.id}-try`, through: ["request", at.id] }] : [];

  const facts = (a: FallbackAttempt): Fact[] => [...((a.error?.length ?? 0) > LONG ? [{ label: "Why", value: a.error! }] : []), ...(a.facts ?? [])];
  const answered = status === "done" && !!response.text;
  const stops = loading ? [] : [request.text && "request", ...shown.map((a) => facts(a).length > 0 && a.id), answered && "response"].filter((s): s is string => !!s);
  const roving = useRoving(stops.length, { orientation: "both" });
  /** What makes a card one that opens */
  const opens = (id: string) => {
    const i = stops.indexOf(id);
    return i < 0 ? {} : { ...roving.item(i), as: "button" as const, open: open === id, "aria-haspopup": "dialog" as const, "aria-expanded": open === id, onClick: () => setOpen(open === id ? null : id) };
  };
  const details = (id: string, name: string, rows: Fact[], text?: string) => stops.includes(id) && <NodeDetails title={name} open={open === id} onClose={() => setOpen(null)} rows={rows}>{text && <p className="ds-fallback__text">{text}</p>}</NodeDetails>;

  const summary = loading || nothing ? "" : {
    queued: plural(attempts.length, "model"), running: `Try ${chain.tries} of ${attempts.length}`, stopped: `Stopped after ${plural(chain.tries, "try", "tries")}`,
    done: chain.tries === 1 ? "Answered on the first try" : `Answered on try ${chain.tries}`, failed: `${plural(chain.tries, "try", "tries")}`,
  }[status];
  const said = { queued: "", running: at?.status === "running" ? `Trying ${at.model}, ${chain.tries} of ${attempts.length}` : "", stopped: "Stopped", done: `${at?.model} answered`, failed: "No model answered" }[status];

  return (
    <section className={cx("ds-fallback", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="fallback-chain">{css}</Style>
      <DiagramHead title={title} summary={summary} headingRef={heading}>
        {!loading && <>{chain.time !== undefined && <span>{formatDuration(chain.time, status === "running")}</span>}{chain.cost !== undefined && <span>{formatCost(chain.cost)}</span>}</>}
      </DiagramHead>
      {nothing ? <p className="ds-diagram__none">No model is set up for this yet. The first one you add is asked first, the others step in when it fails.</p> : (
        <div className="ds-fallback__canvas" ref={canvas} data-wide={wide || undefined}>
          {wide && <Wires boxes={boxes} links={links} lights={lights} axis="right" />}
          <div className="ds-fallback__end">
            <NodeCard node="request" name={request.name} line={request.line} lead={request.icon ?? <HugeiconsIcon icon={Message01Icon} size={16} strokeWidth={1.8} />} {...opens("request")} />
            {details("request", request.name, [], request.text)}
          </div>
          <ol className="ds-fallback__models" aria-label="Models in the order they are tried">
            {loading && BONES.map((w, i) => <li key={w}><NodeCard node={`bone-${i}`} name={<Skeleton line="20px" width={w} height={10} />} lead={<Skeleton width={16} height={16} radius={8} />} line={<Skeleton line="16px" width={w - 24} height={8} />} /></li>)}
            {!loading && from > 0 && <li><button type="button" className="ds-fallback__more" onClick={() => setAll(true)}>{plural(from, "earlier model")}</button></li>}
            {!loading && shown.map((a) => {
              const took = a.start === undefined || (a.end === undefined && a.status !== "running") ? null : (a.end ?? now) - a.start;
              return (
                <li key={a.id}>
                  <NodeCard node={a.id} status={a.status} name={a.model} aside={a.provider} lead={<StatusGlyph status={a.status} title={STATUS[a.status].label} />} line={a.error ?? SAYS[a.status]} wrong={a.status === "failed"} {...opens(a.id)}>
                    {(took !== null || a.cost !== undefined) && <NodeMeta>{took !== null && Number.isFinite(took) && <span>{formatDuration(took, a.end === undefined)}</span>}{a.cost !== undefined && <span>{formatCost(a.cost)}</span>}</NodeMeta>}
                  </NodeCard>
                  {details(a.id, a.model, facts(a))}
                </li>
              );
            })}
            {!loading && to < attempts.length && <li><button type="button" className="ds-fallback__more" onClick={() => setAll(true)}>{`${attempts.length - to} more`}</button></li>}
          </ol>
          <div className="ds-fallback__end">
            <NodeCard
              node="response" status={status === "failed" ? "failed" : status === "done" ? "done" : "queued"} name={response.name}
              lead={status === "failed" && !loading ? <StatusGlyph status="failed" title="Failed" /> : response.icon ?? <HugeiconsIcon icon={InboxIcon} size={16} strokeWidth={1.8} />}
              line={loading ? undefined : status === "done" ? response.line ?? "Answered" : status === "failed" ? "No model answered" : status === "stopped" ? "Stopped before an answer" : "Waits for an answer"} wrong={status === "failed" && !loading} {...opens("response")}
            >
              {status === "failed" && !loading && onRetry && <div className="ds-node__actions"><Button size="sm" loading={busy === "retry"} onClick={() => run("retry", onRetry, { fallback: "It couldn't be sent again." })}>Retry</Button></div>}
              {error && <span className="ds-node__error" role="alert">{error.text}</span>}
            </NodeCard>
            {details("response", response.name, [], answered ? response.text : undefined)}
          </div>
        </div>
      )}
      <Announce>{loading ? "" : said}</Announce>
    </section>
  );
}

const BONES = [96, 72, 112];

const css = `
.ds-fallback { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-fallback__canvas { position: relative; display: grid; gap: 8px; }
.ds-fallback__canvas[data-wide] { grid-template-columns: minmax(120px, 212px) minmax(200px, 212px) minmax(120px, 212px); justify-content: space-between; align-items: center; column-gap: 48px; }
.ds-fallback__models { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
.ds-fallback__canvas:not([data-wide]) > .ds-fallback__models { gap: 8px; margin-inline-start: 18px; }
.ds-fallback__models > li, .ds-fallback__end { min-width: 0; }
.ds-fallback__more { all: unset; box-sizing: border-box; display: block; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; line-height: 28px; cursor: pointer; }
.ds-fallback__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-fallback__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-fallback__text { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
`;
