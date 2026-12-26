import { useEffect, useMemo, useState } from "react";
import { LiveSession, type LiveSessionProps } from "@/blocks/live-session";
import type { StreamMessage, StreamReply } from "@/components/ui/collaboration-stream";
import type { ContextPart, RunStatus } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents, RUN_LENGTH, sampleRun } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const START = Date.UTC(2026, 11, 11, 14, 30);
/** What they say while the sample run works. `writes`: how long it takes to write */
const TALK: (StreamMessage & { writes?: number })[] = [
  { id: "1", from: "you", to: "lead", kind: "ask", text: "Customers with a coupon pay a cent too much. Can this be out before the weekend?", at: 0 },
  { id: "2", from: "lead", to: "scout", kind: "start", text: "Find where the cent comes from", at: 6_600 },
  { id: "3", from: "scout", to: "lead", kind: "share", text: "Two places round: `total.ts` rounds every item, and the cart rounds the sum again.", at: 22_000, writes: 4_000, files: [{ id: "a", name: "rounding.md", detail: "2 KB" }], facts: [{ label: "Searched", value: "184 files" }, { label: "Matches", value: "11, two of them round" }] },
  { id: "4", from: "lead", to: "coder", kind: "handoff", text: "Keep the exact amount per item and round once, on the sum. The findings are in rounding.md.", at: 31_200 },
  { id: "5", from: "coder", to: "tester", kind: "start", text: "Prove it with the suite", at: 47_200 },
  { id: "6", from: "tester", to: "scout", kind: "question", text: "One test expects 41.61. Is that on purpose?", at: 55_500 },
  { id: "7", from: "scout", to: "tester", kind: "reply", text: "No. The invoice says 41.60, so the test has kept the old cent. Change the test, not the rounding.", at: 56_600, writes: 5_000, replyTo: "6" },
  { id: "8", from: "tester", to: "all", kind: "share", text: "48 of 48 tests pass.", at: 77_000 },
  { id: "9", from: "lead", to: "you", kind: "question", text: "Everything is green. Shall I merge #482 into main?", at: 84_600, replyTo: "1" },
];
const talk = (now: number): StreamMessage[] => TALK.filter((m) => m.at <= now).map(({ writes = 0, ...m }) => (now < m.at + writes ? { ...m, text: m.text.slice(0, Math.floor(m.text.length * ((now - m.at) / writes))), writing: true, files: undefined } : m));

/** The sample run with its plan ahead, what was said, and a window that fills with what they read */
function session(now: number, said: StreamMessage[] = [], shorter = 0): LiveSessionProps["run"] {
  const run = sampleRun(now);
  const started = new Set(run.spans.map((s) => s.id));
  const ahead = sampleRun(RUN_LENGTH).spans.filter((s) => (s.kind === "agent" || s.kind === "human") && !started.has(s.id)).map((s) => ({ ...s, status: "queued" as const, end: undefined }));
  const used = run.spans.reduce((n, s) => n + (s.tokensIn ?? 0) + (s.tokensOut ?? 0), 0);
  const parts: ContextPart[] = [{ id: "s", kind: "system", label: "System prompt", tokens: 4_200 }, { id: "t", kind: "tools", label: "14 tools", tokens: 12_800 }, { id: "c", kind: "chat", label: "Conversation", tokens: Math.max(2_000, used * 1.4 - shorter) }];
  if (now > 8_500) parts.push({ id: "f1", kind: "files", label: "src/cart/total.ts", tokens: 9_400 }, { id: "f2", kind: "files", label: "src/cart/cart.test.ts", tokens: 21_300 });
  if (now > 30_000) parts.push({ id: "r", kind: "results", label: "run_tests", tokens: 18_900 });
  return { ...run, startedAt: START, spans: [...run.spans, ...ahead], context: { limit: 128_000, parts }, messages: [...talk(now), ...said].sort((a, b) => a.at - b.at) };
}
const CODER: Record<string, NonNullable<LiveSessionProps["run"]["context"]>> = { coder: { limit: 128_000, parts: [{ id: "s", kind: "system", label: "System prompt", tokens: 3_100 }, { id: "f", kind: "files", label: "src/cart/total.ts", tokens: 9_400 }, { id: "c", kind: "chat", label: "Conversation", tokens: 14_200 }] } };

function Live({ still }: { still?: boolean }) {
  const [now, setNow] = useState(58_000);
  const [paused, setPaused] = useState(false);
  const [said, setSaid] = useState<StreamMessage[]>([]);
  const [shorter, setShorter] = useState(0);
  const [opened, setOpened] = useState("");
  useEffect(() => {
    if (still || paused || now >= RUN_LENGTH) return;
    const id = setInterval(() => setNow((t) => t + 250), 250);
    return () => clearInterval(id);
  }, [still, paused, now >= RUN_LENGTH]);
  const run = useMemo(() => session(now, said, shorter), [now, said, shorter]);
  const send = (r: StreamReply) => wait(400).then(() => setSaid((all) => [...all, { id: `y${all.length}`, from: "you", to: r.to[0], kind: r.replyTo ? "reply" : "ask", text: r.text, at: now, replyTo: r.replyTo }]));
  return (
    <>
      <LiveSession run={paused ? { ...run, status: "paused" } : run} now={now} model="Large" contexts={CODER} onSend={send} onOpenFile={(f) => setOpened(f.name)} onPause={() => setPaused(true)} onResume={() => setPaused(false)} onCompact={async () => { await wait(1200); setShorter(30_000); }} />
      {opened && <Label>Opened {opened}</Label>}
    </>
  );
}

const long = "Rechnungsprüfungsautomatisierung für alle Niederlassungen in Österreich und der Schweiz bis Freitag";
const many: LiveSessionProps["run"] = {
  title: long, status: "failed", startedAt: START, endedAt: 420_000 + START,
  agents: Array.from({ length: 14 }, (_, i) => ({ id: `r${i}`, name: i === 1 ? "Quarterly export and reconciliation reader for all regions" : `Reader ${i + 1}` })),
  spans: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, agentId: `r${i % 14}`, kind: "agent" as const, name: i === 1 ? `${long}, Rechnung für Rechnung` : `Read price list ${i + 1}`, status: (i === 29 ? "failed" : "done") as RunStatus, start: i * 13_000, end: i * 13_000 + 12_000 })),
  messages: Array.from({ length: 300 }, (_, i) => ({ id: `m${i}`, from: `r${i % 14}`, to: "all", kind: "share" as const, text: i === 299 ? "The list for Zürich never came. I stopped after three tries." : `Checked order ${2041 + i}.`, at: i * 1_300 })),
};
const none: LiveSessionProps["run"] = { title: "Launch the new pricing page", status: "running", startedAt: START, agents: [], spans: [] };

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={1080} gap={36}>
      <Live still={still} />
      <Stack><Label>One agent is chosen, with its own context and a note for the next step</Label><LiveSession run={session(58_000)} now={58_000} contexts={CODER} defaultAgent="coder" onSend={() => {}} onQueue={() => {}} queue={[{ id: "n", text: "Leave the receipts alone" }]} /></Stack>
      <Stack><Label>Failed, far too much of everything, long names</Label><LiveSession run={many} now={420_000} /></Stack>
      <Stack><Label>Loading, and nothing yet</Label><LiveSession run={none} now={0} loading /><LiveSession run={none} now={0} onSend={() => {}} /></Stack>
    </Stack>
  );
}
