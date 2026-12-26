"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, Hidden, isNarrow, plural, RowGap, StatusGlyph, Style, TABLE_HEAD, TABLE_ROW, TABLE_ROW_TALL, TableStyle, useControllable, useLanding, useRowWindow, useSize, type Agent } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Decision Table – an agent decides by written rules, and here is the rule that decided and why the others didn't.
 * Built for this kit from specs/components/decision-table.md.
 *
 * The matcher is plain functions (testCondition, decide) that know nothing of the drawing: the result is there at once
 * and only shown row by row, with CSS delays. What was hard is to stay honest: a value that is missing is not a "no".
 * If a rule can't be judged and it could have been the one, the table says so instead of taking the next that fits.
 */

/* ---------- The matcher ---------- */

export type DecisionValue = string | number | boolean | null | undefined;
export type Verdict = "any" | "yes" | "no" | "unknown";
type Literal = string | number | boolean | null;
type Test = { kind: "is"; value: Literal } | { kind: "compare"; op: "<" | "<=" | ">" | ">=" | "!="; value: Literal } | { kind: "range"; from: Literal; to: Literal; open: [boolean, boolean] };
/** null for one nobody can read. `tests` is empty for "-" */
export type Condition = { not: boolean; tests: Test[] } | null;

function literal(text: string): Literal | undefined {
  const t = text.trim();
  const quoted = /^(["'])(.*)\1$/.exec(t);
  if (quoted) return quoted[2];
  if (t === "true" || t === "false") return t === "true";
  if (t === "null") return null;
  // 1,000 would be a list, so only a plain number counts as one
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return Number(t);
  return t && !/[<>=[\]()"']/.test(t) ? t : undefined;
}
/** Cuts at the commas that are not inside quotes or brackets */
function pieces(text: string): string[] {
  const out = [""];
  let quote = "";
  let depth = 0;
  for (const c of text) {
    if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    if (c === "," && !quote && depth <= 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((p) => p.trim());
}
/** The conditions of DMN tables: -, 5, "Gold", "Gold", "Platinum", < 50, != 0, [50..500], (0..10], not("Basic") */
export function readCondition(text: string | undefined): Condition {
  const t = (text ?? "-").trim();
  if (t === "" || t === "-") return { not: false, tests: [] };
  const not = /^not\s*\((.*)\)$/s.exec(t);
  const tests: Test[] = [];
  for (const piece of pieces(not ? not[1] : t)) {
    const range = /^([[(\]])\s*(.+?)\s*\.\.\s*(.+?)\s*([\])[])$/.exec(piece);
    const compare = /^(<=|>=|!=|<|>|=)\s*(.+)$/.exec(piece);
    if (range) {
      const [from, to] = [literal(range[2]), literal(range[3])];
      if (from === undefined || to === undefined) return null;
      // ]0..10[ is the other way DMN writes (0..10)
      tests.push({ kind: "range", from, to, open: [range[1] !== "[", range[4] !== "]"] });
    } else {
      const value = literal(compare ? compare[2] : piece);
      if (value === undefined) return null;
      tests.push(compare && compare[1] !== "=" ? { kind: "compare", op: compare[1] as "<", value } : { kind: "is", value });
    }
  }
  return { not: !!not, tests };
}

/** Below 0, 0 or above. NaN when the two can't be compared: a word is neither above nor below 50 */
function order(a: DecisionValue, b: Literal): number {
  if (typeof b === "number") {
    const n = typeof a === "string" && a.trim() ? Number(a) : a;
    return typeof n === "number" ? n - b : NaN;
  }
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return a === b ? 0 : NaN;
}
function passes(test: Test, value: DecisionValue): boolean {
  if (test.kind === "range") {
    const [low, high] = [order(value, test.from), order(value, test.to)];
    return (test.open[0] ? low > 0 : low >= 0) && (test.open[1] ? high < 0 : high <= 0);
  }
  const by = order(value, test.value);
  if (test.kind === "is") return by === 0;
  return test.op === "!=" ? by !== 0 : test.op === "<" ? by < 0 : test.op === "<=" ? by <= 0 : test.op === ">" ? by > 0 : by >= 0;
}
/** Whether a value meets a condition. "unknown" if the value is missing or the condition can't be read */
export function testCondition(text: string | undefined, value: DecisionValue): Verdict {
  const c = readCondition(text);
  if (!c) return "unknown";
  if (!c.tests.length) return "any";
  if (value === undefined || (value === null && !c.tests.some((t) => t.kind === "is" && t.value === null))) return "unknown";
  return c.tests.some((t) => passes(t, value)) !== c.not ? "yes" : "no";
}

const SIGN = { "<": "<", "<=": "≤", ">": ">", ">=": "≥", "!=": "not" } as const;
/** The same condition for reading: "≤ $500", "$50 to $500", "Gold, Platinum", "not Basic" */
export function sayCondition(text: string | undefined, format: (v: number) => string = String): string {
  const c = readCondition(text);
  if (!c) return text ?? "";
  if (!c.tests.length) return "Any";
  const say = (v: Literal) => (typeof v === "number" ? format(v) : v === true ? "Yes" : v === false ? "No" : v === null ? "None" : v);
  const parts = c.tests.map((t) => (t.kind === "is" ? say(t.value) : t.kind === "compare" ? `${SIGN[t.op]} ${say(t.value)}` : `${t.open[0] ? "over " : ""}${say(t.from)} to ${t.open[1] ? "under " : ""}${say(t.to)}`));
  return `${c.not ? "not " : ""}${parts.join(", ")}`;
}

export type DecisionInput = { id: string; label: string; /** How a number of this column reads: "$84.20". For the conditions as well */ format?: (v: number) => string };
export type DecisionOutput = { id: string; label: string; /** For the policy "priority": the results, the strongest first */ order?: string[] };
export type DecisionResult = string | { text: string; tone?: BadgeTone };
export type DecisionRule = {
  id: string;
  /** Conditions by input id. One that is left out is "-", anything goes */
  when: Record<string, string>;
  /** Results by output id */
  then: Record<string, DecisionResult>;
  /** Why there is this rule. Shown when it is opened */
  note?: string;
};
/** unique: only one may match. first: the first that matches. priority: the one with the strongest result. any: several may, if they agree. collect: all that match */
export type HitPolicy = "unique" | "first" | "priority" | "any" | "collect";
export type RuleCheck = { id: string; cells: Record<string, Verdict>; state: "hit" | "miss" | "unsure" | "unchecked" };
export type Decision = { checks: RuleCheck[]; /** Rules that match */ hits: string[]; /** Rules whose results count */ applies: string[]; /** Why nothing is decided, as a sentence */ problem?: string };

const textOf = (r: DecisionResult | undefined) => (r === undefined ? "" : typeof r === "string" ? r : r.text);
const names = (rules: number[]) => `Rules ${rules.slice(0, -1).join(", ")} and ${rules[rules.length - 1]}`;

/** Checks the rules against one request. Nothing in here depends on time or drawing */
export function decide(rules: readonly DecisionRule[], inputs: readonly DecisionInput[], outputs: readonly DecisionOutput[], values: Record<string, DecisionValue>, policy: HitPolicy = "first"): Decision {
  let over = false;
  const checks = rules.map((rule): RuleCheck => {
    if (over) return { id: rule.id, cells: {}, state: "unchecked" };
    const cells = Object.fromEntries(inputs.map((i) => [i.id, testCondition(rule.when[i.id], values[i.id])]));
    const all = Object.values(cells);
    const state = all.includes("no") ? "miss" : all.includes("unknown") ? "unsure" : "hit";
    over = state === "hit" && policy === "first";
    return { id: rule.id, cells, state };
  });
  const number = (id: string) => rules.findIndex((r) => r.id === id) + 1;
  const hits = checks.filter((c) => c.state === "hit").map((c) => c.id);
  const unsure = checks.find((c) => c.state === "unsure");
  if (unsure) {
    const input = inputs.find((i) => unsure.cells[i.id] === "unknown")!;
    const broken = !readCondition(rules[number(unsure.id) - 1].when[input.id]);
    return { checks, hits, applies: [], problem: broken ? `Nothing decided. The condition for ${input.label} in rule ${number(unsure.id)} can't be read.` : `Nothing decided. ${input.label} is missing, and rule ${number(unsure.id)} needs it.` };
  }
  if (!hits.length) return { checks, hits, applies: [], problem: "Nothing decided. No rule matches." };
  const results = (id: string) => outputs.map((o) => textOf(rules[number(id) - 1].then[o.id]));
  if (hits.length > 1 && policy === "unique") return { checks, hits, applies: [], problem: `Nothing decided. ${names(hits.map(number))} match, but only one may.` };
  if (hits.length > 1 && policy === "any" && hits.some((id) => results(id).join("\n") !== results(hits[0]).join("\n"))) return { checks, hits, applies: [], problem: `Nothing decided. ${names(hits.map(number))} match and don't agree.` };
  if (policy === "priority") {
    const rank = (id: string) => outputs.map((o, k) => { const at = o.order?.indexOf(results(id)[k]) ?? -1; return at < 0 ? Infinity : at; });
    const best = hits.reduce((a, b) => {
      const [x, y] = [rank(a), rank(b)];
      const k = x.findIndex((v, i) => v !== y[i]);
      return k >= 0 && y[k] < x[k] ? b : a;
    });
    return { checks, hits, applies: [best] };
  }
  return { checks, hits, applies: policy === "collect" ? hits : hits.slice(0, 1) };
}

/* ---------- The table ---------- */

export type DecisionRequest = { id: string; /** "Refund for order 4821" */ title: string; detail?: string; /** By input id */ values: Record<string, DecisionValue> };

export type DecisionTableProps = {
  title: string;
  inputs: DecisionInput[];
  outputs: DecisionOutput[];
  /** In the order they are checked */
  rules: DecisionRule[];
  policy?: HitPolicy;
  /** What is decided. A new id plays the check once, row by row. Without one it is just the rules */
  request?: DecisionRequest;
  /** Who decides by it */
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** Id of the open rule */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Rows before it scrolls */
  visibleRows?: number;
  loading?: boolean;
  className?: string;
};

const POLICY: Record<HitPolicy, string> = { unique: "Only one rule may match", first: "The first match decides", priority: "The strongest match decides", any: "All matches must agree", collect: "Every match counts" };
const SAYS: Record<Verdict, string> = { any: "any value will do", yes: "matches", no: "doesn't match", unknown: "can't be checked" };

export function DecisionTable({ title, inputs, outputs, rules, policy = "first", request, agent, openId: openProp, defaultOpenId = null, onOpenChange, visibleRows = 8, loading, className }: DecisionTableProps) {
  const uid = useId();
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [atId, setAtId] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const narrow = isNarrow(width);
  const height = narrow ? TABLE_ROW_TALL : TABLE_ROW;
  const result = useMemo(() => (request ? decide(rules, inputs, outputs, request.values, policy) : null), [rules, inputs, outputs, request, policy]);
  const hit = result ? rules.findIndex((r) => r.id === result.applies[0]) : -1;
  const at = Math.max(0, rules.findIndex((r) => r.id === (atId ?? openId ?? result?.applies[0])));
  const list = useRowWindow(box, rules.length, height, [at]);
  const land = useLanding(() => box.current?.querySelector<HTMLElement>(`[data-index="${at}"] button`));
  const open = rules.find((r) => r.id === openId);
  // While it folds shut there is still something to read in it
  const [shownRule, setShownRule] = useState(open);
  if (open && shownRule !== open) setShownRule(open);

  // The check plays for a request that comes in, not for the one that is there with the page. Long tables show it at once
  const [play, setPlay] = useState({ id: request?.id, count: 0 });
  if (request && request.id !== play.id) setPlay({ id: request.id, count: play.count + 1 });
  const checked = result?.checks.filter((c) => c.state !== "unchecked").length ?? 0;
  const pace = play.count > 0 && rules.length <= 200 ? Math.min(180, 1600 / Math.max(1, checked)) : 0;
  const show = useRef(list.show);
  show.current = list.show;
  useEffect(() => { if (hit >= 0) show.current(hit); }, [request?.id, hit, height]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rules.length - 1, PageDown: at + list.page, PageUp: at - list.page };
    if (to[e.key] === undefined) return;
    e.preventDefault();
    const next = Math.min(rules.length - 1, Math.max(0, to[e.key]));
    setAtId(rules[next].id);
    list.show(next);
    land();
    // An open rule follows the arrows, so two can be compared without closing one
    if (open) setOpenId(rules[next].id);
  }

  const say = (input: DecisionInput, v: DecisionValue) => (v === undefined || v === null || v === "" ? "–" : typeof v === "number" ? (input.format ?? String)(v) : v === true ? "Yes" : v === false ? "No" : v);
  const wide = 56 + inputs.length * 104 + outputs.length * 104;
  const cols = narrow ? "28px minmax(0, 1fr)" : `56px repeat(${inputs.length}, minmax(104px, 1fr)) repeat(${outputs.length}, minmax(104px, 1fr))`;
  const sentence = !result ? "" : (result.problem ?? `${result.applies.length > 1 ? `${names(result.applies.map((id) => rules.findIndex((r) => r.id === id) + 1))} apply` : `Rule ${hit + 1} applies`}: ${[...new Set(result.applies.flatMap((id) => outputs.map((o) => textOf(rules.find((r) => r.id === id)!.then[o.id])).filter(Boolean)))].join(", ")}`);
  return (
    <section
      ref={root} className={cx("ds-dtab", className)} aria-labelledby={uid} aria-busy={loading || undefined}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open || e.defaultPrevented) return; e.preventDefault(); setOpenId(null); setAtId(open.id); land(); }}
    >
      <Style name="decision-table">{css}</Style>
      <TableStyle />
      <header>
        {agent && <AgentMark id={agent.id} name={agent.name} color={agent.color} />}
        <h3 id={uid} title={title}>{title}</h3>
        {rules.length > 1 && <span>{POLICY[policy]}</span>}
      </header>
      {request && (
        <div className="ds-dtab__request">
          <p title={request.title}>{request.title}{request.detail && <span>{request.detail}</span>}</p>
          <dl>{inputs.map((i) => <div key={i.id} data-missing={say(i, request.values[i.id]) === "–" || undefined}><dt>{i.label}</dt><dd>{say(i, request.values[i.id])}</dd></div>)}</dl>
        </div>
      )}
      {!rules.length ? (loading ? <Outline /> : <p className="ds-table__empty">No rules yet. Until there are some, this agent has nothing to decide by.</p>) : (
        <div className="ds-dtab__body" style={{ height: TABLE_HEAD + Math.min(visibleRows, rules.length) * height }}>
          <div className="ds-table" ref={box} data-narrow={narrow || undefined} onScroll={list.onScroll} style={{ "--cols": cols, "--wide": `${Math.max(wide, width)}px` } as CSSProperties}>
            <div className="ds-table__in" style={{ minWidth: narrow ? undefined : wide }}>
              <table role="table" aria-labelledby={uid} aria-rowcount={rules.length + 1}>
                <thead role="rowgroup">
                  <tr role="row" aria-rowindex={1}>
                    {narrow ? <><th role="columnheader" scope="col"><Hidden>Rule</Hidden></th><th role="columnheader" scope="col">Then, and when</th></> : (
                      <>
                        <th role="columnheader" scope="col">Rule</th>
                        {inputs.map((i) => <th key={i.id} role="columnheader" scope="col" title={i.label}><span>{i.label}</span></th>)}
                        {outputs.map((o, k) => <th key={o.id} role="columnheader" scope="col" title={o.label} data-then={k === 0 || undefined}><span>{o.label}</span></th>)}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody role="rowgroup" onKeyDown={onKeyDown}>
                  {list.slots.map((slot) => {
                    if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * height} />;
                    const rule = rules[slot];
                    const check = result?.checks[slot];
                    const applies = !!result?.applies.includes(rule.id);
                    // Two that clash are both marked, although neither decides
                    const lit = check?.state === "hit";
                    const wait = slot * pace;
                    const said = !check ? "" : check.state === "unchecked" ? "not checked" : applies ? "applies" : lit ? "matches" : check.state === "unsure" ? "can't be checked" : "doesn't match";
                    const cells = inputs.map((i) => ({ input: i, verdict: check?.cells[i.id], words: sayCondition(rule.when[i.id], i.format) }));
                    // Rows that were not checked keep the place of the mark, or their words would not stand in line
                    const mark = (v: Verdict | undefined, k: number) => request && <Mark key={request.id} verdict={v ?? "any"} delay={pace ? wait + k * 25 : undefined} />;
                    const then = (o: DecisionOutput) => {
                      const r = rule.then[o.id];
                      if (r === undefined) return <span className="ds-table__quiet">–</span>;
                      return typeof r === "string" ? <span title={r}>{r}</span> : <Badge key={applies ? request?.id : undefined} data-pop={(applies && pace > 0) || undefined} style={{ animationDelay: `${wait + 120}ms` }} tone={applies || !result ? r.tone : "neutral"}>{r.text}</Badge>;
                    };
                    return (
                      <tr key={rule.id} role="row" aria-rowindex={slot + 2} data-index={slot} data-state={check?.state} data-lit={lit || undefined} data-clash={(lit && !applies && !!result?.problem) || undefined} data-on={rule.id === openId || undefined} data-play={pace > 0 ? (play.count % 2 ? "odd" : "even") : undefined} style={{ "--at": `${wait}ms` } as CSSProperties}>
                        <th role="rowheader" scope="row">
                          {pace > 0 && check?.state !== "unchecked" && <i key={request!.id} className="ds-dtab__scan" style={{ animationDelay: `${wait}ms`, animationDuration: `${Math.max(240, pace * 2)}ms` }} />}
                          <button type="button" className="ds-table__open" tabIndex={slot === at ? 0 : -1} aria-expanded={rule.id === openId} aria-controls={rule.id === openId ? `${uid}-rule` : undefined} title={rule.note} onFocus={() => setAtId(rule.id)} onClick={() => setOpenId(rule.id === openId ? null : rule.id)}>
                            <Hidden>Rule </Hidden><span>{slot + 1}</span>{said && <Hidden>, {said}</Hidden>}
                          </button>
                        </th>
                        {narrow ? (
                          <>
                            <td role="cell" data-then="">{outputs.map((o) => <span key={o.id}>{then(o)}</span>)}</td>
                            <td role="cell" data-when="">
                              {cells.every((c) => c.words === "Any") ? "Anything else" : [...cells.filter((c) => c.verdict === "no" || c.verdict === "unknown"), ...cells.filter((c) => c.words !== "Any" && c.verdict !== "no" && c.verdict !== "unknown")].map((c, k) => <span key={c.input.id} data-verdict={c.verdict}>{c.verdict && mark(c.verdict, k)}{c.input.label} {c.words}</span>)}
                            </td>
                          </>
                        ) : (
                          <>
                            {cells.map(({ input, verdict, words }, k) => (
                              <td key={input.id} role="cell" data-verdict={verdict} title={words}>
                                {mark(verdict, k)}<span>{words}</span>{verdict && verdict !== "any" && <Hidden>, {SAYS[verdict]}</Hidden>}
                              </td>
                            ))}
                            {outputs.map((o, k) => <td key={o.id} role="cell" data-then={k === 0 ? "" : undefined}>{then(o)}</td>)}
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      <Fold open={!!open} id={`${uid}-rule`}>
        {shownRule && rules.includes(shownRule) && (
          <div className="ds-dtab__rule" role="group" aria-label={`Rule ${rules.indexOf(shownRule) + 1}`}>
            <p><b>Rule {rules.indexOf(shownRule) + 1}</b>{shownRule.note}</p>
            <ul>
              {inputs.map((i) => {
                const v = result?.checks[rules.indexOf(shownRule)].cells[i.id];
                return (
                  <li key={i.id} data-verdict={v}>
                    {v && v !== "any" ? <Mark verdict={v} /> : <i />}
                    <span>{i.label}</span><span>{sayCondition(shownRule.when[i.id], i.format)}</span>
                    {request && <span>{v === undefined ? "Not checked, an earlier rule applies" : v === "unknown" ? (request.values[i.id] === undefined || request.values[i.id] === null ? "Missing in this request" : "This condition can't be read") : `${say(i, request.values[i.id])}, ${SAYS[v]}`}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Fold>
      {rules.length > 0 && (result || rules.length > visibleRows) && (
        <footer className="ds-table__foot">
          {result ? <p key={request!.id} data-late={pace > 0 || undefined} data-problem={result.problem ? "" : undefined} style={{ animationDelay: `${checked * pace + 120}ms` }}><StatusGlyph status={result.problem ? "waiting" : "done"} />{sentence}</p> : <p />}
          {rules.length > visibleRows && <span>{plural(rules.length, "rule")}</span>}
        </footer>
      )}
      <Announce wait={400 + checked * pace}>{sentence}</Announce>
    </section>
  );
}

/** A check, a cross, a question mark. Three shapes, so color isn't needed */
function Mark({ verdict, delay }: { verdict: Verdict; delay?: number }) {
  return (
    <svg className="ds-dtab__mark" data-verdict={verdict} data-pop={delay !== undefined || undefined} style={{ animationDelay: delay ? `${delay}ms` : undefined }} width={12} height={12} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {verdict === "yes" ? <path d="M2.8 6.3 5 8.5l4.2-4.8" /> : verdict === "no" ? <path d="m3.2 3.2 5.6 5.6M8.8 3.2 3.2 8.8" /> : verdict === "unknown" ? <path d="M4.2 4.4a1.8 1.8 0 1 1 2.6 1.6c-.5.3-.8.6-.8 1.2M6 9.4v.1" /> : null}
    </svg>
  );
}

const Outline = () => <Loading label="Loading rules" style={{ display: "block" }}><div className="ds-table__wait">{[62, 48, 70, 56].map((w) => <Skeleton key={w} line={TABLE_ROW} width={`${w}%`} height={10} />)}</div></Loading>;

const css = `
.ds-dtab { container-type: inline-size; overflow: clip; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-dtab p { margin: 0; }
.ds-dtab > header { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 16px; }
.ds-dtab > header > span { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-dtab h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-dtab__request { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-dtab__request > p { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
.ds-dtab__request > p > span { display: block; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-dtab dl { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-dtab dl > div { display: flex; gap: 6px; padding: 4px 8px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle); }
.ds-dtab dl > div[data-missing] { background: var(--ds-warning-soft); color: var(--ds-warning); }
.ds-dtab dt { color: var(--ds-muted); }
.ds-dtab [data-missing] dt { color: inherit; }
.ds-dtab dd { margin: 0; overflow-wrap: anywhere; }
.ds-dtab__body { border-top: 0.5px solid var(--ds-border); }

.ds-dtab tbody tr { --row: var(--ds-surface); overflow: clip; }
.ds-dtab .ds-table tbody tr[data-index]:not(.ds-table__gap) { background: var(--row); }
.ds-dtab tbody tr[data-index]:hover { --row: var(--ds-subtle-solid); }
.ds-dtab tbody tr[data-on] { --row: var(--ds-subtle-strong-solid); }
.ds-dtab tbody tr[data-lit] { --row: color-mix(in srgb, var(--ds-accent) 9%, var(--ds-surface)); }
.ds-dtab tbody tr[data-lit]:is(:hover, [data-on]) { --row: color-mix(in srgb, var(--ds-accent) 14%, var(--ds-surface)); }
.ds-dtab tbody tr[data-clash] { --row: color-mix(in srgb, var(--ds-orange) 10%, var(--ds-surface)); }
.ds-dtab tbody tr[data-lit]::before { content: ""; position: absolute; z-index: 3; inset-block: 0; inset-inline-start: 0; width: 2px; background: var(--ds-accent); }
.ds-dtab tbody tr[data-clash]::before { background: var(--ds-orange); }
/* The number stays when the table is wider than its card. Its button still reaches over all of the row */
.ds-dtab .ds-table:not([data-narrow]) :is(thead, tbody) tr > th:first-child { position: sticky; z-index: 2; inset-inline-start: 0; }
.ds-dtab .ds-table:not([data-narrow]) thead th:first-child { background: var(--ds-subtle-solid); }
.ds-dtab .ds-table:not([data-narrow]) tbody th { overflow: visible; background: var(--row); color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-dtab .ds-table:not([data-narrow]) .ds-table__open::after { inset-inline-end: auto; width: var(--wide); }
.ds-dtab tbody tr[data-lit] > th { color: var(--ds-ink); font-weight: 500; }
.ds-dtab td { gap: 6px; font-variant-numeric: tabular-nums; }
.ds-dtab :is(td, thead th) > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-dtab .ds-table:not([data-narrow]) [data-then] { border-inline-start: 1px solid var(--ds-border-strong); padding-inline-start: 12px; }
.ds-dtab td[data-verdict="any"], .ds-dtab tr[data-state="unchecked"] td { color: var(--ds-muted); }
.ds-dtab tr:not([data-lit]) td[data-verdict="yes"] { color: var(--ds-muted); }
/* What decided a miss is what people look for: it keeps the ink, the rest of the row steps back */
.ds-dtab tr[data-state="miss"] td:not([data-verdict="no"]) { color: var(--ds-muted); }
.ds-dtab tr[data-state="miss"] td[data-verdict="no"] { background: var(--ds-subtle-strong); }
.ds-dtab tr[data-state="unsure"] td[data-verdict="unknown"] { background: var(--ds-warning-soft); }
.ds-dtab tr[data-state="unsure"] td:not([data-verdict="unknown"]) { color: var(--ds-muted); }
.ds-dtab [data-verdict="unknown"] { color: var(--ds-warning); }
.ds-dtab__mark { flex: none; color: var(--ds-muted); }
.ds-dtab [data-lit] .ds-dtab__mark { color: var(--ds-accent-ink); }
.ds-dtab .ds-dtab__mark[data-verdict="no"] { color: var(--ds-ink); }
.ds-dtab .ds-dtab__mark[data-verdict="unknown"] { color: inherit; }

.ds-dtab__scan { position: absolute; z-index: 1; inset-block: 0; inset-inline-start: 0; width: var(--wide); background: var(--ds-accent-soft); opacity: 0; pointer-events: none; animation: ds-dtab-scan 240ms ease; }
.ds-dtab [data-pop] { animation: ds-dtab-pop var(--ds-dur-3) var(--ds-spring) backwards; }
.ds-dtab [data-late] { animation: ds-dtab-late var(--ds-dur-3) ease backwards; }
/* Nothing is lit before its turn, or the end would be known from the start. Rows stay for the next request, because one may have the focus, and an animation only starts again under another name */
.ds-dtab tr[data-play="odd"] { --dark: ds-dtab-dark; --late: ds-dtab-late; }
.ds-dtab tr[data-play="even"] { --dark: ds-dtab-dark-2; --late: ds-dtab-late-2; }
.ds-dtab tbody tr[data-play][data-lit], .ds-dtab tbody tr[data-play] > th, .ds-dtab tr[data-play] td[data-verdict] { animation: var(--dark) var(--ds-dur-3) ease var(--at) backwards; }
.ds-dtab tbody tr[data-play][data-lit]::before { animation: var(--late) var(--ds-dur-3) ease var(--at) backwards; }
@keyframes ds-dtab-dark { from { background: var(--ds-surface); } }
@keyframes ds-dtab-dark-2 { from { background: var(--ds-surface); } }
@keyframes ds-dtab-late-2 { from { opacity: 0; } }
@keyframes ds-dtab-scan { 25% { opacity: 1; } }
@keyframes ds-dtab-pop { from { opacity: 0; transform: scale(0.86); } }
@keyframes ds-dtab-late { from { opacity: 0; } }

.ds-dtab__rule { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 12px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-dtab__rule > p { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-dtab__rule > p > b { margin-inline-end: 8px; font-weight: 500; color: var(--ds-ink); }
.ds-dtab__rule ul { list-style: none; margin: 0; padding: 0; }
.ds-dtab__rule li { display: grid; grid-template-columns: 12px minmax(0, 112px) minmax(0, 1fr) minmax(0, 1.4fr); align-items: center; gap: 0 10px; padding: 2px 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-dtab__rule li > span:nth-child(2), .ds-dtab__rule li > span:nth-child(4) { color: var(--ds-muted); }
.ds-dtab .ds-dtab__rule li[data-verdict="no"] > span:nth-child(4) { color: var(--ds-ink); }
.ds-dtab .ds-dtab__rule li[data-verdict="unknown"] > span:nth-child(4) { color: var(--ds-warning); }
.ds-dtab footer { padding-block: 8px; }
.ds-dtab footer > p { display: flex; align-items: flex-start; gap: 10px; color: var(--ds-ink); font-size: 13px; line-height: 16px; }
.ds-dtab footer > span { flex: none; }
/* The rule number stands over both lines, its button over all of the row */
.ds-dtab [data-narrow] tbody tr[data-index] { grid-template-areas: "no then" "no when"; }
.ds-dtab [data-narrow] tbody th { grid-area: no; align-self: start; overflow: visible; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-dtab [data-narrow] tbody td[data-then] { grid-area: then; gap: 8px; }
.ds-dtab [data-narrow] tbody td[data-when] { grid-area: when; gap: 10px; font-size: 12px; line-height: 16px; color: var(--ds-muted); mask-image: linear-gradient(to right, var(--ds-ink) calc(100% - 24px), transparent); }
.ds-dtab [data-narrow] tbody td[data-when] > span { flex: none; display: flex; align-items: center; gap: 4px; }
.ds-dtab [data-narrow] tbody td[data-when] > span[data-verdict="no"] { color: var(--ds-ink); }
.ds-dtab [data-narrow] td[data-then] > span:first-child { flex: none; }
.ds-dtab [data-narrow] thead tr { gap: 8px; }
.ds-dtab [data-narrow] thead th:first-child { width: 24px; }
@container (max-width: 560px) {
  .ds-dtab__rule li { grid-template-columns: 12px minmax(0, 1fr) minmax(0, 1.2fr); }
  .ds-dtab__rule li > span:nth-child(4) { grid-column: 2 / -1; font-size: 12px; line-height: 16px; padding-bottom: 4px; }
}
@media (prefers-reduced-motion: reduce) { .ds-dtab__scan { display: none; } .ds-dtab [data-pop], .ds-dtab [data-late] { animation: none; } .ds-dtab tr[data-play], .ds-dtab tr[data-play]::before, .ds-dtab tr[data-play] > * { animation: none !important; } }
`;
