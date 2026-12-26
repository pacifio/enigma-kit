import { useState } from "react";
import { CostWaterfall } from "@/components/ui/cost-waterfall";
import type { Run, Span } from "@/kernel";
import { Stack } from "../kit";
import { agents, RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

const over = sampleRun(RUN_LENGTH);
/** The same run on a day when two prices were missing and the cache paid something back */
const odd: Pick<Run, "spans" | "agents"> = {
  agents,
  spans: [
    ...over.spans.map((s) => (s.id === "t2" || s.id === "w1" ? { ...s, cost: undefined } : s)),
    { id: "cache", parentId: "run", agentId: "lead", kind: "llm", name: "Credit for cached input", status: "done", start: 95_500, end: 95_500, cost: -0.022 },
  ],
};
const kinds = ["Read the ticket", "Compare two versions of the contract and list every clause that changed since the last signature", "look_up_order", "Draft an answer", "translate"];
const long: Span[] = [
  { id: "r", agentId: "lead", kind: "agent", name: "Answer 60 tickets", status: "failed", start: 0, end: 900_000 },
  ...Array.from({ length: 60 }, (_, i): Span => ({ id: `t${i}`, parentId: "r", agentId: "lead", kind: i % 5 === 2 || i % 5 === 4 ? "tool" : "llm", name: kinds[i % 5], status: i === 21 ? "failed" : "done", error: i === 21 ? "The model stopped answering after 30 seconds." : undefined, start: i * 10_000, end: i * 10_000 + 6000, cost: 0.4 + ((i * 37) % 53) / 9, tokensIn: 9000 + ((i * 7919) % 60) * 900, tokensOut: 800 + ((i * 31) % 40) * 50, model: "Large" })),
];

export default function Demo({ still }: { still?: boolean }) {
  const { run } = useSampleRun({ play: !still, from: 66_000 });
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={760}>
      <CostWaterfall run={odd} defaultOpenId={still ? "c1" : null} />
      <CostWaterfall title="Fix the checkout total" run={run} defaultOrder="run" defaultFolded={["scout"]} />
      <CostWaterfall title="60 tickets" run={{ agents, spans: long }} defaultMode="tokens" maxHeight={240} />
      <CostWaterfall title="A run that hasn't started" run={{ agents, spans: [] }} />
      <CostWaterfall title="One call" run={{ agents, spans: [{ id: "a", agentId: "lead", kind: "llm", name: "Answer a question", status: "done", start: 0, end: 2000, cost: 0.0031, tokensIn: 900, tokensOut: 240, model: "Small" }] }} />
      <CostWaterfall title="Yesterday's run" run={{ agents, spans: [] }} loading />
      <CostWaterfall title="Last week's run" run={failed ? { agents, spans: [] } : over} error={failed ? "The prices couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
    </Stack>
  );
}
