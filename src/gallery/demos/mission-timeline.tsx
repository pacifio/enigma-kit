import { useEffect, useState } from "react";
import { MissionTimeline, type MissionTimelineProps } from "@/blocks/mission-timeline";
import { spansAt, type Agent, type Approval, type Handoff, type Span } from "@/kernel";
import { Label, Stack } from "../kit";

/* A morning in the shop: three leads and their agents, 40 minutes, played ten times as fast. Mission Control shows the same */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;
export const NINE = new Date(2026, 11, 11, 9).getTime();
export const NOW = 31.4 * MIN;
const agent = (id: string, name: string, parentId?: string, model?: string): Agent => ({ id, name, parentId, model });
const agents = [
  agent("lead", "Checkout lead", undefined, "Large"), agent("scout", "Scout", "lead"), agent("coder", "Coder", "lead", "Large"), agent("tester", "Tester", "coder"),
  agent("support", "Support lead", undefined, "Large"), agent("sorter", "Sorter", "support"), agent("refunds", "Refunds", "support"), agent("records", "Records", "support"),
  agent("docs", "Docs lead"), agent("writer", "Writer", "docs"),
];
let n = 0;
const span = (kind: Span["kind"], agentId: string, name: string, from: number, to: number | undefined, more: Partial<Span> = {}): Span => ({ id: `s${n++}`, agentId, kind, name, status: "done", start: from * MIN, end: to === undefined ? undefined : to * MIN, ...more });
const job = (...a: [string, string, number, number | undefined, Partial<Span>?]) => span("agent", ...a);
const story: Span[] = [
  job("lead", "Fix the checkout total", 2, 60), span("llm", "lead", "Plan the work", 2, 4, { cost: 0.031 }),
  job("scout", "Find where the cent comes from", 4.2, 11, { output: "Every item is rounded, then the sum again" }), span("tool", "scout", "search_code", 4.4, 6, { cost: 0.012 }),
  job("coder", "Round once, at the end", 11.2, 18.4, { output: "Six lines in total.ts" }), span("llm", "coder", "Write the change", 11.4, 17, { cost: 0.084 }),
  job("tester", "Run the cart suite", 18.6, 21.8, { status: "failed", error: "cart.test.ts:88 expected 41.60, received 41.61" }), job("coder", "Fix the test that expects the old cent", 22, 24.6),
  job("tester", "Run the cart suite again", 24.8, 28.2, { output: "All 48 tests pass" }), span("tool", "tester", "run_tests", 24.9, 28, { cost: 0.006 }), job("scout", "Look for other prices that round twice", 28.6, 44),
  job("support", "Answer the open tickets", 1, 60), span("llm", "support", "Read the queue", 1, 2, { cost: 0.12 }),
  job("sorter", "Sort 214 tickets by topic", 2.4, 9.6, { output: "61 are about the cent" }), span("llm", "sorter", "Sort", 2.5, 9, { cost: 0.018 }),
  job("refunds", "Pay back what was charged too much", 10, 60), span("llm", "refunds", "List the orders", 10, 16, { cost: 0.043 }),
  job("records", "Update the customer records", 16.6, 26.2, { status: "failed", error: "The customer system answered with 503 three times" }), span("tool", "records", "update_records", 17, 26, { cost: 0.006 }),
  job("docs", "Rewrite the coupon page", 5, 33.5, { output: "One page, 420 words" }), span("llm", "docs", "Outline", 5, 7, { cost: 0.09 }),
  job("writer", "First draft", 7.2, 17.6), job("writer", "Add the example with two coupons", 20, 34), span("llm", "writer", "Write", 7.4, 17, { cost: 0.05 }),
];
const asks: Approval[] = [
  { id: "refund", agentId: "refunds", title: "Refund 11 customers, $0.11 in total", detail: "One cent each. It can't be taken back", risk: "medium", status: "pending", at: 19.4 * MIN },
  { id: "merge", agentId: "lead", title: "Merge #482 into main", detail: "Six lines, all 48 tests pass", risk: "medium", status: "pending", at: 28.4 * MIN },
];
const handoffs: Handoff[] = [{ id: "h1", from: "lead", to: "scout", at: 4 * MIN }, { id: "h2", from: "scout", to: "coder", at: 11 * MIN }, { id: "h3", from: "coder", to: "tester", at: 18.4 * MIN }];

