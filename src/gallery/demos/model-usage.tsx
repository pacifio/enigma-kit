import { useState } from "react";
import { ModelUsage, type UsageModel, type UsageProvider } from "@/components/ui/model-usage";
import { Stack } from "../kit";

/** Made-up marks for made-up companies */
const Mark = ({ d }: { d: string }) => <svg width={14} height={14} viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;
const split = { "Search": 0.34, "Write code": 0.28, "Read files": 0.2, "Run tests": 0.11, "Plan": 0.05 };
const model = (id: string, name: string, tokens: number, cost: number, requests: number, lean = 1): UsageModel => {
  const weight = Object.entries(split).map(([k, v], i) => [k, v * (i === 1 ? lean : 1)] as const);
  const all = weight.reduce((s, [, v]) => s + v, 0) + 0.02;
  return { id, name, usage: { tokens, cost, requests }, tasks: Object.fromEntries(weight.map(([k, v]) => [k, { tokens: (tokens * v) / all, cost: (cost * v) / all, requests: (requests * v) / all }])) };
};
const providers: UsageProvider[] = [
  { id: "harbor", name: "Harbor", color: "var(--ds-blue)", logo: <Mark d="M7 0 14 7 7 14 0 7Z" />, models: [model("h-s", "Small", 2_180_000, 1.31, 838), model("h-l", "Large", 1_240_000, 18.6, 477, 3), model("h-m", "Medium", 420_000, 2.52, 190)] },
  { id: "northfield", name: "Northfield", color: "var(--ds-purple)", logo: <Mark d="M7 0a7 7 0 1 1 0 14A7 7 0 0 1 7 0Zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />, models: [model("n-1", "Reader", 1_520_000, 4.56, 585, 0.2), model("n-2", "Thinker", 310_000, 9.3, 64, 2)] },
  { id: "tideway", name: "Tideway", color: "var(--ds-teal)", logo: <Mark d="M0 1h6v12H0zM8 1h6v5H8zM8 8h6v5H8z" />, models: [model("t-1", "Flash 2", 960_000, 0.58, 1204, 0.4)] },
  { id: "own", name: "Our own", color: "var(--ds-amber)", models: [{ id: "o-1", name: "Support 8B", usage: { tokens: 240_000, requests: 312 }, tasks: { "Search": { tokens: 180_000, requests: 250 }, "Plan": { tokens: 60_000, requests: 62 } } }] },
];
const many: UsageProvider[] = Array.from({ length: 11 }, (_, i) => ({
  id: `p${i}`, name: i === 1 ? "Rechenzentrumsgenossenschaft Mitteldeutschland" : `Provider ${i + 1}`,
  models: Array.from({ length: i === 0 ? 14 : 1 + (i % 4) }, (_, k) => ({ id: `m${i}-${k}`, name: k === 1 ? "Large instruct 70B, the finetuned variant of the claims team" : `Model ${k + 1}`, usage: { tokens: Math.round(9e8 / (i + 1.4) / (k + 1)), cost: 4200 / (i + 1) / (k + 1), requests: Math.round(4e5 / (i + 1) / (k + 2)) } })),
}));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <ModelUsage providers={providers} previous={{ tokens: 5_600_000, cost: 41.2, requests: 3500 }} />
      <ModelUsage title="Cost, one provider pointed at" providers={providers} defaultUnit="cost" defaultAt={still ? "harbor" : null} previous={{ tokens: 5_600_000, cost: 41.2, requests: 3500 }} />
      <ModelUsage title="Eleven providers" providers={many} period="this quarter" />
      <div style={half}>
        <ModelUsage title="One model" providers={[{ ...providers[2], models: [{ id: "t-1", name: "Flash 2", usage: { requests: 41 } }] }]} units={["requests"]} height={160} />
        <ModelUsage title="Archive" providers={[]} units={["tokens"]} height={160} />
        <ModelUsage title="Team Berlin" providers={[]} units={["tokens"]} height={160} loading />
        <ModelUsage title="Team Lisbon" providers={failed ? [] : providers.slice(0, 2)} units={["tokens"]} height={160} error={failed ? "The usage couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
