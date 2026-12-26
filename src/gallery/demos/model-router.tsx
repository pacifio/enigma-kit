import { useState } from "react";
import { ModelRouter, type RouterModel, type RouterPolicy, type RouterStrategy } from "@/components/ui/model-router";
import { Stack } from "../kit";

/** Made-up marks for made-up companies */
const Mark = ({ d }: { d: string }) => <svg width={14} height={14} viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;
const models: RouterModel[] = [
  { id: "thinker", name: "Thinker", provider: "Northfield", logo: <Mark d="M7 0a7 7 0 1 1 0 14A7 7 0 0 1 7 0Zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />, price: 12.6, p95: 2160 },
  { id: "large", name: "Large", provider: "Harbor", logo: <Mark d="M7 0 14 7 7 14 0 7Z" />, price: 4.8, p95: 1340 },
  { id: "flash", name: "Flash 2", provider: "Tideway", logo: <Mark d="M0 1h6v12H0zM8 1h6v5H8zM8 8h6v5H8z" />, price: 0.7, p95: 640 },
];
const strategies: RouterStrategy[] = [
  { id: "cost", label: "Cost", shares: { thinker: 6, large: 30, flash: 64 } },
  { id: "balanced", label: "Balanced", shares: { thinker: 20, large: 50, flash: 30 } },
  { id: "quality", label: "Quality", shares: { thinker: 60, large: 32, flash: 8 } },
];
const many: RouterModel[] = Array.from({ length: 19 }, (_, i) => ({ id: `m${i}`, name: i === 1 ? "Large instruct 70B, the finetuned variant of the claims team" : `Model ${i + 1}`, provider: i === 2 ? "Rechenzentrumsgenossenschaft Mitteldeutschland" : `Provider ${(i % 4) + 1}`, price: i === 4 ? undefined : 14 / (i + 1), p95: 2400 / (i + 1) + 300 }));
const spread = (by: (i: number) => number) => Object.fromEntries(many.map((m, i) => [m.id, by(i)]));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Demo() {
  const [live, setLive] = useState<RouterPolicy>({ strategy: "balanced", version: 14 });
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <ModelRouter title="Chat routing" environment="chat-prod" traffic="1.2M requests a day" models={models} strategies={strategies} live={live} onDeploy={async (policy) => { await wait(1200); setLive(policy); }} />
      <ModelRouter title="A draft that isn't deployed" environment="chat-prod" traffic="1.2M requests a day" models={models} strategies={strategies} live={{ strategy: "balanced", version: 14 }} defaultStrategy="quality" onDeploy={() => wait(900).then(() => Promise.reject(new Error("The budget for this month allows $5.00 per 1M tokens. Ask an admin to raise it, or pick another strategy.")))} />
      <ModelRouter title="Nineteen models, one without a price" environment="Batch jobs of the claims department" models={many} strategies={[{ id: "a", label: "Small ones first", shares: spread((i) => i + 1) }, { id: "b", label: "Large ones first", shares: spread((i) => 1 / (i + 1)) }]} live={{ strategy: "b", version: 3 }} max={6} onDeploy={() => wait(900)} />
      <div style={half}>
        <ModelRouter title="One model" environment="internal-tools" models={[models[2]]} strategies={[strategies[0]]} live={{ strategy: "cost", version: 1 }} />
        <ModelRouter title="Staging" models={[]} strategies={strategies} live={{ strategy: "cost", version: 0 }} />
        <ModelRouter title="Team Berlin" models={[]} strategies={strategies} live={{ strategy: "cost", version: 2 }} loading />
        <ModelRouter title="Team Lisbon" models={failed ? [] : models} strategies={strategies} live={{ strategy: "cost", version: 2 }} error={failed ? "The gateway doesn't answer." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
