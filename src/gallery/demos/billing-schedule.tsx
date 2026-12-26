import { BillingSchedule, type BillingPhase, type CatalogItem } from "@/components/ui/billing-schedule";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CATALOG: CatalogItem[] = [
  { id: "seat", name: "Agent seat", price: 3333, repeat: "month" },
  { id: "setup", name: "Set-up", price: 120_000, repeat: "once" },
  { id: "support", name: "Priority support", price: 45_000, repeat: "quarter" },
  { id: "archive", name: "Run archive", price: 98_000, repeat: "year", billed: "end" },
];
const SEATS = { id: "seat-1", name: "Agent seat", price: 3333, quantity: 3, repeat: "month", billed: "start" } as const;
const PHASE: BillingPhase = {
  name: "Build-out", start: "2027-01-15", months: 12, firstOfMonth: true, discount: 10, minimum: 0,
  items: [SEATS, { id: "setup-2", name: "Set-up", price: 120_000, quantity: 1, repeat: "once", billed: "start" }],
};
const LONG = "Erweiterte Aufbewahrung aller Agentenläufe samt Prüfprotokoll für die Konzernrevision";

export default function Demo() {
  return (
    <Stack width={720} gap={28}>
      <BillingSchedule defaultValue={PHASE} catalog={CATALOG} onSave={() => wait(700)} />
      <Stack gap={8}><Label>Quarters between months, a long name, and saving fails</Label>
        <BillingSchedule
          catalog={CATALOG} currency="EUR" onSave={() => wait(500).then(() => Promise.reject(new Error("The customer has no tax number yet. Add it under Customer, then save again.")))}
          defaultValue={{ name: "Pilot", start: "2027-02-01", months: 12, firstOfMonth: false, discount: 0, minimum: 0, items: [SEATS, { id: "s", name: "Priority support", price: 45_000, quantity: 1, repeat: "quarter", billed: "end" }, { id: "l", name: LONG, price: 98_000, quantity: 1, repeat: "year", billed: "start" }] }}
        />
      </Stack>
      <Stack gap={8}><Label>One product, and a minimum that it doesn't reach</Label><BillingSchedule catalog={CATALOG} defaultValue={{ ...PHASE, name: "Workshop", months: 3, firstOfMonth: false, discount: 0, minimum: 150_000, items: [PHASE.items[1]] }} /></Stack>
      <Stack gap={8}><Label>Empty. Try to save it</Label><BillingSchedule catalog={CATALOG} onSave={() => {}} /></Stack>
      <Stack gap={8}><Label>On its way</Label><BillingSchedule loading /></Stack>
    </Stack>
  );
}
