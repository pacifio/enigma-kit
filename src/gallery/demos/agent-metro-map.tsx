import { useEffect, useState } from "react";
import { AgentMetroMap, type MetroLine, type MetroStation } from "@/components/ui/agent-metro-map";
import { Label, Stack } from "../kit";

const STATIONS: MetroStation[] = [
  { id: "brief", label: "Brief", col: 0, row: 1, detail: "What the release has to contain", duration: 42_000 },
  { id: "split", label: "Split work", col: 1, row: 1, duration: 18_000 },
  { id: "code", label: "Write fix", col: 2, row: 0, detail: "The export keeps its time zone", duration: 312_000 },
  { id: "tests", label: "Tests", col: 3, row: 0, detail: "Unit tests and the export end to end" },
  { id: "notes", label: "Draft notes", col: 2, row: 2 },
  { id: "review", label: "Review", col: 4, row: 1, detail: "Code and notes are read together" },
  { id: "prod", label: "Production", col: 5, row: 1, detail: "Goes out to every customer" },
];
const line = (id: string, name: string, stations: string[], at?: string, status?: MetroLine["status"]): MetroLine => ({ id, name, stations, at, status });
const START = [line("planner", "Planner", ["brief", "split", "review", "prod"], "split"), line("coder", "Coder", ["split", "code", "tests", "review"], "code"), line("writer", "Writer", ["split", "notes", "review"], "split")];
// How the run goes on, in the gallery
const LATER: Record<string, string>[] = [{ writer: "notes" }, { coder: "tests" }, { planner: "review", coder: "review" }, { writer: "review" }, { planner: "prod" }];

const HALF = STATIONS.map((s): MetroStation => (s.id === "prod" ? { ...s, status: "waiting" } : s));

// Four lines share a stretch, a station stands in the way, long names
const BIG: MetroStation[] = [
  { id: "a", label: "Intake", col: 0, row: 0 }, { id: "b", label: "Sort", col: 1, row: 1 }, { id: "c", label: "Check identity", col: 2, row: 1 },
  { id: "d", label: "Zahlungsverkehrsüberwachung und Kontenabgleich", col: 3, row: 1, status: "failed", detail: "The bank didn't answer three times" }, { id: "e", label: "Mail in", col: 0, row: 2 },
  { id: "f", label: "Limits", col: 4, row: 0 }, { id: "g", label: "Fraud rules", col: 4, row: 1 }, { id: "h", label: "Letter", col: 4, row: 2 }, { id: "i", label: "Decision", col: 5, row: 1 }, { id: "j", label: "Archive", col: 6, row: 2 }, { id: "k", label: "Payout", col: 6, row: 0 },
];
const BIG_LINES = [
  line("intake", "Intake", ["a", "b", "c", "d", "f", "k"], "d", "running"), line("risk", "Risk", ["b", "c", "d", "g", "i", "k"], "d", "running"),
  line("mail", "Letters and customer correspondence", ["e", "b", "c", "d", "h", "j"], "c", "running"), line("audit", "Audit", ["b", "c", "d", "g", "i", "j"]),
];
const AREA = Array.from({ length: 14 }, (_, i): MetroStation => ({ id: `${i}`, label: `Region ${i + 1}`, col: i, row: i % 3 === 1 ? 1 : 0 }));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setStep((n) => (n + 1) % (LATER.length + 2)), 2200);
    return () => clearInterval(timer);
  }, [still]);
  const moves = Object.assign({}, ...LATER.slice(0, step)) as Record<string, string>;
  const lines = START.map((l): MetroLine => ({ ...l, at: moves[l.id] ?? l.at, status: l.id !== "planner" && moves[l.id] === "review" && step > 3 ? "done" : "running" }));
  const [half, setHalf] = useState(HALF);
  return (
    <Stack gap={40} width={760}>
      <AgentMetroMap title="Export fix" stations={STATIONS} lines={lines} />
      <Stack gap={8}><Label>Waits for a person. Rejecting fails</Label>
        <AgentMetroMap title="Ready to ship" stations={half} lines={[line("planner", "Planner", START[0].stations, "prod"), { ...START[1], status: "done" }, { ...START[2], status: "done" }]}
          onApprove={async () => { await new Promise((done) => setTimeout(done, 700)); setHalf(STATIONS); }} onReject={() => Promise.reject(new Error("Only the release lead can reject this."))} />
      </Stack>
      <Stack gap={8}><Label>Four lines on one stretch, a failure, one not started, long names</Label><AgentMetroMap title="Claims" stations={BIG} lines={BIG_LINES} /></Stack>
      <Stack gap={8}><Label>One line</Label><AgentMetroMap title="Summary" stations={STATIONS.slice(0, 2)} lines={[line("solo", "Reader", ["brief", "split"], "brief")]} /></Stack>
      <Stack gap={8}><Label>Far too wide, it scrolls</Label><AgentMetroMap title="Nightly import" stations={AREA} lines={[line("north", "North", AREA.map((s) => s.id), "3"), line("south", "South", AREA.filter((s) => s.row === 0).map((s) => s.id), "6")]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentMetroMap stations={[]} lines={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentMetroMap stations={[]} lines={[]} /></Stack>
    </Stack>
  );
}
