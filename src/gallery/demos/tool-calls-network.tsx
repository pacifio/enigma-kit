import { useState } from "react";
import { ToolCallsNetwork, type NetworkCall } from "@/components/ui/tool-calls-network";
import type { Run } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents, RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

/** What the sample run doesn't record: when an answer began, how it answered, and one call that had to be made again */
const more: Record<string, Partial<NetworkCall>> = {
  plan: { phases: { queued: 200, waiting: 1600 }, input: { model: "Large", messages: [{ role: "user", content: "Customers with a coupon pay a cent too much" }] }, code: 200 },
  s3: { phases: { queued: 600, waiting: 3900 }, code: 200 },
  s4: { phases: { queued: 1400 } },
  c1: { start: 35_200, phases: { queued: 300, waiting: 2600 }, code: 200, input: { model: "Large", max_tokens: 8000, files: ["src/cart/total.ts"] }, output: { text: "Round the coupon once, after the sum.", files: 1 }, retries: [{ start: 31_800, end: 33_200, code: 429, error: "Too many requests. Try again in 2 seconds." }] },
  t1: { phases: { queued: 900 } },
  t2: { phases: { queued: 200, waiting: 1100 } },
  t3: { phases: { queued: 500 } },
  w1: { phases: { queued: 2100, waiting: 4800 } },
};
const recorded = (run: Run) => ({ ...run, spans: run.spans.map((s): NetworkCall => ({ ...s, ...(s.start >= (more[s.id]?.start ?? 0) || s.end !== undefined ? more[s.id] : undefined) })) });

const names = ["read_file", "Compare rounding steps", "search_code", "run_tests", "Write the change"];
const long: NetworkCall[] = Array.from({ length: 2000 }, (_, i): NetworkCall => {
  const llm = i % 5 === 1 || i % 5 === 4;
  const start = i * 1700 + ((i * 37) % 11) * 100;
  const took = llm ? 2000 + ((i * 7919) % 90) * 220 : 120 + ((i * 31) % 40) * 60;
  const failed = i % 97 === 21;
  return { id: `c${i}`, agentId: agents[(i * 7) % 5].id, kind: llm ? "llm" : "tool", name: names[i % 5], status: failed ? "failed" : "done", code: failed ? 504 : undefined, error: failed ? "The server didn't answer within 30 seconds." : undefined, start, end: start + took, phases: { queued: 80, waiting: llm ? took * 0.3 : 0 }, tokensIn: llm ? 900 + ((i * 53) % 80) * 140 : undefined, tokensOut: llm ? 60 + (i % 40) * 30 : undefined, input: { path: `src/cart/part-${i + 1}.ts` } };
});
const one: NetworkCall[] = [{ id: "a", agentId: "lead", kind: "tool", name: "Rechnungspositionszusammenfassungsberechnung_with_every_discount_and_tax_rule_of_the_year", status: "done", start: 0, end: 2300, input: { customer: "all of them, including the ones who signed up before the new contracts" } }];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 66_000, play: !still });
  const [broken, setBroken] = useState(true);
  const retry = async () => { await wait(700); throw new Error("The run is over. Start a new one to try this again."); };
  return (
    <Stack width={760} gap={12}>
      <ToolCallsNetwork title="Fix the checkout total" run={recorded(run)} now={now} onRetry={retry} />
      <Label>One call open</Label>
      <ToolCallsNetwork title="Fix the checkout total" run={recorded(sampleRun(RUN_LENGTH))} now={RUN_LENGTH} defaultOpenId="t1" onRetry={retry} />
      <Label>2,000 calls</Label>
      <ToolCallsNetwork title="Check every price in the shop" run={{ agents, startedAt: 0, spans: long }} visibleRows={8} />
      <Label>One call with a very long name</Label>
      <ToolCallsNetwork title="Nightly invoice" run={{ agents: agents.slice(0, 1), startedAt: 0, spans: one }} />
      <Label>Loading</Label>
      <ToolCallsNetwork title="Yesterday's run" run={{ agents, startedAt: 0, spans: [] }} loading />
      <Label>Nothing yet</Label>
      <ToolCallsNetwork title="A run that hasn't started" run={{ agents, startedAt: 0, spans: [] }} />
      <Label>Failed to load</Label>
      <ToolCallsNetwork title="Last week's run" run={{ agents, startedAt: 0, spans: broken ? [] : sampleRun(RUN_LENGTH).spans }} error={broken ? "The calls of this run couldn't be loaded." : undefined} onReload={() => setBroken(false)} />
    </Stack>
  );
}
