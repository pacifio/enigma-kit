import { useEffect, useState } from "react";
import { TokenFlow, type TokenFlowProps, type TokenLink } from "@/components/ui/token-flow";
import { Stack } from "../kit";

const flow = (table: Record<string, Record<string, number>>, k = 1): TokenLink[] => Object.entries(table).flatMap(([from, to]) => Object.entries(to).map(([id, tokens]) => ({ from, to: id, tokens: Math.round(tokens * k) })));
const sources: TokenFlowProps["sources"] = [
  { id: "system", label: "System prompt", kind: "system" },
  { id: "tools", label: "Tool list", kind: "tools" },
  { id: "results", label: "Tool results", kind: "results" },
  { id: "files", label: "Files", kind: "files" },
  { id: "chat", label: "Messages", kind: "chat" },
  { id: "memory", label: "Memory", kind: "memory" },
];
const models: TokenFlowProps["models"] = [{ id: "large", label: "Large", price: 7.4 }, { id: "small", label: "Small", price: 0.6 }];
const outcomes: TokenFlowProps["outcomes"] = [{ id: "answer", label: "Fix merged" }, { id: "note", label: "Release note" }, { id: "retry", label: "Retried", wasted: true }, { id: "cancel", label: "Cancelled", wasted: true }];
const table = {
  system: { large: 16_800, small: 25_200 }, tools: { large: 25_600, small: 38_400 }, results: { large: 74_300, small: 61_900 }, files: { large: 50_700, small: 6_100 }, chat: { large: 14_800, small: 9_600 }, memory: { large: 310 },
  large: { answer: 131_410, retry: 38_900, cancel: 12_200 }, small: { answer: 83_600, note: 31_300, retry: 25_100, cancel: 1_200 },
};
const run = { sources, models, outcomes, links: flow(table) };
const many: TokenFlowProps = {
  sources: Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, label: i === 0 ? "Vertragsbedingungen und Allgemeine Geschäftsbedingungen 2026.pdf" : `Document ${i + 1}`, kind: "files" })),
  models: [{ id: "a", label: "Reader, the finetuned variant of the claims team", price: 2 }, { id: "b", label: "Writer" }],
  outcomes: Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, label: i === 7 ? "Timed out" : `Section ${i + 1}`, wasted: i === 7 })),
  // Nobody wrote down what became of a part of it
  links: [...Array.from({ length: 24 }, (_, i) => ({ from: `s${i}`, to: i % 3 ? "a" : "b", tokens: Math.round(90_000 / (i + 1)) })), ...Array.from({ length: 8 }, (_, i) => ({ from: i % 2 ? "a" : "b", to: `o${i}`, tokens: 18_000 - i * 1_600 }))],
};
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(still ? 6 : 1);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n % 10) + 1), 1600);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <TokenFlow title="Fix the checkout total" {...run} previous={{ tokens: 368_000, cost: 1.31 }} />
      <TokenFlow title="The same run in dollars" {...run} defaultUnit="cost" previous={{ tokens: 368_000, cost: 1.31 }} />
      <TokenFlow title="Far too many, and numbers that don't add up" {...many} />
      <TokenFlow title="A run as it goes" live height={260} sources={sources.slice(0, 3)} models={models} outcomes={outcomes.slice(0, 3)} links={flow({ system: { large: 1_400, small: 900 }, tools: { large: 2_100 }, results: { large: 700 * t, small: 1_100 * t }, large: { answer: 3_500 + 600 * t, retry: 100 * t }, small: { answer: 900 + 1_100 * t } })} />
      <div style={half}>
        <TokenFlow title="One call" height={120} sources={[{ id: "s", label: "Question", kind: "chat" }]} models={[{ id: "m", label: "Small" }]} outcomes={[{ id: "o", label: "Answered" }]} links={flow({ s: { m: 1_840 }, m: { o: 1_840 } })} />
        <TokenFlow title="Archivist" sources={[]} models={[]} outcomes={[]} links={[]} />
        <TokenFlow title="Writer" height={180} sources={[]} models={[]} outcomes={[]} links={[]} loading />
        <TokenFlow title="Scout" {...(failed ? { sources: [], models: [], outcomes: [], links: [] } : run)} error={failed ? "The usage of this run couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
