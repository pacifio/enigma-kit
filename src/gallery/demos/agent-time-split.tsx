import { useState } from "react";
import { AgentTimeSplit, splitTime } from "@/components/ui/agent-time-split";
import { Row, Text } from "../kit";
import { useSampleRun } from "../sample-run";

const H = 3_600_000;
const week = [
  { id: "work", label: "Working", ms: 14.2 * H },
  { id: "tools", label: "Tool calls", ms: 9.6 * H },
  { id: "wait", label: "Waiting on you", ms: 11.9 * H },
  { id: "idle", label: "Idle", ms: 3.1 * H },
];

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 88_000, play: !still });
  const [failed, setFailed] = useState(true);
  const [opened, setOpened] = useState(0);
  const box = { width: 340, maxWidth: "100%" };
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={box}>
        <AgentTimeSplit title="Coder" totalLabel="this week" slices={week} onOpen={() => setOpened((n) => n + 1)} />
        {opened > 0 && <Text muted>Opened {opened}×</Text>}
      </div>
      <div style={box}><AgentTimeSplit title="Fix the checkout total" totalLabel="so far" live={run.status !== "done"} slices={splitTime(run.spans, Math.max(1, now))} /></div>
      <div style={box}><AgentTimeSplit title="A long night, one short question" totalLabel="since yesterday" slices={[{ id: "work", label: "Working", ms: 7.4 * H }, { id: "wait", label: "Waiting on you", ms: 40_000 }]} /></div>
      <div style={box}><AgentTimeSplit title="By kind of step" slices={["Read files", "Search", "Write code", "Look up every customer that was charged twice", "Run tests", "Plan", "Review", "Translate", "Send"].map((label, i) => ({ id: label, label, ms: (H * 2) / (i + 1) }))} /></div>
      <div style={box}><AgentTimeSplit title="Archivist" slices={[]} /></div>
      <div style={box}><AgentTimeSplit title="Writer" slices={[]} loading /></div>
      <div style={box}><AgentTimeSplit title="Tester" slices={failed ? [] : week} error={failed ? "The times couldn't be loaded." : undefined} onRetry={() => setFailed(false)} /></div>
    </Row>
  );
}
