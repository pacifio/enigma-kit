import { useEffect, useState } from "react";
import { ModelCascade, type CascadeItem, type CascadeTier } from "@/components/ui/model-cascade";
import { Button } from "@/components/ui/button-clean";
import { Stack } from "../kit";

const Mail = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" aria-hidden="true"><path d="M1.5 3h11v8h-11zM1.5 3.5 7 8l5.5-4.5" /></svg>;
const tiers: CascadeTier[] = [
  { id: "small", name: "Small model", subtitle: "Clear layouts", latencyMs: 0.4, costPer1k: 0.02 },
  { id: "large", name: "Large model", subtitle: "Scans, letters, foreign languages", latencyMs: 2100, costPer1k: 9 },
  { id: "books", name: "Bookkeeping", subtitle: "Whatever is left", kind: "person", latencyMs: 360000, costPer1k: 1400 },
];
const kinds = [
  { title: "Paper and toner", text: "Total due $184.20 within 14 days. Thank you for your order.", value: "$184.20" },
  { title: "Cleaning in December", text: "Four visits at $90 each, as agreed. Please pay by January 12.", value: "$360.00" },
  { title: "Rent of the warehouse", text: "January to March, paid in advance. The deposit is not part of this.", value: "$4,800.00" },
  { title: "Repair of the loading ramp", text: "Handwritten: two hours, parts extra, minus what was paid on site.", value: "$312.50" },
];
const make = (i: number): CascadeItem => {
  const k = kinds[(i * 7) % 4];
  const tier = i % 61 === 40 ? "books" : (i * 37) % 8 === 3 ? "large" : "small";
  return { id: `r${i}`, tier, title: `${k.title}, invoice ${2041 + i}`, text: k.text, source: { name: i % 3 ? "Inbox" : "Upload", logo: i % 3 ? <Mail /> : undefined }, output: { name: "total", value: k.value } };
};
const many = Array.from({ length: 400 }, (_, i) => make(i));

export default function Demo({ still }: { still?: boolean }) {
  const [n, setN] = useState(260);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still || n >= 400) return;
    const id = setTimeout(() => setN((c) => c + 1), 1400);
    return () => clearTimeout(id);
  }, [still, n]);
  return (
    <Stack width={720}>
      <ModelCascade title="Reading invoices" tiers={tiers} items={many.slice(0, n)} action={!still && <Button size="sm" variant="secondary" onClick={() => setN(260)}>Start over</Button>} />
      <ModelCascade title="Tickets of a week, sorted by a small model that is rarely sure" window={600} tiers={[{ ...tiers[0], name: "Kleinsprachmodellverbundsystem für Eingangsbearbeitung", subtitle: "Everything it knows from last year, in three languages", costPer1k: 4 }, tiers[1]]} items={Array.from({ length: 600 }, (_, i) => ({ ...many[i % 400], id: `t${i}`, tier: i % 5 ? "large" : "small" }))} />
      <ModelCascade title="The first one" tiers={tiers} items={[{ ...many[3], source: undefined, text: undefined, tier: "small" }]} />
      <ModelCascade title="Contracts" tiers={tiers.map((t) => (t.id === "books" ? { ...t, costPer1k: undefined } : t))} items={many.slice(20, 60)} />
      <ModelCascade title="Delivery notes" tiers={tiers} items={[]} />
      <ModelCascade title="Receipts" tiers={tiers} items={[]} loading />
      <ModelCascade title="Orders" tiers={tiers} items={failed ? [] : many.slice(0, 30)} error={failed ? "The requests couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
    </Stack>
  );
}
