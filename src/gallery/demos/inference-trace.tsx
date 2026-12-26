import { useEffect, useState } from "react";
import { InferenceTrace, type InferenceStep } from "@/components/ui/inference-trace";
import type { RunStatus } from "@/kernel";
import { Label, Stack } from "../kit";

type Row = [id: string, name: string, phase: InferenceStep["phase"], detail: string | undefined, start: number, end: number];
const cold: Row[] = [
  ["load", "Load weights", "load", "4.9 GB", 0, 820],
  ["tok", "Tokenize", "tokenize", undefined, 820, 842],
  ["pre", "Read the prompt", "prefill", "1,240 tokens", 842, 1190],
  ["dec", "Write", "decode", undefined, 1190, 6900],
  ["out", "Stream", "stream", undefined, 1230, 6960],
];
const at = (rows: Row[], now: number): InferenceStep[] => rows.map(([id, name, phase, detail, start, end]): InferenceStep => ({ id, name, phase, detail, start, end: end <= now ? end : undefined, status: start > now ? "queued" : end <= now ? "done" : "running" }));
const model = { name: "Small instruct 8B", detail: "Q4_K_M on a laptop with 36 GB" };

/** One request after the other, at the real speed */
function Live({ still }: { still?: boolean }) {
  const [now, setNow] = useState(3800);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => (t > 9500 ? 0 : t + 100)), 100);
    return () => clearInterval(id);
  }, [still]);
  const over = now >= 6960;
  return <InferenceTrace model={model} steps={at(cold, now)} status={over ? "done" : "running"} now={Math.min(now, 6960)} span={8000} tokens={now < 1190 ? undefined : Math.round(((Math.min(now, 6900) - 1190) / 1000) * 42.3) + 1} />;
}

const warm: Row[] = [
  ["tok", "Tokenize", "tokenize", undefined, 0, 9],
  ["cache", "Reuse the cache", "cache", "1,100 tokens", 9, 21],
  ["pre", "Read the rest of the prompt", "prefill", "140 tokens", 21, 74],
  ["dec", "Write", "decode", undefined, 74, 2310],
  ["out", "Stream", "stream", undefined, 90, 2330],
];
const batches: Row[] = Array.from({ length: 30 }, (_, i): Row => [`b${i}`, `Read part ${i + 1} of the prompt`, "prefill", "2,048 tokens", i * 610, i * 610 + 600]);
const failed = (rows: InferenceStep[], id: string, error: string): InferenceStep[] => rows.map((s) => (s.id === id ? { ...s, status: "failed" as RunStatus, error } : s));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={760}>
      <Live still={still} />
      <Label>Warm: the model was in memory, so there is nothing to load</Label>
      <InferenceTrace model={model} steps={at(warm, 9000)} status="done" tokens={95} />
      <Label>It didn’t fit</Label>
      <InferenceTrace
        model={{ name: "Large instruct 70B with a very long name that somebody gave to their own finetuned variant", detail: "Q8_0 on a laptop with 36 GB" }} status="failed"
        steps={failed([...at([["load", "Load weights", "load", "41 of 74 GB", 0, 14200]], 20000), { id: "pre", name: "Read the prompt", phase: "prefill", status: "skipped", start: 0 }], "load", "It needs 74 GB of memory, and 31 GB are free. Pick a smaller quantization.")}
      />
      <Label>A long prompt in 30 parts</Label>
      <InferenceTrace model={model} steps={at(batches, 13000)} status="running" now={13000} limit={5} />
      <Label>One step, loading, and no request yet</Label>
      <InferenceTrace model={{ name: "Tiny 1B" }} steps={at([["dec", "Write", "decode", undefined, 31, 640]], 2000)} status="done" tokens={61} />
      <InferenceTrace model={model} steps={[]} status="queued" loading />
      <InferenceTrace model={model} steps={[]} status="queued" />
    </Stack>
  );
}
