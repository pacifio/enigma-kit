import { useState } from "react";
import { CacheFlow, type CacheModel, type CacheSource } from "@/components/ui/cache-flow";
import { Stack } from "../kit";

/** Made-up marks for made-up places */
const Mark = ({ d }: { d: string }) => <svg width={14} height={14} viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;
const sources: CacheSource[] = [
  { id: "help", name: "Help center", logo: <Mark d="M7 0a7 7 0 1 1 0 14A7 7 0 0 1 7 0Zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />, rate: 210, hitRate: 0.742 },
  { id: "chat", name: "Chat", logo: <Mark d="M0 1h14v9H7l-4 3v-3H0z" />, rate: 58, hitRate: 0.611 },
  { id: "api", name: "API", logo: <Mark d="M7 0 14 7 7 14 0 7Z" />, rate: 169, hitRate: 0.468 },
];
const models: CacheModel[] = [{ id: "small", name: "Small", share: 0.72, errorRate: 0.006 }, { id: "large", name: "Large", share: 0.28, errorRate: 0.021 }];
const RANGES: Record<string, { k: number; hit: number; before: number }> = { "1h": { k: 1.3, hit: -0.09, before: 0.612 }, "24h": { k: 1, hit: 0, before: 0.587 }, "7d": { k: 0.84, hit: -0.03, before: 0.587 } };
const at = (range: string) => sources.map((s) => ({ ...s, rate: s.rate * RANGES[range].k, hitRate: s.hitRate + RANGES[range].hit }));
const many: CacheSource[] = Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, name: i === 0 ? "Rechnungsprüfung und Zahlungsverkehr Österreich" : `Region ${i + 1}`, rate: 5_200 / (i + 1), hitRate: i === 2 ? NaN : 0.98 - i * 0.004 }));
const lots: CacheModel[] = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, name: i === 1 ? "Large instruct 70B, finetuned" : `Model ${i + 1}`, share: 1 / (i + 1), errorRate: i ? 0.001 : 0.3 }));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo() {
  const [range, setRange] = useState("24h");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <CacheFlow title="Support agent, semantic cache" sources={at(range)} models={models} previousHitRate={RANGES[range].before} ranges={["1h", "24h", "7d"]} range={range} onRangeChange={setRange} />
      <CacheFlow title="Many sources, many models, one that fails often" sources={many} models={lots} previousHitRate={0.91} previousLabel="against last week" />
      <CacheFlow title="One source, nothing in the cache yet" sources={[{ id: "a", name: "Chat", rate: 3.4, hitRate: 0 }]} models={[{ id: "m", name: "Small", share: 1 }]} height={120} />
      <div style={half}>
        <CacheFlow title="Archive" sources={[]} models={models} />
        <CacheFlow title="Team Berlin" sources={[]} models={models} loading height={160} />
        <CacheFlow title="Team Lisbon" sources={failed ? [] : sources} models={models} error={failed ? "The cache doesn't send its numbers." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
