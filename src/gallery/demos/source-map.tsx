import { useEffect, useState } from "react";
import { SourceMap, type SourceDoc, type SourceField } from "@/components/ui/source-map";
import { Label, Stack } from "../kit";

const note: SourceDoc = {
  id: "invoice",
  title: "Invoice for November",
  meta: "Accounting inbox, Dec 2",
  text: `Dear team,

please find attached invoice INV-20418 for the work we did in November. The total due is $4,280.00, payable by December 15, 2026, and includes 14 hours of support.

Please send the money to the account you used last time. If you have questions, write to Jonas Weber.

Northwind Services`,
  fields: [
    { id: "no", label: "Invoice number", type: "string", value: "INV-20418", quote: "invoice INV-20418" },
    { id: "sum", label: "Amount due", type: "money", value: 4280, quote: "The total due is $4,280.00" },
    { id: "due", label: "Due on", type: "date", value: "2026-12-15", quote: "payable by December 15, 2026" },
    { id: "hours", label: "Support hours", type: "number", value: 14, quote: "14 hours of support" },
    { id: "contact", label: "Contact", type: "string", value: "Jonas Weber", quote: "write to Jonas Weber" },
    { id: "account", label: "Customer number", type: "string", value: "N-0042", from: { source: "Customers", call: 'customers.find("Northwind Services")', record: "N-0042, active since 2021" } },
    { id: "discount", label: "Discount", type: "string", value: "2%", quote: "2% discount if paid within 10 days" },
    { id: "po", label: "Order reference", type: "string" },
  ],
};
const second: SourceDoc = { id: "memo", title: "Coupon note", meta: "Handbook", text: "Round once, on the sum. Round once.", fields: [{ id: "rule", label: "Rule", value: "Round once", quote: "Round once" }] };
const many: SourceDoc = {
  id: "contract", title: "Rahmenvertrag über die Lieferung von Leuchten, Leuchtmitteln und Zubehör, Fassung vom 3. Dezember 2026",
  text: Array.from({ length: 40 }, (_, i) => `§ ${i + 1}. Position ${i + 1} is delivered in week ${i + 3} and paid within ${10 + i} days of the invoice.`).join("\n\n"),
  fields: Array.from({ length: 40 }, (_, i): SourceField[] => [
    { id: `w${i}`, label: "Lieferwoche", type: "number", value: i + 3, quote: `week ${i + 3}` },
    { id: `f${i}`, label: i % 3 ? "Zahlungsziel" : "Zahlungsbedingungen für Bestandskunden mit Rahmenvertrag", value: `${10 + i} days`, quote: `paid within ${10 + i} days` },
  ]).flat(),
};

/** The agent reads field after field, sometimes two at once, and starts over */
function Reading({ still }: { still?: boolean }) {
  const [n, setN] = useState(still ? note.fields.length : 0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setN((v) => (v > note.fields.length + 10 ? 0 : v + 1 + (v % 3 === 1 ? 2 : 0))), 900);
    return () => clearInterval(id);
  }, [still]);
  return <SourceMap docs={[{ ...note, fields: note.fields.map((f, i) => (i < n ? f : { ...f, pending: true })) }, second]} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={796} gap={28}>
      <Reading still={still} />
      <div><Label>One field picked, the rest still on its way</Label><SourceMap docs={[{ ...note, fields: note.fields.map((f, i) => (i < 4 ? f : { ...f, pending: true })) }]} defaultSelected="due" /></div>
      <div><Label>Broken off</Label><SourceMap docs={[{ ...note, fields: note.fields.map((f, i) => (i < 2 ? f : { ...f, pending: true })) }]} error="The connection dropped after two fields. What was read stays." onRetry={() => {}} /></div>
      <div><Label>Far too many</Label><SourceMap docs={[many]} /></div>
      <div><Label>On its way</Label><SourceMap docs={[]} loading /></div>
      <div><Label>Nothing there</Label><SourceMap docs={[]} /></div>
    </Stack>
  );
}
