import { useEffect, useState } from "react";
import { DeepResearchProgress, type ResearchSection, type ResearchSource } from "@/components/ui/deep-research-progress";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const QUESTION = "How do shops round discounts, and what do customers see?";
const FOUND: [title: string, site: string, sections: string[], quote?: string][] = [
  ["Rounding rules for retail prices", "standards.example", ["rules"], "Round the total once. Rounding every line adds up to a cent or more per order."],
  ["Coupons and tax in one basket", "taxdesk.example", ["rules", "tax"]],
  ["Why your total is off by a cent", "devnotes.example", ["causes"], "The discount was rounded per item, and then again on the total."],
  ["Checkout complaints 2026", "shopsurvey.example", ["customers"]],
  ["Price display in twelve countries", "pricelaw.example", ["tax"]],
  ["Forum: total doesn't match", "forum.example", ["customers"]],
  ["Old rounding manual, scanned", "archive.example", []],
  ["Half-even or half-up?", "numbers.example", ["causes", "rules"]],
  ["What a receipt has to show", "receipts.example", ["customers", "advice"]],
  ["Testing money code", "testnotes.example", ["advice"]],
  ["Refunds after a discount", "helpdesk.example", ["advice"]],
];
const OUTLINE: [id: string, title: string, words: number, summary: string][] = [
  ["rules", "The rules shops follow", 420, "Most round once, on the total. Four countries ask for it by law."],
  ["causes", "Where the extra cent comes from", 310, "Rounding per item, and then a second time."],
  ["tax", "Discounts and tax", 280, "Tax is worked out after the discount nearly everywhere."],
  ["customers", "What customers notice", 350, "A cent is enough for a complaint when the receipt shows both numbers."],
  ["advice", "What to do about it", 240, "Round once, at the end, and test it with real receipts."],
];
/** The research as it stood `now` ms after it began: a source every 5s, a section every 11s */
function at(now: number): { sources: ResearchSource[]; sections: ResearchSection[] } {
  return {
    sources: FOUND.filter((_, i) => now > i * 2_500).map(([title, site, sections, quote], i) => {
      const done = now >= (i + 1) * 5_000;
      return { id: `s${i}`, title, site, sections, quote: done ? quote : undefined, status: i === 6 && done ? "failed" : done ? "done" : now >= i * 5_000 ? "running" : "queued", error: i === 6 && done ? "The scan has no text in it" : undefined };
    }),
    sections: OUTLINE.map(([id, title, words, summary], i) => {
      const share = Math.min(1, Math.max(0, (now - 6_000 - i * 11_000) / 11_000));
      return { id, title, status: share >= 1 ? "done" : share > 0 ? "running" : "queued", words: Math.round(words * share), summary: share >= 1 ? summary : undefined };
    }),
  };
}
const LONG: ResearchSource[] = Array.from({ length: 40 }, (_, i) => ({ id: `l${i}`, title: i === 0 ? "Verordnung über die Rundung von Preisen und die Kennzeichnung von Rabatten im Einzelhandel" : `Receipt study, part ${i + 1}`, site: i === 0 ? "a-very-long-subdomain-of-a-library.archive.example" : "receipts.example", status: i < 24 ? "done" : i === 24 ? "running" : "queued", sections: [OUTLINE[i % 5][0]] }));

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(27_000);
  const [status, setStatus] = useState<"running" | "stopped">("running");
  useEffect(() => {
    if (still || status !== "running") return;
    const id = setInterval(() => setNow((n) => (n > 66_000 ? 0 : n + 250)), 250);
    return () => clearInterval(id);
  }, [still, status]);
  const done = now >= 62_000 && status === "running";
  const [opened, setOpened] = useState(false);
  return (
    <Stack gap={36} width={760}>
      <DeepResearchProgress question={QUESTION} {...at(now)} status={done ? "done" : status} now={Math.min(now, 62_000)} onStop={async () => { await wait(500); setStatus("stopped"); }} onDeeper={() => wait(700)} onOpen={() => setOpened(true)} />
      <Stack gap={8}><Label>Stopped early</Label><DeepResearchProgress question={QUESTION} {...at(31_000)} sources={at(31_000).sources.slice(0, 5)} status="stopped" now={31_000} onOpen={() => setOpened(true)} /></Stack>
      <Stack gap={8}><Label>{opened ? "Done, opened" : "Done"}</Label><DeepResearchProgress question={QUESTION} {...at(62_000)} sources={at(62_000).sources.slice(0, 4)} status="done" now={62_000} onOpen={() => setOpened(true)} /></Stack>
      <Stack gap={8}><Label>Many sources, long texts</Label><DeepResearchProgress question="Which rules apply to rounding a discount in every country we ship to, and which of them changed in the last two years?" sources={LONG} sections={at(27_000).sections.slice(0, 3)} now={724_000} onDeeper={async () => { await wait(500); throw new Error("The agent did not answer. Try again in a moment."); }} /></Stack>
      <Stack gap={8}><Label>Just started</Label><DeepResearchProgress question={QUESTION} sources={[]} sections={[]} now={800} onStop={() => {}} /></Stack>
      <Stack gap={8}><Label>Loading</Label><DeepResearchProgress question={QUESTION} sources={[]} sections={[]} loading /></Stack>
    </Stack>
  );
}
