import { BubbleChatIcon, Calendar03Icon, CreditCardIcon, CustomerSupportIcon, DeliveryBox01Icon, Folder01Icon, Mail01Icon, TaskDaily01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { IntegrationPicker, type Integration, type SignInReturn } from "@/components/ui/integration-picker";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;
const ALL: Integration[] = [
  { id: "tracker", name: "Tracker", category: "Issues", icon: icon(TaskDaily01Icon), description: "Agents look up issues and write down what they found.", receives: ["Titles, texts and comments of issues", "Names of the people in a project"], sends: ["Comments, signed with the agent's name", "A new state, once somebody approved it"] },
  { id: "chat", name: "Team chat", category: "Messages", icon: icon(BubbleChatIcon), description: "Agents ask in a channel when they need you.", connected: true, account: "agents@nordwind.example", stops: "5 agents can't ask for approvals in the chat any more.", receives: ["Answers to the agent's own messages"], sends: ["Questions and results, in channels you choose"] },
  { id: "mail", name: "Mail", category: "Messages", icon: icon(Mail01Icon), description: "Agents read the support inbox and draft answers.", connected: true, problem: "The sign-in ran out on Dec 20.", receives: ["Mails in the support inbox"], sends: ["Drafts. Nothing is sent by itself"] },
  { id: "calendar", name: "Calendar", category: "Planning", icon: icon(Calendar03Icon), description: "Agents see when somebody is there.", receives: ["Times that are taken, without their titles"], sends: [] },
  { id: "files", name: "Files", category: "Documents", icon: icon(Folder01Icon), description: "Agents read the folders you pick.", receives: ["Files in the folders you pick"], sends: ["New files in the folder Agents"] },
  { id: "pay", name: "Payments", category: "Money", icon: icon(CreditCardIcon), description: "Agents check whether money arrived.", locked: "Only admins can connect this. Ask Mara Lind.", receives: ["State and amount of payments"], sends: [] },
  { id: "desk", name: "Help desk", category: "Support", icon: icon(CustomerSupportIcon), receives: ["Open tickets"], sends: ["Tags and internal notes"] },
  { id: "store", name: "Warehouse", category: "Shipping", icon: icon(DeliveryBox01Icon), receives: ["Where a parcel is"], sends: [] },
];
const MANY: Integration[] = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, name: i === 1 ? "Warenwirtschaft und Rechnungsprüfung der Nordwind Handelsgesellschaft" : `Service ${i + 1}`, category: "Archive", description: i === 1 ? "Gleicht Bestellungen, Lieferscheine und Rechnungen miteinander ab und meldet jede Abweichung, die größer als ein Cent ist." : undefined, receives: ["Rechnungsnummern, Beträge, Lieferantenadressen und die Umsatzsteuer-Identifikationsnummern", "Orders"], sends: ["Notes"] }));

/** The sign-in opens elsewhere and comes back: with a service connected, or with the reason why not */
function Playing({ ends, ...rest }: { ends?: SignInReturn; selected?: string }) {
  const [all, setAll] = useState(ALL);
  const [returned, setReturned] = useState<SignInReturn | null>(ends ?? null);
  const set = (id: string, next: Partial<Integration>) => setAll((l) => l.map((i) => (i.id === id ? { ...i, ...next } : i)));
  return (
    <IntegrationPicker
      appName="Nordwind" integrations={all} returned={returned} defaultSelected={rest.selected}
      onConnect={async (id) => { setReturned(null); await wait(1600); set(id, { connected: true, problem: undefined, account: "agents@nordwind.example" }); }}
      onDisconnect={async (id) => { await wait(500); set(id, { connected: false, problem: undefined }); }}
    />
  );
}

export default function Demo() {
  return (
    <Stack width={680} gap={28}>
      <Playing selected="chat" />
      <Stack gap={8}><Label>Back from a sign-in that failed</Label><Playing ends={{ id: "tracker", error: "access_denied" }} /></Stack>
      <Stack gap={8}><Label>Connected, but its sign-in ran out</Label><Playing selected="mail" /></Stack>
      <Stack gap={8}><Label>Many of them, long names, opened from a menu</Label><IntegrationPicker appName="Nordwind" integrations={MANY} defaultSelected="s1" onConnect={() => wait(1000)} onBack={() => {}} onClose={() => {}} /></Stack>
      <Stack gap={8}><Label>One, and only an admin may connect it</Label><IntegrationPicker appName="Nordwind" integrations={ALL.filter((i) => i.id === "pay")} onConnect={() => {}} /></Stack>
      <Stack gap={8}><Label>None yet, and on its way</Label><IntegrationPicker appName="Nordwind" integrations={[]} /><IntegrationPicker appName="Nordwind" integrations={[]} loading /></Stack>
    </Stack>
  );
}
