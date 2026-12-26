import { ExtractionReview, type SourceDoc, type SourceField } from "@/components/ui/extraction-review";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const letter: SourceDoc = {
  id: "cent",
  title: "Charged a cent too much",
  meta: "Support inbox, Dec 24",
  text: `Hello,

I ordered three lamps on December 20 and used the coupon WINTER10. The page said $41.60, but my card was charged
$41.61. It is only a cent, but this is the second time it has happened, so something seems to be wrong on your side.

The order is #48213. Please don't send a voucher, I'd rather have the cent back and know that it is fixed.

Thank you,
Mara Lind`,
  fields: [
    { id: "order", label: "Order number", type: "string", value: "48213", quote: "#48213" },
    { id: "date", label: "Ordered on", type: "date", value: "2026-12-20", quote: "December 20" },
    { id: "charged", label: "Amount charged", type: "money", value: 41.6, quote: "$41.61" },
    { id: "total", label: "Order total", type: "money", value: 41.6, from: { source: "Orders", call: 'orders.get("48213")', record: "Order 48213, 3 items, 41.60" } },
    { id: "voucher", label: "Wants a voucher", type: "boolean", value: true, quote: "please send me a voucher" },
    { id: "wish", label: "What the customer wants", type: "string", value: "The cent back, and to know that it is fixed", quote: "I'd rather have the cent back and know that it is fixed" },
    { id: "phone", label: "Phone number", type: "string" },
  ],
};
const second: SourceDoc = {
  id: "terms", title: "Terms for the winter coupon", meta: "Handbook, version 4", text: "WINTER10 takes 10% off up to three items. It ends on January 6, 2027.",
  fields: [{ id: "code", label: "Code", value: "WINTER10", quote: "WINTER10" }, { id: "end", label: "Ends on", type: "date", value: "2027-01-06", quote: "January 6, 2027" }],
};
const names = ["Liefertermin", "Kundennummer", "Zahlungsbedingungen für Bestandskunden mit Rahmenvertrag", "Lieferadresse", "Ansprechpartner", "Rabatt"];
const many: SourceDoc = {
  id: "contract", title: "Rahmenvertrag über die Lieferung von Leuchten, Leuchtmitteln und Zubehör, Fassung vom 3. Dezember 2026", meta: "Contracts",
  text: Array.from({ length: 40 }, (_, i) => `§ ${i + 1}. Position ${i + 1} is delivered in week ${i + 3} and paid within ${10 + i} days of the invoice.`).join("\n\n"),
  fields: Array.from({ length: 40 }, (_, i): SourceField => ({ id: `f${i}`, label: names[i % 6], type: "string", value: `${10 + i} days`, quote: `paid within ${10 + i} days` })),
};

export default function Demo() {
  return (
    <Stack width={796} gap={28}>
      <ExtractionReview docs={[letter, second]} defaultReviews={{ cent: { order: { verdict: "right" }, date: { verdict: "right" } } }} defaultField="charged" onSave={() => wait(500)} />
      <div><Label>A quote that isn't in the document</Label><ExtractionReview docs={[letter]} defaultField="voucher" onSave={() => wait(500).then(() => Promise.reject(new Error("The connection dropped. Your answer is still here.")))} /></div>
      <div><Label>Looked up, and corrected</Label><ExtractionReview docs={[letter]} defaultField="total" defaultReviews={{ cent: { total: { verdict: "wrong", value: 41.61, reason: "Out of date" }, voucher: { verdict: "wrong", value: null, reason: "Made up" } } }} /></div>
      <div><Label>Far too many fields</Label><ExtractionReview docs={[many]} defaultField="f12" /></div>
      <div><Label>On its way</Label><ExtractionReview docs={[]} loading /></div>
      <div><Label>It couldn't be read</Label><ExtractionReview docs={[]} error="The scan is too dark to read. Upload it again, or enter the fields by hand." onRetry={() => {}} /></div>
      <div><Label>Nothing to check</Label><ExtractionReview docs={[]} /></div>
    </Stack>
  );
}
