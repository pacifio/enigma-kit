import { useEffect, useState } from "react";
import { LatencyRange, type LatencyPoint } from "@/components/ui/latency-range";
import { Button } from "@/components/ui/button-clean";
import { Stack, Text } from "../kit";

const slow = [1700, 1500, 1480, 1620, 1550, 1400, 1900, 2150, 2420, 2380, 2940, 3310, 2760, 2450, 2300, 2220, 2360, 2080, 1960, 1880, 1820, 1700, 1760, 1640];
/** Hour `h` since the start of Monday. Nothing runs from 3 to 5, and the night is quiet */
const hour = (h: number): LatencyPoint => {
  const o = h % 24;
  const p95 = slow[o];
  return o === 3 || o === 4 ? { id: `h${h}`, label: `${String(o).padStart(2, "0")}:00`, p50: null, p95: null, requests: 0 } : { id: `h${h}`, label: `${String(o).padStart(2, "0")}:00`, p50: Math.round(p95 * 0.38), p95, requests: o < 6 ? 6 + o : 90 + ((h * 37) % 160) };
};
const day = (last: number) => Array.from({ length: 24 }, (_, i) => hour(last - 23 + i));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [last, setLast] = useState(39);
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("An hour passes every few seconds. Arrow keys walk through them.");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setLast((n) => n + 1), 3000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <LatencyRange
        title="Support agent, response time" points={day(last)} target={2500} defaultIndex={still ? 19 : null}
        action={<Button size="sm" variant="secondary" onClick={() => setSaid("Opened the requests.")}>All requests</Button>}
      />
      <Text muted>{said}</Text>
      <div style={half}>
        <LatencyRange title="Scout, two weeks, and one hour when the search tool hung" points={Array.from({ length: 336 }, (_, i) => (i === 312 ? { ...hour(i), p95: 24_800 } : hour(i)))} target={2500} />
        <LatencyRange title="Writer" points={[{ label: "09:00", p50: 640, p95: 1300, requests: 9 }]} target={2000} />
        <LatencyRange title="Archivist" points={[]} target={2500} />
        <LatencyRange title="Tester" points={[]} target={2500} loading />
        <LatencyRange title="Coder" points={failed ? [] : day(16)} target={2500} error={failed ? "The times couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
