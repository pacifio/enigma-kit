import { PetriNet, type Net, type NetState } from "@/components/ui/petri-net";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const agent = (id: string) => agents.find((a) => a.id === id)!;
const ADA = { name: "Ada Lind" };

const RELEASE: Net = {
  places: [
    { id: "cause", label: "Cause found", tokens: 1 }, { id: "cart", label: "Cart tests due" }, { id: "load", label: "Load test due" }, { id: "db", label: "Test database", tokens: 1 },
    { id: "cart-ok", label: "Cart is fine" }, { id: "load-ok", label: "Load is fine" }, { id: "changes", label: "Changes known" }, { id: "note", label: "Note ready" }, { id: "out", label: "Released", end: true },
  ],
  steps: [
    { id: "fix", label: "Write the fix", inputs: ["cause"], outputs: ["cart", "load", "changes"], agent: agent("coder") },
    { id: "cart", label: "Run cart tests", inputs: ["cart", "db"], outputs: ["db", "cart-ok"], agent: agent("tester"), detail: "Needs the test database for itself" },
    { id: "load", label: "Run load test", inputs: ["load", "db"], outputs: ["db", "load-ok"], agent: agent("scout"), detail: "Needs the test database for itself" },
    { id: "write", label: "Write the note", inputs: ["changes"], outputs: ["note"], agent: agent("writer") },
    { id: "go", label: "Release it", inputs: ["cart-ok", "load-ok", "note"], outputs: ["out"], person: ADA, detail: "Goes to all shops at once" },
  ],
};
const tokens = (net: Net, now: Record<string, number>) => ({ ...Object.fromEntries(net.places.map((p) => [p.id, 0])), ...now });
const TESTING: NetState = { tokens: tokens(RELEASE, { load: 1 }), working: ["cart", "write"], done: { fix: 1 } };
const ASKS: NetState = { tokens: tokens(RELEASE, { "cart-ok": 1, "load-ok": 1, note: 1, db: 1 }), working: [], done: { fix: 1, cart: 1, load: 1, write: 1 } };

const LOCKS: Net = {
  places: [
    { id: "repo", label: "Repo lock", tokens: 1 }, { id: "db", label: "Database lock", tokens: 1 }, { id: "a", label: "Coder has the repo" }, { id: "b", label: "Tester has the database" },
    { id: "moved", label: "Migrated", end: true }, { id: "tested", label: "Tested", end: true },
  ],
  steps: [
    { id: "take-repo", label: "Open the repo", inputs: ["repo"], outputs: ["a"], agent: agent("coder") },
    { id: "take-db", label: "Reserve a database", inputs: ["db"], outputs: ["b"], agent: agent("tester") },
    { id: "migrate", label: "Migrate", inputs: ["a", "db"], outputs: ["moved", "repo", "db"], agent: agent("coder") },
    { id: "test", label: "Test the schema", inputs: ["b", "repo"], outputs: ["tested", "repo", "db"], agent: agent("tester") },
  ],
};
const JAMMED: NetState = { tokens: tokens(LOCKS, { a: 1, b: 1 }), working: [], done: { "take-repo": 1, "take-db": 1 } };

const LONG: Net = {
  places: [{ id: "in", label: "Rechnungseingangsprüfung abgeschlossen", tokens: 12 }, { id: "ok", label: "Freigegeben" }, { id: "out", label: "Bezahlt", tokens: 3, end: true }],
  steps: [
    { id: "check", label: "Zahlungseingangsbestätigungen mit offenen Rechnungen abgleichen", inputs: ["in"], outputs: ["ok"], agent: { ...agent("scout"), name: "Buchhaltungsassistent" } },
    { id: "pay", label: "Pay", inputs: ["ok"], outputs: ["out"], person: { name: "Theodora Papadopoulou-Richardson" } },
  ],
};
const MANY: Net = {
  places: Array.from({ length: 31 }, (_, i) => ({ id: `p${i}`, label: i === 30 ? "All regions in" : `Region ${i + 1} ready`, tokens: i < 1 ? 1 : 0, end: i === 30 })),
  steps: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, label: `Import region ${i + 1}`, inputs: [`p${i}`], outputs: [`p${i + 1}`], agent: agents[i % 5] })),
};

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={36} width={760}>
      <PetriNet title="Fix the checkout total" {...RELEASE} defaultState={still ? TESTING : undefined} autoPlay={!still} />
      <Stack gap={8}><Label>Waits for a person. Approving fails the first time</Label><Asks /></Stack>
      <Stack gap={8}><Label>Deadlock: each has what the other needs</Label><PetriNet title="Change the schema" {...LOCKS} defaultState={JAMMED} /></Stack>
      <Stack gap={8}><Label>One failed, long names, many tokens</Label><PetriNet title="Rechnungen" {...LONG} defaultState={{ tokens: { in: 12, ok: 0, out: 3 }, working: [], done: { check: 3, pay: 3 }, failed: { check: "The bank closed the connection after 40 of 212 lines" } }} /></Stack>
      <Stack gap={8}><Label>Too many for a diagram</Label><PetriNet title="Nightly import" {...MANY} limit={3} defaultState={{ tokens: tokens(MANY, {}), working: ["s7"], done: Object.fromEntries(MANY.steps.slice(0, 7).map((s) => [s.id, 1])) }} /></Stack>
      <Stack gap={8}><Label>Loading</Label><PetriNet title="Fix the checkout total" places={[]} steps={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><PetriNet title="Fix the checkout total" places={[]} steps={[]} /></Stack>
    </Stack>
  );
}

let tries = 0;
const Asks = () => (
  <PetriNet
    title="Fix the checkout total" {...RELEASE} defaultState={ASKS}
    onApprove={async () => { await wait(700); if (tries++ === 0) throw new Error("The release server didn't answer. Nothing was sent."); }}
  />
);
