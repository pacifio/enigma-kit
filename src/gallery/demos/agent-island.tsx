import { useEffect, useState } from "react";
import { AgentIsland, type IslandStep } from "@/components/ui/agent-island";
import { Label, Stack } from "../kit";

const scout = { id: "scout", name: "Scout", color: "var(--ds-agent-2)" };
const coder = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
const WORK: [string, string?][] = [
  ["Searching for “session expired”", "7 hits"],
  ["Reading session.ts", "212 lines"],
  ["Reading the test for it"],
  ["Changing two lines", "+2 −2"],
  ["Running the tests", "48 of 48"],
  ["Writing a note about the change"],
];
const step = (i: number): IslandStep => ({ id: `s${i}`, label: WORK[i % WORK.length][0], detail: WORK[i % WORK.length][1] });
const upTo = (n: number) => Array.from({ length: n }, (_, i) => step(i));
const FILES = ["total.ts", "cart.ts", "a.ts", "rounding.test.ts", "coupons.ts", "index.ts"];

/** A run on its own clock, `every` ms for each step. Pause and Stop hold it, Resume lets it go on */
function useRun(every: number, from: number, still?: boolean) {
  const [status, setStatus] = useState<"running" | "paused" | "stopped">("running");
  const [t, setT] = useState(from);
  useEffect(() => {
    if (still || status !== "running") return;
    const id = setInterval(() => setT((n) => n + 100), 100);
    return () => clearInterval(id);
  }, [still, status]);
  return { status, n: Math.floor(t / every) + 1, elapsed: t, onPause: () => setStatus("paused"), onResume: () => setStatus("running"), onStop: () => setStatus("stopped") };
}

const Place = ({ label, open, children }: { label: string; open?: boolean; children: React.ReactNode }) => (
  <Stack gap={10} style={{ gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", minHeight: open ? 224 : undefined }}>
    <Label>{label}</Label>
    {children}
  </Stack>
);

export default function Demo({ still }: { still?: boolean }) {
  const { n, ...slow } = useRun(2600, 42_000, still);
  const { n: m, ...fast } = useRun(100, 4_000, still);
  const p = useRun(2600, 12_000, true);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", alignItems: "start", gap: 28, width: 740, maxWidth: "100%" }}>
      <Place label="A step every few seconds"><AgentIsland agent={scout} steps={upTo(n)} progress={Math.min(1, (n - 15) / 12)} {...slow} /></Place>
      <Place label="Ten steps a second"><AgentIsland agent={coder} steps={Array.from({ length: m }, (_, i) => ({ id: `f${i}`, label: `Reading ${FILES[i % FILES.length]}`, detail: `${i + 1}` }))} {...fast} /></Place>
      <Place label="Open" open><AgentIsland agent={scout} steps={upTo(5)} elapsed={72_000} progress={0.7} defaultOpen {...{ onPause: p.onPause, onResume: p.onResume, onStop: p.onStop, status: p.status }} /></Place>
      <Place label="Open and paused, with a long step" open><AgentIsland agent={{ id: "tester", name: "Rechtsschutzversicherungsspezialist" }} steps={[step(0), { id: "x", label: "Reading every contract with the Rechtsschutzversicherung since 2019", detail: "312 contracts in 14 folders" }]} status="paused" elapsed={3_720_000} defaultOpen onResume={() => {}} onStop={() => {}} /></Place>
      <Place label="Done and failed, idle and starting">
        <AgentIsland agent={scout} steps={upTo(6)} status="done" summary="Logout fixed, tests pass" elapsed={128_000} />
        <AgentIsland agent={coder} steps={upTo(2)} status="failed" summary="No access to the repository" elapsed={6_000} />
        <AgentIsland agent={scout} steps={[]} status="idle" />
        <AgentIsland agent={scout} steps={[]} status="queued" />
      </Place>
      <Place label="Nothing done yet" open><AgentIsland agent={coder} steps={[]} status="queued" defaultOpen onStop={() => {}} /></Place>
    </div>
  );
}
