import { CaseModel, type CaseFile, type CaseState } from "@/components/ui/case-model";
import { Label, Stack } from "../kit";

const WATER: CaseFile = {
  id: "4821", name: "Claim 4821", detail: "Water damage in a kitchen",
  stages: [{ id: "in", label: "Intake" }, { id: "check", label: "Assessment" }, { id: "pay", label: "Settlement" }],
  items: [{ id: "form", label: "Claim form" }, { id: "photos", label: "Photos" }, { id: "offer", label: "Repair offer" }],
  tasks: [
    { id: "read", stage: "in", label: "Read the claim", kind: "agent", by: "Intake", agentId: "scout", color: "var(--ds-agent-2)", entry: ["form"] },
    { id: "policy", stage: "in", label: "Look up policy", kind: "tool", by: "Policy system", entry: ["read"] },
    { id: "damage", stage: "check", label: "Assess damage", kind: "agent", by: "Assessor", agentId: "tester", color: "var(--ds-agent-5)", entry: ["read", "photos"], detail: "Compares the photos with the repair offers of the last two years" },
    { id: "visit", stage: "check", label: "Visit on site", kind: "person", by: "Ada Lind", optional: true, verb: "Mark done", entry: ["damage"], detail: "When the photos don't show where the water came from" },
    { id: "fraud", stage: "check", label: "Compare claims", kind: "agent", by: "Risk", agentId: "lead", color: "var(--ds-agent-1)", entry: ["policy"] },
    { id: "sum", stage: "pay", label: "Work out the sum", kind: "agent", by: "Intake", agentId: "scout", color: "var(--ds-agent-2)", entry: ["policy", "assessed", "offer"] },
    { id: "ok", stage: "pay", label: "Approve payout", kind: "person", by: "Ada Lind", entry: ["sum"], detail: "Everything over $1,000" },
  ],
  milestones: [{ id: "assessed", stage: "check", label: "Damage is clear", entry: ["damage", "fraud"] }, { id: "paid", stage: "pay", label: "Settled", entry: ["ok"] }],
};
const CAR: CaseFile = {
  id: "4836", name: "Claim 4836", detail: "Hail on a car", stages: [{ id: "in", label: "Intake" }, { id: "pay", label: "Settlement" }], items: [{ id: "form", label: "Claim form" }],
  tasks: [
    { id: "read", stage: "in", label: "Read the claim", kind: "agent", by: "Intake", agentId: "scout", color: "var(--ds-agent-2)", entry: ["form"] },
    { id: "ok", stage: "pay", label: "Approve payout", kind: "person", by: "Ada Lind", entry: ["read"] },
  ],
};
const MID: CaseState = { items: ["form", "photos"], done: ["read", "policy"] };
const END: CaseState = { items: ["form", "photos", "offer"], done: ["read", "policy", "damage", "fraud", "sum"] };

const LONG: CaseFile = {
  id: "kyc", name: "Rückversicherungsnachweis für Bestandskunden",
  stages: [{ id: "a", label: "Unterlagen" }, { id: "b", label: "Identitätsprüfung und Kontenabgleich" }, { id: "c", label: "Entscheidung" }, { id: "d", label: "Abschluss" }],
  items: [{ id: "x", label: "Handelsregisterauszug_2026-11-30_beglaubigt.pdf" }],
  tasks: [
    ...Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, stage: "a", label: `Prüfe Anlage ${i + 1}`, kind: "agent" as const, by: "Vorprüfung", entry: i ? [`a${i - 1}`] : ["x"] })),
    { id: "b1", stage: "b", label: "Zahlungseingangsbestätigungen abgleichen", kind: "agent", by: "Kontenabgleich und Meldewesen", entry: ["a0"] },
    { id: "b2", stage: "b", label: "Zweite Meinung", kind: "person", by: "Theodora Papadopoulou-Richardson", optional: true },
    { id: "c1", stage: "c", label: "Entscheiden", kind: "person", by: "Ada Lind", entry: ["b1", "b2", "a1"] },
    { id: "d1", stage: "d", label: "Akte schließen", kind: "tool", by: "Archiv", entry: ["c1", "a0"] },
  ],
  milestones: [{ id: "m", stage: "d", label: "Abgeschlossen", entry: ["d1"] }],
};
const ONE: CaseFile = { id: "one", name: "Claim 4840", stages: [{ id: "in", label: "Intake" }], tasks: [
  { id: "read", stage: "in", label: "Read the claim", kind: "agent", by: "Intake", agentId: "scout" },
  { id: "second", stage: "in", label: "Second opinion", kind: "person", by: "Ada Lind", optional: true, verb: "Mark done" },
  { id: "close", stage: "in", label: "Write to the customer", kind: "agent", by: "Letters", agentId: "writer", entry: ["read", "second"] },
] };

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
let tries = 0;

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={36} width={820}>
      <CaseModel cases={[WATER]} defaultStates={{ 4821: still ? MID : {} }} autoPlay={!still} />
      <Stack gap={8}><Label>Several cases, one waits for a person. Approving fails the first time</Label>
        <CaseModel title="Open claims" cases={[WATER, CAR]} defaultStates={{ 4821: END, 4836: { items: ["form"] } }}
          onApprove={async () => { await wait(700); if (tries++ === 0) throw new Error("The payment system didn't answer. Nothing was paid."); }} />
      </Stack>
      <Stack gap={8}><Label>Closed, and the visit wasn't needed</Label><CaseModel cases={[WATER]} defaultStates={{ 4821: { ...END, done: [...END.done!, "ok"] } }} /></Stack>
      <Stack gap={8}><Label>Four stages, long names, one failed</Label><CaseModel cases={[LONG]} limit={3} defaultStates={{ kyc: { items: ["x"], done: ["a0", "a1"], failed: { b1: "The register closed the connection after 40 of 212 entries" } } }} /></Stack>
      <Stack gap={8}><Label>Nobody can go on until somebody plans the optional task</Label><CaseModel cases={[ONE]} defaultStates={{ one: { done: ["read"] } }} /></Stack>
      <Stack gap={8}><Label>One task</Label><CaseModel cases={[{ ...ONE, tasks: ONE.tasks.slice(0, 1) }]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><CaseModel title="Open claims" cases={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><CaseModel title="Open claims" cases={[]} /></Stack>
    </Stack>
  );
}
