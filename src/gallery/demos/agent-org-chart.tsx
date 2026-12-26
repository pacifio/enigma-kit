import { useEffect, useState } from "react";
import { AgentOrgChart, type OrgEscalation, type OrgMember } from "@/components/ui/agent-org-chart";
import { Label, Stack } from "../kit";

const TEAM: OrgMember[] = [
  { id: "lena", kind: "person", name: "Lena Hoffmann", role: "Head of operations" },
  { id: "noah", kind: "person", name: "Noah Bennett", role: "Support lead", parentId: "lena" },
  { id: "mira", kind: "person", name: "Mira Costa", role: "Shop engineering", parentId: "lena" },
  { id: "ada", kind: "person", name: "Ada Lind", role: "Finance", parentId: "lena" },
  { id: "triage", kind: "agent", name: "Triage", model: "Small", status: "running", task: "Sorting 14 new tickets", role: "Sorts what comes in", parentId: "noah", tools: ["Tickets", "Chat"] },
  { id: "refunds", kind: "agent", name: "Refunds", model: "Large", role: "Pays money back", parentId: "noah", tools: ["Payments", "Orders"] },
  { id: "lead", kind: "agent", name: "Lead", model: "Large", status: "running", task: "Fixing the checkout total", parentId: "mira" },
  { id: "tester", kind: "agent", name: "Tester", model: "Small", status: "running", task: "Running the cart suite", parentId: "lead" },
  { id: "deploys", kind: "agent", name: "Deploys", model: "Small", status: "failed", task: "The test server doesn't answer", parentId: "mira" },
  { id: "invoices", kind: "agent", name: "Invoices", model: "Small", role: "Matches payments", parentId: "ada" },
];
const STORY: OrgEscalation[] = [
  { id: "e1", from: "refunds", title: "Refund $240 for order 1093?", detail: "The limit without a person is $50" },
  { id: "e2", from: "tester", title: "Reset the test database?", detail: "Ada's test orders would be gone" },
  { id: "e3", from: "refunds", title: "Refund $88 for order 1107?" },
];
const LOOSE: OrgMember[] = [
  ...TEAM.filter((m) => ["lena", "noah", "refunds"].includes(m.id)),
  { id: "scraper", kind: "agent", name: "Price watcher", model: "Small", status: "running", task: "Reading 41 shops", parentId: "someone-who-left" },
  { id: "digest", kind: "agent", name: "Weekly digest", model: "Small", role: "Writes on Mondays" },
];
const BIG: OrgMember[] = [
  { id: "top", kind: "person", name: "Theodora Papadopoulou-Richardson", role: "Leitung Kundenservice und Vertragsangelegenheiten" },
  ...["North", "South"].flatMap((area, a): OrgMember[] => [
    { id: area, kind: "person", name: `${a ? "Kim" : "Jonas"} ${a ? "Okafor" : "Weber"}`, role: `Region ${area}`, parentId: "top" },
    ...Array.from({ length: 3 }, (_, i): OrgMember[] => [
      { id: `${area}${i}`, kind: "person", name: ["Ines Duarte", "Olu Bright", "Sam Reyes"][i], role: `Team ${a * 3 + i + 1}`, parentId: area },
      ...Array.from({ length: i ? 2 : 11 }, (_, j): OrgMember => ({ id: `${area}${i}-${j}`, kind: "agent", name: j === 1 ? "Wettbewerbsbeobachtung" : `Desk ${j + 1}`, model: "Small", role: "Answers customers", status: j % 4 ? undefined : "running", parentId: `${area}${i}` })),
    ]).flat(),
  ]),
];
const wait = () => new Promise((done) => setTimeout(done, 700));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(1);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => n + 1), 6_000);
    return () => clearInterval(id);
  }, [still]);
  const asks = Array.from({ length: Math.min(step, 12) }, (_, i) => ({ ...STORY[i % 3], id: `e${i}` })).slice(-3);
  return (
    <Stack gap={36} width={760}>
      <AgentOrgChart title="Operations" members={TEAM} escalations={asks} onAnswer={wait} />
      <Stack gap={8}><Label>Two agents nobody owns, and an answer that fails</Label><AgentOrgChart title="Support" members={LOOSE} escalations={[{ id: "x", from: "refunds", title: "Refund $240?" }, { id: "y", from: "digest", title: "Send it to 3,812 people?" }]} onAnswer={() => Promise.reject(new Error("The payment service doesn't answer. The request is still open."))} /></Stack>
      <Stack gap={8}><Label>Too many: a branch folds, long columns are cut</Label><AgentOrgChart title="Customer service" members={BIG} escalations={[{ id: "z", from: "South0-9", title: "Close 31 duplicate tickets?" }]} onAnswer={wait} limit={4} /></Stack>
      <Stack gap={8}><Label>One person</Label><AgentOrgChart title="Start" members={[TEAM[0]]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentOrgChart title="Operations" members={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentOrgChart title="Operations" members={[]} /></Stack>
    </Stack>
  );
}
