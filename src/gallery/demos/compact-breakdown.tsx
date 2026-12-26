import { useState } from "react";
import { CompactBreakdown } from "@/components/ui/compact-breakdown";
import { formatCost } from "@/kernel";
import { Row } from "../kit";
import { agents } from "../sample-run";

const periods = [{ id: "7d", label: "7d" }, { id: "30d", label: "30d" }, { id: "90d", label: "90d" }];
const color: Record<string, string> = Object.fromEntries(agents.map((a) => [a.name, a.color!]));
const spent: Record<string, { change: number; items: { label: string; value: number }[] }> = {
  "7d": { change: 0.083, items: [{ label: "Coder", value: 96.2 }, { label: "Scout", value: 48.7 }, { label: "Tester", value: 41.3 }, { label: "Lead", value: 18.9 }, { label: "Writer", value: 6.3 }] },
  "30d": { change: -0.041, items: [{ label: "Coder", value: 288.4 }, { label: "Scout", value: 214.1 }, { label: "Tester", value: 236.8 }, { label: "Lead", value: 74.2 }, { label: "Writer", value: 31.7 }] },
  "90d": { change: 0.212, items: [{ label: "Coder", value: 611 }, { label: "Scout", value: 742.5 }, { label: "Lead", value: 251.4 }, { label: "Archivist", value: 128.3 }] },
};
const tools = ["read_file", "search_code", "run_tests", "edit_file", "look_up_every_customer_that_was_charged_twice", "open_pull_request", "send_email", "list_branches", "read_calendar", "translate", "resize_image", "make_chart", "merge_pull_request", "read_inbox", "post_message", "query_orders"];

export default function Demo() {
  const [period, setPeriod] = useState("7d");
  const [failed, setFailed] = useState(true);
  const box = { width: 340, maxWidth: "100%" };
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={box}><CompactBreakdown title="Cost by agent" periods={periods} period={period} onPeriodChange={setPeriod} change={spent[period].change} items={spent[period].items.map((i) => ({ ...i, color: color[i.label] }))} changeLabel="vs the period before" lowerIsBetter format={formatCost} totalLabel="in total" /></div>
      <div style={box}><CompactBreakdown title="Calls by tool" totalLabel="calls" max={6} items={tools.map((label, i) => ({ label, value: Math.round(9400 / (i + 1) ** 1.7) }))} footer="Counted once per call, retries included." /></div>
      <div style={box}><CompactBreakdown title="Tokens by model" totalLabel="tokens" items={[{ label: "Large", value: 1_284_000 }]} /></div>
      <div style={box}><CompactBreakdown title="Tokens by project" items={[]} emptyText="No runs yet. Projects show up here once they use tokens." /></div>
      <div style={box}><CompactBreakdown title="Cost by team" items={[]} loading /></div>
      <div style={box}><CompactBreakdown title="Cost by project" totalLabel="in total" format={formatCost} items={failed ? [] : spent["30d"].items} error={failed ? "The bill couldn't be loaded." : undefined} onRetry={() => setFailed(false)} /></div>
    </Row>
  );
}
