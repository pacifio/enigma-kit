import { useEffect, useState } from "react";
import { FeedbackMemory, type MemoryFeedback, type MemoryRule } from "@/components/ui/feedback-memory";
import { Label, Stack } from "../kit";

const NOW = Date.UTC(2026, 6, 14, 10);
const H = 3_600_000;
const WRITER = { id: "writer", name: "Writer", color: "var(--ds-agent-2)" };
const SAID: MemoryFeedback[] = [
  { id: "f1", text: "Use the first name, not “Dear customer”.", author: "Mira Sandoval", source: "Support inbox", at: NOW - 98 * H, rule: "name" },
  { id: "f2", text: "“Dear Sir or Madam” sounds like a bank.", author: "Jonas Weber", source: "Support inbox", at: NOW - 71 * H, rule: "name" },
  { id: "f3", text: "Never promise a date for a refund.", author: "Priya Raman", source: "Review", at: NOW - 50 * H, rule: "refund" },
  { id: "f4", text: "Way too long, nobody reads this.", author: "Jonas Weber", source: "Review", at: NOW - 3 * H, rule: "short" },
  { id: "f5", text: "Replies should fit on a phone screen.", author: "Mira Sandoval", source: "Support inbox", at: NOW - H, rule: "short" },
  { id: "f6", text: "This customer writes in Portuguese. Answer in Portuguese.", author: "Theo Lindqvist", source: "Support inbox", at: NOW - 60_000 },
];
const RULES: MemoryRule[] = [
  { id: "name", text: "Greet people by their first name", topic: "Tone", used: 41, state: "kept" },
  { id: "refund", text: "Say what happens next with a refund, but never when", topic: "Promises", used: 6, state: "kept" },
  { id: "short", text: "Keep replies under 120 words", topic: "Length", state: "new" },
];
const LATER: MemoryRule = { id: "language", text: "Answer in the language the customer writes in", topic: "Language", state: "new" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LONG = "Kundenstammdatensynchronisierungsprotokoll";
const MANY_RULES: MemoryRule[] = Array.from({ length: 22 }, (_, i) => ({ id: `r${i}`, text: i === 21 ? `Write out ${LONG} once, with a line on what it is, then call it the log, also in replies that quote an older one, and in every summary that goes to somebody who wasn't part of the conversation before` : `Rule number ${i + 1} about the wording`, topic: i === 21 ? "Wording and terms people have to know" : "Wording", used: i * 1_270, state: i === 21 ? "new" : "kept" }));
const MANY: MemoryFeedback[] = Array.from({ length: 480 }, (_, i) => ({ id: `m${i}`, text: i === 479 ? `Nobody outside of our team knows what a ${LONG} is. Say what it means the first time, or leave it out, because three people have asked me about it since Monday and I had to look it up myself as well.` : `Correction number ${i + 1}`, author: i === 479 ? "Maximiliane Freifrau von Hohenstaufen-Wittgenstein" : "Jonas Weber", source: "Support inbox", at: NOW - (480 - i) * 5 * H, rule: i > 473 ? (i % 2 ? "r21" : "r20") : `r${i % 20}` }));

function Live({ still }: { still?: boolean }) {
  const [said, setSaid] = useState(SAID);
  const [rules, setRules] = useState(RULES);
  // The last correction becomes a rule after a while, as it does in real life
  useEffect(() => {
    if (still) return;
    const id = setTimeout(() => { setSaid((s) => s.map((f) => (f.id === "f6" ? { ...f, rule: LATER.id } : f))); setRules((r) => [...r, LATER]); }, 4_000);
    return () => clearTimeout(id);
  }, [still]);
  return (
    <FeedbackMemory agent={WRITER} now={NOW} feedback={said} rules={rules}
      onKeep={async (id) => { await wait(500); setRules((r) => r.map((x) => (x.id === id ? { ...x, state: "kept", used: 0 } : x))); }}
      onForget={async (id) => { await wait(500); setRules((r) => r.filter((x) => x.id !== id)); }} />
  );
}

export default function Demo({ still }: { still?: boolean }) {
  const fails = () => wait(400).then(() => { throw new Error("Only an admin can change what this agent remembers."); });
  return (
    <Stack gap={36} width={760}>
      <Live still={still} />
      <Stack gap={8}><Label>One was forgotten, the other can't be kept</Label><FeedbackMemory agent={WRITER} now={NOW} feedback={SAID.slice(1, 5)} rules={RULES.slice(2)} onKeep={fails} onForget={fails} /></Stack>
      <Stack gap={8}><Label>One correction, no rule yet</Label><FeedbackMemory agent={WRITER} now={NOW} feedback={SAID.slice(5)} rules={[]} /></Stack>
      <Stack gap={8}><Label>Far too many, long texts</Label><FeedbackMemory agent={{ id: "audit", name: "Rechnungsprüfungsassistent", color: "var(--ds-agent-4)" }} now={NOW} limit={5} feedback={MANY} rules={MANY_RULES} onKeep={() => {}} onForget={() => {}} /></Stack>
      <Stack gap={8}><Label>Loading</Label><FeedbackMemory agent={WRITER} feedback={[]} rules={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><FeedbackMemory agent={WRITER} feedback={[]} rules={[]} /></Stack>
    </Stack>
  );
}
