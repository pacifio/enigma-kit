import { useState } from "react";
import { ExperimentCard, type ExperimentMetric, type ExperimentVariant } from "@/components/ui/experiment-card";
import { Stack, Text } from "../kit";

const metrics: ExperimentMetric[] = [
  { id: "solved", label: "Solved", format: (n) => `${n.toFixed(1)}%` },
  { id: "time", label: "Time to answer", format: (n) => `${n.toFixed(1)}s`, lowerIsBetter: true },
  { id: "cost", label: "Cost", format: (n) => `$${n.toFixed(3)}`, lowerIsBetter: true },
];
const prompts: ExperimentVariant[] = [
  { id: "a", key: "A", name: "Answers right away", control: true, people: 4790, results: { solved: { value: 62.4 }, time: { value: 3.1 }, cost: { value: 0.021 } } },
  { id: "b", key: "B", name: "Asks one question first", people: 4812, results: { solved: { value: 69.8, range: [0.081, 0.156] }, time: { value: 4.4, range: [0.36, 0.48] }, cost: { value: 0.024, range: [0.09, 0.2] } } },
  { id: "c", key: "C", name: "Shows its steps", people: 4801, results: { solved: { value: 63.1, range: [-0.026, 0.049] }, time: { value: 2.9, range: [-0.11, -0.02] }, cost: { value: 0.02, range: [-0.12, 0.03] } } },
];
const young = prompts.slice(0, 2).map((v, i): ExperimentVariant => ({ ...v, name: ["Subject with the order number", "Subject with the customer's own words, which can get as long as they like"][i], people: [842, 812][i] }));
const rate = (i: number) => 57 + ((i * 7) % 11);
const many: ExperimentVariant[] = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, key: String.fromCharCode(65 + i), name: i ? `Temperature 0.${i}` : "Temperature 0", control: !i, people: 3100 + i * 7, results: { solved: { value: rate(i), range: i ? [rate(i) / 57 - 1.045, rate(i) / 57 - 0.956] : undefined } } }));

export default function Demo({ still }: { still?: boolean }) {
  const [said, setSaid] = useState("Point at a card, or press Enter on it, to open it.");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={640}>
      <ExperimentCard
        title="First reply of the support agent" note="Day 9 of 14" variants={prompts} metrics={metrics} needed={4000} defaultOpen={still} defaultWinner={still ? "b" : null}
        action={{ label: (v) => `Use ${v.key} for everyone`, onClick: (v) => new Promise<void>((done) => setTimeout(() => { setSaid(`${v.name} is live for everyone.`); done(); }, 900)) }}
      />
      <Text muted>{said}</Text>
      <ExperimentCard title="Follow-up email" note="Day 2 of 14" variants={young} metrics={metrics.slice(0, 1)} needed={4000} defaultOpen={still} onWinnerChange={(id) => setSaid(id ? "Picked early." : "Took the pick back.")} />
      <ExperimentCard title="Twelve temperatures" status="done" variants={many} metrics={metrics.slice(0, 1)} needed={3000} hover={false} defaultOpen={still} />
      <ExperimentCard title="Tone of the release note" status="queued" variants={prompts.slice(0, 1)} metrics={metrics} />
      <ExperimentCard title="Shorter summaries" status="queued" variants={[]} metrics={metrics} note="Add two to start" />
      <ExperimentCard title="Greeting" variants={[]} metrics={metrics} loading />
      <ExperimentCard title="Order of the search results" variants={failed ? [] : prompts} metrics={metrics} note={failed ? undefined : "Day 5 of 14"} error={failed ? "The results couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
    </Stack>
  );
}
