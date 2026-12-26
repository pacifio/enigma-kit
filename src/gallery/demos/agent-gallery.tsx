import { AgentGallery, type GalleryAgent } from "@/blocks/agent-gallery";
import { Label, Stack } from "../kit";

const AGENTS: GalleryAgent[] = [
  { id: "scout", name: "Scout", description: "Reads what your competitors publish and tells you on Monday what changed.", trigger: "It is Monday, 7:00", steps: ["Reads 40 pages it knows", "Compares them with last week", "Writes half a page about what is new"], limit: "Before it adds a source nobody has checked.", skills: ["Web", "Documents"] },
  { id: "desk", name: "Front desk", description: "Answers the questions that come every day, and hands over the ones that don't.", trigger: "A customer writes to support", steps: ["Looks up the order", "Answers with what it found", "Closes the ticket when the customer is happy"], limit: "Before any refund, however small.", skills: ["Help desk", "Orders", "Mail"] },
  { id: "ledger", name: "Ledger", description: "Matches payments with invoices, so that your month closes on the second and not on the tenth.", trigger: "A payment arrives", steps: ["Finds the invoice it belongs to", "Books it, down to the cent", "Lists what it couldn't place"], limit: "When an amount is off by more than $5.", skills: ["Bank", "Invoices"] },
  { id: "review", name: "Reviewer", description: "Reads every change before a person does and points at what could break.", trigger: "Somebody opens a pull request", steps: ["Runs the tests", "Reads the change and what it touches", "Comments on the line, not in general"], limit: "It never merges. That stays with you.", skills: ["Code", "Tests"] },
  { id: "night", name: "Night watch", description: "Keeps an eye on your services while you sleep, and only wakes somebody when it matters.", trigger: "An alarm goes off", steps: ["Checks whether it is real", "Tries the fix from the handbook", "Writes down what happened"], limit: "Before it restarts anything customers see.", skills: ["Alarms", "Logs"] },
];
const LONG: GalleryAgent[] = [
  { ...AGENTS[0], id: "l1", name: "Rechnungsprüfungsassistenz für Genossenschaftsverwaltungsgesellschaften", description: "Gleicht Bestellungen, Lieferscheine und Eingangsrechnungen miteinander ab, meldet Abweichungen an die Buchhaltung und dokumentiert jede Freigabe nach dem Vier-Augen-Prinzip.", steps: ["Liest die Rechnung", "Sucht Bestellung und Lieferschein", "Vergleicht Mengen, Preise und Umsatzsteuer", "Meldet jede Abweichung, die größer als ein Cent ist", "Legt alles zur Freigabe vor"] },
  { ...AGENTS[1], id: "l2" }, { id: "l3", name: "Quiet one", description: "Only a sentence, and nothing else is known about it." },
];
const MANY: GalleryAgent[] = Array.from({ length: 14 }, (_, i) => ({ ...AGENTS[i % 5], id: `m${i}`, name: `${AGENTS[i % 5].name} ${i + 1}` }));

export default function Demo() {
  return (
    <Stack gap={48} width={800}>
      <AgentGallery title="Five agents, and what each one won't do" subtitle="Pick one to see what sets it off, what it does then and where it stops for you." agents={AGENTS} onAction={() => {}} />
      <Stack gap={12}><Label>Long names and texts, and one with little to say</Label><AgentGallery agents={LONG} defaultOpen="l1" /></Stack>
      <Stack gap={12}><Label>Too many to stand side by side</Label><AgentGallery agents={MANY} onAction={() => {}} /></Stack>
      <Stack gap={12}><Label>One</Label><AgentGallery agents={AGENTS.slice(2, 3)} onAction={() => {}} actionLabel="Try it with your books" /></Stack>
      <Stack gap={12}><Label>On their way, and none</Label><AgentGallery agents={[]} loading /><AgentGallery agents={[]} /></Stack>
    </Stack>
  );
}
