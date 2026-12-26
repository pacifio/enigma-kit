import { useState } from "react";
import { CriticalPath, type WhatIf } from "@/components/ui/critical-path";
import type { Run, Span } from "@/kernel";
import { sampleRun, useSampleRun } from "../sample-run";
import { Label, Stack } from "../kit";

/** What each step of the sample run waited for. Only steps that waited for another agent need it */
const waits: Record<string, string[]> = { s1: ["plan"], c1: ["s4"], t1: ["c2"], w1: ["c1"], ask: ["t3", "w1"] };
const withWaits = (run: Run): Run => ({ ...run, spans: run.spans.map((s) => (waits[s.id] ? { ...s, dependsOn: waits[s.id] } : s)) });
const whole = withWaits(sampleRun(96_000));

const S = 1000;
const long: Run = {
  ...whole,
  agents: Array.from({ length: 16 }, (_, i) => ({ id: `r${i}`, name: i === 3 ? "Kundenstammdatenabgleich for the old shop" : `Reader ${i + 1}` })),
  spans: [
    { id: "split", agentId: "r0", kind: "llm", name: "Split the archive", status: "done", start: 0, end: 40 * S },
    ...Array.from({ length: 15 }, (_, i): Span[] => {
      const from = 42 * S + i * 3 * S;
      const mid = from + (90 + ((i * 47) % 160)) * S;
      return [
        { id: `a${i}`, agentId: `r${i + 1}`, kind: "tool", name: i === 2 ? "Rechnungspositionszusammenfassung of all orders before the move to the new shop" : `read_part_${i + 1}`, status: i === 9 ? "failed" : "done", start: from, end: mid, dependsOn: ["split"], ...(i === 9 && { error: "The file ends in the middle of a line" }) },
        { id: `b${i}`, agentId: `r${i + 1}`, kind: "llm", name: "Sum it up", status: "done", start: mid + 2 * S, end: mid + (40 + ((i * 29) % 50)) * S },
      ];
    }).flat(),
    { id: "join", agentId: "r0", kind: "llm", name: "Put it together", status: "done", start: 360 * S, end: 410 * S, dependsOn: Array.from({ length: 15 }, (_, i) => `b${i}`) },
  ],
};

function Asking({ start }: { start: WhatIf }) {
  const [whatIf, setWhatIf] = useState(start);
  return <CriticalPath title="What if the tests had been faster" run={whole} whatIf={whatIf} onWhatIfChange={setWhatIf} />;
}

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 58_000, play: !still });
  return (
    <Stack width={760}>
      <CriticalPath title={whole.title} run={whole} onOpen={() => {}} />
      <Label>Two steps on the path were faster, so another chain decides</Label>
      <Asking start={{ t3: 2000, t1: 1500 }} />
      <Label>One off the path took half as long: nothing changes</Label>
      <CriticalPath title="What if the note had been faster" run={whole} defaultWhatIf={{ w1: 7000 }} />
      <Label>While it runs</Label>
      <CriticalPath title={run.title} run={withWaits(run)} now={now} />
      <Label>Sixteen agents and very long names, only to read</Label>
      <CriticalPath title="Read the archive" run={long} whatIf={{}} limit={6} />
      <Label>One step, loading, and nothing yet</Label>
      <CriticalPath title="Look something up" run={{ ...whole, spans: [{ id: "one", agentId: "scout", kind: "tool", name: "search_code", status: "done", start: 0, end: 900 }] }} />
      <CriticalPath run={{ ...whole, spans: [] }} loading />
      <CriticalPath run={{ ...whole, spans: [] }} />
    </Stack>
  );
}
