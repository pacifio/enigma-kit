import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { DecisionTable, type DecisionInput, type DecisionOutput, type DecisionRequest, type DecisionRule } from "@/components/ui/decision-table";
import { formatCost } from "@/kernel";
import { Label, Stack } from "../kit";

const agent = { id: "support", name: "Support agent", color: "var(--ds-agent-3)" };
const usd = (v: number) => formatCost(v).replace(/\.00$/, "");
const inputs: DecisionInput[] = [{ id: "amount", label: "Amount", format: usd }, { id: "customer", label: "Customer" }, { id: "days", label: "Days since order" }, { id: "damaged", label: "Damaged" }];
const outputs: DecisionOutput[] = [{ id: "decision", label: "Decision", order: ["Ask a person", "Reject", "Refund"] }, { id: "to", label: "Paid to" }];
const refund = { text: "Refund", tone: "success" as const };
const ask = { text: "Ask a person", tone: "warning" as const };
const reject = { text: "Reject", tone: "danger" as const };
const rules: DecisionRule[] = [
  { id: "big", when: { amount: "> 500" }, then: { decision: ask }, note: "The payment service lets agents pay back up to $500." },
  { id: "broken", when: { damaged: "true", days: "<= 90" }, then: { decision: refund, to: "The card" }, note: "Whatever arrives broken is paid back, without sending it in." },
  { id: "regular", when: { customer: '"Regular", "Business"', days: "<= 60" }, then: { decision: refund, to: "The card" }, note: "Regular customers have twice the time." },
  { id: "new", when: { amount: "[0..100]", days: "<= 30" }, then: { decision: refund, to: "The card" } },
  { id: "late", when: { days: "(30..60]", customer: 'not("Business")' }, then: { decision: refund, to: "Store credit" } },
  { id: "else", when: {}, then: { decision: reject }, note: "Everything the rules above don't cover." },
];
const requests: DecisionRequest[] = [
  { id: "r1", title: "Refund for order 4821", detail: "Bought 41 days ago, arrived in one piece", values: { amount: 184, customer: "Regular", days: 41, damaged: false } },
  { id: "r2", title: "Refund for order 4790", detail: "The box was wet", values: { amount: 84.2, customer: "New", days: 12, damaged: true } },
  { id: "r3", title: "Refund for order 4655", detail: "The customer changed their mind", values: { amount: 240, customer: "Business", days: 118, damaged: false } },
];
const clash: DecisionRule[] = [
  { id: "a", when: { amount: "< 200" }, then: { decision: refund, to: "The card" } },
  { id: "b", when: { days: "> 30" }, then: { decision: { text: "Refund", tone: "success" }, to: "Store credit" } },
  { id: "c", when: { amount: ">= 200", days: "<= 30" }, then: { decision: ask } },
];
const many = Array.from({ length: 240 }, (_, i): DecisionRule => ({ id: `m${i}`, when: { amount: `[${i * 10}..${i * 10 + 9.99}]`, customer: i % 3 ? "-" : '"Regular", "Business", "Rechnungspositionszusammenfassungsberechnung"', days: i % 2 ? "<= 30" : "-" }, then: { decision: i % 4 ? refund : ask, to: i % 4 ? "The card" : "The accounting department for the northern warehouses" } }));

export default function Demo({ still }: { still?: boolean }) {
  const [id, setId] = useState("r1");
  return (
    <Stack width={760} gap={12}>
      <DecisionTable title="Refunds" agent={agent} inputs={inputs} outputs={outputs} rules={rules} request={requests.find((r) => r.id === id)} />
      {!still && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{requests.map((r) => <Button key={r.id} size="sm" variant="secondary" disabled={r.id === id} onClick={() => setId(r.id)}>{r.title}</Button>)}</div>}
      <Label>One rule open, to see why it didn't apply</Label>
      <DecisionTable title="Refunds" inputs={inputs} outputs={outputs} rules={rules} request={requests[0]} defaultOpenId="broken" />
      <Label>A value is missing</Label>
      <DecisionTable title="Refunds" inputs={inputs} outputs={outputs} rules={rules} request={{ ...requests[0], values: { ...requests[0].values, damaged: undefined } }} />
      <Label>Two rules that clash</Label>
      <DecisionTable title="Refunds, a draft" inputs={inputs.filter((i) => i.id !== "damaged" && i.id !== "customer")} outputs={outputs} rules={clash} policy="any" request={requests[0]} />
      <Label>Far too many, and very long</Label>
      <DecisionTable title="Refunds by amount" inputs={inputs.slice(0, 3)} outputs={outputs} rules={many} policy="collect" request={{ id: "x", title: "Refund for order 4311", values: { amount: 1844, customer: "Business", days: 12 } }} visibleRows={5} />
      <Label>On its way, and nothing yet</Label>
      <DecisionTable title="Discounts" inputs={inputs} outputs={outputs} rules={[]} loading />
      <DecisionTable title="Discounts" inputs={inputs} outputs={outputs} rules={[]} />
    </Stack>
  );
}
