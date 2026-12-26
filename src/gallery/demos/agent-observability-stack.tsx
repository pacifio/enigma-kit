import { useState, type ReactNode } from "react";
import { AgentObservabilityStack, type AgentSignal } from "@/components/ui/agent-observability-stack";
import { formatCost, formatCount } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents, sampleRun } from "../sample-run";

const [lead, scout, coder, tester, writer] = agents;
const start = Date.now();
const MIN = 60_000;
const run = sampleRun(66_000);
const wave = (n: number, i: number) => ((i * 7919 + n * 131) % 97) / 97;
const days = Array.from({ length: 14 }, (_, i) => new Date(start - (13 - i) * 24 * 60 * MIN).toLocaleString("en-US", { month: "short", day: "numeric" }));

const spend = days.map((label, i) => ({ label, values: [1.2 + wave(1, i) * 1.6, 0.3 + wave(2, i) * 0.9] }));
const signals: AgentSignal[] = [
  {
    id: "errors", title: "Refund errors are climbing", value: "8.4%", status: "failed", agent: { id: "support", name: "Support agent", color: "var(--ds-agent-3)" }, at: start - 2 * MIN, facts: ["41 failed runs"],
    view: { type: "trend", label: "Error rate", labels: Array.from({ length: 13 }, (_, i) => `${8 + Math.floor(i / 2)}:${i % 2 ? "30" : "00"}`), values: [0.8, 1.1, 0.7, 0.9, 1.2, 0.8, 1.0, 1.4, 3.1, 4.8, 6.2, 7.9, 8.4], change: { at: 7, label: "prompt 14" }, format: (v) => `${v}%` },
  },
  { id: "handoffs", title: "Fixing the checkout total", value: "5 agents", facts: ["1m 06s so far"], view: { type: "lanes", now: 66_000, lanes: [lead, scout, coder, tester, writer].map((agent) => ({ agent, bars: run.spans.filter((s) => s.agentId === agent.id && s.kind !== "agent").map((s) => ({ start: s.start, end: s.end, status: s.status })) })) } },
  {
    id: "crew", title: "Merge waits for you", value: "1 of 5", status: "waiting", facts: ["#482 into main"],
    view: { type: "crew", agents: [{ agent: scout, status: "done", text: "Found where the cent comes from" }, { agent: coder, status: "done", text: "Rounds once, at the end" }, { agent: tester, status: "running", text: "Second run of the suite" }, { agent: writer, status: "queued" }, { agent: lead, status: "waiting", text: "Merge #482 into main" }] },
  },
  { id: "limits", title: "Search is almost used up", value: "96%", facts: ["Resets at midnight"], view: { type: "limits", format: formatCount, limits: [{ id: "tokens", label: "Tokens today", used: 1_840_000, limit: 4_000_000 }, { id: "search", label: "Web searches", used: 960, limit: 1000 }, { id: "mail", label: "Emails to customers", used: 200, limit: 200 }, { id: "files", label: "Files changed", used: 14, limit: 100 }] } },
  { id: "health", title: "Payments answer slowly", value: "95.9%", at: start - 9 * MIN, facts: ["Last 30 hours"], view: { type: "health", services: [{ id: "shop", label: "Shop database", slots: Array(30).fill(1) }, { id: "pay", label: "Payments", slots: Array.from({ length: 30 }, (_, i) => (i > 26 ? 0.82 : i === 19 ? 0.3 : 1)) }, { id: "mail", label: "Email", slots: Array.from({ length: 30 }, (_, i) => (i < 6 ? null : i === 12 ? 0.94 : 1)) }] } },
  { id: "spend", title: "Model spend", value: formatCost(spend.flatMap((d) => d.values).reduce((a, b) => a + b, 0)), facts: ["Last 14 days"], view: { type: "bars", label: "Spend per day", format: formatCost, series: [{ label: "Coding", color: "var(--ds-indigo)" }, { label: "Research", color: "var(--ds-teal)" }], bars: spend } },
];
const words = signals.slice(0, 1).map((s): AgentSignal => ({
  ...s, id: "own", title: "What customers write about the Rechnungspositionszusammenfassungsberechnung since this morning", value: "312 messages today", status: undefined, facts: ["Read by an agent that sorts them", "Nobody has answered yet", "Since 8:00"],
  // Any function that returns something to draw
  view: () => <div style={{ display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", gap: "6px 14px", height: "100%", padding: "0 24px", boxSizing: "border-box" }}>{[["one cent", 28], ["coupon", 24], ["invoice", 20], ["refund", 16], ["twice", 15], ["delivery", 14], ["address", 13], ["thanks", 12]].map(([w, size]) => <span key={w} style={{ font: `400 ${size}px/1.3 var(--ds-font)` }}>{w}</span>)}</div>,
}));
const many = Array.from({ length: 24 }, (_, i): AgentSignal => ({ ...signals[(i + 3) % 6], id: `m${i}` }));

export default function Demo({ still }: { still?: boolean }) {
  const now = still ? start : undefined;
  const [open, setOpen] = useState("m0");
  return (
    <Stack width={760} gap={12}>
      <Two><AgentObservabilityStack signals={signals} now={now} autoPlay={!still} /><AgentObservabilityStack signals={many} open={open} onOpenChange={setOpen} visible={5} now={now} autoPlay={false} title="Far too many" /></Two>
      <Label>Handoffs, crew, health and spend</Label>
      <Two>
        <AgentObservabilityStack signals={signals.slice(1, 3)} now={now} autoPlay={false} /><AgentObservabilityStack signals={[signals[2], signals[1]]} now={now} autoPlay={false} />
        <AgentObservabilityStack signals={[signals[4]]} now={now} /><AgentObservabilityStack signals={[signals[5]]} now={now} />
      </Two>
      <Label>A view of its own with very long names, on its way, and nothing yet</Label>
      <Two><AgentObservabilityStack signals={words} now={now} /><AgentObservabilityStack signals={[]} loading /><AgentObservabilityStack signals={[]} /></Two>
    </Stack>
  );
}

const Two = ({ children }: { children: ReactNode }) => <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", alignItems: "start", gap: 16 }}>{children}</div>;
