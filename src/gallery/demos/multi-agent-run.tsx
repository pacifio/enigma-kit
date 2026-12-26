import { useEffect, useState } from "react";
import { MultiAgentRun, type MultiAgentRunProps } from "@/components/ui/multi-agent-run";
import type { Agent, RunStatus, Span } from "@/kernel";
import { Label } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const S = 1000;
const agents: Agent[] = [
  { id: "lead", name: "Lead", color: "var(--ds-agent-1)" }, { id: "scout", name: "Scout", color: "var(--ds-agent-2)" }, { id: "writer", name: "Writer", color: "var(--ds-agent-3)" }, { id: "coder", name: "Coder", color: "var(--ds-agent-4)" },
  { id: "tester", name: "Tester", color: "var(--ds-agent-5)" }, { id: "editor", name: "Editor", color: "var(--ds-agent-6)" }, { id: "mailer", name: "Mailer", color: "var(--ds-agent-7)" },
];
type Piece = [id: string, parentId: string | undefined, agentId: string, name: string, from: number, to: number, cost: number, tokens: number, end?: Partial<Span>];
const plan: Piece[] = [
  ["price", undefined, "lead", "Pricing page", 0, 62, 0.05, 6200, { output: "The page is on staging, all 48 tests pass" }],
  ["p1", "price", "scout", "Collect the current prices", 3, 19, 0.02, 4100],
  ["p2", "price", "coder", "Add the yearly switch", 20, 48, 0.09, 12800],
  ["p3", "price", "tester", "Run the suite", 49, 60, 0.01, 1900],
  ["mail", undefined, "writer", "Launch email", 8, 104, 0.04, 5100, { output: "Two versions wait in the outbox" }],
  ["m1", "mail", "editor", "Shorten the first draft", 24, 78, 0.03, 4400],
  ["m2", "mail", "mailer", "Check the list for old addresses", 40, 55, 0.01, 900, { status: "failed", error: "No access to the customer list" }],
  ["docs", undefined, "scout", "Help center", 30, 120, 0.03, 3800, { output: "14 articles updated" }],
  ["d1", "docs", "writer", "Rewrite the billing article", 44, 112, 0.02, 3000],
  ["d2", "docs", "tester", "Try every link", 66, 118, 0.01, 800],
];
/** The launch as it stood after `t` seconds, ended there if a status says so */
function launch(t: number, status: RunStatus = t >= 120 ? "done" : "running"): Pick<MultiAgentRunProps, "run" | "now"> {
  const spans = plan.filter(([, , , , from]) => from <= t).map(([id, parentId, agentId, name, from, to, cost, tokens, end]): Span => {
    const share = Math.min(1, (t - from) / (to - from));
    return { id, parentId, agentId, kind: "agent", name, start: from * S, cost: cost * share, tokensIn: Math.round(tokens * share), ...(to <= t ? { status: "done" as const, end: to * S, ...end } : { status: "running" as const }) };
  });
  return { now: t * S, run: { title: "Spring launch", status, startedAt: 0, endedAt: status === "running" ? undefined : t * S, agents, spans } };
}
const LONG = "Rechnungsprüfungsautomatisierung für alle Kundinnen und Kunden in Österreich und der Schweiz";
const crowd: MultiAgentRunProps["run"] = {
  title: "Move 24 markets to the new price list, one after the other, without a gap in the invoices", status: "waiting", startedAt: 0, agents,
  spans: Array.from({ length: 24 }, (_, i): Span[] => [
    { id: `g${i}`, agentId: agents[i % 7].id, kind: "agent", name: i === 22 ? LONG : `Market ${i + 1}`, status: i < 21 ? "done" : "running", start: i * 60 * S, end: i < 21 ? (i + 3) * 60 * S : undefined, output: i < 21 ? `${212 - i} contracts moved` : undefined },
    { id: `g${i}a`, parentId: `g${i}`, agentId: agents[(i + 1) % 7].id, kind: "agent", name: i === 22 ? "Compare every single contract with the price list of the year before last" : "Compare the contracts", status: i < 21 ? "done" : i === 23 ? "queued" : "running", start: i * 60 * S + 5 * S, end: i < 21 ? (i + 2) * 60 * S : undefined },
    ...(i === 22 ? [{ id: "ask", parentId: "g22a", agentId: "mailer", kind: "human" as const, name: "Which list counts for Liechtenstein?", status: "waiting" as const, start: 1400 * S }] : []),
  ]).flat(),
};

const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, alignContent: "start" }}><Label>{label}</Label>{children}</div>;

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(52);
  const [stopped, setStopped] = useState<number | null>(null);
  useEffect(() => {
    if (still || stopped !== null) return;
    const id = setInterval(() => setT((n) => (n >= 132 ? 0 : n + 1)), 500);
    return () => clearInterval(id);
  }, [still, stopped]);
  const live = stopped === null ? launch(Math.min(t, 120)) : launch(stopped, "stopped");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20, width: "min(100%, 860px)" }}>
      <Cell label="At work"><MultiAgentRun key={t < 1 ? "again" : "run"} {...live} height={300} onStop={async () => { await wait(700); setStopped(t); }} onRestart={() => { setStopped(null); setT(0); }} /></Cell>
      <Cell label="Asked to stop"><Asked /></Cell>
      <Cell label="Stopped"><MultiAgentRun {...launch(52, "stopped")} height={300} onRestart={() => wait(700)} /></Cell>
      <Cell label="Done"><MultiAgentRun {...launch(120)} height={300} onRestart={async () => { await wait(700); throw new Error("The budget for this month is used up. Raise it, or wait until the first."); }} /></Cell>
      <Cell label="Too many, too long, and one needs you"><MultiAgentRun run={crowd} now={1500 * S} height={300} onStop={() => wait(700)} /></Cell>
      <Cell label="Loading"><MultiAgentRun {...launch(0)} height={300} loading /></Cell>
      <Cell label="Not started"><MultiAgentRun run={{ ...launch(0).run, status: "queued", spans: [] }} now={0} height={120} /></Cell>
    </div>
  );
}

/** Shows the question that Stop asks first */
const Asked = () => (
  <div ref={(el) => { [...(el?.querySelectorAll<HTMLElement>("footer button[aria-expanded=false]") ?? [])][0]?.click(); }}>
    <MultiAgentRun {...launch(52)} height={300} onStop={async () => { await wait(700); throw new Error("The server didn't answer. The agents are still at work."); }} />
  </div>
);
