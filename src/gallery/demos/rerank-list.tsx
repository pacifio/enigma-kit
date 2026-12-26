import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { RerankList, type RerankChunk } from "@/components/ui/rerank-list";
import { Label, Stack } from "../kit";

const query = "Can a customer get a refund on an order that used a coupon?";
const chunks: RerankChunk[] = [
  { id: "c1", title: "Coupons › Creating a coupon", source: "Help center", similarity: 0.88, relevance: 0.12, tokens: 210, text: "Create a coupon under Marketing. A coupon can be a share of the order or a fixed amount, and can run out on a day you choose." },
  { id: "c2", title: "Orders › Changing an order", source: "Help center", similarity: 0.86, relevance: 0.21, tokens: 180, text: "An order can be changed until it is packed. After that the customer has to send it back." },
  { id: "c3", title: "Refunds › How long it takes", source: "Help center", similarity: 0.85, relevance: 0.44, tokens: 160, text: "A refund reaches the customer's card after three to five working days." },
  { id: "c4", title: "Refund rules, from January", source: "Company wiki", similarity: 0.83, relevance: 0.91, tokens: 420, text: "Orders with a coupon are refunded at the price that was paid, not the list price. The coupon itself is given back if it has not run out." },
  { id: "c5", title: "Coupon missing after a return", source: "Support ticket", similarity: 0.81, relevance: 0.58, tokens: 340, text: "The customer sent back half of the order and asked where the coupon went. It was split over the items, so half of it came back." },
  { id: "c6", title: "Checkout › Rounding", source: "Company wiki", similarity: 0.74, relevance: 0.05, tokens: 150, text: "Amounts are rounded once, at the end." },
  { id: "c7", title: "Refunds › Orders with a coupon", source: "Help center", similarity: 0.72, relevance: 0.97, tokens: 260, text: "Yes, orders that used a coupon can be refunded within 30 days. The refund is what the customer really paid." },
  { id: "c8", title: "Gift cards and refunds", source: "Help center", similarity: 0.7, relevance: 0.33, tokens: 190, text: "A gift card is not a coupon. What was paid with it goes back onto the card." },
];
const long = "Rechnungspositionszusammenfassungsberechnung › Orders with several coupons that were given out by different departments";
const many = Array.from({ length: 60 }, (_, i): RerankChunk => ({ ...chunks[i % 8], id: `m${i}`, title: i % 5 === 2 ? long : chunks[i % 8].title, similarity: 0.9 - i * 0.008, relevance: i === 17 ? null : ((i * 7919) % 97) / 100 }));

export default function Demo({ still }: { still?: boolean }) {
  // The app scores them, one after the other; here a loop stands in for that
  const [scored, setScored] = useState(still ? 8 : 0);
  useEffect(() => {
    if (scored >= 8) return;
    const t = setTimeout(() => setScored(scored + 1), 450);
    return () => clearTimeout(t);
  }, [scored]);
  return (
    <Stack width={760} gap={12}>
      <RerankList query={query} chunks={chunks.map((c, i) => (i < scored ? c : { ...c, relevance: undefined }))} loading={scored < 8} />
      {!still && <div><Button size="sm" variant="secondary" disabled={scored < 8} onClick={() => setScored(0)}>Rerank again</Button></div>}
      <Label>Still at it</Label>
      <RerankList query={query} chunks={chunks.slice(0, 5).map((c, i) => (i < 2 ? c : { ...c, relevance: undefined }))} loading />
      <Label>Nothing is good enough</Label>
      <RerankList query="Do you deliver to an island?" chunks={chunks.slice(0, 3).map((c) => ({ ...c, relevance: c.relevance! / 4 }))} minRelevance={0.5} />
      <Label>Far too many, and very long</Label>
      <RerankList query={query} chunks={many} topK={3} minRelevance={0.4} visibleRows={5} />
      <Label>The reranker failed, on its way, and nothing found</Label>
      <RerankList query={query} chunks={chunks.slice(0, 2).map((c) => ({ ...c, relevance: undefined }))} error="The reranker didn't answer. This is the order of the search." onRetry={() => {}} />
      <RerankList query={query} chunks={[]} loading />
      <RerankList query="Who won the match last night?" chunks={[]} />
    </Stack>
  );
}