/** The morning as it stood at a moment, with what the person at the gallery did to it */
export function useMorning(still?: boolean): Pick<MissionTimelineProps, "run" | "now" | "since" | "onDecide" | "onUndo" | "onRetry"> {
  const [now, setNow] = useState(NOW);
  const [said, setSaid] = useState<Record<string, Pick<Approval, "status" | "decidedAt">>>({});
  const [again, setAgain] = useState<Span[]>([]);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => t + 2_500), 250);
    return () => clearInterval(id);
  }, [still]);
  return {
    now, since: NINE + 6 * MIN,
    run: { startedAt: NINE, agents, handoffs, spans: [...spansAt(story, now), ...again], approvals: asks.filter((a) => a.at <= now).map((a) => ({ ...a, ...said[a.id] })) },
    onDecide: async (id, status) => { await wait(600); setSaid((s) => ({ ...s, [id]: { status, decidedAt: now } })); },
    onUndo: async (id) => { await wait(300); setSaid(({ [id]: _, ...s }) => s); },
    onRetry: async (id) => { await wait(600); setAgain((s) => [...s, job(id, "Update the customer records again", now / MIN, undefined, { status: "running" })]); },
  };
}

const long = "Rechnungsprüfungsautomatisierung für alle Niederlassungen in Österreich und der Schweiz";
/** Forty agents under five leads */
export const crowd: MissionTimelineProps["run"] = {
  startedAt: NINE,
  agents: Array.from({ length: 40 }, (_, i) => agent(`w${i}`, i === 1 ? long : i % 8 ? `Reader ${i}` : `Region ${i / 8 + 1}`, i % 8 ? `w${i - (i % 8)}` : undefined)),
  spans: Array.from({ length: 40 }, (_, i) => job(`w${i}`, i === 1 ? "Compare every invoice of the last quarter with its order and list what doesn't match" : "Read price lists", 2 + ((i * 7) % 19), i % 3 && i % 8 && i !== 1 ? 24 + (i % 6) : undefined, { cost: 0.004 * (1 + (i % 5)), status: i % 8 === 0 || i % 3 === 0 || i === 1 ? "running" : i % 11 === 2 ? "failed" : "done", error: "The list is empty" })),
  approvals: [1, 12, 27].map((i) => ({ id: `q${i}`, agentId: `w${i}`, title: i === 1 ? `Send 212 letters about the ${long}` : "Read a list that is not public", risk: "low", status: "pending", at: (24 + i / 10) * MIN })),
};
export const one: MissionTimelineProps["run"] = { startedAt: NINE, agents: agents.slice(0, 1), spans: [job("lead", "Fix the checkout total", 27, undefined, { status: "running", cost: 0.031 })] };

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={1120} gap={36}>
      <MissionTimeline {...useMorning(still)} />
      <Stack><Label>An agent is marked, and only what is finished</Label><MissionTimeline {...useMorning(true)} defaultFilter="finished" defaultSelected="tester" /></Stack>
      <Stack><Label>Forty agents, long names, an answer that doesn't arrive</Label><MissionTimeline title="Prices" run={crowd} now={NOW} onDecide={() => wait(500).then(() => { throw new Error("The run was stopped in the meantime."); })} /></Stack>
      <Stack><Label>One agent</Label><MissionTimeline run={one} now={NOW} span={10 * MIN} /></Stack>
      <Stack><Label>Loading, failed, and nothing yet</Label><MissionTimeline run={{ startedAt: NINE, agents: [], spans: [] }} now={NOW} loading /><MissionTimeline run={{ startedAt: NINE, agents: [], spans: [] }} now={0} error="The agents couldn't be loaded." onReload={() => {}} /><MissionTimeline run={{ startedAt: NINE, agents: [], spans: [] }} now={0} /></Stack>
    </Stack>
  );
}
