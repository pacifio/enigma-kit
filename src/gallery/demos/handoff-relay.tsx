import { useEffect, useState } from "react";
import { HandoffRelay, type RelayEvent } from "@/components/ui/handoff-relay";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const by = (id: string) => agents.find((a) => a.id === id)!;
const TEAM = [by("lead"), by("scout"), by("coder"), by("tester"), by("writer")];
const EVENTS: RelayEvent[] = [
  { at: 0, agentId: "lead", text: "read the ticket: a coupon costs a cent too much" },
  { at: 6200, agentId: "lead", to: "scout", text: "find where the cent comes from" },
  { at: 14_000, agentId: "scout", text: "found 11 matches in 4 files" },
  { at: 31_000, agentId: "scout", to: "coder", text: "total.ts rounds twice" },
  { at: 46_900, agentId: "coder", to: "tester", text: "changed total.ts, +6 −9" },
  { at: 55_300, agentId: "tester", to: "coder", text: "1 of 48 tests fails, expected 41.60" },
  { at: 60_200, agentId: "coder", to: "tester", text: "round once, at the end" },
  { at: 76_800, agentId: "tester", to: "writer", text: "all 48 tests pass" },
  { at: 91_400, agentId: "writer", text: "wrote the release note", end: "done" },
];
const FAILED: RelayEvent[] = [...EVENTS.slice(0, 5), { at: 55_300, agentId: "tester", text: "gave up: the test server can't be reached", end: "failed" }];
const MANY = Array.from({ length: 14 }, (_, i) => ({ id: `a${i}`, name: i === 2 ? "Kundenstammdatenabgleich für den Außendienst" : `Station ${i + 1}`, role: "Checks one part of the order" }));

/** A run that is going on right now. The gallery's pictures hold it at 40 seconds */
function Live({ still }: { still?: boolean }) {
  const [startedAt, setStartedAt] = useState<number>();
  useEffect(() => setStartedAt(Date.now() - 40_000), []);
  const going = EVENTS.slice(0, 4);
  return still || startedAt === undefined ? <HandoffRelay title="Fix the checkout total" agents={TEAM} events={going} time={40_000} /> : <HandoffRelay title="Fix the checkout total" agents={TEAM} events={going} startedAt={startedAt} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={640} gap={28}>
      <HandoffRelay title="Fix the checkout total" agents={TEAM} events={EVENTS} autoPlay={!still} defaultAt={still ? 58_000 : 0} />
      <Stack gap={8}><Label>Live, without controls</Label><Live still={still} /></Stack>
      <Stack gap={8}><Label>Failed on the way</Label><HandoffRelay title="Fix the checkout total" agents={TEAM} events={FAILED} /></Stack>
      <Stack gap={8}><Label>Far too many, and one with a long name</Label><HandoffRelay title="Bestellprüfung vor der Freigabe an das Zentrallager der Nordwind Handelsgesellschaft in Rostock" agents={MANY} defaultAt={4700} events={MANY.slice(1).map((a, i): RelayEvent => ({ at: i * 2000, agentId: `a${i}`, to: a.id, text: i === 2 ? "die Lieferanschrift stimmt nicht mit der Rechnungsanschrift überein, bitte vor dem Versand beim Kunden nachfragen" : "nothing wrong with it" }))} /></Stack>
      <Stack gap={8}><Label>One agent</Label><HandoffRelay title="Nightly summary" agents={[by("writer")]} events={[{ at: 0, agentId: "writer", text: "reads 214 orders" }, { at: 8000, agentId: "writer", text: "sent the summary", end: "done" }]} /></Stack>
      <Stack gap={8}><Label>On its way, and empty</Label><HandoffRelay agents={[]} events={[]} loading /><HandoffRelay agents={[]} events={[]} /></Stack>
    </Stack>
  );
}
