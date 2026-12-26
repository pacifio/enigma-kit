import { useState } from "react";
import { AgentMonitor, type AgentMonitorProps } from "@/components/ui/agent-monitor";
import type { RunStatus } from "@/kernel";
import { sampleRun, useSampleRun } from "../sample-run";
import { Label } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const COMMAND = "gh pr merge 482 --squash --delete-branch --subject \"Round the coupon once\"";
const nothing = () => {};
const controls = { onPause: nothing, onResume: nothing, onStop: nothing, onRetry: nothing, onOpenLog: nothing };

/** The sample run as it stood at `at`, in a state it could have ended in */
function stand(at: number, status?: RunStatus): Pick<AgentMonitorProps, "run" | "now"> {
  const run = sampleRun(at);
  const ended = status === "failed" || status === "stopped";
  return { now: at, run: { ...run, status: status ?? run.status, endedAt: ended ? at : run.endedAt, spans: ended ? run.spans.filter((s) => s.end) : run.spans } };
}
const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, alignContent: "start" }}><Label>{label}</Label>{children}</div>;

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 72_000, play: !still, speed: 2 });
  const [said, setSaid] = useState("Waiting");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20, width: "min(100%, 760px)" }}>
      <Cell label="Running"><AgentMonitor run={run} now={now} command={COMMAND} onAllow={nothing} onDecline={nothing} {...controls} /></Cell>
      <Cell label={said}><AgentMonitor {...stand(88_000)} command={COMMAND} onAllow={async () => { await wait(700); setSaid("Allowed"); }} onDecline={async () => { await wait(700); throw new Error("The connection broke. Your answer didn't arrive."); }} /></Cell>
      <Cell label="Paused"><AgentMonitor {...stand(66_000, "paused")} pausedSince={66_000} {...controls} /></Cell>
      <Cell label="Failed"><AgentMonitor {...stand(55_400, "failed")} {...controls} /></Cell>
      <Cell label="Finished"><AgentMonitor {...stand(99_000)} outcome="The fix is merged into main" {...controls} /></Cell>
      <Cell label="Loading"><AgentMonitor {...stand(0)} loading /></Cell>
    </div>
  );
}
