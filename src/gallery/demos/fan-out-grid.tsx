import { useEffect, useMemo, useState } from "react";
import { FanOutGrid, type FanOutTask } from "@/components/ui/fan-out-grid";
import { Row } from "../kit";

/** Made up, but the same on every visit */
const noise = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
const NAMES = ["Rain jacket", "Wool socks", "Camping stove", "Head torch", "Sleeping bag", "Trail map", "Water bottle", "Walking poles"];
const LANGS = ["German", "French", "Spanish", "Polish", "Japanese"];

/** A job as it stood `now` ms after its start: `workers` take the next task as soon as they are free */
function plan(count: number, workers: number, mean: number) {
  const free = Array.from({ length: workers }, () => 0);
  return Array.from({ length: count }, (_, i) => {
    const w = free.indexOf(Math.min(...free));
    const start = free[w];
    const ms = mean * (0.5 + noise(i));
    const bad = noise(i + 900) > 0.96;
    free[w] = start + ms * (bad ? 1.6 : 1);
    return { i, w, start, split: start + ms, end: free[w], bad };
  });
}
type Planned = ReturnType<typeof plan>[number];
const at = ({ i, w, start, split, end, bad }: Planned, now: number, retried: ReadonlySet<string>): FanOutTask => {
  const id = `t${i}`;
  const label = `${NAMES[i % NAMES.length]}, ${LANGS[i % LANGS.length]}`;
  if (now < start) return { id, label, status: "queued" };
  const over = now >= end;
  const again = bad && now >= split;
  const failed = over && bad && !retried.has(id);
  return {
    id, label, worker: `Translator ${w + 1}`, start, end: over ? end : undefined, cost: 0.004 + noise(i + 50) * 0.01, attempt: again ? 2 : 1,
    status: failed ? "failed" : over ? "done" : again ? "retrying" : "running",
    ...(failed ? { error: "The page has no price, so there was nothing to translate it into." } : over ? { result: `${Math.round(80 + noise(i) * 300)} words, checked against the glossary.` } : {}),
  };
};

const small = plan(240, 16, 9_000);
const large = plan(5_000, 200, 9_000);
const none: ReadonlySet<string> = new Set();

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(still ? 78_000 : 20_000);
  const [retried, setRetried] = useState<ReadonlySet<string>>(none);
  useEffect(() => {
    if (still) return;
    // Ten times a second, five thousand tasks
    const id = setInterval(() => setNow((n) => (n > 260_000 ? 0 : n + 100)), 100);
    return () => clearInterval(id);
  }, [still]);
  const tasks = useMemo(() => small.map((p) => at(p, now, retried)), [now, retried]);
  const many = useMemo(() => large.map((p) => at(p, now, none)), [now]);
  const ended = useMemo(() => small.slice(0, 60).map((p) => at(p, 9e9, none)), []);
  const box = { width: 340, maxWidth: "100%" };
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={{ width: 696, maxWidth: "100%" }}>
        <FanOutGrid title="Translate 240 product pages" tasks={tasks} workers={16} now={now} onRetry={async (ids) => { await new Promise((r) => setTimeout(r, 900)); setRetried(new Set([...retried, ...ids])); }} />
      </div>
      <div style={{ width: 696, maxWidth: "100%" }}><FanOutGrid title="Translate the whole shop" tasks={many} workers={200} now={now} /></div>
      <div style={box}><FanOutGrid title="Translate the winter pages" tasks={ended} workers={16} onRetry={() => Promise.reject(new Error("No worker is free. Try again in a minute."))} /></div>
      <div style={{ ...box, display: "grid", gap: 16 }}>
        <FanOutGrid title="One page, just started" tasks={[{ id: "1", label: "Rain jacket, German", status: "running", start: 0 }]} now={2_000} />
        <FanOutGrid title="Translate the summer pages" tasks={[]} />
        <FanOutGrid title="Translate the returns policy" tasks={[]} loading />
      </div>
    </Row>
  );
}
