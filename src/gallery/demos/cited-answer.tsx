import { CitedAnswer, type CitedSegment, type CitedSource } from "@/components/ui/cited-answer";
import { Label, Stack } from "../kit";

const sources: CitedSource[] = [
  { id: "code", name: "Repository", title: "src/cart/total.ts", href: "https://example.com/repo/total.ts", date: "24 Dec 2026", quote: "The coupon is rounded once per item, then the cart rounds the sum a second time. See applyCoupon and total." },
  { id: "test", name: "Test report", title: "cart.test.ts, coupon on three items", href: "https://example.com/tests/88", date: "26 Dec 2026", quote: "47 passed, 1 failed. cart.test.ts:88 expected 41.60, received 41.61." },
  { id: "handbook", name: "Handbook", title: "How we round money", href: "https://example.com/handbook/money", quote: "Money is a whole number of cents only when a customer sees it. Keep exact amounts until the end. Round once, on the number that is shown. If two systems disagree, the invoice is right.", highlight: ["Keep exact amounts until the end", "Round once"] },
  { id: "support", name: "Support", title: "Customers with a coupon pay a cent too much" },
];
const segments: CitedSegment[] = [
  { text: "The extra cent comes from rounding twice: once per item, and again on the sum.", cite: ["code"] },
  { text: " With three items that is enough to turn 41.60 into 41.61.", cite: ["test"] },
  { text: "Our own rule is to keep the exact amount until the end and to round once.", cite: ["handbook"], paragraph: true },
  { text: " The cart breaks that rule since coupons apply per item.", cite: ["code", "handbook"] },
  { text: " Most people won't have noticed." },
];
const names = ["Repository", "Test report", "Handbook", "Support", "Release notes", "Accounting", "Payment provider"];
const many: CitedSource[] = Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, name: i === 3 ? "Bundesministerium für Finanzen, Referat für Rundungsfragen" : names[i % 7], title: `Finding ${i + 1}`, quote: "Rounded amounts." }));

export default function Demo() {
  return (
    <Stack width={540} gap={28}>
      <CitedAnswer question="Why do customers with a coupon pay a cent too much?" segments={segments} sources={sources} />
      <div><Label>Unfolded: the passage, and every sentence that rests on it</Label><CitedAnswer segments={segments} sources={sources} defaultOpen="handbook" /></div>
      <div><Label>Far too many sources</Label><CitedAnswer segments={[{ text: "Seven systems round on their own, and four of them do it in the middle of a calculation, where it can't be seen from the outside.", cite: many.slice(0, 9).map((s) => s.id) }, { text: " The rest hand on exact amounts.", cite: ["s12"] }]} sources={many} /></div>
      <div><Label>Without a source</Label><CitedAnswer segments={[{ text: "It is probably a rounding error in the cart." }]} sources={[]} /></div>
      <div><Label>On its way</Label><CitedAnswer segments={[]} sources={[]} loading /></div>
      <div><Label>Nothing came back</Label><CitedAnswer segments={[]} sources={[]} /></div>
    </Stack>
  );
}
