import { useEffect, useState } from "react";
import { AgentHealthCard, type HealthAgent, type HealthSlot } from "@/components/ui/agent-health-card";
import { Row } from "../kit";
import { agents } from "../sample-run";

const HALF = 1_800_000;
const START = new Date(2026, 2, 4, 1, 0).getTime();
/** Made up, but the same on every visit */
const noise = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
const line = (who: number, n: number, trouble: Record<number, [failed: number, note: string]> = {}, idle: number[] = []): HealthSlot[] =>
  Array.from({ length: n }, (_, i) => ({
    time: START + i * HALF,
    runs: idle.includes(i) ? 0 : 6 + Math.round(noise(i + who * 50) * 14),
    failed: trouble[i]?.[0] ?? 0,
    ms: 700 + who * 420 + Math.round(noise(i * 3 + who) * 600),
    note: trouble[i]?.[1],
  }));
const outage: Record<number, [number, string]> = { 11: [3, "Search timed out"], 12: [5, "Search timed out"], 13: [1, "Search timed out"] };
const team = (n: number): HealthAgent[] => [
  { ...agents[1], slots: line(1, n, { ...outage, 38: [2, "Repository not found"], 39: [6, "Repository not found"], 40: [7, "Repository not found"] }) },
  { ...agents[2], slots: line(2, n, { 12: [2, "Search timed out"], 24: [1, "Edit rejected"] }) },
  { ...agents[3], slots: line(3, n, { 37: [1, "Out of memory"], 38: [1, "Out of memory"] }) },
  { ...agents[4], slots: line(4, n, {}, [0, 1, 2, 3, 4, 5, 6, 7, 19, 20, 21]) },
];
const calm = agents.map((a, i) => ({ ...a, slots: line(i + 6, 40, i === 2 ? { 12: [4, "Search timed out"], 13: [2, "Search timed out"] } : {}, [3, 4]) }));

export default function Demo({ still }: { still?: boolean }) {
  const [n, setN] = useState(40);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setN((x) => (x >= 46 ? 40 : x + 1)), 4000);
    return () => clearInterval(id);
  }, [still]);
  const box = { width: 340, maxWidth: "100%" };
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={box}><AgentHealthCard agents={team(n)} defaultOpen /></div>
      <div style={{ ...box, display: "grid", gap: 16 }}>
        <AgentHealthCard agents={team(40)} />
        <AgentHealthCard agents={calm} />
        <AgentHealthCard agents={[{ id: "new", name: "Archivist", slots: line(2, 5) }]} />
      </div>
      <div style={box}><AgentHealthCard defaultOpen agents={Array.from({ length: 24 }, (_, i) => ({ id: `t${i}`, name: i === 1 ? "Customer refunds across every European country" : `Translator ${i + 1}`, slots: line(i, 40, i === 17 ? { 38: [6, "Glossary missing"], 39: [6, "Glossary missing"] } : {}) }))} /></div>
      <div style={{ ...box, display: "grid", gap: 16 }}>
        <AgentHealthCard agents={[]} />
        <AgentHealthCard agents={[]} loading />
        <AgentHealthCard agents={failed ? [] : calm} error={failed ? "The numbers couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Row>
  );
}
