import { useState } from "react";
import { HandoffRequest, type HandoffPerson } from "@/components/ui/handoff-request";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const me: HandoffPerson = { id: "you", name: "Jo Adler" };
const mara: HandoffPerson = { id: "mara", name: "Mara Lind" };
const tried = [
  { id: "triage", name: "Triage", color: "var(--ds-agent-2)", tried: "sorted it as a billing question" },
  { id: "billing", name: "Billing agent", color: "var(--ds-agent-5)", tried: "found the second charge, but the refund is above its $50 limit" },
];

export default function Demo({ still }: { still?: boolean }) {
  const [start] = useState(() => Date.now());
  const now = still ? start : undefined;
  return (
    <Stack width={460}>
      <HandoffRequest customer="Tyler Brooks" ticket={2846} topic="Charged twice for order 4821" channel="Live chat" waitingSince={start - 132_000} target={300_000} agents={tried} me={me} now={now} onTakeOver={() => wait(900)} onHandBack={() => wait(700)} />
      <HandoffRequest customer="Ana Pires" topic="The parcel never arrived" channel="Email" waitingSince={start - 372_000} target={300_000} agents={[{ id: "shipping", name: "Shipping agent", color: "var(--ds-agent-4)", tried: "found no scan from the carrier since Monday" }]} me={me} now={now} onTakeOver={async () => { await wait(700); return { takenBy: mara }; }} />
      <Label>You have it</Label>
      <HandoffRequest customer="Kenji Sato" topic="Wants an invoice with a new address" channel="Live chat" waitingSince={start - 400_000} defaultState={{ status: "taken", by: me, at: start - 64_000 }} agents={[{ id: "documents", name: "Documents agent", color: "var(--ds-agent-3)", tried: "may not change an invoice that was sent" }]} me={me} now={now} onHandBack={async () => { await wait(700); throw new Error("The agents can't be reached right now. You still have the conversation."); }} />
      <Label>Somebody else has it, and handed back</Label>
      <HandoffRequest customer="Lena Vogt" waitingSince={start} defaultState={{ status: "taken", by: mara, at: start - 120_000 }} agents={tried} me={me} now={now} />
      <HandoffRequest customer="Omar Haddad" waitingSince={start} defaultState={{ status: "returned", by: me, at: start - 10_000, note: "Refund is approved. Please send the confirmation." }} agents={tried} me={me} now={now} />
      <Label>Loading, and far too much of everything</Label>
      <HandoffRequest loading customer="" waitingSince={start} agents={[]} me={me} />
      <HandoffRequest customer="Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft Nord" ticket="2026-000184" topic="Every invoice since March has the old company name on it, and accounting needs all of them again before the audit on Thursday" channel="Phone" waitingSince={start - 9_000_000} target={3_600_000} agents={["Triage", "Billing agent", "Documents agent", "Records agent", "Policy agent"].map((name, i) => ({ id: name, name, color: `var(--ds-agent-${i + 1})`, tried: i ? "stopped at a missing permission" : undefined }))} me={me} now={now} onTakeOver={() => {}} onHandBack={() => {}} />
    </Stack>
  );
}
