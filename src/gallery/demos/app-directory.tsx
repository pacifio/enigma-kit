import { BubbleChatIcon, Calendar03Icon, CreditCardIcon, CustomerSupportIcon, DeliveryBox01Icon, Folder01Icon, Mail01Icon, TaskDaily01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { AppDirectory, NO_FILTERS, type App, type AppDirectoryProps } from "@/blocks/app-directory";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;
const KINDS = [{ id: "talk", label: "Messages" }, { id: "work", label: "Planning" }, { id: "money", label: "Money" }, { id: "goods", label: "Shipping" }];
const APPS: App[] = [
  { id: "tracker", name: "Tracker", vendor: "Fernweh Labs", categories: ["work"], icon: icon(TaskDaily01Icon), description: "Agents look up issues and write down what they found.", receives: ["Titles, texts and comments of issues", "Names of the people in a project"], sends: ["Comments, signed with the agent's name", "A new state, once somebody approved it"] },
  { id: "chat", name: "Team chat", vendor: "Fernweh Labs", categories: ["talk"], icon: icon(BubbleChatIcon), description: "Agents ask in a channel when they need you.", connected: true, account: "agents@nordwind.example", stops: "5 agents can't ask for approvals in the chat any more.", receives: ["Answers to the agent's own messages"], sends: ["Questions and results, in channels you choose"] },
  { id: "mail", name: "Mail", vendor: "Postfach", categories: ["talk"], icon: icon(Mail01Icon), description: "Agents read the support inbox and draft answers.", connected: true, problem: "The sign-in ran out on Dec 20. Nothing is read until somebody signs in.", receives: ["Mails in the support inbox"], sends: ["Drafts. Nothing is sent by itself"] },
  { id: "calendar", name: "Calendar", vendor: "Postfach", categories: ["work"], icon: icon(Calendar03Icon), description: "Agents see when somebody is there and suggest a time that suits everybody.", receives: ["Times that are taken, without their titles"], sends: [] },
  { id: "files", name: "Files", vendor: "Schublade", categories: ["work"], icon: icon(Folder01Icon), description: "Agents read the folders you pick.", connected: true, account: "agents@nordwind.example", receives: ["Files in the folders you pick"], sends: ["New files in the folder Agents"] },
  { id: "pay", name: "Payments", vendor: "Kassenbuch", categories: ["money"], icon: icon(CreditCardIcon), description: "Agents check whether money arrived.", locked: "Only admins can connect this. Ask Mara Lind.", receives: ["State and amount of payments"], sends: [] },
  { id: "desk", name: "Help desk", vendor: "Kummerkasten", categories: ["talk"], icon: icon(CustomerSupportIcon), description: "Agents sort new tickets and add what they know about the customer.", receives: ["Open tickets"], sends: ["Tags and internal notes"] },
  { id: "store", name: "Warehouse", vendor: "Rampe 7", categories: ["goods", "money"], icon: icon(DeliveryBox01Icon), description: "Agents tell customers where a parcel is.", receives: ["Where a parcel is"], sends: [] },
];
const MANY: App[] = Array.from({ length: 140 }, (_, i) => ({
  id: `s${i}`, name: i === 1 ? "Warenwirtschaft und Rechnungsprüfung der Nordwind Handelsgesellschaft" : `Service ${i + 1}`, vendor: i === 1 ? "Rechenzentrum für Handel und Handwerk eingetragene Genossenschaft" : "Fernweh Labs", categories: [KINDS[i % 4].id], connected: i % 9 === 4,
  description: i === 1 ? "Gleicht Bestellungen, Lieferscheine und Rechnungen miteinander ab und meldet jede Abweichung, die größer als ein Cent ist, an die Buchhaltung." : i % 5 ? "Keeps records in order." : undefined, receives: ["Orders"], sends: ["Notes"],
}));

function Playing({ apps, ...rest }: Partial<AppDirectoryProps> & { apps: App[] }) {
  const [all, setAll] = useState(apps);
  const set = (id: string, next: Partial<App>) => setAll((l) => l.map((a) => (a.id === id ? { ...a, ...next } : a)));
  return (
    <AppDirectory
      appName="Nordwind" categories={KINDS} apps={all} onRequest={() => wait(800)}
      onConnect={async (id) => { await wait(1400); if (id === "desk") throw new Error("access_denied"); set(id, { connected: true, problem: undefined, account: "agents@nordwind.example" }); }}
      onDisconnect={async (id) => { await wait(500); set(id, { connected: false, problem: undefined, account: undefined }); }}
      {...rest}
    />
  );
}

export default function Demo() {
  return (
    <Stack gap={40} width={800}>
      <Playing apps={APPS} subtitle="Your agents work with these. Each one says what it reads and what it writes before you connect it." />
      <Stack gap={12}><Label>Only what is connected</Label><Playing apps={APPS} defaultFilters={{ ...NO_FILTERS, show: "connected" }} /></Stack>
      <Stack gap={12}><Label>One app, in place of the list</Label><Playing apps={APPS} defaultOpen="mail" /></Stack>
      <Stack gap={12}><Label>140 apps in a box that scrolls, with long names</Label><div data-box="" style={{ height: 520, overflow: "auto", padding: 4 }}><Playing apps={MANY} /></div></Stack>
      <Stack gap={12}><Label>Nothing found</Label><Playing apps={APPS} defaultFilters={{ ...NO_FILTERS, query: "fax machine" }} /></Stack>
      <Stack gap={12}><Label>One, without categories. None, on its way, and not to be had</Label><Playing apps={APPS.slice(0, 1)} categories={[]} /><Playing apps={[]} /><Playing apps={[]} loading /><Playing apps={[]} error="The apps didn't load. The connection was lost." onRetry={() => {}} /></Stack>
    </Stack>
  );
}
