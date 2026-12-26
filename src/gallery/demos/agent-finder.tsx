import { useState } from "react";
import { AgentFinder } from "@/components/ui/agent-finder";
import type { Agent, Run, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents, RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ended = sampleRun(RUN_LENGTH);

/** One agent that read 400 files, and asked for help on the way */
const names = ["read_file", "Compare rounding steps", "search_code", "run_tests", "Zusammenfassung_der_Rundungsfehler_im_Warenkorb_je_Kundengruppe"];
const reader: Agent = { id: "reader", name: "Reader", role: "Goes through the whole shop", model: "Small", color: "var(--ds-agent-6)" };
const many: Run = {
  id: "many", title: "Check every price in the shop", status: "running", startedAt: 0,
  agents: [reader, { id: "helper", name: "Preisnachlasskombinationsprüfung für Bestandskunden im Außendienst", model: "Small", parentId: "reader", color: "var(--ds-agent-7)" }],
  spans: Array.from({ length: 400 }, (_, i): Span => {
    const llm = i % 5 === 1;
    const failed = i % 23 === 7;
    return { id: `m${i}`, agentId: "reader", kind: llm ? "llm" : "tool", name: names[i % 5], status: failed ? "failed" : "done", start: i * 1700, end: i * 1700 + 300 + ((i * 7919) % 90) * 60, tokensIn: llm ? 900 + ((i * 53) % 80) * 140 : undefined, cost: llm ? 0.002 + (i % 7) * 0.001 : undefined, input: { path: `src/cart/part-${i + 1}.ts` }, error: failed ? "The server didn't answer within 30 seconds." : undefined, output: failed ? undefined : "2 prices checked" };
  }),
};

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 70_000, play: !still });
  const [broken, setBroken] = useState(true);
  const acts = { onPause: () => wait(700), onStop: () => wait(700), onRetry: async () => { await wait(900); throw new Error("The run is over. Start a new one to try this again."); } };
  return (
    <Stack width={760} gap={28}>
      <AgentFinder run={run} now={now} defaultFolder="lead" defaultSelected="agent/coder" height={272} {...acts} />
      <Stack gap={8}><Label>The list, waiting for a person</Label><AgentFinder run={sampleRun(88_000)} now={88_000} defaultView="list" defaultUnfolded={["lead", "coder", "tester"]} {...acts} /></Stack>
      <Stack gap={8}><Label>Looking inside a step that failed</Label><AgentFinder run={ended} defaultFolder="tester" defaultSelected="step/t1" defaultLooking height={420} {...acts} /></Stack>
      <Stack gap={8}><Label>400 files, and long names</Label><AgentFinder run={many} defaultFolder="reader" height={380} /></Stack>
      <Stack gap={8}><Label>An agent that has only just started</Label><AgentFinder run={{ title: "Nightly summary", startedAt: 0, agents: agents.slice(4), spans: [] }} defaultFolder="writer" height={164} /></Stack>
      <Stack gap={8}><Label>On its way</Label><AgentFinder run={{ title: "Yesterday's run", startedAt: 0, agents: [], spans: [] }} loading height={148} /></Stack>
      <Stack gap={8}><Label>It couldn't be loaded</Label><AgentFinder run={broken ? { title: "Last week's run", startedAt: 0, agents: [], spans: [] } : ended} error={broken ? "The files of this run couldn't be loaded." : undefined} onReload={() => setBroken(false)} height={164} /></Stack>
    </Stack>
  );
}
