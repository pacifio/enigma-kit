import { creditOf, InvoiceCredit, type Invoice, type IssuedCredit } from "@/blocks/invoice-credit";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FROM = { name: "Nordwind Software GmbH", lines: ["Speicherstrasse 12", "20457 Hamburg, Germany", "VAT DE 000 000 000"] };
// 2 x 1,250.00 and 9 x 33.33 are 2,799.97; 18,420 x 0.0125 is 230.25; the discount is 5% of 2,799.97
const INVOICE: Invoice = {
  number: "INV-2041", day: "2026-12-01", due: "2026-12-15", period: { start: "2026-11-01", end: "2026-11-30" }, from: FROM,
  to: { name: "Lindqvist Bakeries AB", lines: ["Hamngatan 4", "111 47 Stockholm, Sweden"] },
  lines: [
    { id: "plan", name: "Company plan", detail: "2 teams at $1,250.00", amount: 250_000, tax: 20 },
    { id: "seat", name: "Agent seats", detail: "9 at $33.33", amount: 29_997, tax: 20 },
    { id: "off", name: "Yearly contract", detail: "5% off plan and seats", amount: -14_000, tax: 20 },
    { id: "runs", name: "Runs above the plan", detail: "18,420 at $0.0125", amount: 23_025, tax: 20, group: "By use" },
    { id: "book", name: "Printed handbook", detail: "3 at $14.95", amount: 4485, tax: 7, group: "Sent by mail" },
    { id: "ship", name: "Postage", amount: 890, tax: 0, group: "Sent by mail" },
  ],
  note: "Please pay by bank transfer and name the invoice number. Thank you.",
};
const EARLIER: IssuedCredit = { ...creditOf(INVOICE.lines, { runs: 7675, book: 4485 }), number: "CN-0116", day: "2026-12-09" };
const NOW: IssuedCredit = { ...creditOf(INVOICE.lines, { seat: 9999, runs: 15_350 }, [EARLIER]), number: "CN-0117", day: "2026-12-20" };
const next = () => ({ number: "CN-0118", day: "2026-12-26" });
const LONG: Invoice = {
  number: "INV-2042", day: "2026-12-01", from: FROM, to: { name: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft", lines: ["Handelskai 265, 1020 Wien, Österreich"] },
  lines: Array.from({ length: 34 }, (_, i) => ({ id: `l${i}`, name: i === 1 ? "Rechnungspositionszusammenfassung samt Prüfprotokoll für die Konzernrevision" : `Runs in week ${i + 1}`, detail: `${(i + 3) * 100} at €0.0125`, amount: (i + 3) * 125, tax: i % 3 ? 20 : 10 })),
};

export default function Demo() {
  return (
    <Stack gap={40} width={640}>
      <InvoiceCredit invoice={INVOICE} consequence="It is sent by mail and can't be changed afterwards." onIssue={() => wait(700).then(next)} />
      <Stack gap={12}><Label>Two lines picked, one of them in part. Issuing fails here</Label><InvoiceCredit invoice={INVOICE} earlier={[EARLIER]} defaultView="credit" defaultCredits={{ seat: 9999, runs: 5000 }} onIssue={() => wait(700).then(() => { throw new Error("December is closed in the books. Ask accounting to open it, then try again."); })} /></Stack>
      <Stack gap={12}><Label>Issued. The second note takes the rest of the runs, and the rest of their tax</Label><InvoiceCredit invoice={INVOICE} earlier={[EARLIER]} issued={NOW} defaultView="credit" /></Stack>
      <Stack gap={12}><Label>More than was paid: the discount isn't taken back</Label><InvoiceCredit invoice={{ ...INVOICE, lines: INVOICE.lines.slice(0, 3) }} defaultView="credit" defaultCredits={{ plan: 250_000, seat: 29_997 }} onIssue={next} /></Stack>
      <Stack gap={12}><Label>Many lines, long names, only to read</Label><InvoiceCredit invoice={LONG} currency="EUR" max={6} /></Stack>
      <Stack gap={12}><Label>On its way, and not to be had</Label><InvoiceCredit invoice={INVOICE} loading /><InvoiceCredit invoice={INVOICE} error="The invoice didn't load. The connection was lost." onRetry={() => {}} /></Stack>
    </Stack>
  );
}
